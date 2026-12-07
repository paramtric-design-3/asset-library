import {useLibraryView,viewClass} from './libraryView';
import {useEffect,useRef,useState} from 'react';
import {invoke} from '@tauri-apps/api/core';
import {save} from '@tauri-apps/plugin-dialog';
import {matches,type ImageItem} from './useLibraryIndex';
import {LibraryToolbar} from './LibraryToolbar';
import {useCatalogueBatch} from './useCatalogueBatch';
import {catalogueTitle} from './assets';
import {libraryLabel,pathKey,type ImageKind} from './sourceFolders';
type Texture=ImageItem;
/** A texture picture. Tiles load a small Windows thumbnail once they scroll into view; the detail view loads the whole file.
 * While it loads, the box shows the loading animation. */
export function TextureImage({folder,item,tile=false,full=false}:{folder:string;item:Texture;tile?:boolean;full?:boolean}){
 const box=useRef<HTMLDivElement>(null),[url,setUrl]=useState(''),[error,setError]=useState(false);
 useEffect(()=>{
  let active=true,owned='';setUrl('');setError(false);
  const el=box.current;if(!el)return;
  const load=()=>invoke<ArrayBuffer>(full||tile?'read_texture':'texture_thumbnail',{folder,relative:item.relative}).then(bytes=>{
   if(!active)return;
   const data=new Uint8Array(bytes),svg=/\.svg$/i.test(item.relative)&&data[0]!==0x89;
   owned=URL.createObjectURL(new Blob([data],svg?{type:'image/svg+xml'}:undefined));setUrl(owned);
  }).catch(()=>{if(active)setError(true)});
  const watch=new IntersectionObserver(entries=>{if(entries.some(entry=>entry.isIntersecting)){watch.disconnect();void load()}},{rootMargin:'400px'});
  watch.observe(el);
  return()=>{active=false;watch.disconnect();if(owned)URL.revokeObjectURL(owned)};
 },[folder,item.relative,item.bytes,full,tile]);
 const loading=!url&&!error;
 return <div ref={box} className={'texture-image'+(tile?' tiled':'')+(loading?' is-loading':'')} aria-busy={loading||undefined} style={tile&&url?{backgroundImage:'url('+url+')'}:undefined}>{error?'Geen voorbeeld':loading?<span className="visually-hidden">Laden…</span>:!tile?<img src={url} alt={item.name} onError={()=>setError(true)}/>:null}</div>
}
export function Textures({library,rows,status:scanStatus,onRefresh,hasFolders,onLink,desktop,query,clearQuery}:{library:ImageKind;rows:Texture[];status:string;onRefresh:()=>void;hasFolders:boolean;onLink:()=>void;desktop:boolean;query:string;clearQuery:()=>void}){
 const label=libraryLabel(library),scanning='Scannen van '+label.toLowerCase()+'…';
 const [filtersOpen,setFiltersOpen]=useState(false),[category,setCategory]=useState(''),[note,setNote]=useState(''),[selected,setSelected]=useState<Texture|null>(null),[tile,setTile]=useState(false),[copied,setCopied]=useState('');
 const status=note||scanStatus;
 const layout=useLibraryView();
 useEffect(()=>{setSelected(null);setCategory('')},[rows]);
 const filtered=rows.filter(t=>(!category||t.category===category)&&matches(query,t.relative));
 const timer=useRef(0);
 const flash=(text:string)=>{setCopied(text);window.clearTimeout(timer.current);timer.current=window.setTimeout(()=>setCopied(''),2500)};
 const fullPath=(t:Texture)=>t.folder.replace(/[\\/]$/,'')+'\\'+t.relative;
 async function copyPath(){if(!selected)return;try{await navigator.clipboard.writeText(fullPath(selected));flash('Bestandspad gekopieerd')}catch{flash('Klembord niet beschikbaar. Kopieer het pad hieronder handmatig.')}}
 // Kopiëren puts the picture itself on the clipboard as PNG, so it can be pasted straight into Photoshop, Rhino or a document.
 async function copyImage(){
  if(!selected)return;
  try{
   const data=new Uint8Array(await invoke<ArrayBuffer>('read_texture',{folder:selected.folder,relative:selected.relative}));
   const svg=/\.svg$/i.test(selected.relative)&&data[0]!==0x89;
   const png=await toPng(new Blob([data],svg?{type:'image/svg+xml'}:undefined));
   await navigator.clipboard.write([new ClipboardItem({'image/png':png})]);
   flash('Afbeelding gekopieerd');
  }catch{flash('Kopiëren is niet gelukt. Gebruik Opslaan als.')}
 }
 async function saveAs(){
  if(!selected)return;
  const extension=selected.relative.split('.').pop()||'';
  const target=await save({defaultPath:selected.relative.split(/[\\/]/).pop(),filters:extension?[{name:extension.toUpperCase(),extensions:[extension]}]:undefined});
  if(!target)return;
  try{await invoke('save_texture_as',{folder:selected.folder,relative:selected.relative,target});flash('Opgeslagen')}catch(error){flash('Opslaan is niet gelukt: '+String(error))}
 }
 const {limit,marker,hasMore}=useCatalogueBatch(filtered.length,JSON.stringify([library,rows.length,query,category]));
 const details=useRef<HTMLDialogElement>(null);
 useEffect(()=>{
  if(selected&&!details.current?.open)details.current?.showModal();
  else if(!selected&&details.current?.open)details.current.close();
 },[selected]);
 return <main className="texture-library">
  <LibraryToolbar title={label} count={filtered.length} library={library} onRefresh={desktop?()=>{setNote('');onRefresh()}:undefined} refreshDisabled={!hasFolders||status===scanning} filters={[query&&{label:'“'+query+'”',clear:clearQuery},category&&{label:category,clear:()=>setCategory('')}].filter((f):f is {label:string;clear:()=>void}=>!!f)} onAdd={desktop?onLink:undefined} addLabel="Map koppelen" filtersOpen={filtersOpen} onFilters={()=>{if(!filtersOpen)window.scrollTo({top:0});setFiltersOpen(!filtersOpen)}}/>
  {!desktop?<p>Lokaal bladeren werkt alleen in Asset Library Desktop.</p>:<>
  {!hasFolders&&<p>Er is nog geen map gekoppeld aan {label}. Koppel een map of submap op de pagina Mappen.</p>}
  <div hidden={!filtersOpen}><aside className="sidebar"><div className="library-tools">
   <select aria-label="Categorie" value={category} onChange={e=>setCategory(e.target.value)}><option value="">Alle categorieën</option>{[...new Set(rows.map(r=>r.category))].sort().map(c=><option key={c}>{c}</option>)}</select>
   <button onClick={()=>{setCategory("");clearQuery()}}>Filters wissen</button>
  </div></aside></div>
  <p role="status" style={{whiteSpace:'pre-wrap'}}>{status}</p><section className={"catalogue-grid texture-grid"+viewClass(layout)} aria-label={label}>{filtered.slice(0,limit).map(item=><button className="object" key={pathKey(item.folder+"/"+item.relative)} onClick={()=>{setSelected(item);setTile(false)}}><TextureImage folder={item.folder} item={item}/><span className="label"><strong>{catalogueTitle(item.name)}</strong><small>{item.category}</small></span></button>)}</section>{!status&&hasFolders&&filtered.length===0&&<p>Geen resultaten. Probeer een andere zoekterm of wis de filters.</p>}{hasMore&&<div className="catalogue-marker" ref={marker} aria-hidden="true"/>}<dialog className="texture-sheet" ref={details} onClose={()=>{setSelected(null);setCopied('')}} aria-labelledby="texture-title">{selected&&<section className="asset-editor"><h2 id="texture-title">{catalogueTitle(selected.name)}</h2><TextureImage folder={selected.folder} item={selected} tile={tile} full/><p>{selected.category} · {(selected.bytes/1048576).toFixed(2)} MB</p><div className="texture-sheet-actions"><button className="sheet-primary" onClick={()=>void copyImage()}>Kopiëren</button><button className="sheet-primary" onClick={()=>void saveAs()}>Opslaan als</button><button className="sheet-primary" onClick={()=>void copyPath()}>Bestandspad kopiëren</button>{library==='materials'&&<button onClick={()=>setTile(v=>!v)}>{tile?'Enkele textuur':'Naadloos herhalen testen'}</button>}<span className="copy-note" role="status">{copied}</span></div><p className="library-path">{fullPath(selected)}</p></section>}</dialog></>}</main>
}

/** Draws any picture (jpg, webp, bmp, svg, png) onto a canvas and returns it as PNG, the format the clipboard accepts. */
async function toPng(blob:Blob):Promise<Blob>{
 if(blob.type==='image/png')return blob;
 const url=URL.createObjectURL(blob);
 try{
  const img=new Image();img.src=url;await img.decode();
  const canvas=document.createElement('canvas');canvas.width=img.naturalWidth||1024;canvas.height=img.naturalHeight||1024;
  canvas.getContext('2d')?.drawImage(img,0,0,canvas.width,canvas.height);
  return await new Promise<Blob>((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(new Error('png')),'image/png'));
 }finally{URL.revokeObjectURL(url)}
}
