import logo from './brand.png';
import {Glyph} from './Glyph';
import {Sources,isStandardLibrary} from './Sources';
import {Notice,AppNotice,ScanProblems} from './Notice';
import {errorLine} from './errorText';
import {LibraryToolbar} from './LibraryToolbar';
import {useCatalogueBatch} from './useCatalogueBatch';
import {folderName,fixedLibraryFolders,standardSubfolders,libraryLabel,productKinds,joinPath,librarySource,missingFolders,pathKey,pickerStart,scanFolders,scanObjectFolders,sourcePaths,type SourceKind} from './sourceFolders';
import {Textures} from './Textures';
import {dragFile} from './dragOut';
import {Files} from './Files';
import {Tools} from './Tools';
import {Search} from './Search';
import {Nav} from './Nav';
import {showToast} from './toast';
import {useLibraryIndex} from './useLibraryIndex';
import {Updates} from './Updates';
import {Fragment,useState,useEffect,useRef,useMemo,useCallback} from 'react';
import {createRoot} from 'react-dom/client';
import {assets,filterAssets,assetKind,assetUrl,catalogueTitle,type Asset} from './assets';
import {taxonomy,metadata,catalogueFilter} from './catalogue';
import {families,obj} from './parametric';
import {preview} from './preview';
import {renderPreview} from './renderPreview';
import './style.css';
import './fjbc.css';
import './design/tokens.css';
import './design/system.css';
import {ModelViewer} from './ModelViewer';
import {usePreferences} from './preferences';
import {isTauri,invoke} from '@tauri-apps/api/core';
import {open,save} from '@tauri-apps/plugin-dialog';
import {objectCategories,objectCategory} from './objectCategory';
import {useLibraryView,viewClass} from './libraryView';
import {buildPlan,targets,type TransferFile} from './transferPlan';
import {libraryParent,sortFolder,type TidyPlan} from './tidyPlan';
function Preview({asset}:{asset:Asset}){const ref=useRef<HTMLDivElement>(null);useEffect(()=>{let active=true,url='';const el=ref.current;if(!el)return;el.replaceChildren();if(!asset.obj&&!asset.preview&&!families[asset.id]){if(asset.localFolder)el.textContent='Geen voorbeeld';else el.append(preview(asset));return}
(async()=>{try{if(asset.preview&&asset.localFolder){const bytes=await invoke<ArrayBuffer>('read_model',{folder:asset.localFolder,relative:asset.preview});if(!active)return;url=URL.createObjectURL(new Blob([new Uint8Array(bytes)],{type:/\.jpe?g$/i.test(asset.preview)?'image/jpeg':/\.webp$/i.test(asset.preview)?'image/webp':'image/png'}))}
else if(asset.preview){if(active)el.append(preview(asset));return}
else if(asset.obj||families[asset.id]){const source=!asset.obj?obj(asset.id,families[asset.id].defaults):asset.localFolder?new TextDecoder().decode(new Uint8Array(await invoke<ArrayBuffer>('read_model',{folder:asset.localFolder,relative:asset.obj}))):await fetch(assetUrl(asset.obj)).then(r=>{if(!r.ok)throw Error('Model niet beschikbaar');return r.text()});if(!active)return;const png=await renderPreview(source,asset.upAxis??'Z');if(!active)return;url=URL.createObjectURL(png);if(asset.localFolder&&!asset.linked)await invoke('save_preview',{folder:asset.localFolder,id:asset.id,png:Array.from(new Uint8Array(await png.arrayBuffer()))}).catch(console.warn);else if(asset.owned&&asset.localFolder&&asset.obj)await invoke('save_model_preview',{folder:asset.localFolder,model:asset.obj,png:Array.from(new Uint8Array(await png.arrayBuffer()))}).catch(console.warn)}
if(active&&url)el.append(preview({...asset,preview:url}));}catch{if(active)el.textContent='Geen voorbeeld'}})();return()=>{active=false;if(url)URL.revokeObjectURL(url)}},[asset.id,asset.obj,asset.preview,asset.localFolder,asset.version,asset.upAxis]);return <div className="preview" ref={ref}/>}
/** A click on the backdrop beside any open dialog closes it, so dialogs need no separate close button. */
function closeOnBackdrop(e:MouseEvent){
 const dialog=e.target;
 if(!(dialog instanceof HTMLDialogElement)||!dialog.open)return;
 const box=dialog.getBoundingClientRect();
 if(e.clientX<box.left||e.clientX>box.right||e.clientY<box.top||e.clientY>box.bottom)dialog.close();
}
window.addEventListener('click',closeOnBackdrop);
/** Dragging a picture out of the app: the file gets the readable name from the library ("Lounge chair.png")
    instead of the random name of the in-memory picture. */
function nameDraggedPicture(e:DragEvent){
 const img=e.target;
 if(!(img instanceof HTMLImageElement)||!img.src.startsWith('blob:')||!e.dataTransfer)return;
 const title=img.closest('.object')?.querySelector('.label strong')?.textContent||img.closest('dialog')?.querySelector('h2')?.textContent||img.alt||'Afbeelding';
 const name=title.replace(/[<>:"/\\|?*\u0000-\u001f]/g,'').trim().slice(0,120)||'Afbeelding';
 const type=img.dataset.type||'image/png',ext=type==='image/jpeg'?'jpg':type==='image/svg+xml'?'svg':type.split('/')[1]||'png';
 e.dataTransfer.setData('DownloadURL',type+':'+name+'.'+ext+':'+img.src);
}
window.addEventListener('dragstart',nameDraggedPicture);
function App(){const [mode,setMode]=useState<'browse'|'settings'|'objects2d'|'materials'|'templates'|'resources'|'tools'|'search'|'sources'|'removed'>('browse'),[filtersOpen,setFiltersOpen]=useState(false);const [query,setQuery]=useState(''),[category,setCategory]=useState(''),[selected,setSelected]=useState<Asset|null>(null);const [prefs,setPrefs]=usePreferences();const layout=useLibraryView();const [view,setView]=useState('all'),[notice,setNotice]=useState('');
const [materialFilter,setMaterialFilter]=useState(''),[kindFilter,setKindFilter]=useState('');const searchRef=useRef<HTMLInputElement>(null),[globalQuery,setGlobalQuery]=useState('');const openSearch=()=>{setMode(m=>m==='sources'||m==='removed'||m==='settings'?'browse':m);requestAnimationFrame(()=>{searchRef.current?.focus();searchRef.current?.select()})};useEffect(()=>{const handle=(e:KeyboardEvent)=>{if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'&&!document.querySelector('dialog[open]')){e.preventDefault();openSearch()}};window.addEventListener('keydown',handle);return()=>window.removeEventListener('keydown',handle)},[]);
const [group,setGroup]=useState(''),[sub,setSub]=useState(''),[brand,setBrand]=useState(''),[format,setFormat]=useState(''),[series,setSeries]=useState(''),[sort,setSort]=useState('id');
const desktop=isTauri();
/** Opens a library from the navigation; from the search, its results stay filtered on the query. */
// Specificaties in the 3D detail window: only these fields, with Dutch labels. Status, material, group and collection are left out (Friso).
const specLabels:Record<string,string>={category:'Categorie',subcategory:'Subcategorie',brand:'Merk',formats:'Formaten',dimensions:'Afmetingen',license:'Licentie',source:'Bron'};
// Opslaan als: the 3DM when there is one (for Rhino), otherwise the OBJ; the save dialog offers both when both exist.
async function saveModelAs(a:Asset){
 const files=[a.rhino,a.obj].filter((f):f is string=>!!f);if(!a.localFolder||!files.length)return;
 const ext=(f:string)=>f.split('.').pop()!.toLowerCase();
 const target=await save({defaultPath:a.name.replace(/[<>:"/\\|?*]/g,'').trim()+'.'+ext(files[0]),filters:files.map(f=>({name:ext(f).toUpperCase(),extensions:[ext(f)]}))});
 if(!target)return;
 const source=files.find(f=>target.toLowerCase().endsWith('.'+ext(f)))||files[0];
 try{await invoke('save_model_as',{folder:a.localFolder,relative:source,target});showToast('Opgeslagen')}catch(error){showToast(errorLine(error,'Opslaan is niet gelukt.'))}
}
const openLibrary=(library:SourceKind,filter='',group='')=>{
 if(library==='resources')setResourceGroup(group);
 if(library==='objects'){setQuery(filter);setCategory('');setGroup('');setSub('')}else setTextureQuery(filter);
 setMode(library==='objects'?'browse':library);window.scrollTo({top:0});
};
const searchEverything=(value:string)=>{setGlobalQuery(value);if(value.trim())setMode('search');else setMode(m=>m==='search'?'browse':m)};
const [textureQuery,setTextureQuery]=useState(''),[resourceGroup,setResourceGroup]=useState(''),[sourceLinkPath,setSourceLinkPath]=useState('');
const [local,setLocal]=useState<Asset[]>([]),[busy,setBusy]=useState(false),[modelUrl,setModelUrl]=useState('');
const [linked,setLinked]=useState<Asset[]>([]);
const [sourceRevision,setSourceRevision]=useState(0);
const [missing,setMissing]=useState<Set<string>>(()=>new Set()),[folderCheck,setFolderCheck]=useState(0);const missingRef=useRef(missing);
const sources=useMemo(()=>prefs.sources.filter(source=>pathKey(source.path)!==pathKey(prefs.library)),[prefs.sources,prefs.library]);
// The standard library always links its fixed folders (2D objecten, Materialen, …) by name; another library folder keeps its saved links.
const standard=desktop&&!!prefs.library&&isStandardLibrary(prefs.library);
const librarySubfolders=useMemo(()=>standard?standardSubfolders(prefs.librarySubfolders):prefs.librarySubfolders,[standard,prefs.librarySubfolders]);
const allSources=useMemo(()=>prefs.library?[librarySource(prefs.library,librarySubfolders,prefs.libraryKind),...sources]:sources,[prefs.library,librarySubfolders,prefs.libraryKind,sources]);
const libraryExclude=useMemo(()=>Object.entries(librarySubfolders||{}).filter(([,kind])=>kind!=='objects').map(([name])=>name),[librarySubfolders]);
const indexFolders=useMemo(()=>({objects2d:scanFolders('objects2d',allSources),materials:scanFolders('materials',allSources),templates:scanFolders('templates',allSources),resources:scanFolders('resources',allSources),tools:scanFolders('tools',allSources)}),[allSources]);
const fixedFolder=useCallback((folder:string)=>standard&&Object.keys(fixedLibraryFolders).some(name=>pathKey(joinPath(prefs.library,name))===pathKey(folder)),[standard,prefs.library]);
const index=useLibraryIndex(desktop,indexFolders,fixedFolder);
// "Map aanmaken" in a notice: makes the folder again and scans the page once more.
const createFolder=(kind:keyof typeof indexFolders)=>(folder:string)=>void invoke('create_folder',{path:folder}).then(()=>{index.refresh(kind);setFolderCheck(n=>n+1)},error=>setNotice(String(error)));
const imageMode=mode==='objects2d'||mode==='materials',fileMode=mode==='templates'||mode==='resources';
const libraryMode=mode==='browse'||mode==='search'||mode==='tools'||imageMode||fileMode;
const removedObjects=prefs.removedObjects||{};
const discardedObjects=new Set(prefs.discardedObjects);
// The example objects and parametric furniture are for the web preview only; the desktop app shows the person's own files.
const examples:Asset[]=desktop?[]:[...assets,...Object.entries(families).filter(([id])=>!assets.some(a=>a.id===id)).map(([id,f])=>({id,name:f.name,category:'Furniture',material:f.defaults.material,status:'parametric'} as Asset))];
// A model whose up axis was changed by hand is not owned for preview saving: the saved picture would show the old axis.
const allAssets=[...examples,...local,...linked.map(asset=>{const axis=prefs.linkedAxes?.[asset.id];return axis&&axis!==asset.upAxis?{...asset,upAxis:axis,owned:false}:asset})].filter(asset=>!Object.hasOwn(removedObjects,asset.id)&&!discardedObjects.has(asset.id));
async function refresh(includeSources=false){if(!desktop)return;if(includeSources)setSourceRevision(n=>n+1);if(!prefs.library)return;try{const rows=await invoke<Asset[]>('scan_library',{folder:prefs.library,exclude:libraryExclude});setLocal(rows.map(a=>({...a,localFolder:prefs.library})))}catch(e){if(!(await missingFolders([prefs.library])).size)setNotice(String(e))}}
useEffect(()=>{let active=true;setLocal([]);if(desktop&&prefs.library)invoke<Asset[]>('scan_library',{folder:prefs.library,exclude:libraryExclude}).then(rows=>{if(active)setLocal(rows.map(a=>({...a,localFolder:prefs.library})))}).catch(async e=>{if(active&&!(await missingFolders([prefs.library])).size)setNotice(String(e))});return()=>{active=false}},[desktop,prefs.library,libraryExclude]);
useEffect(()=>{if(!desktop||!prefs.library)return;const timer=window.setInterval(()=>{if(!document.hidden&&!busy)void refresh()},30000);return()=>window.clearInterval(timer)},[desktop,prefs.library,busy]);
useEffect(()=>{
 let active=true;
 if(!desktop)return;
 scanObjectFolders(prefs.library,prefs.sources,librarySubfolders,prefs.libraryKind).then(({items,errors})=>{if(active){setLinked(items);if(errors.length)setNotice(errors.join("\n"))}});
 return()=>{active=false};
},[desktop,prefs.library,prefs.sources,librarySubfolders,prefs.libraryKind,sourceRevision]);
// Folders that cannot be found are marked on the Sources page instead of printing raw OS errors.
useEffect(()=>{
 let active=true;
 if(!desktop)return;
 missingFolders(sourcePaths(prefs.library?[librarySource(prefs.library,librarySubfolders,prefs.libraryKind),...prefs.sources]:prefs.sources)).then(found=>{
  const previous=missingRef.current;
  const returned=[...previous].some(key=>!found.has(key));
  if(!active||(previous.size===found.size&&!returned))return;
  missingRef.current=found;setMissing(found);
  // A folder that is back (synced or reconnected) is scanned again straight away.
  if(returned)setSourceRevision(n=>n+1);
 });
 return()=>{active=false};
},[desktop,prefs.library,librarySubfolders,prefs.sources,sourceRevision,folderCheck]);
useEffect(()=>{if(!desktop)return;const check=()=>setFolderCheck(n=>n+1);window.addEventListener('focus',check);return()=>window.removeEventListener('focus',check)},[desktop]);
const missingCount=sourcePaths(allSources).filter(path=>path&&missing.has(pathKey(path))).length;
/** Modellen importeren takes the same route as Hernoemen en sorteren: each model is copied to 3D objecten\\<Categorie>\\<Naam>\\ with its MTL and textures, and the copy is in the logbook on Mappen, so it can be undone. */
async function importModel(){if(!prefs.library||busy)return;setBusy(true);try{const selection=await open({multiple:true,filters:[{name:'3D-modellen',extensions:['obj','3dm']}]});const chosen=Array.isArray(selection)?selection:typeof selection==='string'?[selection]:[];if(!chosen.length)return;
 const byFolder=new Map<string,string[]>();for(const path of chosen){const cut=Math.max(path.lastIndexOf('\\'),path.lastIndexOf('/'));const folder=path.slice(0,cut);byFolder.set(folder,[...(byFolder.get(folder)||[]),path.slice(cut+1)])}
 const log='import-'+Date.now();let imported=0,same=0;const failures:string[]=[];
 for(const [folder,names] of byFolder){setNotice(`Importeren uit ${folder}…`);try{
  const files=await invoke<TransferFile[]>('transfer_pick',{folder,files:names});
  const items=buildPlan(files,{path:folder,kind:'objects'}).filter(item=>item.kind==='objects');
  const results=await invoke<{from:string;status:string;message:string}[]>('transfer_copy',{library:prefs.library,log,source:folder,rows:items.flatMap(targets)});
  for(const item of items){const first=results.find(result=>result.from===item.files[0].from);if(first?.status==='gekopieerd')imported++;else if(first?.status==='identiek')same++;else failures.push(item.origin+': '+(first?.message||'niet gekopieerd'))}
 }catch(e){failures.push(folder+': '+String(e))}}
 await refresh(true);setNotice([`${imported} van ${chosen.length} modellen geïmporteerd in 3D objecten.`,same?`${same} stonden al in de bibliotheek.`:'',...failures].filter(Boolean).join('\n'))}catch(e){setNotice(String(e))}finally{setBusy(false)}}
const selectedFamily=selected&&!selected.localFolder?families[selected.id]:undefined;
const generatedModel=selected&&!selected.obj?selectedFamily:undefined;
useEffect(()=>{
 let active=true,url='';setModelUrl('');
 const load=(source:Blob)=>{if(active){url=URL.createObjectURL(source);setModelUrl(url)}};
 if(selected?.localFolder&&selected.obj)invoke<ArrayBuffer>('read_model',{folder:selected.localFolder,relative:selected.obj})
  .then(bytes=>load(new Blob([new Uint8Array(bytes)]))).catch(e=>{if(active)setNotice(String(e))});
 else if(selected&&generatedModel)load(new Blob([obj(selected.id,generatedModel.defaults)],{type:'text/plain'}));
 return()=>{active=false;if(url)URL.revokeObjectURL(url)};
},[selected?.id,selected?.localFolder,selected?.obj,selected?.version,generatedModel]);

useEffect(()=>{if(desktop&&!prefs.library)invoke<string>('library_path').then(library=>setPrefs(p=>({...p,library}))).catch(e=>setNotice(String(e)))},[desktop,prefs.library,setPrefs]);
async function linkSourceFolder(){
 setNotice("");setSourceLinkPath("");
 try{
  // The picker starts in the folder above the library, not in the folder picked last time, so a quick Selecteren does not pick a linked folder again.
  const start=prefs.library?prefs.library.replace(/[\\/]+$/,'').replace(/[\\/][^\\/]+$/,''):'';
  const path=await open({directory:true,multiple:false,defaultPath:start?await pickerStart(start):undefined});
  if(typeof path!=="string")return;
  const linked=[{path:prefs.library,kind:prefs.libraryKind||'objects'},...sources].find(folder=>folder.path&&pathKey(folder.path)===pathKey(path));
  if(linked){setNotice(`De map ${folderName(linked.path)} is al gekoppeld${linked.kind==='unassigned'?'':' aan '+libraryLabel(linked.kind)}. Kies een andere map, of wijzig de koppeling via de drie puntjes achter de map.`);return}
  setSourceLinkPath(path);setMode("sources");
 }catch(error){setNotice(String(error))}
}
useEffect(()=>{if(mode!=="sources")setSourceLinkPath("")},[mode]);
// Unpacked volumes go to Te sorteren next to the standard library, outside the libraries, and are sorted from there.
const unpackFolder=prefs.unpackFolder||(standard?joinPath(libraryParent(prefs.library),sortFolder):prefs.library?joinPath(prefs.library,'Archmodels'):'');
/** After Bibliotheek opschonen: favourites, collections, Prullenbak and up axes follow the objects to their new place, and Te sorteren is linked. */
const onTidied=useCallback((plan:TidyPlan)=>{const map=(id:string)=>plan.ids[id]||id;setPrefs(p=>{
 const sorted=joinPath(libraryParent(p.library),sortFolder);
 const sources=plan.volumes.length&&!p.sources.some(source=>pathKey(source.path)===pathKey(sorted))?[...p.sources,{path:sorted,kind:'objects' as const}]:p.sources;
 return {...p,sources,favorites:p.favorites.map(map),collections:Object.fromEntries(Object.entries(p.collections).map(([name,ids])=>[name,ids.map(map)])),
  removedObjects:p.removedObjects&&Object.fromEntries(Object.entries(p.removedObjects).map(([id,name])=>[map(id),name])),discardedObjects:p.discardedObjects?.map(map),
  linkedAxes:{...p.linkedAxes,...plan.axes},unpackFolder:p.unpackFolder&&pathKey(p.unpackFolder)===pathKey(joinPath(p.library,'Archmodels'))?undefined:p.unpackFolder};
})},[setPrefs]);
// After unpacking, Te sorteren is linked as a folder of 3D objecten, so its models show and Hernoemen en sorteren can take them into the library.
const onUnpacked=useCallback(()=>{setSourceRevision(n=>n+1);if(!standard||prefs.unpackFolder||!unpackFolder)return;void missingFolders([unpackFolder]).then(missing=>{if(!missing.size)setPrefs(p=>p.sources.some(source=>pathKey(source.path)===pathKey(unpackFolder))?p:{...p,sources:[...p.sources,{path:unpackFolder,kind:'objects'}]})})},[standard,prefs.unpackFolder,unpackFolder,setPrefs]);
// The Rhino plugin reads the library folder from the folder it shares with the app, so Rhino shows the same library.
useEffect(()=>{if(desktop&&prefs.library)invoke('share_library',{folder:prefs.library}).catch(()=>{})},[desktop,prefs.library]);
// The fixed folders of the standard library exist from the start, so the links above never point at a missing folder.
useEffect(()=>{if(standard)invoke('library_path').catch(()=>{})},[standard]);
async function chooseUnpackFolder(){try{const folder=await open({directory:true,multiple:false,defaultPath:unpackFolder?await pickerStart(unpackFolder):undefined});if(typeof folder==='string')setPrefs(p=>({...p,unpackFolder:folder}))}catch(e){setNotice(String(e))}}
async function chooseFolder(){try{const folder=await open({directory:true,multiple:false,defaultPath:prefs.library?await pickerStart(prefs.library):undefined});if(typeof folder==='string')setPrefs(p=>({...p,library:folder}))}catch(e){setNotice(String(e))}}
function removeObject(asset:Asset){
 setPrefs(p=>({...p,removedObjects:{...p.removedObjects,[asset.id]:asset.name}}));
 setSelected(null);
}
function restoreObject(id:string){
 setPrefs(p=>{const removedObjects={...p.removedObjects};delete removedObjects[id];return {...p,removedObjects}});
}
function discardObject(id:string,name:string){
 if(!window.confirm("Verwijder "+name+" definitief uit Asset Library? Het bronbestand blijft op de schijf staan."))return;
 setPrefs(p=>{
  const removedObjects={...p.removedObjects};delete removedObjects[id];
  return {...p,removedObjects,discardedObjects:[...new Set([...(p.discardedObjects||[]),id])]};
 });
}
const dialog=useRef<HTMLDialogElement>(null);useEffect(()=>{if(selected&&!dialog.current?.open)dialog.current?.showModal();else if(!selected&&dialog.current?.open)dialog.current.close()},[selected]);const visible=filterAssets(allAssets.filter(a=>catalogueFilter(a,group,sub,brand,format,series)).filter(a=>view==='all'||(view==='favorites'?prefs.favorites.includes(a.id):(prefs.collections[view.slice(2)]||[]).includes(a.id))),query,category,materialFilter,kindFilter).sort((a,b)=>sort==='name'?a.name.localeCompare(b.name):a.id.localeCompare(b.id));
const {limit,marker,hasMore}=useCatalogueBatch(visible.length,JSON.stringify([mode,query,category,group,sub,brand,format,series,sort,materialFilter,kindFilter,view]));
const ordered=visible.slice(0,limit);
/** The line under a card: the category read from the name, such as Tafels or Verlichting. */
const cardCategory=objectCategory;
/** Filters in use on the objects page, each removable on its own. */
const objectFilters=[
 query&&{label:'“'+query+'”',clear:()=>setQuery('')},
 view!=='all'&&{label:view==='favorites'?'Favorieten':view.slice(2),clear:()=>setView('all')},
 group&&{label:group,clear:()=>{setGroup('');setSub('')}},
 sub&&{label:sub,clear:()=>setSub('')},
 category&&{label:category,clear:()=>setCategory('')},
 materialFilter&&{label:materialFilter,clear:()=>setMaterialFilter('')},
 kindFilter&&{label:kindFilter,clear:()=>setKindFilter('')},
 brand&&{label:brand,clear:()=>setBrand('')},
 format&&{label:format,clear:()=>setFormat('')},
 series&&{label:series,clear:()=>setSeries('')},
].filter((filter):filter is {label:string;clear:()=>void}=>!!filter);
const objectCard=(a:Asset)=><button key={a.id} className="object" onClick={()=>setSelected(a)} draggable={!!a.localFolder&&!!(a.rhino||a.obj)} onDragStart={e=>dragFile(e,a.localFolder,a.rhino||a.obj,catalogueTitle(a.name))}><Preview asset={a}/><span className="label"><strong>{catalogueTitle(a.name)}</strong>{cardCategory(a)&&<small>{cardCategory(a)}</small>}</span></button>;
return <><header className="app-header"><button className="brand-icon" title="Asset Library" aria-label="Asset Library start" onClick={()=>setMode("browse")}><img src={logo} alt=""/></button><div className="header-controls"><details className="settings-menu"><summary title="Menu" aria-label="Menu"><Glyph kind="menu"/></summary><div className="settings-dropdown">
 {/* On a narrow window the side navigation moves into this menu. */}
 <div className="menu-libraries" role="group" aria-label="Bibliotheken">{(['tools','objects','objects2d','materials','resources','templates'] as SourceKind[]).map(kind=><Fragment key={kind}>{kind==='objects'&&<span className="menu-heading">Objecten</span>}<button className={productKinds.includes(kind)?'menu-child':undefined} aria-current={mode===kind||(kind==='objects'&&mode==='browse')?'page':undefined} onClick={e=>{openLibrary(kind);e.currentTarget.closest("details")?.removeAttribute("open")}}>{libraryLabel(kind)}</button></Fragment>)}</div>
 <button onClick={e=>{setMode("browse");e.currentTarget.closest("details")?.removeAttribute("open")}}><Glyph kind="library"/>Bibliotheek</button>
 <button onClick={e=>{setMode("sources");e.currentTarget.closest("details")?.removeAttribute("open")}}><Glyph kind="folder"/>Mappen</button>
 <button onClick={e=>{setMode("removed");e.currentTarget.closest("details")?.removeAttribute("open")}}><Glyph kind="remove"/>Prullenbak</button>
 <button onClick={e=>{setMode("settings");e.currentTarget.closest("details")?.removeAttribute("open")}}><Glyph kind="gear"/>Instellingen</button>
</div></details></div></header><div className={"app-shell"+(libraryMode?"":" no-nav")}>{libraryMode&&<Nav current={mode==='browse'?'objects':mode==='search'?'search':mode==='objects2d'||mode==='materials'||mode==='templates'||mode==='resources'||mode==='tools'?mode:''} counts={{objects:allAssets.length,objects2d:index.rows.objects2d.length,materials:index.rows.materials.length,templates:index.rows.templates.length,resources:index.rows.resources.length,tools:index.rows.tools.length}} resourceGroup={mode==='resources'?resourceGroup:''} resources={index.rows.resources} onOpenResources={group=>openLibrary('resources','',group)} query={globalQuery} onQuery={searchEverything} onOpen={kind=>openLibrary(kind)} searchRef={searchRef}/>}<div className="workspace">{desktop&&mode!=='sources'&&missingCount>0&&<Notice tone="warning" title={missingCount===1?'1 gekoppelde map is niet gevonden.':missingCount+' gekoppelde mappen zijn niet gevonden.'} detail="Een map is mogelijk verplaatst, hernoemd of nog niet gesynchroniseerd." actions={[{label:'Mappen bekijken',onClick:()=>setMode('sources')}]}/>}{notice&&<AppNotice text={notice} onClose={()=>setNotice('')}/>}{mode==='sources'?<Sources onTidied={onTidied} unpackFolder={unpackFolder} onChooseUnpackFolder={()=>void chooseUnpackFolder()} onUnpacked={onUnpacked} desktop={desktop} library={prefs.library} librarySubfolders={librarySubfolders} libraryKind={prefs.libraryKind} onLibraryKind={libraryKind=>setPrefs(p=>({...p,libraryKind}))} onLibrarySubfolders={librarySubfolders=>setPrefs(p=>({...p,librarySubfolders}))} folders={sources} missing={missing} onChange={sources=>setPrefs(p=>({...p,sources}))} onLink={()=>void linkSourceFolder()} onChooseLibrary={()=>void chooseFolder()} onUnlinkLibrary={()=>setPrefs(p=>({...p,library:'',libraryKind:undefined,librarySubfolders:undefined}))} linkPath={sourceLinkPath}/>:mode==='search'?<Search query={globalQuery} objects={filterAssets(allAssets,globalQuery,'')} images={{objects2d:index.rows.objects2d,materials:index.rows.materials}} files={{templates:index.rows.templates,resources:index.rows.resources}} tools={index.rows.tools} renderObject={objectCard} onOpen={kind=>openLibrary(kind,globalQuery)} onError={setNotice}/>:imageMode?<Textures key={mode} library={mode} rows={index.rows[mode]} removed={id=>Object.hasOwn(removedObjects,id)||discardedObjects.has(id)} onRemove={(id,name)=>setPrefs(p=>({...p,removedObjects:{...p.removedObjects,[id]:name}}))} status={index.status[mode]} problems={<ScanProblems problems={index.problems[mode]} onCreate={createFolder(mode)} onRetry={()=>index.refresh(mode)}/>} onRefresh={()=>index.refresh(mode)} hasFolders={indexFolders[mode].length>0} desktop={desktop} onLink={()=>void linkSourceFolder()} query={textureQuery} clearQuery={()=>setTextureQuery("")}/>:mode==='tools'?<Tools rows={index.rows.tools} status={index.status.tools} problems={<ScanProblems problems={index.problems.tools} onCreate={createFolder('tools')} onRetry={()=>index.refresh('tools')}/>} onRefresh={()=>index.refresh('tools')} hasFolders={indexFolders.tools.length>0} desktop={desktop} onLink={()=>void linkSourceFolder()} query={textureQuery} clearQuery={()=>setTextureQuery("")}/>:fileMode?<Files key={mode+resourceGroup} library={mode} group={mode==='resources'?resourceGroup:''} rows={index.rows[mode]} status={index.status[mode]} problems={<ScanProblems problems={index.problems[mode]} onCreate={createFolder(mode)} onRetry={()=>index.refresh(mode)}/>} onRefresh={()=>index.refresh(mode)} hasFolders={indexFolders[mode].length>0} desktop={desktop} onLink={()=>void linkSourceFolder()} query={textureQuery} clearQuery={()=>setTextureQuery("")}/>:mode==='settings'?<main className="settings-page"><div className="catalogue-toolbar"><div className="catalogue-heading"><h1>Instellingen</h1></div></div>{desktop?<Updates/>:<p>Updates zijn beschikbaar in Asset Library Desktop.</p>}</main>
:mode==='removed'?<main className="removed-objects"><h1>Prullenbak</h1>
 {Object.keys(removedObjects).length?<ul>{Object.entries(removedObjects).map(([id,name])=><li key={id}><span>{name}</span><div className="recycling-actions"><button className="icon-action" title="Terugzetten" aria-label={"Terugzetten: "+name} onClick={()=>restoreObject(id)}><Glyph kind="restore"/></button><button className="icon-action bin-delete" title="Verwijderen uit catalogus" aria-label={"Verwijder "+name} onClick={()=>discardObject(id,name)}><Glyph kind="remove"/></button></div></li>)}</ul>:<p>De prullenbak is leeg.</p>}
</main>:<main><LibraryToolbar title={group||"3D objecten"} count={visible.length} library="objects" onRefresh={desktop?()=>refresh(true):undefined} filters={objectFilters} refreshDisabled={busy||!prefs.library} onAdd={desktop?()=>void importModel():undefined} addLabel="Modellen importeren" addDisabled={busy||!prefs.library} filtersOpen={filtersOpen} onFilters={()=>{if(!filtersOpen)window.scrollTo({top:0});setFiltersOpen(!filtersOpen)}}>{desktop&&!prefs.library&&<button className="icon-action" title="Bibliotheekmap kiezen" aria-label="Bibliotheekmap kiezen" onClick={chooseFolder}><Glyph kind="folder"/></button>}</LibraryToolbar><div hidden={!filtersOpen}><aside className="sidebar"><p className="eyebrow">01 / Bibliotheek doorzoeken</p><nav className="library-tools"><select aria-label="Categorie" value={category} onChange={e=>setCategory(e.target.value)}><option value="">Alle categorieën</option>{objectCategories.filter(c=>allAssets.some(a=>objectCategory(a)===c)).map(c=><option key={c}>{c}</option>)}</select><select aria-label="Materiaal" value={materialFilter} onChange={e=>setMaterialFilter(e.target.value)}><option value="">Alle materialen</option>{[...new Set(allAssets.map(a=>a.material))].sort().map(m=><option key={m}>{m}</option>)}</select><select aria-label="Type" value={kindFilter} onChange={e=>setKindFilter(e.target.value)}><option value="">Alle typen</option>{[...new Set(allAssets.map(assetKind))].map(k=><option key={k}>{k}</option>)}</select><select aria-label="Sorteren" value={sort} onChange={e=>setSort(e.target.value)}><option value="id">Archiefnummer</option><option value="name">Naam A–Z</option></select><button onClick={()=>{setQuery("");setCategory("");setMaterialFilter("");setKindFilter("");setView("all");setGroup("");setSub("");setBrand("");setFormat("");setSeries("");setSort("id")}} className="text-action">Filters wissen</button><span role="status" aria-live="polite">{visible.length} / {allAssets.length} objecten</span><select aria-label="Weergave bibliotheek" value={view} onChange={e=>setView(e.target.value)}><option value="all">Alle objecten</option><option value="favorites">Favorieten</option>{Object.keys(prefs.collections).map(n=><option key={n} value={'c:'+n}>{n}</option>)}</select></nav></aside></div><section id="grid" className={"catalogue-grid"+viewClass(layout)} aria-label="Objectcatalogus">{ordered.map(objectCard)}{!ordered.length&&<p>Geen objecten gevonden. Probeer een andere zoekterm of wis de filters.</p>}</section>{hasMore&&<div className="catalogue-marker" ref={marker} aria-hidden="true"/>}</main>}</div></div><dialog className="object-sheet" aria-labelledby="object-title" ref={dialog} onClose={()=>setSelected(null)}>
<div className="sheet-top"><span>Asset Library</span><button className="icon-action sheet-close" title="Sluiten" aria-label="Objectdetails sluiten" onClick={()=>setSelected(null)}><Glyph kind="close"/></button></div>
{selected&&<>
 <div className="sheet-title">
  <div className="sheet-reference">{selected.linked?"Gekoppeld object":selected.localFolder?"Archief "+selected.id.slice(6,12):"Archief "+selected.id}</div>
  <h2 id="object-title">{selected.name}</h2>
 </div>
 <div className="sheet-grid">
  <div className="sheet-preview">{selected.localFolder||generatedModel?(modelUrl?<ModelViewer key={modelUrl} asset={{...selected,obj:modelUrl}} source={selected.localFolder&&selected.obj?{folder:selected.localFolder,relative:selected.obj}:undefined}/>:<p>{selected.obj||generatedModel?"Model laden…":"3DM-voorbeeld wordt nog niet ondersteund"}</p>):selected.obj?<ModelViewer key={selected.id} asset={selected}/>:<Preview asset={selected}/>}{selected.localFolder&&(selected.rhino||selected.obj)&&<div className="sheet-save"><button className="sheet-primary" onClick={()=>void saveModelAs(selected)}>Opslaan als</button></div>}</div>
  <section className="sheet-specs" aria-label="Specificaties"><h3>Specificaties</h3><dl className="technical-data">{Object.entries({category:objectCategory(selected),...metadata(selected)}).filter(([k,v])=>k in specLabels&&v!==""&&v!=="Unspecified"&&v!=="Not specified"&&v!=="Unclassified"&&!(Array.isArray(v)&&!v.length)).map(([k,v])=><div key={k}><dt>{specLabels[k]}</dt><dd>{Array.isArray(v)?v.join(" · "):String(v)}</dd></div>)}</dl>{selected.localFolder&&selected.obj&&<label className="sheet-axis">Opwaartse as model <select value={selected.upAxis??'Z'} onChange={async e=>{const axis=e.target.value==='Y'?'Y':'Z';if(selected.linked){setPrefs(p=>({...p,linkedAxes:{...p.linkedAxes,[selected.id]:axis}}));setSelected({...selected,upAxis:axis,preview:undefined});return}try{const a=await invoke<Asset>('set_up_axis',{folder:selected.localFolder,id:selected.id,axis});setSelected({...a,localFolder:selected.localFolder});await refresh()}catch(err){setNotice(String(err))}}}><option value="Y">Y-up</option><option value="Z">Z-up (Rhino)</option></select></label>}</section>
 </div>
 <div className="sheet-bottom"><button className="icon-action sheet-bin" title="Naar prullenbak" aria-label="Verwijderen uit catalogus" onClick={()=>removeObject(selected)}><Glyph kind="remove"/></button></div>
</>}</dialog></>}
createRoot(document.getElementById('root')!).render(<App/>);
