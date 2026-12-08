import {useState,type ReactNode} from 'react';
import {parseCoordinates,searchPlaces,roadWidth,type Place,type Point,type Surroundings,type Frame} from './geo';
import {errorLine} from './errorText';

/** Head of a built-in tool's workspace: back to Tools and the tool's name. */
export function ToolHead({title,onClose}:{title:string;onClose:()=>void}) {
 return <div className="line-tool-head">
  <button type="button" className="line-tool-back" onClick={onClose}><span aria-hidden="true">‹</span> Tools</button>
  <h1>{title}</h1>
 </div>;
}

/** An address, street or place in the Netherlands (PDOK), or coordinates such as "52.373, 4.893". */
export function LocationField({place,onPlace}:{place:Place;onPlace:(place:Place)=>void}) {
 const [text,setText]=useState(''),[results,setResults]=useState<Place[]>([]),[note,setNote]=useState(''),[busy,setBusy]=useState(false);
 const search=async()=>{
  const query=text.trim();if(!query)return;
  const coordinates=parseCoordinates(query);
  if(coordinates){onPlace(coordinates);setResults([]);setNote('');setText('');return}
  setBusy(true);setNote('');
  try{
   const found=await searchPlaces(query);
   if(found.length===1){onPlace(found[0]);setResults([]);setText('')}
   else{setResults(found);if(!found.length)setNote('Niets gevonden. Probeer straat en plaats, een postcode of coördinaten.')}
  }catch(error){setNote(errorLine(error,'Zoeken is niet gelukt.'))}
  finally{setBusy(false)}
 };
 return <div className="geo-location">
  <label className="line-tool-field"><span>Locatie</span>
   <span className="geo-search">
    <input type="search" value={text} placeholder="Adres, postcode of 52.373, 4.893" onChange={e=>setText(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();void search()}}}/>
    <button type="button" disabled={busy||!text.trim()} onClick={()=>void search()}>{busy?'…':'Zoek'}</button>
   </span>
  </label>
  {results.length>0&&<ul className="geo-results">{results.map(result=><li key={result.name+result.lat}><button type="button" onClick={()=>{onPlace(result);setResults([]);setText('')}}>{result.name}</button></li>)}</ul>}
  {note&&<p className="line-tool-hint">{note}</p>}
  <p className="geo-place"><strong>{place.name}</strong><small>{place.lat.toFixed(5)}, {place.lon.toFixed(5)}</small></p>
 </div>;
}

export function NumberField({label,value,min,max,step=1,onChange,unit}:{label:string;value:number;min:number;max:number;step?:number;onChange:(value:number)=>void;unit?:string}) {
 return <label className="line-tool-field"><span>{label}{unit&&<b>{unit}</b>}</span>
  <input type="number" min={min} max={max} step={step} value={value} onChange={e=>{const v=+e.target.value;if(!isNaN(v))onChange(Math.min(max,Math.max(min,v)))}}/>
 </label>;
}

export function FrameField({frame,onFrame}:{frame:Frame;onFrame:(frame:Frame)=>void}) {
 return <label className="line-tool-field"><span>Coördinaten in de export</span>
  <select value={frame} onChange={e=>onFrame(e.target.value as Frame)}>
   <option value="lokaal">Lokaal, midden is 0,0</option>
   <option value="rd">Rijksdriehoek (RD)</option>
  </select>
 </label>;
}

/** SVG path for a list of points in metres; north is up, so y flips. */
export const planPath=(points:Point[],closed:boolean)=>points.map((p,i)=>(i?'L':'M')+p[0].toFixed(2)+' '+(-p[1]).toFixed(2)).join('')+(closed?'Z':'');

/** Top view around the centre: water, roads, buildings, the search circle, a scale bar and north.
 * Children are drawn in the same metre coordinates (y already flipped by planPath). */
export function PlanView({radius,surroundings,children,label,buildingFill='var(--ink-15)'}:{radius:number;surroundings:Surroundings|null;children?:ReactNode;label:string;buildingFill?:string}) {
 const r=radius*1.08,bar=niceBar(radius/2.5);
 return <svg className="geo-plan" viewBox={`${-r} ${-r} ${2*r} ${2*r}`} role="img" aria-label={label}>
  <rect x={-r} y={-r} width={2*r} height={2*r} fill="var(--white)"/>
  {surroundings&&<>
   <g fill="#c9d8e2" stroke="none">{surroundings.water.map((w,i)=><path key={i} d={planPath(w,true)}/>)}</g>
   <g fill="none" stroke="#e4e4e4" strokeLinecap="round" strokeLinejoin="round">{surroundings.roads.map(road=><path key={road.id} d={planPath(road.points,false)} strokeWidth={roadWidth(road.kind)}/>)}</g>
   <g fill={buildingFill} stroke="var(--ink-70)" strokeWidth={radius/600} strokeLinejoin="round">{surroundings.buildings.map((b,i)=><path key={b.id+'-'+i} d={planPath(b.points,true)}><title>{(b.name?b.name+' · ':'')+b.height.toLocaleString('nl-NL',{maximumFractionDigits:1})+' m'+(b.heightSource==='standaard'?' (aangenomen)':b.heightSource==='lagen'?' (uit bouwlagen)':'')}</title></path>)}</g>
  </>}
  <circle r={radius} fill="none" stroke="var(--ink-70)" strokeWidth={radius/500} strokeDasharray={`${radius/40} ${radius/60}`}/>
  {children}
  <g stroke="var(--accent)" strokeWidth={radius/300}><line x1={-radius/40} x2={radius/40} y1={0} y2={0}/><line y1={-radius/40} y2={radius/40} x1={0} x2={0}/></g>
  <g fontSize={radius/22} fill="var(--ink)" fontFamily="var(--font-mono, monospace)">
   <line x1={-r+radius*0.06} x2={-r+radius*0.06+bar} y1={r-radius*0.07} y2={r-radius*0.07} stroke="var(--ink)" strokeWidth={radius/250}/>
   <text x={-r+radius*0.06} y={r-radius*0.1}>{bar} m</text>
   <path d={`M${r-radius*0.08} ${-r+radius*0.06}l${radius*0.03} ${radius*0.09}l${-radius*0.03} ${-radius*0.025}l${-radius*0.03} ${radius*0.025}z`} fill="var(--ink)"/>
   <text x={r-radius*0.08} y={-r+radius*0.21} textAnchor="middle">N</text>
  </g>
 </svg>;
}

function niceBar(target:number){const p=10**Math.floor(Math.log10(target)),f=target/p;return (f>=5?5:f>=2?2:1)*p}

/** Status line under the settings. */
export function Status({busy,text}:{busy:boolean;text:string}) {
 return text||busy?<p className="line-tool-status" role="status">{busy?'Bezig… ':''}{text}</p>:null;
}
