import {useMemo,useState} from 'react';
import {defaultPlace,fetchSurroundings,frameOffset,triangulate,DEFAULT_HEIGHT,type Frame,type Place,type Point,type Surroundings} from './geo';
import {clock,dutchTime,isSummerTime,shadowVector,sunPosition,sunTimes} from './sun';
import {Dxf,fileName,saveText,toCsv} from './cadExport';
import {Actions,CheckSpec,FrameSpec,Hint,LocationSpec,NumberSpec,PlanView,SaveMenu,Spec,Specs,ToolPage,planPath} from './GeoTool';
import {errorLine} from './errorText';
import {showToast} from './toast';

const ATTRIBUTION='Gebouwen: OpenStreetMap-bijdragers (ODbL)';
type Volume={on:boolean;width:number;depth:number;height:number;rotation:number;x:number;y:number};
type Block={points:Point[];height:number;own?:boolean};

/** Pieces whose union is the shadow of a vertical prism on flat ground: the roof moved along the shadow,
 * and every wall swept along it. Each piece is convex or the roof outline itself. */
function shadowPieces(points:Point[],height:number,vector:[number,number]):Point[][] {
 const v:Point=[vector[0]*height,vector[1]*height],moved=points.map(p=>[p[0]+v[0],p[1]+v[1]] as Point);
 const pieces:Point[][]=[moved];
 for(let i=0;i<points.length;i++){const a=points[i],b=points[(i+1)%points.length];pieces.push([a,b,moved[(i+1)%points.length],moved[i]])}
 return pieces;
}

/** Inside test for a point in a polygon (ray casting). */
function contains(points:Point[],[x,y]:Point) {
 let inside=false;
 for(let i=0,j=points.length-1;i<points.length;j=i++){const [xi,yi]=points[i],[xj,yj]=points[j];if((yi>y)!==(yj>y)&&x<(xj-xi)*(y-yi)/(yj-yi)+xi)inside=!inside}
 return inside;
}

function volumeOutline(v:Volume):Point[] {
 const a=v.rotation*Math.PI/180,c=Math.cos(a),s=Math.sin(a),w=v.width/2,d=v.depth/2;
 return ([[-w,-d],[w,-d],[w,d],[-w,d]] as Point[]).map(([x,y])=>[v.x+x*c-y*s,v.y+x*s+y*c]);
}

const today=new Date().getFullYear();
const presets=[['21 mrt',`${today}-03-21`],['21 jun',`${today}-06-21`],['21 sep',`${today}-09-21`],['21 dec',`${today}-12-21`]] as const;
const deg=(v:number)=>v.toLocaleString('nl-NL',{maximumFractionDigits:1})+'°';

/** Schaduwstudie: the sun for a place, date and time, and the shadows of the surrounding buildings
 * (OpenStreetMap) and of an own volume, per time step. Export as DXF with a layer per time step. */
export function ShadowTool({onClose}:{onClose:()=>void}) {
 const [place,setPlace]=useState<Place>(defaultPlace),[radius,setRadius]=useState(150),[frame,setFrame]=useState<Frame>('lokaal');
 const [data,setData]=useState<Surroundings|null>(null),[loaded,setLoaded]=useState<{place:Place;radius:number}|null>(null);
 const [date,setDate]=useState<string>(presets[0][1]),[minutes,setMinutes]=useState(12*60),[step,setStep]=useState(60),[all,setAll]=useState(false);
 const [volume,setVolume]=useState<Volume>({on:false,width:20,depth:12,height:15,rotation:0,x:0,y:0}),[replace,setReplace]=useState(true);
 const [busy,setBusy]=useState(false),[status,setStatus]=useState('');
 const at=loaded?.place??place;

 const load=async()=>{
  setBusy(true);setStatus('Gebouwen ophalen uit OpenStreetMap…');
  try{
   const result=await fetchSurroundings(place,radius);
   setData(result);setLoaded({place,radius});
   const assumed=result.buildings.filter(b=>b.heightSource==='standaard').length;
   setStatus(`${result.buildings.length} gebouwen.`+(assumed?` ${assumed} zonder hoogte in OpenStreetMap: ${DEFAULT_HEIGHT} m aangenomen.`:''));
  }catch(error){setStatus(errorLine(error,'Ophalen uit OpenStreetMap is niet gelukt.'))}
  finally{setBusy(false)}
 };

 const times=useMemo(()=>sunTimes(date,at.lat,at.lon),[date,at.lat,at.lon]);
 const steps=useMemo(()=>{
  if(!times)return [];
  const out:number[]=[];for(let m=Math.ceil(times.rise/step)*step;m<=times.set;m+=step)out.push(m);
  return out;
 },[times,step]);
 const sun=sunPosition(dutchTime(date,minutes),at.lat,at.lon),vector=shadowVector(sun);

 const blocks=useMemo(()=>{
  const own=volume.on?volumeOutline(volume):null;
  const center:Point=[volume.x,volume.y];
  const list:Block[]=(data?.buildings||[]).filter(b=>!(own&&replace&&contains(b.points,center))).map(b=>({points:b.points,height:b.height}));
  if(own)list.push({points:own,height:volume.height,own:true});
  return list;
 },[data,volume,replace]);

 const shadowsAt=(m:number)=>{const v=shadowVector(sunPosition(dutchTime(date,m),at.lat,at.lon));return v?blocks.flatMap(b=>shadowPieces(b.points,b.height,v)):[]};
 const shown=all?steps.map(m=>({m,pieces:shadowsAt(m)})):[{m:minutes,pieces:vector?blocks.flatMap(b=>shadowPieces(b.points,b.height,vector)):[]}];

 const save=async(name:string,contents:string)=>{
  try{if(await saveText(name,contents))showToast('Opgeslagen: '+name)}
  catch(error){setStatus(errorLine(error,'Opslaan is niet gelukt.'))}
 };
 const base=()=>fileName('Schaduwstudie '+at.name+' '+date);

 const exportDxf=()=>{
  const offset=frameOffset(at,frame),shift=(p:Point):Point=>[p[0]+offset[0],p[1]+offset[1]];
  const dxf=new Dxf().layer('Schaduw-Gebouwen',8).layer('Schaduw-Eigen volume',1).layer('Schaduw-Tekst',7);
  for(const b of blocks)dxf.polyline(b.own?'Schaduw-Eigen volume':'Schaduw-Gebouwen',b.points.map(shift),true);
  for(const m of steps){
   const layer='Schaduw '+clock(m).replace(':','.');dxf.layer(layer,252);
   for(const piece of shadowsAt(m)){
    const pts=piece.map(shift);
    if(pts.length===4)dxf.solid(layer,pts);
    else for(const [a,b,c] of triangulate(pts))dxf.solid(layer,[pts[a],pts[b],pts[c]]);
   }
  }
  const r=loaded?.radius??radius;
  dxf.text('Schaduw-Tekst',[offset[0]-r,offset[1]-r-6,0],2.5,`${at.name}, ${date}, ${clock(steps[0]??0)} tot ${clock(steps[steps.length-1]??0)} per ${step} min, Nederlandse tijd. ${ATTRIBUTION}`);
  void save(base()+'.dxf',dxf.toString());
 };

 const exportSvg=()=>{
  const r=(loaded?.radius??radius)*1.05,size=(2*r).toFixed(1);
  const layers=shown.map(({m,pieces})=>`<g id="Schaduw ${clock(m)}" inkscape:groupmode="layer" inkscape:label="Schaduw ${clock(m)}" fill="#000000" opacity="${all?0.12:0.3}">\n${pieces.map(p=>`<path d="${planPath(p,true)}"/>`).join('\n')}\n</g>\n`).join('');
  void save(base()+(all?'':' '+clock(minutes).replace(':','.'))+'.svg',`<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape" width="${size}mm" height="${size}mm" viewBox="${-r} ${-r} ${size} ${size}">\n<!-- 1 eenheid is 1 meter. ${ATTRIBUTION} -->\n`
   +layers+`<g id="Gebouwen" inkscape:groupmode="layer" inkscape:label="Gebouwen" fill="#d6d6d6" stroke="#000000" stroke-width="0.25">\n${blocks.map(b=>`<path d="${planPath(b.points,true)}"${b.own?' fill="#d5593e"':''}/>`).join('\n')}\n</g>\n</svg>\n`);
 };

 const exportCsv=()=>void save(base()+' - zonnestand.csv',toCsv([
  ['Tijd (Nederlandse tijd)','Azimut (graden vanaf noord)','Zonhoogte (graden)','Schaduwlengte per meter hoogte (m)'],
  ...steps.map(m=>{const s=sunPosition(dutchTime(date,m),at.lat,at.lon),v=shadowVector(s);return [clock(m),Math.round(s.azimuth*10)/10,Math.round(s.altitude*10)/10,v?Math.round(Math.hypot(...v)*100)/100:''] as (string|number)[]}),
 ]));

 const setV=(patch:Partial<Volume>)=>setVolume(v=>({...v,...patch}));
 const sliderMin=times?Math.floor(times.rise/5)*5:0,sliderMax=times?Math.ceil(times.set/5)*5:24*60;
 const r=loaded?.radius??radius;
 return <ToolPage reference="Tool · Analyse" title="Schaduwstudie" onClose={onClose}
  preview={<div className="tool-frame is-square">
   <PlanView radius={r} surroundings={null} label="Schaduw van de gebouwen">
    {data&&<g fill="#c9d8e2">{data.water.map((w,i)=><path key={i} d={planPath(w,true)}/>)}</g>}
    {shown.map(({m,pieces})=><g key={m} fill="var(--ink)" opacity={all?0.1:0.28}>{pieces.map((p,i)=><path key={i} d={planPath(p,true)}/>)}</g>)}
    <g stroke="var(--ink-70)" strokeWidth={r/600} strokeLinejoin="round">{blocks.map((b,i)=><path key={i} d={planPath(b.points,true)} fill={b.own?'var(--accent)':'var(--white)'}/>)}</g>
    {!all&&vector&&<SunArrow azimuth={sun.azimuth} radius={r}/>}
   </PlanView>
   {!blocks.length&&!busy&&<p className="tool-empty">Haal de gebouwen op of zet een eigen volume aan.</p>}
   {blocks.length>0&&!all&&!vector&&<p className="tool-empty">De zon staat op dit moment onder de horizon.</p>}
  </div>}
  caption={<span role="status">{busy?'Bezig… ':''}{status?status+' ':''}{date} · {all?`${steps.length} tijdstappen over elkaar`:clock(minutes)+' '+(isSummerTime(date)?'zomertijd':'wintertijd')}</span>}>
  <Specs title="Instellingen">
   <LocationSpec place={place} onPlace={setPlace}/>
   <NumberSpec label="Straal" unit="m" value={radius} min={20} max={600} step={10} onChange={setRadius}/>
   <Spec label="Datum"><input type="date" aria-label="Datum" value={date} onChange={e=>{if(e.target.value)setDate(e.target.value)}}/></Spec>
   <Spec label="Snelkeuze" wide><span className="tool-presets">{presets.map(([label,value])=><button key={value} type="button" aria-pressed={date===value} onClick={()=>setDate(value)}>{label}</button>)}</span></Spec>
   <Spec label={<>Tijd <b>{clock(minutes)}</b></>}><input type="range" aria-label="Tijd" min={sliderMin} max={sliderMax} step={5} value={Math.min(sliderMax,Math.max(sliderMin,minutes))} disabled={all} onChange={e=>setMinutes(+e.target.value)}/></Spec>
   <NumberSpec label="Tijdstap" unit="min" value={step} min={10} max={240} step={10} onChange={setStep}/>
   <CheckSpec label="Alle tijdstappen over elkaar" checked={all} onChange={setAll}/>
   <CheckSpec label="Eigen volume" checked={volume.on} onChange={on=>setV({on})}/>
   {volume.on&&<>
    <CheckSpec label="Bestaand gebouw op die plek weglaten" checked={replace} onChange={setReplace}/>
    <NumberSpec label="Breedte" unit="m" value={volume.width} min={1} max={500} onChange={width=>setV({width})}/>
    <NumberSpec label="Diepte" unit="m" value={volume.depth} min={1} max={500} onChange={depth=>setV({depth})}/>
    <NumberSpec label="Hoogte" unit="m" value={volume.height} min={1} max={500} step={0.5} onChange={height=>setV({height})}/>
    <NumberSpec label="Draaiing" unit="°" value={volume.rotation} min={-180} max={180} step={5} onChange={rotation=>setV({rotation})}/>
    <NumberSpec label="Oost van het midden" unit="m" value={volume.x} min={-600} max={600} onChange={x=>setV({x})}/>
    <NumberSpec label="Noord van het midden" unit="m" value={volume.y} min={-600} max={600} onChange={y=>setV({y})}/>
   </>}
   <FrameSpec frame={frame} onFrame={setFrame}/>
  </Specs>
  <Actions>
   <button type="button" className="tool-primary" disabled={busy} onClick={()=>void load()}>{data?'Opnieuw ophalen':'Gebouwen ophalen'}</button>
   <SaveMenu disabled={!blocks.length&&!steps.length} items={[
    ...(steps.length&&blocks.length?[{label:'Alle tijdstappen, DXF',onClick:exportDxf}]:[]),
    ...(blocks.length?[{label:all?'Alle tijdstappen, SVG':'Deze tijd, SVG',onClick:exportSvg}]:[]),
    ...(steps.length?[{label:'Zonnestand, CSV',onClick:exportCsv}]:[]),
   ]}/>
  </Actions>
  <Specs title="Zonnestand">
   <div className="tool-chart is-sun"><SunPath date={date} place={at} minutes={all?null:minutes} steps={steps}/></div>
   <Spec label="Zon op">{times?clock(times.rise):'–'}</Spec>
   <Spec label="Zon onder">{times?clock(times.set):'–'}</Spec>
   {!all&&<>
    <Spec label={'Azimut om '+clock(minutes)}>{deg(sun.azimuth)}</Spec>
    <Spec label="Zonhoogte">{deg(sun.altitude)}</Spec>
    <Spec label="Schaduw van 10 m hoog">{vector?(Math.hypot(...vector)*10).toLocaleString('nl-NL',{maximumFractionDigits:1})+' m':'–'}</Spec>
   </>}
  </Specs>
  <Hint>Schaduw op vlak maaiveld, gebouwen als blokken met een plat dak. Hoogtes uit OpenStreetMap, anders {DEFAULT_HEIGHT} m. Tijden in Nederlandse tijd. {ATTRIBUTION}.</Hint>
 </ToolPage>;
}

/** An arrow at the edge of the plan, pointing from the sun towards the centre. */
function SunArrow({azimuth,radius}:{azimuth:number;radius:number}) {
 const a=azimuth*Math.PI/180,r=radius*0.92,x=Math.sin(a)*r,y=-Math.cos(a)*r,s=radius/30;
 return <g transform={`translate(${x} ${y}) rotate(${azimuth})`}>
  <circle r={s} fill="var(--accent)"/>
  <path d={`M0 ${s*1.6}v${s*2.2}m${-s*0.6} ${-s*0.7}l${s*0.6} ${s*0.7}l${s*0.6} ${-s*0.7}`} stroke="var(--accent)" strokeWidth={s/4} fill="none"/>
 </g>;
}

/** The sun's path for the date, seen from above: altitude rings at 0, 30 and 60 degrees, north up. */
function SunPath({date,place,minutes,steps}:{date:string;place:Place;minutes:number|null;steps:number[]}) {
 const R=90,pos=(m:number)=>{const s=sunPosition(dutchTime(date,m),place.lat,place.lon),r=R*(1-Math.max(0,s.altitude)/90),a=s.azimuth*Math.PI/180;return {x:Math.sin(a)*r,y:-Math.cos(a)*r,up:s.altitude>0}};
 const path:string[]=[];for(let m=0;m<=24*60;m+=10){const p=pos(m);if(p.up)path.push(p.x.toFixed(1)+' '+p.y.toFixed(1))}
 const now=minutes===null?null:pos(minutes);
 return <svg viewBox="-110 -110 220 220" className="geo-sunpath" role="img" aria-label="Zonnebaan">
  <g fill="none" stroke="var(--ink-15)">{[1,2/3,1/3].map(f=><circle key={f} r={R*f}/>)}<line x1={-R} x2={R} y1={0} y2={0}/><line y1={-R} y2={R} x1={0} x2={0}/></g>
  <g fontSize={9} fill="var(--ink-70)" fontFamily="var(--font-mono, monospace)" textAnchor="middle"><text y={-R-5}>N</text><text y={R+12}>Z</text><text x={R+8} y={3}>O</text><text x={-R-8} y={3}>W</text><text x={3} y={-R/3*2+10} textAnchor="start">30°</text><text x={3} y={-R/3+10} textAnchor="start">60°</text></g>
  {path.length>1&&<path d={'M'+path.join('L')} fill="none" stroke="var(--ink-50)" strokeWidth={1}/>}
  {steps.map(m=>{const p=pos(m);return p.up?<circle key={m} cx={p.x} cy={p.y} r={1.6} fill="var(--ink-70)"/>:null})}
  {now?.up&&<circle cx={now.x} cy={now.y} r={4.5} fill="var(--accent)"/>}
 </svg>;
}
