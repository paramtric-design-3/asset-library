import {useState,type ReactNode} from 'react';
import {Glyph} from './Glyph';
import {SURFACE_STYLE} from './nlGeo';
import {parseCoordinates,searchPlaces,roadWidth,type Building,type Place,type Point,type Surroundings,type Frame} from './geo';
import {errorLine} from './errorText';

/** The workspace of a built-in tool, laid out like the detail window of an object: a top line with Tools and
 * a close cross, a small label above a large title, the preview on the left with a caption under a fine line,
 * and on the right the settings as rows of a Specificaties table with black buttons below. */
export function ToolPage({reference,title,onClose,preview,caption,children}:{reference:string;title:string;onClose:()=>void;preview:ReactNode;caption?:ReactNode;children:ReactNode}) {
 return <main className="tool-page">
  <div className="sheet-top"><button type="button" className="tool-page-back" onClick={onClose}>Tools</button>
   <button type="button" className="icon-action sheet-close" aria-label="Sluiten" title="Terug naar Tools" onClick={onClose}><Glyph kind="close"/></button></div>
  <div className="sheet-title"><div className="sheet-reference">{reference}</div><h1>{title}</h1></div>
  <div className="tool-page-grid">
   <div className="tool-page-preview">{preview}{caption&&<p className="tool-page-caption">{caption}</p>}</div>
   <div className="tool-page-side">{children}</div>
  </div>
 </main>;
}

/** A section of the right column with a heading and rows, like Specificaties in the detail window. */
export function Specs({title,children}:{title:string;children:ReactNode}) {
 return <section className="tool-specs" aria-label={title}><h3>{title}</h3><div className="tool-spec-rows">{children}</div></section>;
}

/** One row: the name on the left, the value or control on the right. */
export function Spec({label,children,wide}:{label:ReactNode;children:ReactNode;wide?:boolean}) {
 return <div className={'tool-spec'+(wide?' is-wide':'')}><span className="tool-spec-label">{label}</span><span className="tool-spec-value">{children}</span></div>;
}

export function CheckSpec({label,checked,onChange,title}:{label:string;checked:boolean;onChange:(checked:boolean)=>void;title?:string}) {
 return <label className="tool-spec is-check" title={title}><span className="tool-spec-label">{label}</span><span className="tool-spec-value"><input type="checkbox" checked={checked} onChange={e=>onChange(e.target.checked)}/></span></label>;
}

/** Black buttons under the settings, as in the detail window. */
export function Actions({children}:{children:ReactNode}) {return <div className="tool-actions">{children}</div>}

/** "Opslaan als" with the formats in a small menu under it. */
export function SaveMenu({items,disabled}:{items:{label:string;onClick:()=>void}[];disabled?:boolean}) {
 const [open,setOpen]=useState(false);
 return <div className="tool-save" onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget))setOpen(false)}} onKeyDown={e=>{if(e.key==='Escape')setOpen(false)}}>
  <button type="button" className="btn-secondary" disabled={disabled} aria-expanded={open} onClick={()=>setOpen(!open)}>Opslaan als</button>
  {open&&!disabled&&<div className="tool-save-menu" role="menu">{items.map(item=><button key={item.label} type="button" role="menuitem" onClick={()=>{setOpen(false);item.onClick()}}>{item.label}</button>)}</div>}
 </div>;
}

export const Hint=({children}:{children:ReactNode})=><p className="tool-hint">{children}</p>;

/** An address, street or place in the Netherlands (PDOK), or coordinates such as "52.373, 4.893". */
export function LocationSpec({place,onPlace}:{place:Place;onPlace:(place:Place)=>void}) {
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
 return <>
  <Spec label="Locatie"><span className="tool-place"><strong>{place.name}</strong><small>{place.lat.toFixed(5)}, {place.lon.toFixed(5)}</small></span></Spec>
  <Spec label="Zoeken" wide>
   <span className="tool-search">
    <input type="search" aria-label="Adres, postcode of coördinaten" value={text} placeholder="Adres, postcode of 52.373, 4.893" onChange={e=>setText(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();void search()}}}/>
    <button type="button" disabled={busy||!text.trim()} onClick={()=>void search()}>{busy?'…':'Zoek'}</button>
   </span>
   {results.length>0&&<ul className="tool-results">{results.map(result=><li key={result.name+result.lat}><button type="button" onClick={()=>{onPlace(result);setResults([]);setText('')}}>{result.name}</button></li>)}</ul>}
   {note&&<small className="tool-note">{note}</small>}
  </Spec>
 </>;
}

export function NumberSpec({label,value,min,max,step=1,onChange,unit}:{label:string;value:number;min:number;max:number;step?:number;onChange:(value:number)=>void;unit?:string}) {
 return <Spec label={label}><span className="tool-number">
  <input type="number" aria-label={label} min={min} max={max} step={step} value={value} onChange={e=>{const v=+e.target.value;if(!isNaN(v))onChange(Math.min(max,Math.max(min,v)))}}/>{unit&&<small>{unit}</small>}
 </span></Spec>;
}

export function FrameSpec({frame,onFrame}:{frame:Frame;onFrame:(frame:Frame)=>void}) {
 return <Spec label="Coördinaten">
  <select aria-label="Coördinaten in de export" value={frame} onChange={e=>onFrame(e.target.value as Frame)}>
   <option value="lokaal">Lokaal, midden 0,0</option>
   <option value="rd">Rijksdriehoek</option>
  </select>
 </Spec>;
}

/** SVG path for a list of points in metres; north is up, so y flips. */
export const planPath=(points:Point[],closed:boolean)=>points.map((p,i)=>(i?'L':'M')+p[0].toFixed(2)+' '+(-p[1]).toFixed(2)).join('')+(closed?'Z':'');

/** Top view around the centre: water, roads, buildings, the search circle, a scale bar and north.
 * Children are drawn in the same metre coordinates (y already flipped by planPath). */
export function PlanView({radius,surroundings,children,label,buildingFill='var(--ink-15)',fillOf}:{radius:number;surroundings:Surroundings|null;children?:ReactNode;label:string;buildingFill?:string;fillOf?:(b:Building)=>string|undefined}) {
 const r=radius*1.08,bar=niceBar(radius/2.5);
 return <svg className="geo-plan" viewBox={`${-r} ${-r} ${2*r} ${2*r}`} role="img" aria-label={label}>
  <rect x={-r} y={-r} width={2*r} height={2*r} fill="var(--white)"/>
  {surroundings&&<>
   {surroundings.surfaces&&<g stroke="#bdbdbd" strokeWidth={radius/1500} fillRule="evenodd">{surroundings.surfaces.map((s,i)=><path key={i} fill={SURFACE_STYLE[s.kind].fill} d={s.rings.map(r=>planPath(r,true)).join('')}><title>{s.functie}</title></path>)}</g>}
   <g fill="#dde6d3" stroke="none">{(surroundings.green||[]).map((g,i)=><path key={i} d={planPath(g,true)}/>)}</g>
   <g fill="#c9d8e2" stroke="none">{surroundings.water.map((w,i)=><path key={i} d={planPath(w,true)}/>)}</g>
   <g fill="none" stroke="#e4e4e4" strokeLinecap="round" strokeLinejoin="round">{surroundings.roads.map(road=><path key={road.id} d={planPath(road.points,false)} strokeWidth={surroundings.surfaces?.length?radius/800:roadWidth(road.kind)} stroke={surroundings.surfaces?.length?'#b0b0b0':undefined}/>)}</g>
   <g fill={buildingFill} stroke="var(--ink-70)" strokeWidth={radius/600} strokeLinejoin="round">{surroundings.buildings.map((b,i)=><path key={b.id+'-'+i} d={planPath(b.points,true)} fill={fillOf?.(b)}><title>{buildingTitle(b)}</title></path>)}</g>
   <g fill="#8fa77e" stroke="none">{(surroundings.trees||[]).map((t,i)=><circle key={i} cx={t[0]} cy={-t[1]} r={Math.max(1.5,radius/120)}/>)}</g>
   {surroundings.parcels&&<g fill="none" stroke="#6f6f6f" strokeWidth={radius/900} strokeDasharray={`${radius/150} ${radius/250}`}>{surroundings.parcels.map((p,i)=><path key={p.id+'-'+i} d={planPath(p.points,true)}><title>{p.label+(p.area?' · '+p.area.toLocaleString('nl-NL')+' m²':'')}</title></path>)}</g>}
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

/** Hover text of a building in the plan: name, height and where it comes from, building year and use. */
function buildingTitle(b:Building) {
 const source={tag:'',lagen:' (uit bouwlagen)',standaard:' (aangenomen)','3dbag':' (3D BAG)'}[b.heightSource];
 return [b.name,b.height.toLocaleString('nl-NL',{maximumFractionDigits:1})+' m'+source,b.year?'bouwjaar '+b.year:'',b.use||''].filter(Boolean).join(' · ');
}

function niceBar(target:number){const p=10**Math.floor(Math.log10(target)),f=target/p;return (f>=5?5:f>=2?2:1)*p}
