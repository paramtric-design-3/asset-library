import type {ReactNode} from 'react';
import {libraries,type SourceKind} from './sourceFolders';
import {Glyph} from './Glyph';

export function LibraryToolbar({title,count,library,onLibraryChange,onRefresh,refreshDisabled,onAdd,addLabel,addDisabled,filtersOpen,onFilters,children}:{
 title:string;count:number;library:SourceKind;onLibraryChange:(library:SourceKind)=>void;onRefresh?:()=>void;refreshDisabled?:boolean;
 onAdd?:()=>void;addLabel:string;addDisabled?:boolean;filtersOpen:boolean;onFilters:()=>void;children?:ReactNode;
}) {
 const noun=libraries.find(item=>item.kind===library)?.noun||library;
 return <div className="catalogue-toolbar library-toolbar">
  <div className="catalogue-heading">
   <h1>{title}</h1>
   <details className="library-switch" onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget))e.currentTarget.open=false}} onKeyDown={e=>{
    if(e.key==="Escape"&&e.currentTarget.open){
     e.preventDefault();e.currentTarget.open=false;e.currentTarget.querySelector("summary")?.focus();
    }
   }}>
    <summary aria-label="Switch library" title="Switch library"><span className="library-chevron" aria-hidden="true"/></summary>
    <div className="library-options">
     {libraries.map(({kind,label})=><button type="button" key={kind} aria-current={kind===library?"page":undefined} onClick={e=>{
      const menu=e.currentTarget.closest("details");if(menu){menu.open=false;if(kind===library)menu.querySelector("summary")?.focus()}
      onLibraryChange(kind);
     }}>{label}</button>)}
    </div>
   </details>
  </div>
  <div className="toolbar-actions">
   <span>{count} {noun}</span>
   {onRefresh&&<button className="icon-action" title="Refresh library" aria-label="Refresh library" disabled={refreshDisabled} onClick={onRefresh}><Glyph kind="refresh"/></button>}
   {children}
   {onAdd&&<button className="icon-action" title={addLabel} aria-label={addLabel} disabled={addDisabled} onClick={onAdd}><Glyph kind="plus"/></button>}
   <button className="icon-action" title={'Filter '+noun} aria-label={'Filter '+noun} aria-expanded={filtersOpen} onClick={onFilters}><Glyph kind="sliders"/></button>
  </div>
 </div>;
}
