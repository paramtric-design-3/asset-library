import {useEffect,useRef,useState} from 'react';
import {invoke} from '@tauri-apps/api/core';
import {LibraryToolbar} from './LibraryToolbar';
import {useCatalogueBatch} from './useCatalogueBatch';
import {catalogueTitle} from './assets';
import {libraryLabel,type FileKind} from './sourceFolders';
import {matches,type FileItem} from './useLibraryIndex';
import {TextureImage} from './Textures';
import {useLibraryView,viewClass} from './libraryView';
import {pdfThumbnail} from './pdfThumbnail';

const images=new Set(['jpg','jpeg','png','webp','gif','bmp','svg']);

export const fileSize=(bytes:number)=>bytes<1048576?Math.max(1,Math.round(bytes/1024))+' KB':(bytes/1048576).toFixed(1)+' MB';

/** One file row with actions; shared by the Templates and Resources pages and the search. */
export function FileRow({item,onError}:{item:FileItem;onError:(message:string)=>void}) {
 const run=(command:string)=>invoke(command,{folder:item.root,relative:item.relative}).catch(error=>onError(String(error)));
 return <li className="file-row">
  <span className="file-type">{item.extension||'—'}</span>
  <button type="button" className="file-name" title={'Openen: '+item.relative} onClick={()=>void run('open_file')}><strong>{catalogueTitle(item.name)}</strong>{item.folder&&<small>{item.folder}</small>}</button>
  <span className="file-size">{fileSize(item.bytes)}</span>
  <button type="button" className="file-reveal" onClick={()=>void run('reveal_file')}>Toon in map</button>
 </li>;
}

/** The first page of a PDF, drawn once the tile scrolls into view; the type label shows until then or when drawing fails. */
function PdfPreview({item}:{item:FileItem}) {
 const box=useRef<HTMLDivElement>(null),[url,setUrl]=useState('');
 useEffect(()=>{
  let active=true;const el=box.current;if(!el)return;
  const watch=new IntersectionObserver(entries=>{
   if(!entries.some(entry=>entry.isIntersecting))return;
   watch.disconnect();
   pdfThumbnail(item.root,item.relative).then(found=>{if(active)setUrl(found)},()=>undefined);
  },{rootMargin:'400px'});
  watch.observe(el);
  return()=>{active=false;watch.disconnect()};
 },[item.root,item.relative]);
 return <div className={'file-preview'+(url?' file-preview-page':'')} ref={box}>{url?<img src={url} alt="" loading="lazy"/>:<span>pdf</span>}</div>;
}

/** One file as a gallery tile: the image itself for pictures, otherwise a tile with the file type. Opens the file. */
export function FileTile({item,onError}:{item:FileItem;onError:(message:string)=>void}) {
 const extension=item.extension.toLowerCase();
 return <button type="button" className="object file-tile" title={'Openen: '+item.relative} onClick={()=>void invoke('open_file',{folder:item.root,relative:item.relative}).catch(error=>onError(String(error)))}>
  {images.has(extension)?<TextureImage folder={item.root} item={{name:item.name,relative:item.relative,category:'',bytes:item.bytes,folder:item.root}}/>:extension==='pdf'?<PdfPreview item={item}/>:<div className="file-preview"><span>{extension||'—'}</span></div>}
  <span className="label"><strong>{catalogueTitle(item.name)}</strong><small>{[item.folder,fileSize(item.bytes)].filter(Boolean).join(' · ')}</small></span>
 </button>;
}

export function Files({library,rows,status,onRefresh,hasFolders,onLink,desktop,query,clearQuery}:{library:FileKind;rows:FileItem[];status:string;onRefresh:()=>void;hasFolders:boolean;onLink:()=>void;desktop:boolean;query:string;clearQuery:()=>void}) {
 const label=libraryLabel(library),[folder,setFolder]=useState(''),[type,setType]=useState(''),[filtersOpen,setFiltersOpen]=useState(false),[note,setNote]=useState('');
 const layout=useLibraryView();
 const top=(item:FileItem)=>item.folder.split(/[\\/]/)[0]||'';
 const filtered=rows.filter(item=>(!folder||top(item)===folder)&&(!type||item.extension===type)&&matches(query,item.relative));
 const {limit,marker,hasMore}=useCatalogueBatch(filtered.length,JSON.stringify([library,rows.length,query,folder,type]));
 return <main className="file-library">
  <LibraryToolbar title={label} count={filtered.length} library={library} onRefresh={desktop?()=>{setNote('');onRefresh()}:undefined} refreshDisabled={!hasFolders||status.startsWith('Scannen')} filters={[query&&{label:'“'+query+'”',clear:clearQuery},folder&&{label:folder,clear:()=>setFolder('')},type&&{label:type,clear:()=>setType('')}].filter((f):f is {label:string;clear:()=>void}=>!!f)} onAdd={desktop?onLink:undefined} addLabel="Map koppelen" filtersOpen={filtersOpen} onFilters={()=>{if(!filtersOpen)window.scrollTo({top:0});setFiltersOpen(!filtersOpen)}}/>
  {!desktop?<p>Lokaal bladeren werkt alleen in Asset Library Desktop.</p>:<>
   {!hasFolders&&<p>Er is nog geen map gekoppeld aan {label}. Koppel een map of submap op de pagina Mappen.</p>}
   <div hidden={!filtersOpen}><aside className="sidebar"><div className="library-tools">
    <select aria-label="Map" value={folder} onChange={e=>setFolder(e.target.value)}><option value="">Alle mappen</option>{[...new Set(rows.map(top).filter(Boolean))].sort().map(name=><option key={name}>{name}</option>)}</select>
    <select aria-label="Bestandstype" value={type} onChange={e=>setType(e.target.value)}><option value="">Alle bestandstypen</option>{[...new Set(rows.map(item=>item.extension).filter(Boolean))].sort().map(ext=><option key={ext}>{ext}</option>)}</select>
    <button onClick={()=>{setFolder('');setType('');clearQuery()}}>Filters wissen</button>
   </div></aside></div>
   <p role="status" style={{whiteSpace:'pre-wrap'}}>{note||status}</p>
   {layout.layout==='list'?<ul className="file-list" aria-label={label}>{filtered.slice(0,limit).map(item=><FileRow key={item.root+'/'+item.relative} item={item} onError={setNote}/>)}</ul>:
    <section className={'catalogue-grid texture-grid file-grid'+viewClass(layout)} aria-label={label}>{filtered.slice(0,limit).map(item=><FileTile key={item.root+'/'+item.relative} item={item} onError={setNote}/>)}</section>}
   {!status&&hasFolders&&!filtered.length&&<p>Geen resultaten.</p>}
   {hasMore&&<div className="catalogue-marker" ref={marker} aria-hidden="true"/>}
  </>}
 </main>;
}
