import {useEffect,useRef,useState} from 'react';
import {invoke} from '@tauri-apps/api/core';
import {open} from '@tauri-apps/plugin-dialog';
import {Glyph} from './Glyph';
import {LinkMenu} from './LinkMenu';
import {Volumes} from './Volumes';
import {Transfer,TransferLogs,TidyLibrary} from './Transfer';
import type {TidyPlan} from './tidyPlan';
import {libraryFolders} from './transferPlan';
import {folderName,libraries,productKinds,libraryLabel,librarySource,pathKey,pickerStart,type SourceFolder,type SourceKind} from './sourceFolders';

/** The libraries in the order and grouping of the library menu: Objects with its three parts, then Templates and Resources. */
const libraryOptions=libraries.map(item=>({value:item.kind,label:item.label,group:productKinds.includes(item.kind)?'Objecten':undefined}));
const missingNote='Map niet gevonden. De map is mogelijk verplaatst, hernoemd of nog niet gesynchroniseerd.';
type Listing={names:string[]}|{error:string};

/** The library folder the app creates in its own data folder (AppData\Local\com.parametricdesign.objectarchive\library). */
export function isStandardLibrary(path:string){return /[\\/]com\.parametricdesign\.objectarchive[\\/]library[\\/]?$/i.test(path)}

export function Sources({onTidied,desktop,library,librarySubfolders,libraryKind,onLibraryKind,onLibrarySubfolders,folders,missing,onChange,onLink,onChooseLibrary,linkPath,unpackFolder,onChooseUnpackFolder,onUnpacked}:{onTidied:(plan:TidyPlan)=>void;unpackFolder:string;onChooseUnpackFolder:()=>void;onUnpacked:()=>void;desktop:boolean;library:string;librarySubfolders?:Record<string,SourceKind>;libraryKind?:SourceKind|'unassigned';onLibraryKind:(kind:SourceKind|'unassigned')=>void;onLibrarySubfolders:(subfolders:Record<string,SourceKind>)=>void;folders:SourceFolder[];missing:Set<string>;onChange:(folders:SourceFolder[])=>void;onLink:()=>void;onChooseLibrary:()=>void;linkPath:string}) {
 const [pending,setPending]=useState('');
 const main=library?librarySource(library,librarySubfolders,libraryKind):null;
 // The main library and folders split per subfolder start expanded, so their subfolders are visible.
 const [expanded,setExpanded]=useState(()=>new Set([...(main?[main]:[]),...folders].filter(folder=>folder===main||folder.kind==='unassigned'||Object.keys(folder.subfolders||{}).length).map(folder=>pathKey(folder.path))));
 const [listings,setListings]=useState<Record<string,Listing>>({});
 const dialog=useRef<HTMLDialogElement>(null);
 const [transfer,setTransfer]=useState<SourceFolder|null>(null);
 const [transfers,setTransfers]=useState(0);

 useEffect(()=>{if(linkPath){setPending(linkPath);dialog.current?.showModal()}},[linkPath]);

 // Reads the subfolders of every expanded folder; again when the folder list or the missing state changes.
 useEffect(()=>{
  let active=true;
  for(const folder of main?[main,...folders]:folders){
   const key=pathKey(folder.path);
   if(!expanded.has(key)||missing.has(key))continue;
   invoke<string[]>('list_subfolders',{folder:folder.path})
    .then(names=>({names}),error=>({error:String(error)}))
    .then(listing=>{if(active)setListings(current=>({...current,[key]:listing}))});
  }
  return()=>{active=false};
 },[folders,library,expanded,missing]);

 function update(folder:SourceFolder,next:SourceFolder) {
  onChange(folders.map(row=>row===folder?next:row));
 }

 /** Saves a folder's library and its subfolder assignments; the main library is kept in the preferences. */
 function save(folder:SourceFolder,kind:SourceKind|'unassigned',subfolders:Record<string,SourceKind>) {
  if(folder===main){onLibraryKind(kind);onLibrarySubfolders(subfolders);return}
  update(folder,{path:folder.path,kind,...(Object.keys(subfolders).length?{subfolders}:{})});
 }

 // A folder and its subfolders never overlap: either the folder is linked as a whole, or its subfolders are linked one by one.
 function setKind(folder:SourceFolder,kind:SourceKind|'unassigned') {
  // Linking the folder as a whole drops the links of its subfolders, so no files are indexed twice.
  save(folder,kind,kind==='unassigned'?folder.subfolders||{}:{});
  if(kind==='unassigned')setExpanded(current=>new Set(current).add(pathKey(folder.path)));
 }

 function setSubfolder(folder:SourceFolder,name:string,kind:SourceKind|'') {
  const subfolders={...folder.subfolders};
  delete subfolders[name];
  if(!kind){save(folder,folder.kind,subfolders);return}
  subfolders[name]=kind;
  // Linking a subfolder drops the link of the folder above it. Subfolders that followed the folder keep its library as their own link.
  if(folder.kind!=='unassigned'){
   const listing=listings[pathKey(folder.path)];
   const names=listing&&'names' in listing?listing.names:[];
   for(const other of names)if(!Object.keys(subfolders).some(key=>key.toLowerCase()===other.toLowerCase()))subfolders[other]=folder.kind;
  }
  save(folder,'unassigned',subfolders);
 }

 function toggle(folder:SourceFolder) {
  const key=pathKey(folder.path);
  setExpanded(current=>{const next=new Set(current);if(next.has(key))next.delete(key);else next.add(key);return next});
 }

 function assign(kind:SourceKind|'unassigned') {
  onChange([...folders.filter(folder=>pathKey(folder.path)!==pathKey(pending)),{path:pending,kind}]);
  if(kind==='unassigned'||kind==='objects')setExpanded(current=>new Set(current).add(pathKey(pending)));
  dialog.current?.close();
 }

 async function locate(folder:SourceFolder) {
  const path=await open({directory:true,multiple:false,defaultPath:await pickerStart(folder.path)}).catch(()=>null);
  if(typeof path!=='string')return;
  onChange(folders.flatMap(row=>row===folder?[{...row,path}]:pathKey(row.path)===pathKey(path)?[]:[row]));
 }
 const libraryMissing=!!library&&missing.has(pathKey(library));
 const canTransfer=desktop&&!!library&&!libraryMissing;

 /** After a transfer, the library's new folders (3D objecten, Materialen, …) are linked to their library. */
 function transferred(kinds:SourceKind[]) {
  const own=libraryKind||'objects';
  const next={...librarySubfolders};
  for(const [name,kind] of Object.entries(libraryFolders(kinds))){
   const existing=Object.keys(next).find(key=>key.toLowerCase()===name.toLowerCase());
   if(existing)delete next[existing];
   if(kind!==own)next[name]=kind;
  }
  onLibrarySubfolders(next);
  setTransfers(n=>n+1);
  onUnpacked();
 }

 if(transfer&&canTransfer)return <Transfer source={transfer} library={library} onClose={()=>setTransfer(null)} onDone={transferred} onUnlink={()=>{onChange(folders.filter(row=>pathKey(row.path)!==pathKey(transfer.path)));setTransfer(null)}}/>;

 function subfolderRows(folder:SourceFolder) {
  const listing=listings[pathKey(folder.path)];
  if(!listing)return <li className="source-subfolder-note"><small>Submappen lezen…</small></li>;
  if('error' in listing)return <li className="source-subfolder-note"><small>Submappen konden niet worden gelezen: {listing.error}</small></li>;
  const assigned=folder.subfolders||{};
  const present=new Set(listing.names.map(name=>name.toLowerCase()));
  const gone=Object.keys(assigned).filter(name=>!present.has(name.toLowerCase()));
  if(!listing.names.length&&!gone.length)return <li className="source-subfolder-note"><small>Deze map heeft geen submappen.</small></li>;
  const inherit=folder.kind==='unassigned'?'Niet gekoppeld':'Zelfde als map ('+libraryLabel(folder.kind)+')';
  const options=[{value:'',label:inherit},...libraryOptions];
  return <>
   {listing.names.map(name=>{
    const own=Object.entries(assigned).find(([key])=>key.toLowerCase()===name.toLowerCase());
    // Only a subfolder with its own library shows the link icon; the others show it on hover.
    return <li key={name} className={own?'source-own':'source-inherit'}>
     <span><strong><Glyph kind="folder"/>{name}</strong></span>
     <LinkMenu label={'Bibliotheek voor '+name} value={own?.[1]||''} linked={!!own||folder.kind!=='unassigned'} options={options} onChange={value=>setSubfolder(folder,own?.[0]||name,value as SourceKind|'')}/>
    </li>;
   })}
   {gone.map(name=><li key={name} className="missing">
    <span><strong><Glyph kind="folder"/>{name}</strong><small className="source-missing-note">{missingNote}</small></span>
    <button className="icon-action source-unlink" title="Koppeling verwijderen" aria-label={'Koppeling verwijderen voor '+name} onClick={()=>setSubfolder(folder,name,'')}><Glyph kind="unlink"/></button>
   </li>)}
  </>;
 }

 return <main className="source-library">
  <div className="catalogue-toolbar">
   <div className="catalogue-heading"><h1>Mappen</h1></div>
   {desktop&&<div className="toolbar-actions">{canTransfer&&folders.filter(folder=>!missing.has(pathKey(folder.path))).length>0&&<SortButton folders={folders.filter(folder=>!missing.has(pathKey(folder.path)))} onPick={setTransfer}/>}<button className="icon-action" title="Map koppelen" aria-label="Map koppelen" onClick={onLink}><Glyph kind="plus"/></button></div>}
  </div>
  {!desktop?<p>Lokale mappen werken alleen in Asset Library Desktop.</p>:<>
   <ul className="source-folders" aria-label="Bibliotheekmappen">
    {(()=>{const standard=isStandardLibrary(library),shown=!!main&&!standard&&expanded.has(pathKey(library))&&!libraryMissing;return <li className={'source-row'+(libraryMissing?' missing':'')+(standard?' source-standard':'')}>
     <span className="source-main">
      <span><strong>{main&&!libraryMissing&&!standard?<button type="button" className="source-expand" aria-expanded={shown} title={shown?'Submappen verbergen':'Submappen tonen'} aria-label={(shown?'Submappen verbergen van ':'Submappen tonen van ')+folderName(library)} onClick={()=>toggle(main)}><span className="library-chevron" aria-hidden="true"/></button>:<span className="tree-space" aria-hidden="true"/>}<Glyph kind="folder"/>{standard?'Standaard bibliotheek':library?folderName(library):'Map'}</strong><small>{library||'Map niet beschikbaar'}</small>{libraryMissing&&<small className="source-missing-note">{missingNote} Kies de map opnieuw.</small>}</span>
     </span>
     {standard&&!libraryMissing?null:libraryMissing||!main?<span className="source-status"><span className="source-missing-label">Niet gevonden</span><button className="source-locate" onClick={onChooseLibrary}>Zoeken…</button></span>:<LinkMenu label={'Bibliotheek voor '+folderName(library)} value={main.kind==='unassigned'?'':main.kind} linked={main.kind!=='unassigned'} quiet={main.kind==='unassigned'&&!!Object.keys(main.subfolders||{}).length} options={libraryOptions} onChange={value=>setKind(main,(value||'unassigned') as SourceKind|'unassigned')} onRelocate={onChooseLibrary} dots hideLink={!!Object.keys(main.subfolders||{}).length}/>}
     {shown&&main&&<ul className="source-subfolders" aria-label={"Submappen van "+folderName(library)}>{subfolderRows(main)}</ul>}
    </li>})()}
    {folders.map(folder=>{
     const key=pathKey(folder.path),lost=missing.has(key),shown=expanded.has(key)&&!lost;
     // Templates, Resources and Tools are not split per subfolder, so their rows only need the link icon.
     const fileLibrary=folder.kind==='templates'||folder.kind==='resources'||folder.kind==='tools';
     const unlink=()=>onChange(folders.filter(row=>row!==folder));
     return <li key={key} className={'source-row'+(lost?' missing':'')}>
      <span className="source-main">
       <span><strong>{!fileLibrary&&!lost?<button type="button" className="source-expand" aria-expanded={shown} title={shown?'Submappen verbergen':'Submappen tonen'} aria-label={(shown?'Submappen verbergen van ':'Submappen tonen van ')+folderName(folder.path)} onClick={()=>toggle(folder)}><span className="library-chevron" aria-hidden="true"/></button>:<span className="tree-space" aria-hidden="true"/>}<Glyph kind="folder"/>{folderName(folder.path)}</strong><small>{folder.path}</small>{lost&&<small className="source-missing-note">{missingNote}</small>}</span>
      </span>
      {lost?<span className="source-status"><span className="source-missing-label">Niet gevonden</span><button className="source-locate" onClick={()=>void locate(folder)}>Zoeken…</button><button className="icon-action source-unlink" title="Map ontkoppelen" aria-label={'Ontkoppel '+folder.path} onClick={unlink}><Glyph kind="unlink"/></button></span>:
       <LinkMenu label={'Bibliotheek voor '+folderName(folder.path)} value={folder.kind==='unassigned'?'':folder.kind} linked={folder.kind!=='unassigned'} quiet={folder.kind==='unassigned'&&!!Object.keys(folder.subfolders||{}).length} options={libraryOptions} onChange={value=>setKind(folder,(value||'unassigned') as SourceKind|'unassigned')} onRelocate={()=>void locate(folder)} onUnlink={unlink} dots hideLink={!!Object.keys(folder.subfolders||{}).length}/>}
      {shown&&!fileLibrary&&<ul className="source-subfolders" aria-label={'Submappen van '+folderName(folder.path)}>{subfolderRows(folder)}</ul>}
     </li>;
    })}
   </ul>
   {canTransfer&&isStandardLibrary(library)&&<TidyLibrary library={library} revision={transfers} onTidied={plan=>{onTidied(plan);setTransfers(n=>n+1);onUnpacked()}}/>}
   {canTransfer&&<TransferLogs library={library} revision={transfers} onUndone={onUnpacked}/>}
   <Volumes folders={[...(library&&!libraryMissing?[library]:[]),...folders.filter(folder=>!missing.has(pathKey(folder.path))).map(folder=>folder.path)]} destination={unpackFolder} onChooseDestination={onChooseUnpackFolder} onUnpacked={onUnpacked}/>
   <dialog className="source-type-dialog" ref={dialog} aria-labelledby="source-type-title">
    <h2 id="source-type-title">Kies een bibliotheek</h2>
    <p>{pending}</p>
    <div className="source-type-options">
     <button onClick={()=>assign('objects')}>Objecten</button>
     <button onClick={()=>assign('templates')}>Templates</button>
     <button onClick={()=>assign('resources')}>Bronnen</button>
     <button onClick={()=>assign('tools')}>Tools</button>
    </div>
   </dialog>
  </>}
 </main>;
}

/** Hernoemen en sorteren as a plain button: with one linked folder it opens it, with more it first asks which. */
function SortButton({folders,onPick}:{folders:SourceFolder[];onPick:(folder:SourceFolder)=>void}) {
 const menu=useRef<HTMLDetailsElement>(null);
 const title='Bestanden uit een gekoppelde map hernoemen en per bibliotheek en categorie in de standaard bibliotheek zetten';
 if(folders.length===1)return <button type="button" className="sort-button" title={title} onClick={()=>onPick(folders[0])}>Hernoemen en sorteren</button>;
 return <details className="link-menu sort-menu" ref={menu} onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget))e.currentTarget.open=false}}>
  <summary className="sort-button" title={title}>Hernoemen en sorteren</summary>
  <div className="settings-dropdown link-options" role="menu">
   <div className="link-section">
    <span className="link-heading" role="presentation">Kies een map</span>
    {folders.map(folder=><button key={folder.path} type="button" role="menuitem" title={folder.path} onClick={()=>{if(menu.current)menu.current.open=false;onPick(folder)}}>{folderName(folder.path)}</button>)}
   </div>
  </div>
 </details>;
}
