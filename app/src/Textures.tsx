import {useEffect,useRef,useState} from 'react';
import {invoke} from '@tauri-apps/api/core';
import {LibraryToolbar} from './LibraryToolbar';
import {useCatalogueBatch} from './useCatalogueBatch';
import {catalogueTitle} from './assets';
import {libraryLabel,missingFolders,pathKey,type ScanFolder,type SourceKind} from './sourceFolders';
type Texture={name:string;relative:string;category:string;bytes:number;folder:string};
function TextureImage({folder,item,tile=false}:{folder:string;item:Texture;tile?:boolean}){
 const [url,setUrl]=useState(''),[error,setError]=useState(false);
 useEffect(()=>{let active=true,owned='';setUrl('');setError(false);invoke<number[]>('read_texture',{folder,relative:item.relative}).then(bytes=>{if(active){owned=URL.createObjectURL(new Blob([new Uint8Array(bytes)],/\.svg$/i.test(item.relative)?{type:'image/svg+xml'}:undefined));setUrl(owned)}}).catch(()=>{if(active)setError(true)});return()=>{active=false;if(owned)URL.revokeObjectURL(owned)}},[folder,item.relative,item.bytes]);
 return <div className={'texture-image'+(tile?' tiled':'')} style={tile&&url?{backgroundImage:'url('+url+')'}:undefined}>{error?'Preview unavailable':!url?'Loading…':!tile?<img src={url} alt={item.name} onError={()=>setError(true)}/>:null}</div>
}
export function Textures({library,folders,onLink,desktop,query,clearQuery,onLibraryChange}:{library:SourceKind;onLibraryChange:(library:SourceKind)=>void;folders:ScanFolder[];onLink:()=>void;desktop:boolean;query:string;clearQuery:()=>void}){
 const label=libraryLabel(library),scanning='Scanning '+label.toLowerCase()+'…';
 const [rows,setRows]=useState<Texture[]>([]),[filtersOpen,setFiltersOpen]=useState(false),[category,setCategory]=useState(''),[status,setStatus]=useState(''),[selected,setSelected]=useState<Texture|null>(null),[tile,setTile]=useState(false),[revision,setRevision]=useState(0);
 useEffect(()=>{
  let active=true;setRows([]);setSelected(null);setCategory('');
  if(!desktop||!folders.length)return;
  setStatus(scanning);
  Promise.all(folders.map(async ({path:folder,exclude})=>{
   try{return {rows:(await invoke<Omit<Texture,'folder'>[]>('scan_textures',{folder,exclude})).map(item=>({...item,folder})),error:''}}
   catch(error){return {rows:[],error:(await missingFolders([folder])).size?'':folder+": "+String(error)}}
  })).then(results=>{
   if(!active)return;
   setRows([...new Map(results.flatMap(result=>result.rows).map(item=>[pathKey(item.folder+'/'+item.relative),item])).values()]);
   setStatus(results.map(result=>result.error).filter(Boolean).join('\n'));
  });
  return()=>{active=false};
 },[folders,desktop,revision]);
 const filtered=rows.filter(t=>(!category||t.category===category)&&query.toLowerCase().split(/\s+/).every(q=>t.relative.toLowerCase().includes(q)));
 async function copyPath(){if(!selected)return;try{await navigator.clipboard.writeText(selected.folder.replace(/[\\/]$/,'')+'\\'+selected.relative);setStatus('File path copied')}catch{setStatus('Clipboard unavailable; copy the displayed path manually')}}
 const {limit,marker,hasMore}=useCatalogueBatch(filtered.length,JSON.stringify([folders,query,category]));
 const details=useRef<HTMLDialogElement>(null);
 useEffect(()=>{
  if(selected&&!details.current?.open)details.current?.showModal();
  else if(!selected&&details.current?.open)details.current.close();
 },[selected]);
 return <main className="texture-library">
  <LibraryToolbar title={label} count={filtered.length} library={library} onLibraryChange={onLibraryChange} onRefresh={desktop?()=>setRevision(n=>n+1):undefined} refreshDisabled={!folders.length||status===scanning} onAdd={desktop?onLink:undefined} addLabel="Link folder" filtersOpen={filtersOpen} onFilters={()=>{if(!filtersOpen)window.scrollTo({top:0});setFiltersOpen(!filtersOpen)}}/>
  {!desktop?<p>Local browsing requires Asset Library Desktop.</p>:<>
  {!folders.length&&<p>No folder is assigned to {label} yet. Assign a folder or subfolder on the Sources page.</p>}
  <div hidden={!filtersOpen}><aside className="sidebar"><div className="library-tools">
   <select aria-label="Category" value={category} onChange={e=>setCategory(e.target.value)}><option value="">All categories</option>{[...new Set(rows.map(r=>r.category))].sort().map(c=><option key={c}>{c}</option>)}</select>
   <button onClick={()=>{setCategory("");clearQuery()}}>Clear filters</button>
  </div></aside></div>
  <p role="status" style={{whiteSpace:'pre-wrap'}}>{status}</p><section className="catalogue-grid texture-grid" aria-label={label}>{filtered.slice(0,limit).map(item=><button className="object" key={pathKey(item.folder+"/"+item.relative)} onClick={()=>{setSelected(item);setTile(false)}}><TextureImage folder={item.folder} item={item}/><span className="label"><strong>{catalogueTitle(item.name)}</strong><small>{item.category}</small></span></button>)}</section>{!status&&folders.length>0&&filtered.length===0&&<p>Nothing matches. Try another term or clear filters.</p>}{hasMore&&<div className="catalogue-marker" ref={marker} aria-hidden="true"/>}<dialog className="texture-sheet" ref={details} onClose={()=>setSelected(null)} aria-labelledby="texture-title">{selected&&<section className="asset-editor"><div className="catalogue-toolbar"><h2 id="texture-title">{selected.name}</h2><button onClick={()=>setSelected(null)}>Close</button></div><TextureImage folder={selected.folder} item={selected} tile={tile}/><p>{selected.category} · {(selected.bytes/1048576).toFixed(2)} MB</p><button onClick={()=>setTile(v=>!v)}>{tile?'Single texture':'Test seamless tiling'}</button> <button onClick={()=>void copyPath()}>Copy file path</button><p className="library-path">{selected.folder}\\{selected.relative}</p></section>}</dialog></>}</main>
}
