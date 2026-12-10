import {useEffect,useRef,useState,type KeyboardEvent,type PointerEvent,type RefObject} from 'react';
import {Glyph} from './Glyph';
import {joinPath,pathKey,type TreeFolder} from './sourceFolders';

/** Which folders of the menu are open, remembered for the next start. */
function useOpenFolders() {
 const [open,setOpen]=useState<Set<string>>(()=>{try{const saved=JSON.parse(localStorage.getItem('archive.navOpen')||'[]');return new Set(Array.isArray(saved)?saved.filter((key):key is string=>typeof key==='string'):[])}catch{return new Set()}});
 useEffect(()=>{try{localStorage.setItem('archive.navOpen',JSON.stringify([...open]))}catch{/* only for this session then */}},[open]);
 return [open,setOpen] as const;
}

/** The order of the folders in the menu, per parent folder: names as the person dragged them. Only the app keeps it; the folders on disk keep their names. */
type Order=Record<string,string[]>;
function readOrder():Order{try{const saved=JSON.parse(localStorage.getItem('archive.navOrder')||'{}');return saved&&typeof saved==='object'?saved:{}}catch{return {}}}
/** Folders in the dragged order; folders without a place (new ones) follow in name order. */
export function orderedFolders(folders:TreeFolder[],parent:string,order:Order=readOrder()){
 const names=(order[pathKey(parent)]||[]).map(name=>name.toLowerCase());
 const place=(folder:TreeFolder)=>{const index=names.indexOf(folder.name.toLowerCase());return index<0?names.length:index};
 return [...folders].sort((a,b)=>place(a)-place(b)||a.name.localeCompare(b.name,'nl',{numeric:true}));
}
function useOrder(){
 const [order,setOrder]=useState<Order>(readOrder);
 useEffect(()=>{try{localStorage.setItem('archive.navOrder',JSON.stringify(order))}catch{/* only for this session then */}},[order]);
 return [order,setOrder] as const;
}
/** Folders hidden from the menu, by path key. Only the menu leaves them out: the folders, their files and the folder pages above them stay as they are. */
function useHidden(){
 const [hidden,setHidden]=useState<Set<string>>(()=>{try{const saved=JSON.parse(localStorage.getItem('archive.navHidden')||'[]');return new Set(Array.isArray(saved)?saved.filter((key):key is string=>typeof key==='string'):[])}catch{return new Set()}});
 useEffect(()=>{try{localStorage.setItem('archive.navHidden',JSON.stringify([...hidden]))}catch{/* only for this session then */}},[hidden]);
 return [hidden,setHidden] as const;
}
/** Hidden folders also stay out of the narrow-window menu. */
export function hiddenFolders(){try{return new Set<string>(JSON.parse(localStorage.getItem('archive.navHidden')||'[]'))}catch{return new Set<string>()}}
type Drag={parent:string;name:string;x:number;y:number;moving:boolean;target?:{name:string;after:boolean}};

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
 const [order,setOrder]=useOrder();
 const [drag,setDrag]=useState<Drag|null>(null);
 const [hidden,setHidden]=useHidden(),[showHidden,setShowHidden]=useState(false);
 // The menu of a right click on a folder, at the pointer, in place of the browser's own menu.
 const [context,setContext]=useState<{key:string;name:string;x:number;y:number}|null>(null);
 const contextMenu=useRef<HTMLDivElement>(null);
 useEffect(()=>{
  if(!context)return;
  contextMenu.current?.querySelector('button')?.focus();
  const close=(e:Event)=>{if(e instanceof MouseEvent&&contextMenu.current?.contains(e.target as Node))return;setContext(null)};
  const key=(e:globalThis.KeyboardEvent)=>{if(e.key==='Escape')setContext(null)};
  window.addEventListener('mousedown',close);window.addEventListener('scroll',close,true);window.addEventListener('blur',close);window.addEventListener('keydown',key);
  return()=>{window.removeEventListener('mousedown',close);window.removeEventListener('scroll',close,true);window.removeEventListener('blur',close);window.removeEventListener('keydown',key)};
 },[context]);
 const setFolderHidden=(key:string,value:boolean)=>{setHidden(previous=>{const next=new Set(previous);if(value)next.add(key);else next.delete(key);if(!next.size)setShowHidden(false);return next});setContext(null)};
 const dragged=useRef(false);
 /** Puts `name` before or after `target` among the folders of `parent`, and remembers that order. */
 const move=(parent:string,siblings:TreeFolder[],name:string,target:string,after:boolean)=>{
  if(name===target)return;
  const names=orderedFolders(siblings,parent,order).map(folder=>folder.name).filter(other=>other!==name);
  names.splice(names.indexOf(target)+(after?1:0),0,name);
  setOrder(current=>({...current,[pathKey(parent)]:names}));
 };
 // Dragging works with the pointer instead of HTML drag and drop, which the desktop window keeps for files from Explorer.
 const pointerDown=(parent:string,name:string)=>(e:PointerEvent<HTMLButtonElement>)=>{if(e.button!==0)return;dragged.current=false;setDrag({parent,name,x:e.clientX,y:e.clientY,moving:false})};
 const pointerMove=(siblings:TreeFolder[])=>(e:PointerEvent<HTMLButtonElement>)=>{
  if(!drag)return;
  if(!drag.moving&&Math.hypot(e.clientX-drag.x,e.clientY-drag.y)<5)return;
  if(!drag.moving)e.currentTarget.setPointerCapture(e.pointerId);
  const over=document.elementFromPoint(e.clientX,e.clientY)?.closest<HTMLElement>('[data-nav-parent]');
  const target=over&&over.dataset.navParent===pathKey(drag.parent)&&siblings.some(folder=>folder.name===over.dataset.navName)?over:null;
  const box=target?.getBoundingClientRect();
  setDrag({...drag,moving:true,target:target&&box?{name:target.dataset.navName!,after:e.clientY>box.top+box.height/2}:undefined});
 };
 const pointerUp=(siblings:TreeFolder[])=>()=>{
  if(drag?.moving){dragged.current=true;if(drag.target)move(drag.parent,siblings,drag.name,drag.target.name,drag.target.after)}
  setDrag(null);
 };
 // Alt+arrow up or down moves a folder one place, for the keyboard.
 const keyMove=(parent:string,siblings:TreeFolder[],name:string)=>(e:KeyboardEvent<HTMLButtonElement>)=>{
  if(!e.altKey||(e.key!=='ArrowUp'&&e.key!=='ArrowDown'))return;
  e.preventDefault();
  const names=orderedFolders(siblings,parent,order).map(folder=>folder.name),index=names.indexOf(name),next=names[index+(e.key==='ArrowUp'?-1:1)];
  if(next)move(parent,siblings,name,next,e.key==='ArrowDown');
 };
 const toggle=(key:string,value:boolean)=>setOpen(previous=>{const next=new Set(previous);if(value)next.add(key);else next.delete(key);return next});

 const branch=(folders:TreeFolder[],parent:string,depth:number)=>orderedFolders(folders,parent,order).filter(folder=>showHidden||!hidden.has(pathKey(joinPath(parent,folder.name)))).map(folder=>{
  const path=joinPath(parent,folder.name),key=pathKey(path),expanded=open.has(key),children=folder.children.length>0;
  const count=counts.get(key)||0;
  // A click opens the folder and folds it open; a click on the folder that is already shown folds it shut again.
  const click=()=>{if(dragged.current){dragged.current=false;return}if(currentKey===key&&children){toggle(key,!expanded);return}if(children)toggle(key,true);onOpenFolder(path)};
  const isCurrent=currentKey===key?'page':currentKey.startsWith(key+'/')?'true':undefined;
  const moving=drag?.moving&&drag.name===folder.name&&pathKey(drag.parent)===pathKey(parent);
  const drop=drag?.moving&&drag.target?.name===folder.name&&pathKey(drag.parent)===pathKey(parent)&&!moving?(drag.target.after?' nav-drop-after':' nav-drop-before'):'';
  return <div key={key} className="nav-group">
   <button type="button" data-nav-parent={pathKey(parent)} data-nav-name={folder.name} onPointerDown={pointerDown(parent,folder.name)} onPointerMove={pointerMove(folders)} onPointerUp={pointerUp(folders)} onPointerCancel={()=>setDrag(null)} onKeyDown={keyMove(parent,folders,folder.name)} onContextMenu={e=>{e.preventDefault();setContext({key,name:folder.name,x:e.clientX,y:e.clientY})}} className={'nav-item '+(depth?'nav-child':'nav-top')+(children?' nav-fold':'')+(moving?' nav-dragging':'')+(hidden.has(key)?' nav-hidden':'')+drop} aria-expanded={children?expanded:undefined} aria-current={isCurrent} title={folder.name+' (slepen om de volgorde te veranderen)'} onClick={click}><span className="nav-name">{folder.name}</span>{count>0&&<span className="nav-count">{count}</span>}{children&&<span className="library-chevron" aria-hidden="true"/>}</button>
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
  {hidden.size>0&&<button type="button" className="nav-show-hidden" aria-pressed={showHidden} onClick={()=>setShowHidden(!showHidden)}>{showHidden?'Verborgen mappen verbergen':hidden.size===1?'1 verborgen map tonen':hidden.size+' verborgen mappen tonen'}</button>}
  {context&&<div ref={contextMenu} className="settings-dropdown link-options nav-context" role="menu" aria-label={'Opties voor '+context.name} style={{left:Math.min(context.x,window.innerWidth-240),top:Math.min(context.y,window.innerHeight-60)}}>
   {hidden.has(context.key)?<button type="button" role="menuitem" onClick={()=>setFolderHidden(context.key,false)}>Map weer tonen</button>:<button type="button" role="menuitem" onClick={()=>setFolderHidden(context.key,true)}>Map verbergen</button>}
  </div>}
 </nav>;
}
