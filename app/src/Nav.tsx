import {type RefObject} from 'react';
import {Glyph} from './Glyph';
import logo from './logo.svg';
import {libraryLabel,productKinds,type SourceKind} from './sourceFolders';

export type NavPage='sources'|'removed'|'settings';

/** The side navigation of the app shell (Atelier SideNav): the mark and name, search across everything,
 *  Objecten with its three libraries, Templates, Bronnen and Tools, and the management pages at the foot. */
export function Nav({current,counts,query,onQuery,onOpen,onPage,onHome,searchRef}:{
 current:SourceKind|NavPage|'search'|'';counts:Record<SourceKind,number>;query:string;onQuery:(query:string)=>void;
 onOpen:(kind:SourceKind)=>void;onPage:(page:NavPage)=>void;onHome:()=>void;searchRef:RefObject<HTMLInputElement|null>;
}) {
 const products=productKinds.reduce((n,kind)=>n+counts[kind],0);
 const inProducts=productKinds.includes(current as SourceKind);
 const top=(kind:SourceKind)=><button type="button" className="nav-item" aria-current={current===kind?'page':undefined} onClick={()=>onOpen(kind)}><span>{libraryLabel(kind)}</span></button>;
 const page=(name:NavPage,label:string,glyph:'folder'|'remove'|'gear')=><button type="button" className="nav-item nav-page" aria-current={current===name?'page':undefined} onClick={()=>onPage(name)}><span className="nav-page-label"><Glyph kind={glyph}/>{label}</span></button>;
 return <nav className="app-nav" aria-label="Bibliotheken">
  <button type="button" className="nav-brand" aria-label="Asset Library, naar 3D objecten" onClick={onHome}><img src={logo} alt=""/><span>Asset Library</span></button>
  <label className={'nav-search'+(current==='search'?' active':'')}><Glyph kind="search"/><input ref={searchRef} type="search" placeholder="Zoeken" aria-label="Alles doorzoeken (Ctrl+K)" value={query} onChange={e=>onQuery(e.target.value)} onFocus={()=>{if(query)onQuery(query)}}/>{query?<button type="button" className="nav-search-clear" title="Zoekopdracht wissen" aria-label="Zoekopdracht wissen" onClick={e=>{e.preventDefault();onQuery('')}}><Glyph kind="close"/></button>:<kbd className="nav-search-kbd">Ctrl K</kbd>}</label>
  <div className="nav-groups">
   <div className="nav-group">
    <button type="button" className="nav-item" aria-current={inProducts?'true':undefined} onClick={()=>onOpen('objects')}><span>Objecten</span><span className="nav-count">{products}</span></button>
    <div className="nav-sub">{productKinds.map(kind=><button type="button" key={kind} className="nav-subitem" aria-current={current===kind?'page':undefined} onClick={()=>onOpen(kind)}>{libraryLabel(kind)}</button>)}</div>
   </div>
   {top('templates')}
   {top('resources')}
   {top('tools')}
  </div>
  <div className="nav-foot">
   {page('sources','Mappen','folder')}
   {page('removed','Prullenbak','remove')}
   {page('settings','Instellingen','gear')}
  </div>
 </nav>;
}
