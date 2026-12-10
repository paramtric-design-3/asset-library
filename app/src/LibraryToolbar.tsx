import {useEffect,useRef,useState,type ReactNode} from 'react';
import {libraries,productKinds,type SourceKind} from './sourceFolders';
import {Glyph} from './Glyph';
import {ViewMenu} from './ViewMenu';

export type ActiveFilter={label:string;clear:()=>void};
/** Text tabs under the page title (Atelier Tabs): "Alle" plus one tab per category or folder. */
export type PageTabs={options:string[];value:string;onChange:(value:string)=>void;label:string};

/** One noun for a count: "1 object", "8 objecten". */
const countLabel=(count:number,library:SourceKind)=>{
 const one:Record<SourceKind,string>={objects:'object',objects2d:'object',materials:'materiaal',templates:'template',resources:'bron',tools:'tool'};
 const many:Record<SourceKind,string>={objects:'objecten',objects2d:'objecten',materials:'materialen',templates:'templates',resources:'bronnen',tools:'tools'};
 return count+' '+(count===1?one[library]:many[library]);
};

export function LibraryToolbar({title,count,tabs,library,onRefresh,refreshDisabled,onAdd,addLabel,addDisabled,filtersOpen,onFilters,filters=[],children}:{
 title:string;count?:number;tabs?:PageTabs;library:SourceKind;onRefresh?:()=>void|Promise<unknown>;refreshDisabled?:boolean;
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
 const eyebrow=productKinds.includes(library)?'Objecten':'Bibliotheek';
 return <div className="page-head">
 <div className="catalogue-toolbar library-toolbar page-header">
  <div className="catalogue-heading">
   <span className="page-eyebrow">{eyebrow}</span>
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
 </div>
 {(tabs&&tabs.options.length>0||count!==undefined)&&<div className="page-tabs">
  {tabs&&tabs.options.length>0?<div className="at-tabs" role="tablist" aria-label={tabs.label}>
   {['',...tabs.options].map(option=><button type="button" role="tab" key={option||'alle'} className="at-tab" aria-selected={tabs.value===option} onClick={()=>tabs.onChange(option)}>{option||'Alle'}</button>)}
  </div>:<span className="page-tabs-rule"/>}
  {count!==undefined&&<span className="page-meta" role="status" aria-live="polite">{countLabel(count,library)}</span>}
 </div>}
 </div>;
}
