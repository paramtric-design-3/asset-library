import {useMemo,useState} from 'react';
import {defaultPlace,fetchSurroundings,frameOffset,triangulate,DEFAULT_HEIGHT,type Frame,type Place,type Point,type Surroundings} from './geo';
import {clock,dutchTime,isSummerTime,shadowVector,sunPosition,sunTimes} from './sun';
import {Dxf,fileName,saveText,toCsv} from './cadExport';
import {FrameField,LocationField,NumberField,PlanView,Status,ToolHead,planPath} from './GeoTool';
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
const presets=[['21 maart',`${today}-03-21`],['21 juni',`${today}-06-21`],['21 september',`${today}-09-21`],['21 december',`${today}-12-21`]] as const;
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
 return <main className="line-tool geo-tool">
  <ToolHead title="Schaduwstudie" onClose={onClose}/>
  <div className="line-tool-body">
   <aside className="line-tool-panel" aria-label="Instellingen">
    <LocationField place={place} onPlace={setPlace}/>
    <NumberField label="Straal" unit="m, 20 tot 600" value={radius} min={20} max={600} step={10} onChange={setRadius}/>
    <button type="button" className="tool-run" disabled={busy} onClick={()=>void load()}>{data?'Opnieuw ophalen':'Gebouwen ophalen'}</button>
    <Status busy={busy} text={status}/>
    <label className="line-tool-field"><span>Datum</span><input type="date" value={date} onChange={e=>{if(e.target.value)setDate(e.target.value)}}/></label>
    <div className="geo-presets">{presets.map(([label,value])=><button key={value} type="button" aria-pressed={date===value} onClick={()=>setDate(value)}>{label}</button>)}</div>
    <label className="line-tool-field"><span>Tijd <b>{clock(minutes)} {isSummerTime(date)?'zomertijd':'wintertijd'}</b></span>
     <input type="range" min={sliderMin} max={sliderMax} step={5} value={Math.min(sliderMax,Math.max(sliderMin,minutes))} disabled={all} onChange={e=>setMinutes(+e.target.value)}/>
    </label>
    <NumberField label="Tijdstap" unit="minuten" value={step} min={10} max={240} step={10} onChange={setStep}/>
    <fieldset className="line-tool-checks">
     <label><input type="checkbox" checked={all} onChange={e=>setAll(e.target.checked)}/> Alle tijdstappen over elkaar</label>
     <label><input type="checkbox" checked={volume.on} onChange={e=>setV({on:e.target.checked})}/> Eigen volume</label>
     {volume.on&&<label><input type="checkbox" checked={replace} onChange={e=>setReplace(e.target.checked)}/> Bestaand gebouw op die plek weglaten</label>}
    </fieldset>
    {volume.on&&<div className="geo-volume">
     <NumberField label="Breedte" unit="m" value={volume.width} min={1} max={500} onChange={width=>setV({width})}/>
     <NumberField label="Diepte" unit="m" value={volume.depth} min={1} max={500} onChange={depth=>setV({depth})}/>
     <NumberField label="Hoogte" unit="m" value={volume.height} min={1} max={500} step={0.5} onChange={height=>setV({height})}/>
     <NumberField label="Draaiing" unit="°" value={volume.rotation} min={-180} max={180} step={5} onChange={rotation=>setV({rotation})}/>
     <NumberField label="Oost" unit="m" value={volume.x} min={-600} max={600} onChange={x=>setV({x})}/>
     <NumberField label="Noord" unit="m" value={volume.y} min={-600} max={600} onChange={y=>setV({y})}/>
    </div>}
    <FrameField frame={frame} onFrame={setFrame}/>
    <div className="line-tool-actions">
     <button type="button" disabled={!steps.length||!blocks.length} onClick={exportDxf}>Alle tijdstappen als DXF</button>
     <button type="button" disabled={!blocks.length} onClick={exportSvg}>{all?'Alle tijdstappen als SVG':'Deze tijd als SVG'}</button>
     <button type="button" disabled={!steps.length} onClick={exportCsv}>Zonnestand als CSV</button>
    </div>
    <p className="line-tool-hint">Schaduw op vlak maaiveld, gebouwen als blokken met een plat dak. Hoogtes uit OpenStreetMap, anders {DEFAULT_HEIGHT} m. Tijden in Nederlandse tijd. {ATTRIBUTION}.</p>
   </aside>
   <div className="geo-views geo-views-split">
    <figure><figcaption>Bovenaanzicht · {date} · {all?`${steps.length} tijdstappen`:clock(minutes)}</figcaption>
     <div className="line-tool-frame geo-frame">
      <PlanView radius={loaded?.radius??radius} surroundings={null} label="Schaduw van de gebouwen">
       {data&&<g fill="#c9d8e2">{data.water.map((w,i)=><path key={i} d={planPath(w,true)}/>)}</g>}
       {shown.map(({m,pieces})=><g key={m} fill="var(--ink)" opacity={all?0.1:0.28}>{pieces.map((p,i)=><path key={i} d={planPath(p,true)}/>)}</g>)}
       <g stroke="var(--ink-70)" strokeWidth={(loaded?.radius??radius)/600} strokeLinejoin="round">{blocks.map((b,i)=><path key={i} d={planPath(b.points,true)} fill={b.own?'var(--accent)':'var(--white)'}/>)}</g>
       {!all&&vector&&<SunArrow azimuth={sun.azimuth} radius={loaded?.radius??radius}/>}
      </PlanView>
      {!blocks.length&&!busy&&<p className="line-tool-empty">Haal de gebouwen op of zet een eigen volume aan.</p>}
      {blocks.length>0&&!all&&!vector&&<p className="line-tool-empty">De zon staat op dit moment onder de horizon.</p>}
     </div>
    </figure>
    <figure><figcaption>Zonnestand</figcaption>
     <div className="geo-sun">
      <SunPath date={date} place={at} minutes={all?null:minutes} steps={steps}/>
      <dl>
       <dt>Zon op</dt><dd>{times?clock(times.rise):'–'}</dd>
       <dt>Zon onder</dt><dd>{times?clock(times.set):'–'}</dd>
       {!all&&<><dt>Azimut om {clock(minutes)}</dt><dd>{deg(sun.azimuth)}</dd>
       <dt>Zonhoogte</dt><dd>{deg(sun.altitude)}</dd>
       <dt>Schaduw van 10 m hoog</dt><dd>{vector?(Math.hypot(...vector)*10).toLocaleString('nl-NL',{maximumFractionDigits:1})+' m':'–'}</dd></>}
      </dl>
     </div>
    </figure>
   </div>
  </div>
 </main>;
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
