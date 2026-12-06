import {useEffect,useRef,useState,type ReactNode} from 'react';
import {libraries,type SourceKind} from './sourceFolders';
import {Glyph} from './Glyph';
import {ViewMenu} from './ViewMenu';

export type ActiveFilter={label:string;clear:()=>void};

export function LibraryToolbar({title,library,onRefresh,refreshDisabled,onAdd,addLabel,addDisabled,filtersOpen,onFilters,filters=[],children}:{
 title:string;count?:number;library:SourceKind;onRefresh?:()=>void|Promise<unknown>;refreshDisabled?:boolean;
 onAdd?:()=>void;addLabel:string;addDisabled?:boolean;filtersOpen:boolean;onFilters?:()=>void;filters?:ActiveFilter[];children?:ReactNode;
}) {
 const noun=libraries.find(item=>item.kind===library)?.noun||library;
 // Refresh shows a turning icon while it runs and a short confirmation afterwards.
 const [phase,setPhase]=useState<'idle'|'busy'|'done'>('idle');
 const timer=useRef(0);
 useEffect(()=>()=>window.clearTimeout(timer.current),[]);
 async function refresh(){
  if(!onRefresh||phase==='busy')return;
  window.clearTimeout(timer.current);setPhase('busy');
  await Promise.all([Promise.resolve(onRefresh()).catch(()=>undefined),new Promise(resolve=>window.setTimeout(resolve,700))]);
  setPhase('done');timer.current=window.setTimeout(()=>setPhase('idle'),2200);
 }
 return <div className="catalogue-toolbar library-toolbar">
  <div className="catalogue-heading">
   <h1>{title}</h1>
  </div>
  <div className="toolbar-actions">
   {phase==='done'&&<span className="refresh-note" role="status">Bijgewerkt</span>}
   {onRefresh&&<button className={'icon-action'+(phase==='busy'?' refreshing':'')} title="Bibliotheek vernieuwen" aria-label="Bibliotheek vernieuwen" aria-busy={phase==='busy'} disabled={refreshDisabled||phase==='busy'} onClick={()=>void refresh()}><Glyph kind="refresh"/></button>}
   {children}
   {onAdd&&<button className="icon-action" title={addLabel} aria-label={addLabel} disabled={addDisabled} onClick={onAdd}><Glyph kind="plus"/></button>}
   <ViewMenu/>
   {onFilters&&<button className="icon-action" title={'Filter '+noun} aria-label={'Filter '+noun} aria-expanded={filtersOpen} onClick={onFilters}><Glyph kind="sliders"/></button>}
  </div>
  {filters.length>0&&<div className="active-filters" aria-label="Actieve filters">
   {filters.map(filter=><button type="button" key={filter.label} className="filter-chip" title={'Filter verwijderen: '+filter.label} onClick={filter.clear}>{filter.label}<Glyph kind="close"/></button>)}
   {filters.length>1&&<button type="button" className="filter-clear" onClick={()=>filters.forEach(filter=>filter.clear())}>Alles wissen</button>}
  </div>}
 </div>;
}
