import {useEffect,useState,type RefObject} from 'react';
import {Glyph} from './Glyph';
import {joinPath,pathKey,type TreeFolder} from './sourceFolders';

/** Which folders of the menu are open, remembered for the next start. */
function useOpenFolders() {
 const [open,setOpen]=useState<Set<string>>(()=>{try{const saved=JSON.parse(localStorage.getItem('archive.navOpen')||'[]');return new Set(Array.isArray(saved)?saved.filter((key):key is string=>typeof key==='string'):[])}catch{return new Set()}});
 useEffect(()=>{try{localStorage.setItem('archive.navOpen',JSON.stringify([...open]))}catch{/* only for this session then */}},[open]);
 return [open,setOpen] as const;
}

/** The left navigation: search across everything, Tools apart under a line, then the folders of the library folder as a tree, as on disk. */
export function Nav({current,library,tree,counts,query,onQuery,onOpenTools,onOpenFolder,searchRef}:{
 current:string;library:string;tree:TreeFolder[];counts:Map<string,number>;query:string;onQuery:(query:string)=>void;onOpenTools:()=>void;onOpenFolder:(path:string)=>void;searchRef:RefObject<HTMLInputElement|null>;
}) {
 const [open,setOpen]=useOpenFolders();
 const currentKey=current&&current!=='tools'&&current!=='search'?pathKey(current):'';
 // The folders above the page that is shown open, so the page is always visible in the menu.
 useEffect(()=>{
  if(!currentKey||!library)return;
  const root=pathKey(library);
  if(!currentKey.startsWith(root+'/'))return;
  const parts=currentKey.slice(root.length+1).split('/');
  const above=parts.slice(0,-1).map((_,index)=>root+'/'+parts.slice(0,index+1).join('/'));
  if(above.every(key=>open.has(key)))return;
  setOpen(previous=>new Set([...previous,...above]));
 },[currentKey,library]);
 const toggle=(key:string,value:boolean)=>setOpen(previous=>{const next=new Set(previous);if(value)next.add(key);else next.delete(key);return next});

 const branch=(folders:TreeFolder[],parent:string,depth:number)=>folders.map(folder=>{
  const path=joinPath(parent,folder.name),key=pathKey(path),expanded=open.has(key),children=folder.children.length>0;
  const count=counts.get(key)||0;
  // A click opens the folder and folds it open; a click on the folder that is already shown folds it shut again.
  const click=()=>{if(currentKey===key&&children){toggle(key,!expanded);return}if(children)toggle(key,true);onOpenFolder(path)};
  const isCurrent=currentKey===key?'page':currentKey.startsWith(key+'/')?'true':undefined;
  return <div key={key} className="nav-group">
   <button type="button" className={'nav-item '+(depth?'nav-child':'nav-top')+(children?' nav-fold':'')} aria-expanded={children?expanded:undefined} aria-current={isCurrent} title={folder.name} onClick={click}><span className="nav-name">{folder.name}</span>{count>0&&<span className="nav-count">{count}</span>}{children&&<span className="library-chevron" aria-hidden="true"/>}</button>
   {children&&<div className="nav-children" hidden={!expanded}>{branch(folder.children,path,depth+1)}</div>}
  </div>;
 });
 // The library's own Tools folder needs no place in the tree: its tools show on Tools at the top.
 const top=tree.filter(folder=>folder.name.toLowerCase()!=='tools');
 return <nav className="app-nav" aria-label="Bibliotheek">
  <label className={'nav-search'+(current==='search'?' active':'')}><Glyph kind="search"/><input ref={searchRef} type="search" placeholder="Zoeken" aria-label="Alles doorzoeken (Ctrl+K)" value={query} onChange={e=>onQuery(e.target.value)} onFocus={()=>{if(query)onQuery(query)}}/>{query&&<button type="button" className="nav-search-clear" title="Zoekopdracht wissen" aria-label="Zoekopdracht wissen" onClick={e=>{e.preventDefault();onQuery('')}}><Glyph kind="close"/></button>}</label>
  <button type="button" className="nav-item nav-top" aria-current={current==='tools'?'page':undefined} onClick={onOpenTools}>Tools</button>
  <hr className="nav-divider"/>
  {library&&branch(top,library,0)}
 </nav>;
}
