import {useState,type RefObject} from 'react';
import {Glyph} from './Glyph';
import {libraryLabel,productKinds,type SourceKind} from './sourceFolders';

/** The left navigation: search across everything, Products with its libraries, Templates, Resources and Tools. */
export function Nav({current,counts,query,onQuery,onOpen,searchRef}:{
 current:SourceKind|'search'|'';counts:Record<SourceKind,number>;query:string;onQuery:(query:string)=>void;onOpen:(kind:SourceKind)=>void;searchRef:RefObject<HTMLInputElement|null>;
}) {
 const products=productKinds.reduce((n,kind)=>n+counts[kind],0);
 // Objects folds open and shut; it starts open while one of its libraries is shown.
 const [open,setOpen]=useState(()=>productKinds.includes(current as SourceKind)||localStorage.getItem('archive.navObjects')==='open');
 const toggle=()=>setOpen(was=>{try{localStorage.setItem('archive.navObjects',was?'closed':'open')}catch{/* only for this session then */}return !was});
 const item=(kind:SourceKind,className='')=><button type="button" className={'nav-item '+className} aria-current={current===kind?'page':undefined} onClick={()=>onOpen(kind)}>{libraryLabel(kind)}</button>;
 return <nav className="app-nav" aria-label="Bibliotheken">
  <label className={'nav-search'+(current==='search'?' active':'')}><Glyph kind="search"/><input ref={searchRef} type="search" placeholder="Zoeken" aria-label="Alles doorzoeken (Ctrl+K)" value={query} onChange={e=>onQuery(e.target.value)} onFocus={()=>{if(query)onQuery(query)}}/>{query&&<button type="button" className="nav-search-clear" title="Zoekopdracht wissen" aria-label="Zoekopdracht wissen" onClick={e=>{e.preventDefault();onQuery('')}}><Glyph kind="close"/></button>}</label>
  <div className="nav-group">
   <button type="button" className="nav-item nav-top nav-fold" aria-expanded={open} aria-controls="nav-objects" aria-current={productKinds.includes(current as SourceKind)?'true':undefined} onClick={toggle}><span>Objecten</span><span className="nav-count">{products}</span><span className="library-chevron" aria-hidden="true"/></button>
   <div className="nav-children" id="nav-objects" hidden={!open}>{productKinds.map(kind=><span key={kind}>{item(kind,'nav-child')}</span>)}</div>
  </div>
  {item('templates','nav-top')}
  {item('resources','nav-top')}
  {item('tools','nav-top')}
 </nav>;
}
