import {useState} from 'react';
import {defaultPlace,fetchSurroundings,frameOffset,localProjection,type Frame,type Place,type Point,type Surroundings} from './geo';
import {fetchBorehole,fetchCpt,kindNames,searchInvestigations,soilColour,soilLabel,type Borehole,type Cpt,type Investigation} from './bro';
import {Dxf,fileName,saveText,toCsv} from './cadExport';
import {FrameField,LocationField,NumberField,PlanView,Status,ToolHead} from './GeoTool';
import {errorLine} from './errorText';
import {showToast} from './toast';

const ATTRIBUTION='Bron: Basisregistratie Ondergrond (BRO)';
type Found={rows:(Investigation&{at:Point})[];place:Place;radius:number};
type Detail={item:Investigation;cpt?:Cpt;borehole?:Borehole;error?:string};

const nl=(v:number,digits=2)=>v.toLocaleString('nl-NL',{maximumFractionDigits:digits});

/** Bodemonderzoek: CPTs and geotechnical boreholes from the BRO around a place, on a map with the
 * buildings from OpenStreetMap, with the cone resistance or soil layers of the chosen one. */
export function SoilTool({onClose}:{onClose:()=>void}) {
 const [place,setPlace]=useState<Place>(defaultPlace),[radius,setRadius]=useState(250),[frame,setFrame]=useState<Frame>('lokaal');
 const [found,setFound]=useState<Found|null>(null),[surroundings,setSurroundings]=useState<Surroundings|null>(null);
 const [detail,setDetail]=useState<Detail|null>(null),[busy,setBusy]=useState(false),[status,setStatus]=useState('');

 const load=async()=>{
  setBusy(true);setStatus('Zoeken in de Basisregistratie Ondergrond…');setDetail(null);
  // The map background is a help, not a must: without OpenStreetMap the points still show.
  const background=fetchSurroundings(place,radius).catch(()=>null);
  try{
   const {rows,problems}=await searchInvestigations(place,radius);
   const project=localProjection(place);
   setFound({rows:rows.map(row=>({...row,at:project(row.lat,row.lon)})),place,radius});
   const cpts=rows.filter(r=>r.kind==='CPT').length;
   setStatus(`${cpts} sonderingen en ${rows.length-cpts} geotechnische boringen binnen ${radius} m.`+(problems.length?' Niet opgehaald: '+problems.join('; '):''));
   setSurroundings(await background);
  }catch(error){setStatus(errorLine(error,'Zoeken in de BRO is niet gelukt.'))}
  finally{setBusy(false)}
 };

 const open=async(item:Investigation)=>{
  setDetail({item});
  try{setDetail(item.kind==='CPT'?{item,cpt:await fetchCpt(item.id)}:{item,borehole:await fetchBorehole(item.id)})}
  catch(error){setDetail({item,error:errorLine(error,'Meetgegevens ophalen is niet gelukt.')})}
 };

 const save=async(name:string,contents:string)=>{
  try{if(await saveText(name,contents))showToast('Opgeslagen: '+name)}
  catch(error){setStatus(errorLine(error,'Opslaan is niet gelukt.'))}
 };

 const exportMap=()=>{
  if(!found)return;
  const offset=frameOffset(found.place,frame),shift=(p:Point):Point=>[p[0]+offset[0],p[1]+offset[1]];
  const dxf=new Dxf().layer('Bodemonderzoek-Sonderingen',30).layer('Bodemonderzoek-Boringen',150).layer('Bodemonderzoek-Labels',7).layer('Omgeving-Gebouwen',8).layer('Bodemonderzoek-Midden',1);
  for(const b of surroundings?.buildings||[])dxf.polyline('Omgeving-Gebouwen',b.points.map(shift),true);
  for(const row of found.rows){
   const [x,y]=shift(row.at),layer=row.kind==='CPT'?'Bodemonderzoek-Sonderingen':'Bodemonderzoek-Boringen';
   dxf.point(layer,[x,y,0]).circle(layer,[x,y,0],0.75);
   if(row.depth)dxf.line(layer,[x,y,0],[x,y,-row.depth]);
   dxf.text('Bodemonderzoek-Labels',[x+1.2,y+0.4,0],1.2,row.id+(row.depth?` (${nl(row.depth,1)} m)`:''));
  }
  dxf.circle('Bodemonderzoek-Midden',[offset[0],offset[1],0],found.radius);
  dxf.text('Bodemonderzoek-Midden',[offset[0]-found.radius,offset[1]-found.radius-6,0],2.5,`${found.place.name}. ${ATTRIBUTION}`);
  void save(fileName('Bodemonderzoek '+found.place.name)+'.dxf',dxf.toString());
 };

 const exportList=()=>{
  if(!found)return;
  const offset=frameOffset(found.place,frame);
  void save(fileName('Bodemonderzoek '+found.place.name)+'.csv',toCsv([
   ['BRO-id','Soort','x (m)','y (m)','Breedtegraad','Lengtegraad','Einddiepte (m)','Rapportdatum'],
   ...found.rows.map(r=>[r.id,kindNames[r.kind],Math.round((r.at[0]+offset[0])*100)/100,Math.round((r.at[1]+offset[1])*100)/100,r.lat,r.lon,r.depth??'',r.date]),
  ]));
 };

 const exportDetail=(format:'svg'|'csv')=>{
  if(!detail)return;
  const base=fileName(detail.item.id);
  if(detail.cpt)void save(base+(format==='svg'?' - conusweerstand.svg':' - meetwaarden.csv'),format==='svg'?cptSvg(detail.item,detail.cpt):toCsv([
   ['Diepte onder maaiveld (m)','Conusweerstand qc (MPa)','Plaatselijke wrijving fs (MPa)','Wrijvingsgetal Rf (%)'],
   ...detail.cpt.rows.map(r=>[r.depth,r.qc,r.fs??'',r.rf===null?'':Math.round(r.rf*100)/100]),
  ]));
  else if(detail.borehole)void save(base+(format==='svg'?' - boorprofiel.svg':' - lagen.csv'),format==='svg'?boreholeSvg(detail.item,detail.borehole):toCsv([
   ['Bovenkant (m -mv)','Onderkant (m -mv)','Grondsoort'],...detail.borehole.layers.map(l=>[l.top,l.bottom,soilLabel(l.soil)]),
  ]));
 };

 const r=found?.radius??radius;
 return <main className="line-tool geo-tool">
  <ToolHead title="Bodemonderzoek" onClose={onClose}/>
  <div className="line-tool-body">
   <aside className="line-tool-panel" aria-label="Instellingen">
    <LocationField place={place} onPlace={setPlace}/>
    <NumberField label="Straal" unit="m, 20 tot 2000" value={radius} min={20} max={2000} step={10} onChange={setRadius}/>
    <button type="button" className="tool-run" disabled={busy} onClick={()=>void load()}>{found?'Opnieuw zoeken':'Zoeken'}</button>
    <Status busy={busy} text={status}/>
    <FrameField frame={frame} onFrame={setFrame}/>
    <div className="line-tool-actions">
     <button type="button" disabled={!found?.rows.length} onClick={exportMap}>Locatiekaart als DXF</button>
     <button type="button" disabled={!found?.rows.length} onClick={exportList}>Overzicht als CSV</button>
    </div>
    <p className="line-tool-hint">Sonderingen en geotechnische boringen die sinds 2015 in de BRO zijn geregistreerd. Oudere onderzoeken staan in DINOloket. Controleer de uitvoer in BROloket voor gebruik in een ontwerp. {ATTRIBUTION}.</p>
   </aside>
   <div className="geo-views geo-views-split">
    <figure><figcaption>Kaart{found?' · '+found.place.name:''}</figcaption>
     <div className="line-tool-frame geo-frame">
      <PlanView radius={r} surroundings={surroundings} label="Kaart met sonderingen en boringen">
       {found?.rows.map(row=>{const active=detail?.item.id===row.id,s=r/45;
        return <g key={row.id} className="geo-marker" role="button" tabIndex={0} onClick={()=>void open(row)} onKeyDown={e=>{if(e.key==='Enter')void open(row)}}>
         <title>{row.id} · {kindNames[row.kind]}{row.depth?' · '+nl(row.depth,1)+' m':''}</title>
         {row.kind==='CPT'?<path d={`M${row.at[0]} ${-row.at[1]+s}l${s} ${-2*s}h${-2*s}z`} transform={`translate(0 ${-s/3})`} fill={active?'var(--accent)':'#8a5a2b'}/>:
          <circle cx={row.at[0]} cy={-row.at[1]} r={s*0.9} fill={active?'var(--accent)':'#2b5f8a'}/>}
        </g>;})}
      </PlanView>
      {!found&&!busy&&<p className="line-tool-empty">Kies een locatie en klik op Zoeken.</p>}
     </div>
     {found&&found.rows.length>0&&<p className="geo-legend"><span className="geo-key geo-key-cpt"/>Sondering <span className="geo-key geo-key-bhr"/>Geotechnische boring · Klik op een punt voor de meetgegevens.</p>}
    </figure>
    <figure><figcaption>{detail?`${detail.item.id} · ${kindNames[detail.item.kind]}`:'Meetgegevens'}</figcaption>
     <div className="line-tool-frame geo-chart">
      {!detail&&<p className="line-tool-empty">Kies een sondering of boring op de kaart.</p>}
      {detail&&!detail.cpt&&!detail.borehole&&<p className="line-tool-empty">{detail.error||'Bezig met ophalen…'}</p>}
      {detail?.cpt&&(detail.cpt.rows.length?<CptChart cpt={detail.cpt}/>:<p className="line-tool-empty">Deze sondering heeft geen meetwaarden in de BRO.</p>)}
      {detail?.borehole&&(detail.borehole.layers.length?<BoreholeChart borehole={detail.borehole}/>:<p className="line-tool-empty">Deze boring heeft geen grondlagen in de BRO.</p>)}
     </div>
     {detail&&(detail.cpt||detail.borehole)&&<div className="geo-detail-actions">
      <span>{surfaceText(detail.cpt?.surface??detail.borehole?.surface??null)}{detail.item.date?' · '+detail.item.date:''}</span>
      <button type="button" onClick={()=>exportDetail('svg')}>Grafiek als SVG</button>
      <button type="button" onClick={()=>exportDetail('csv')}>Waarden als CSV</button>
     </div>}
    </figure>
   </div>
  </div>
 </main>;
}

const surfaceText=(surface:number|null)=>surface===null?'Maaiveld onbekend':'Maaiveld '+nl(surface)+' m NAP';

/** Cone resistance (0 to 30 MPa, bottom axis) and friction ratio (0 to 10 %, drawn to the left) against depth. */
function cptGeometry(cpt:Cpt,width:number,height:number) {
 const depth=Math.max(1,Math.ceil(cpt.rows[cpt.rows.length-1].depth)),left=width<400?40:56,mid=left+(width-left-16)*0.25,right=width-16,top=28,bottom=height-16;
 const qcMax=Math.max(10,Math.min(60,Math.ceil(Math.max(...cpt.rows.map(r=>r.qc))/5)*5));
 const y=(d:number)=>top+(bottom-top)*d/depth,xq=(qc:number)=>mid+(right-mid)*Math.min(qc,qcMax)/qcMax,xr=(rf:number)=>mid-(mid-left)*Math.min(Math.max(rf,0),10)/10;
 const qc=cpt.rows.map((r,i)=>(i?'L':'M')+xq(r.qc).toFixed(1)+' '+y(r.depth).toFixed(1)).join('');
 const rfRows=cpt.rows.filter(r=>r.rf!==null);
 const rf=rfRows.map((r,i)=>(i?'L':'M')+xr(r.rf!).toFixed(1)+' '+y(r.depth).toFixed(1)).join('');
 const step=depth>30?5:depth>12?2:1,ticks:number[]=[];for(let d=0;d<=depth;d+=step)ticks.push(d);
 const qcTicks:number[]=[];for(let v=0;v<=qcMax;v+=qcMax>30?10:5)qcTicks.push(v);
 return {left,mid,right,top,bottom,y,xq,xr,qc,rf,ticks,qcTicks};
}

function CptChart({cpt}:{cpt:Cpt}) {
 const g=cptGeometry(cpt,300,420);
 return <svg viewBox="0 0 300 420" role="img" aria-label="Conusweerstand en wrijvingsgetal naar diepte" className="geo-chart-svg">
  <g stroke="var(--ink-15)" strokeWidth={0.5}>{g.ticks.map(d=><line key={d} x1={g.left} x2={g.right} y1={g.y(d)} y2={g.y(d)}/>)}{g.qcTicks.map(v=><line key={v} x1={g.xq(v)} x2={g.xq(v)} y1={g.top} y2={g.bottom}/>)}</g>
  <line x1={g.mid} x2={g.mid} y1={g.top} y2={g.bottom} stroke="var(--ink-50)" strokeWidth={0.75}/>
  <g fontSize={9} fill="var(--ink-70)" fontFamily="var(--font-mono, monospace)">
   {g.ticks.map(d=><text key={d} x={g.left-6} y={g.y(d)+3} textAnchor="end">{d}</text>)}
   {g.qcTicks.map(v=><text key={v} x={g.xq(v)} y={g.top-6} textAnchor="middle">{v}</text>)}
   <text x={g.left-6} y={12} textAnchor="end">m -mv</text>
   <text x={g.right} y={12} textAnchor="end">qc MPa</text>
   <text x={g.mid-4} y={12} textAnchor="end">Rf %</text>
  </g>
  {g.rf&&<path d={g.rf} fill="none" stroke="var(--hatch)" strokeWidth={1}/>}
  <path d={g.qc} fill="none" stroke="var(--accent)" strokeWidth={1.25}/>
 </svg>;
}

function cptSvg(item:Investigation,cpt:Cpt) {
 const g=cptGeometry(cpt,520,640);
 return `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="520" height="680" viewBox="0 0 520 680" font-family="Arial, sans-serif" font-size="10">\n`
  +`<text x="56" y="660" font-size="11">${item.id} · ${surfaceText(cpt.surface)} · ${ATTRIBUTION}</text>\n`
  +`<g stroke="#d0d0d0" stroke-width="0.5">${g.ticks.map(d=>`<line x1="${g.left}" x2="${g.right}" y1="${g.y(d)}" y2="${g.y(d)}"/>`).join('')}${g.qcTicks.map(v=>`<line x1="${g.xq(v)}" x2="${g.xq(v)}" y1="${g.top}" y2="${g.bottom}"/>`).join('')}</g>\n`
  +`<line x1="${g.mid}" x2="${g.mid}" y1="${g.top}" y2="${g.bottom}" stroke="#808080" stroke-width="0.75"/>\n`
  +`<g fill="#4d4d4d">${g.ticks.map(d=>`<text x="${g.left-6}" y="${g.y(d)+3}" text-anchor="end">${d}</text>`).join('')}${g.qcTicks.map(v=>`<text x="${g.xq(v)}" y="${g.top-6}" text-anchor="middle">${v}</text>`).join('')}<text x="${g.left-6}" y="12" text-anchor="end">m -mv</text><text x="${g.right}" y="12" text-anchor="end">qc MPa</text><text x="${g.mid-4}" y="12" text-anchor="end">Rf % (10 – 0)</text></g>\n`
  +(g.rf?`<path d="${g.rf}" fill="none" stroke="#939598" stroke-width="1"/>\n`:'')
  +`<path d="${g.qc}" fill="none" stroke="#d5593e" stroke-width="1.25"/>\n</svg>\n`;
}

function boreholeRects(b:Borehole,height:number) {
 const depth=Math.max(1,Math.ceil(b.layers[b.layers.length-1].bottom)),top=28,bottom=height-16,y=(d:number)=>top+(bottom-top)*d/depth;
 const step=depth>30?5:depth>12?2:1,ticks:number[]=[];for(let d=0;d<=depth;d+=step)ticks.push(d);
 return {y,ticks,top,bottom};
}

function BoreholeChart({borehole}:{borehole:Borehole}) {
 const g=boreholeRects(borehole,420);
 return <svg viewBox="0 0 300 420" role="img" aria-label="Boorprofiel" className="geo-chart-svg">
  <g fontSize={9} fill="var(--ink-70)" fontFamily="var(--font-mono, monospace)">{g.ticks.map(d=><text key={d} x={34} y={g.y(d)+3} textAnchor="end">{d}</text>)}<text x={34} y={12} textAnchor="end">m -mv</text></g>
  {borehole.layers.map((l,i)=>{const h=g.y(l.bottom)-g.y(l.top);return <g key={i}>
   <rect x={42} y={g.y(l.top)} width={44} height={h} fill={soilColour(l.soil)} stroke="var(--ink-70)" strokeWidth={0.5}/>
   {h>9&&<text x={94} y={g.y(l.top)+h/2+3} fontSize={10} fill="var(--ink)">{soilLabel(l.soil)}</text>}
  </g>})}
 </svg>;
}

function boreholeSvg(item:Investigation,b:Borehole) {
 const g=boreholeRects(b,640),esc=(s:string)=>s.replace(/&/g,'&amp;').replace(/</g,'&lt;');
 return `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="520" height="680" viewBox="0 0 520 680" font-family="Arial, sans-serif" font-size="10">\n`
  +`<text x="60" y="660" font-size="11">${item.id} · ${surfaceText(b.surface)} · ${ATTRIBUTION}</text>\n`
  +g.ticks.map(d=>`<text x="50" y="${g.y(d)+3}" text-anchor="end" fill="#4d4d4d">${d}</text>`).join('')+`<text x="50" y="12" text-anchor="end" fill="#4d4d4d">m -mv</text>\n`
  +b.layers.map(l=>{const h=g.y(l.bottom)-g.y(l.top);return `<rect x="60" y="${g.y(l.top)}" width="60" height="${h}" fill="${soilColour(l.soil)}" stroke="#4d4d4d" stroke-width="0.5"/>`+(h>9?`<text x="130" y="${g.y(l.top)+h/2+3}">${esc(soilLabel(l.soil))}</text>`:'')}).join('\n')
  +'\n</svg>\n';
}
