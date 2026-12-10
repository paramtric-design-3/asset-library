import {useEffect,useRef,useState,type ReactNode} from 'react';
import {ErrorNotice} from './Notice';
import {invoke} from '@tauri-apps/api/core';
import {LibraryToolbar} from './LibraryToolbar';
import {useCatalogueBatch} from './useCatalogueBatch';
import {catalogueTitle} from './assets';
import {libraryLabel,resourceGroup,type FileKind} from './sourceFolders';
import {matches,type FileItem} from './useLibraryIndex';
import {TextureImage} from './Textures';
import {dragFile} from './dragOut';
import {FileViewer,fileTypeLabel} from './FileViewer';
import {useLibraryView,viewClass} from './libraryView';
import {fileText,fileThumbnail,isDrawing,pdfThumbnail} from './pdfThumbnail';
import {Glyph} from './Glyph';

/** Files shown as their opening text on a page. */
const textTypes=new Set(['txt','doc','docx']);

const images=new Set(['jpg','jpeg','png','webp','gif','bmp','svg']);

export const fileSize=(bytes:number)=>bytes<1048576?Math.max(1,Math.round(bytes/1024))+' KB':(bytes/1048576).toFixed(1)+' MB';

/** One file row with actions; shared by the Templates and Resources pages and the search. */
export function FileRow({item,onError,onView}:{item:FileItem;onError:(message:string)=>void;onView?:(item:FileItem)=>void}) {
 const run=(command:string)=>invoke(command,{folder:item.root,relative:item.relative}).catch(error=>onError(String(error)));
 return <li className="file-row">
  <span className="file-type">{item.extension||'—'}</span>
  <button type="button" className="file-name" title={(onView?'Bekijken: ':'Openen: ')+item.relative} onClick={()=>onView?onView(item):void run('open_file')}><strong>{catalogueTitle(item.name)}</strong>{item.folder&&<small>{item.folder}</small>}</button>
  <span className="file-size">{fileSize(item.bytes)}</span>
  <button type="button" className="file-reveal" onClick={()=>void run('reveal_file')}>Toon in map</button>
 </li>;
}

/** A preview drawn once the tile scrolls into view: the first page of a PDF, the image in a DWG, or the Windows thumbnail.
 * The file type label shows until then, and stays when the file has no preview. */
function FilePreview({item}:{item:FileItem}) {
 const extension=item.extension.toLowerCase();
 const box=useRef<HTMLDivElement>(null),[url,setUrl]=useState(''),[text,setText]=useState(''),[done,setDone]=useState(false),[wide,setWide]=useState(false);
 useEffect(()=>{
  let active=true;const el=box.current;if(!el)return;
  const watch=new IntersectionObserver(entries=>{
   if(!entries.some(entry=>entry.isIntersecting))return;
   watch.disconnect();
   const finish=()=>{if(active)setDone(true)};
   if(textTypes.has(extension))void fileText(item.root,item.relative).then(found=>{if(active)setText(found)},()=>undefined).finally(finish);
   else void (extension==='pdf'?pdfThumbnail:fileThumbnail)(item.root,item.relative).then(found=>{if(active)setUrl(found)},()=>undefined).finally(finish);
  },{rootMargin:'400px'});
  watch.observe(el);
  return()=>{active=false;watch.disconnect()};
 },[item.root,item.relative]);
 if(text)return <div className="file-preview file-preview-page file-preview-text" ref={box}><div className="file-text-page" aria-hidden="true">{text}</div></div>;
 // A drawing that cannot be read shows a line icon for CAD files instead of only its file type.
 const cad=isDrawing(item.relative);
 return <div className={'file-preview'+(url?' file-preview-page':'')+(url&&cad?' file-preview-drawing':'')+(!url&&cad&&done?' file-preview-cad':'')+(wide?' file-preview-wide':'')+(!done&&!url?' is-loading':'')} aria-busy={!done||undefined} ref={box}>{url?<img src={url} alt="" loading="lazy" onLoad={event=>setWide(event.currentTarget.naturalWidth>event.currentTarget.naturalHeight)} onError={()=>setUrl('')}/>:cad&&done?<><Glyph kind="drawing"/><span>{extension}</span></>:<span>{extension||'—'}</span>}</div>;
}

/** One file as a gallery tile: the image itself for pictures, otherwise a preview, with the file type beside the size.
 * Opens the viewer when the page has one, otherwise the file in its own program. */
export function FileTile({item,onError,onView}:{item:FileItem;onError:(message:string)=>void;onView?:(item:FileItem)=>void}) {
 const extension=item.extension.toLowerCase();
 return <button type="button" className="object file-tile" draggable onDragStart={e=>dragFile(e,item.root,item.relative,catalogueTitle(item.name))} title={(onView?'Bekijken: ':'Openen: ')+item.relative} onClick={()=>onView?onView(item):void invoke('open_file',{folder:item.root,relative:item.relative}).catch(error=>onError(String(error)))}>
  {images.has(extension)?<TextureImage folder={item.root} item={{name:item.name,relative:item.relative,category:'',bytes:item.bytes,folder:item.root}}/>:<FilePreview item={item}/>}
  <span className="label"><strong>{catalogueTitle(item.name)}</strong><small>{item.folder&&item.folder+' · '}<span className="file-kind">{fileTypeLabel(item)}</span> · {fileSize(item.bytes)}</small></span>
 </button>;
}

/** Files grouped by the top folder they sit in, sorted by name; files in the root folder go under Overig, last. */
function groups(items:FileItem[],top:(item:FileItem)=>string) {
 const byFolder=new Map<string,FileItem[]>();
 for(const item of items){const name=top(item)||'Overig';byFolder.set(name,[...(byFolder.get(name)||[]),item])}
 return [...byFolder].sort(([a],[b])=>a==='Overig'?1:b==='Overig'?-1:a.localeCompare(b,'nl',{numeric:true}));
}

/** `title` names the page after a folder of the library; `embedded` shows the files as one part of a folder page, without a toolbar of its own. */
export function Files({library,title,embedded,group='',rows,status,problems,onRefresh,hasFolders,desktop,query,clearQuery}:{library:FileKind;title?:string;embedded?:boolean;group?:string;rows:FileItem[];status:string;problems?:ReactNode;onRefresh:()=>void;hasFolders:boolean;desktop:boolean;query:string;clearQuery:()=>void}) {
 const label=title||group||libraryLabel(library),[folder,setFolder]=useState(''),[type,setType]=useState(''),[filtersOpen,setFiltersOpen]=useState(false),[note,setNote]=useState('');
 const layout=useLibraryView(),[viewing,setViewing]=useState<number|null>(null);
 const top=(item:FileItem)=>item.folder.split(/[\\/]/)[0]||'';
 // A part of Bronnen from the menu shows only the files in its folder.
 const inGroup=group?rows.filter(item=>resourceGroup(item.folder)===group):rows;
 const filtered=inGroup.filter(item=>(!folder||top(item)===folder)&&(!type||item.extension===type)&&matches(query,item.relative));
 // The viewer steps through the files in the order the page shows them, over every group.
 const ordered=groups(filtered,top).flatMap(([,items])=>items);
 // Bronnen opens files in the viewer; Templates opens them in their own program, to fill them in.
 const view=library==='resources'?(item:FileItem)=>setViewing(ordered.indexOf(item)):undefined;
 const {limit,marker,hasMore}=useCatalogueBatch(filtered.length,JSON.stringify([library,group,rows.length,query,folder,type]));
 const Wrapper=embedded?'section':'main';
 return <Wrapper className={embedded?'folder-section file-library':'file-library'} aria-label={embedded?label:undefined}>
  {embedded?<h2 className="folder-section-title">{label}</h2>:<LibraryToolbar title={label} count={filtered.length} library={library} onRefresh={desktop?()=>{setNote('');onRefresh()}:undefined} refreshDisabled={!hasFolders||status.startsWith('Scannen')} filters={[query&&{label:'“'+query+'”',clear:clearQuery},folder&&{label:folder,clear:()=>setFolder('')},type&&{label:type,clear:()=>setType('')}].filter((f):f is {label:string;clear:()=>void}=>!!f)} addLabel="" filtersOpen={filtersOpen} onFilters={()=>{if(!filtersOpen)window.scrollTo({top:0});setFiltersOpen(!filtersOpen)}}/>}
  {!desktop?<p>Lokaal bladeren werkt alleen in Asset Library Desktop.</p>:<>
   {!hasFolders&&<p>Er is nog geen bibliotheekmap gekozen. Kies de map op de pagina Mappen.</p>}
   <div hidden={!filtersOpen}><aside className="sidebar"><div className="library-tools">
    <select aria-label="Map" value={folder} onChange={e=>setFolder(e.target.value)}><option value="">Alle mappen</option>{[...new Set(inGroup.map(top).filter(Boolean))].sort().map(name=><option key={name}>{name}</option>)}</select>
    <select aria-label="Bestandstype" value={type} onChange={e=>setType(e.target.value)}><option value="">Alle bestandstypen</option>{[...new Set(inGroup.map(item=>item.extension).filter(Boolean))].sort().map(ext=><option key={ext}>{ext}</option>)}</select>
    <button className="text-action" onClick={()=>{setFolder('');setType('');clearQuery()}}>Filters wissen</button>
   </div></aside></div>
   {problems}{note&&<ErrorNotice error={note} onClose={()=>setNote('')}/>}{status&&<p role="status" className="scan-status">{status}</p>}
   {groups(filtered.slice(0,limit),top).map(([name,items])=><section key={name} className="file-group" aria-label={name}>
    <h2 className="file-group-title">{name}</h2>
    {layout.layout==='list'?<ul className="file-list">{items.map(item=><FileRow key={item.root+'/'+item.relative} item={item} onError={setNote} onView={view}/>)}</ul>:
     <div className={'catalogue-grid texture-grid file-grid'+viewClass(layout)}>{items.map(item=><FileTile key={item.root+'/'+item.relative} item={item} onError={setNote} onView={view}/>)}</div>}
   </section>)}
   {!status&&hasFolders&&!filtered.length&&<p>Geen resultaten.</p>}
   {hasMore&&<div className="catalogue-marker" ref={marker} aria-hidden="true"/>}
   {viewing!==null&&viewing>=0&&<FileViewer items={ordered} index={Math.min(viewing,ordered.length-1)} onIndex={setViewing} onClose={()=>setViewing(null)} onError={setNote}/>}
  </>}
 </Wrapper>;
}
