import {useState,type RefObject} from 'react';
import {Glyph} from './Glyph';
import {libraryLabel,productKinds,resourceGroup,resourceGroups,type SourceKind} from './sourceFolders';
import type {FileItem} from './useLibraryIndex';

/** Remembers whether a fold in the menu is open, for the next start. */
function useFold(key:string,start:boolean) {
 const [open,setOpen]=useState(()=>start||localStorage.getItem(key)==='open');
 const set=(next:boolean)=>{setOpen(next);try{localStorage.setItem(key,next?'open':'closed')}catch{/* only for this session then */}};
 return [open,set] as const;
}

/** The left navigation: search across everything, Tools apart under a line, then Objecten with its libraries, Bronnen with its parts and Templates. */
export function Nav({current,counts,resourceGroup:group,resources,onOpenResources,query,onQuery,onOpen,searchRef}:{
 current:SourceKind|'search'|'';counts:Record<SourceKind,number>;resourceGroup:string;resources:FileItem[];onOpenResources:(group:string)=>void;query:string;onQuery:(query:string)=>void;onOpen:(kind:SourceKind)=>void;searchRef:RefObject<HTMLInputElement|null>;
}) {
 const products=productKinds.reduce((n,kind)=>n+counts[kind],0);
 // Objecten and Bronnen fold open and shut; each starts open while one of its parts is shown.
 const [open,setOpen]=useFold('archive.navObjects',productKinds.includes(current as SourceKind));
 const [resourcesOpen,setResourcesOpen]=useFold('archive.navResources',current==='resources'&&!!group);
 const groupCount=(name:string)=>resources.filter(item=>resourceGroup(item.folder)===name).length;
 const item=(kind:SourceKind,className='')=><button type="button" className={'nav-item '+className} aria-current={current===kind?'page':undefined} onClick={()=>onOpen(kind)}>{libraryLabel(kind)}</button>;
 // Bronnen itself shows every source and folds open; clicked again on that page, it folds shut.
 const openResources=()=>{if(current==='resources'&&!group){setResourcesOpen(!resourcesOpen);return}setResourcesOpen(true);onOpenResources('')};
 return <nav className="app-nav" aria-label="Bibliotheken">
  <label className={'nav-search'+(current==='search'?' active':'')}><Glyph kind="search"/><input ref={searchRef} type="search" placeholder="Zoeken" aria-label="Alles doorzoeken (Ctrl+K)" value={query} onChange={e=>onQuery(e.target.value)} onFocus={()=>{if(query)onQuery(query)}}/>{query&&<button type="button" className="nav-search-clear" title="Zoekopdracht wissen" aria-label="Zoekopdracht wissen" onClick={e=>{e.preventDefault();onQuery('')}}><Glyph kind="close"/></button>}</label>
  {item('tools','nav-top')}
  <hr className="nav-divider"/>
  <div className="nav-group">
   <button type="button" className="nav-item nav-top nav-fold" aria-expanded={open} aria-controls="nav-objects" aria-current={productKinds.includes(current as SourceKind)?'true':undefined} onClick={()=>setOpen(!open)}><span>Objecten</span><span className="nav-count">{products}</span><span className="library-chevron" aria-hidden="true"/></button>
   <div className="nav-children" id="nav-objects" hidden={!open}>{productKinds.map(kind=><span key={kind}>{item(kind,'nav-child')}</span>)}</div>
  </div>
  <div className="nav-group">
   <button type="button" className="nav-item nav-top nav-fold" aria-expanded={resourcesOpen} aria-controls="nav-resources" aria-current={current==='resources'?(group?'true':'page'):undefined} onClick={openResources}><span>Bronnen</span><span className="nav-count">{counts.resources}</span><span className="library-chevron" aria-hidden="true"/></button>
   <div className="nav-children" id="nav-resources" hidden={!resourcesOpen}>{resourceGroups.map(name=><span key={name}><button type="button" className="nav-item nav-child" aria-current={current==='resources'&&group===name?'page':undefined} title={groupCount(name)+' bestanden in '+name} onClick={()=>onOpenResources(name)}>{name}</button></span>)}</div>
  </div>
  {item('templates','nav-top')}
 </nav>;
}
