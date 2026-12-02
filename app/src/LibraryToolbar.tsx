import type {ReactNode} from 'react';
import {Glyph} from './Glyph';

export function LibraryToolbar({title,count,noun,onRefresh,refreshDisabled,onAdd,addLabel,addDisabled,filtersOpen,onFilters,children}:{
 title:string;count:number;noun:string;onRefresh?:()=>void;refreshDisabled?:boolean;
 onAdd?:()=>void;addLabel:string;addDisabled?:boolean;filtersOpen:boolean;onFilters:()=>void;children?:ReactNode;
}) {
 return <div className="catalogue-toolbar">
  <div className="catalogue-heading">
   <h1>{title}</h1>
   {onRefresh&&<button className="heading-refresh" title="Refresh library" aria-label="Refresh library" disabled={refreshDisabled} onClick={onRefresh}><Glyph kind="refresh"/></button>}
  </div>
  <div className="toolbar-actions">
   <span>{count} {noun}</span>
   {children}
   {onAdd&&<button className="icon-action" title={addLabel} aria-label={addLabel} disabled={addDisabled} onClick={onAdd}><Glyph kind="plus"/></button>}
   <button className="icon-action" title={'Filter '+noun} aria-label={'Filter '+noun} aria-expanded={filtersOpen} onClick={onFilters}><Glyph kind="sliders"/></button>
  </div>
 </div>;
}
