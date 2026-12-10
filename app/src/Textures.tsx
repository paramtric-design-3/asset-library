import {useLibraryView,viewClass} from './libraryView';
import {useEffect,useMemo,useRef,useState,type ReactNode} from 'react';
import {errorLine} from './errorText';
import {Glyph} from './Glyph';
import {invoke} from '@tauri-apps/api/core';
import {showToast} from './toast';
import {save} from '@tauri-apps/plugin-dialog';
import {matches,type ImageItem} from './useLibraryIndex';
import {LibraryToolbar} from './LibraryToolbar';
import {useCatalogueBatch} from './useCatalogueBatch';
import {catalogueTitle} from './assets';
import {dragFile} from './dragOut';
import {libraryLabel,pathKey,type ImageKind} from './sourceFolders';
type Texture=ImageItem;
/** A texture picture. Tiles load a small Windows thumbnail once they scroll into view; the detail view loads the whole file.
 * While it loads, the box shows the loading animation. */
export function TextureImage({folder,item,tile=false,full=false,onSize}:{folder:string;item:Texture;tile?:boolean;full?:boolean;onSize?:(size:string)=>void}){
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
 return <div ref={box} className={'texture-image'+(tile?' tiled':'')+(loading?' is-loading':'')} aria-busy={loading||undefined} style={tile&&url?{backgroundImage:'url('+url+')'}:undefined}>{error?'Geen voorbeeld':loading?<span className="visually-hidden">Laden…</span>:!tile?<img src={url} alt={item.name} data-type={mimeOf(item.relative)} onLoad={e=>onSize?.(e.currentTarget.naturalWidth+' × '+e.currentTarget.naturalHeight+' px')} onError={()=>setError(true)}/>:null}</div>
}
/** `title` names the page after a folder of the library; `embedded` shows the pictures as one part of a folder page, without a toolbar of its own. */
export function Textures({library,title,embedded,rows:allRows,removed,onRemove,status:scanStatus,problems,onRefresh,hasFolders,desktop,query,clearQuery}:{library:ImageKind;title?:string;embedded?:boolean;rows:Texture[];removed:(id:string)=>boolean;onRemove:(id:string,name:string)=>void;status:string;problems?:ReactNode;onRefresh:()=>void;hasFolders:boolean;desktop:boolean;query:string;clearQuery:()=>void}){
 const label=title||libraryLabel(library),scanning='Scannen van '+libraryLabel(library).toLowerCase()+'…';
 const [filtersOpen,setFiltersOpen]=useState(false),[category,setCategory]=useState(''),[note,setNote]=useState(''),[chosen,setSelected]=useState<Texture|null>(null),[mapView,setMapView]=useState(''),[tile,setTile]=useState(false),[size,setSize]=useState('');
 // A texture set shows one map at a time; the buttons under the picture switch between them.
 useEffect(()=>setMapView(''),[chosen]);
 const shownMap=chosen?.maps?.find(map=>map.relative===mapView);
 const selected=chosen&&shownMap?{...chosen,relative:shownMap.relative,bytes:shownMap.bytes}:chosen;
 const removedKey=allRows.filter(item=>removed(itemId(item))).map(itemId).join('|');
 // eslint-disable-next-line react-hooks/exhaustive-deps
 const rows=useMemo(()=>allRows.filter(item=>!removed(itemId(item))),[allRows,removedKey]);
 const status=note||scanStatus;
 const layout=useLibraryView();
 useEffect(()=>{setSelected(null);setCategory('')},[rows]);
 const filtered=rows.filter(t=>(!category||t.category===category)&&matches(query,t.relative));
 const flash=showToast;
 const fullPath=(t:Texture)=>t.folder.replace(/[\\/]$/,'')+'\\'+t.relative;
 async function copyPath(){if(!selected)return;try{await navigator.clipboard.writeText(fullPath(selected));flash('Bestandspad gekopieerd')}catch{flash('Klembord niet beschikbaar')}}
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
  try{await invoke('save_texture_as',{folder:selected.folder,relative:selected.relative,target});flash('Opgeslagen')}catch(error){flash(errorLine(error,'Opslaan is niet gelukt.'))}
 }
 const {limit,marker,hasMore}=useCatalogueBatch(filtered.length,JSON.stringify([library,rows.length,query,category]));
 const details=useRef<HTMLDialogElement>(null);
 useEffect(()=>{
  if(selected&&!details.current?.open)details.current?.showModal();
  else if(!selected&&details.current?.open)details.current.close();
 },[selected]);
 const Wrapper=embedded?'section':'main';
 return <Wrapper className={embedded?'folder-section texture-library':'texture-library'} aria-label={embedded?label:undefined}>
  {embedded?<h2 className="folder-section-title">{label}</h2>:<LibraryToolbar title={label} count={filtered.length} library={library} onRefresh={desktop?()=>{setNote('');onRefresh()}:undefined} refreshDisabled={!hasFolders||status===scanning} filters={[query&&{label:'“'+query+'”',clear:clearQuery},category&&{label:category,clear:()=>setCategory('')}].filter((f):f is {label:string;clear:()=>void}=>!!f)} addLabel="" filtersOpen={filtersOpen} onFilters={()=>{if(!filtersOpen)window.scrollTo({top:0});setFiltersOpen(!filtersOpen)}}/>}
  {!desktop?<p>Lokaal bladeren werkt alleen in Asset Library Desktop.</p>:<>
  {!hasFolders&&<p>Er is nog geen bibliotheekmap gekozen. Kies de map op de pagina Mappen.</p>}
  <div hidden={!filtersOpen}><aside className="sidebar"><div className="library-tools">
   <select aria-label="Categorie" value={category} onChange={e=>setCategory(e.target.value)}><option value="">Alle categorieën</option>{[...new Set(rows.map(r=>r.category))].sort().map(c=><option key={c}>{c}</option>)}</select>
   <button className="text-action" onClick={()=>{setCategory("");clearQuery()}}>Filters wissen</button>
  </div></aside></div>
  {problems}{status&&<p role="status" className="scan-status">{status}</p>}<section className={"catalogue-grid texture-grid"+viewClass(layout)} aria-label={label}>{filtered.slice(0,limit).map(item=><button className="object" key={pathKey(item.folder+"/"+item.relative)} draggable onDragStart={e=>dragFile(e,item.folder,item.relative,catalogueTitle(item.name))} onClick={()=>{setSelected(item);setTile(false)}}><TextureImage folder={item.folder} item={item}/><span className="label"><strong>{catalogueTitle(item.name)}</strong><small>{item.category}</small></span></button>)}</section>{!status&&hasFolders&&filtered.length===0&&<p>Geen resultaten. Probeer een andere zoekterm of wis de filters.</p>}{hasMore&&<div className="catalogue-marker" ref={marker} aria-hidden="true"/>}<dialog className="object-sheet texture-sheet" ref={details} onClose={()=>{setSelected(null);setSize('')}} aria-labelledby="texture-title">
 <div className="sheet-top"><span>Asset Library</span><button className="icon-action sheet-close" title="Sluiten" aria-label="Details sluiten" onClick={()=>details.current?.close()}><Glyph kind="close"/></button></div>
 {selected&&<>
  <div className="sheet-title"><div className="sheet-reference">{label}</div><h2 id="texture-title">{catalogueTitle(selected.name)}</h2></div>
  <div className="sheet-grid">
   <div className="sheet-preview">
    <TextureImage folder={selected.folder} item={selected} tile={tile} full onSize={setSize}/>
    {chosen?.maps&&<div className="texture-maps" role="group" aria-label="Kaarten van de textuurset">{chosen.maps.map(map=><button key={map.relative} type="button" aria-pressed={selected?.relative===map.relative} onClick={()=>setMapView(map.relative)}>{map.suffix}</button>)}</div>}
    <div className="texture-sheet-actions"><button className="sheet-primary" onClick={()=>void copyImage()}>Kopiëren</button><button className="btn-secondary" onClick={()=>void saveAs()}>Opslaan als</button><button className="btn-secondary" onClick={()=>void copyPath()}>Bestandspad kopiëren</button>{library==='materials'&&<button className="text-action" onClick={()=>setTile(v=>!v)}>{tile?'Enkele textuur':'Naadloos herhalen testen'}</button>}</div>
   </div>
   <section className="sheet-specs" aria-label="Specificaties"><h3>Specificaties</h3><dl className="technical-data">
    {([['Categorie',selected.category==='Unclassified'?'':selected.category],['Kaarten',chosen?.maps?chosen.maps.length+' ('+chosen.maps.map(map=>map.suffix).join(', ')+')':''],['Bibliotheek',label],['Formaat',(selected.relative.split('.').pop()||'').toUpperCase()],['Afmetingen',size],['Bestandsgrootte',(selected.bytes/1048576).toFixed(2)+' MB']] as [string,string][]).filter(([,v])=>v).map(([k,v])=><div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
   </dl></section>
  </div>
  <div className="sheet-bottom"><button className="icon-action sheet-bin" title="Naar prullenbak" aria-label="Naar prullenbak" onClick={()=>{onRemove(itemId(chosen!),catalogueTitle(selected.name));details.current?.close()}}><Glyph kind="remove"/></button></div>
 </>}
</dialog></>}</Wrapper>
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

/** The picture type from the file name, so a picture dragged out of the app keeps its own extension. */
function mimeOf(name:string){const e=name.split('.').pop()?.toLowerCase();return e==='jpg'||e==='jpeg'?'image/jpeg':e==='webp'?'image/webp':e==='bmp'?'image/bmp':e==='svg'?'image/svg+xml':'image/png'}

/** The id a 2D object or material carries in the Prullenbak: its full path, so it stays the same between scans. */
export function itemId(item:Texture){return 'bestand:'+pathKey(item.folder+'/'+item.relative)}
