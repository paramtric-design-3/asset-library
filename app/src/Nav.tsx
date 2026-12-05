import type {RefObject} from 'react';
import {Glyph} from './Glyph';
import {libraryLabel,productKinds,type SourceKind} from './sourceFolders';

/** The left navigation: search across everything, Products with its libraries, Templates and Resources. */
export function Nav({current,counts,query,onQuery,onOpen,searchRef}:{
 current:SourceKind|'search'|'';counts:Record<SourceKind,number>;query:string;onQuery:(query:string)=>void;onOpen:(kind:SourceKind)=>void;searchRef:RefObject<HTMLInputElement|null>;
}) {
 const products=productKinds.reduce((n,kind)=>n+counts[kind],0);
 const item=(kind:SourceKind,className='')=><button type="button" className={'nav-item '+className} aria-current={current===kind?'page':undefined} onClick={()=>onOpen(kind)}>{libraryLabel(kind)}</button>;
 return <nav className="app-nav" aria-label="Libraries">
  <label className={'nav-search'+(current==='search'?' active':'')}><Glyph kind="search"/><input ref={searchRef} type="search" placeholder="Search" aria-label="Search everything (Ctrl+K)" value={query} onChange={e=>onQuery(e.target.value)} onFocus={()=>{if(query)onQuery(query)}}/>{query&&<button type="button" className="nav-search-clear" title="Clear search" aria-label="Clear search" onClick={e=>{e.preventDefault();onQuery('')}}><Glyph kind="close"/></button>}</label>
  <div className="nav-group">
   <button type="button" className="nav-item nav-top" aria-current={productKinds.includes(current as SourceKind)?'true':undefined} onClick={()=>onOpen('objects')}><span>Objects</span><span className="nav-count">{products}</span></button>
   <div className="nav-children">{productKinds.map(kind=><span key={kind}>{item(kind,'nav-child')}</span>)}</div>
  </div>
  {item('templates','nav-top')}
  {item('resources','nav-top')}
 </nav>;
}
