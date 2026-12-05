import type {ReactNode} from 'react';
import {libraries,type SourceKind} from './sourceFolders';
import {Glyph} from './Glyph';

export function LibraryToolbar({title,count,library,onRefresh,refreshDisabled,onAdd,addLabel,addDisabled,filtersOpen,onFilters,children}:{
 title:string;count:number;library:SourceKind;onRefresh?:()=>void;refreshDisabled?:boolean;
 onAdd?:()=>void;addLabel:string;addDisabled?:boolean;filtersOpen:boolean;onFilters?:()=>void;children?:ReactNode;
}) {
 const noun=libraries.find(item=>item.kind===library)?.noun||library;
 return <div className="catalogue-toolbar library-toolbar">
  <div className="catalogue-heading">
   <h1>{title}</h1>
  </div>
  <div className="toolbar-actions">
   <span>{count} {noun}</span>
   {onRefresh&&<button className="icon-action" title="Refresh library" aria-label="Refresh library" disabled={refreshDisabled} onClick={onRefresh}><Glyph kind="refresh"/></button>}
   {children}
   {onAdd&&<button className="icon-action" title={addLabel} aria-label={addLabel} disabled={addDisabled} onClick={onAdd}><Glyph kind="plus"/></button>}
   {onFilters&&<button className="icon-action" title={'Filter '+noun} aria-label={'Filter '+noun} aria-expanded={filtersOpen} onClick={onFilters}><Glyph kind="sliders"/></button>}
  </div>
 </div>;
}
