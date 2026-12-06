import {useEffect,useRef,useState} from 'react';
import {invoke} from '@tauri-apps/api/core';
import {open} from '@tauri-apps/plugin-dialog';
import {Glyph} from './Glyph';
import {LinkMenu} from './LinkMenu';
import {Volumes} from './Volumes';
import {folderName,libraries,productKinds,libraryLabel,librarySource,pathKey,pickerStart,type SourceFolder,type SourceKind} from './sourceFolders';

/** The libraries in the order and grouping of the library menu: Objects with its three parts, then Templates and Resources. */
const libraryOptions=libraries.map(item=>({value:item.kind,label:item.label,group:productKinds.includes(item.kind)?'Objects':undefined}));
const missingNote='Folder not found. It may have been moved, renamed or not synced yet.';
type Listing={names:string[]}|{error:string};

export function Sources({desktop,library,librarySubfolders,libraryKind,onLibraryKind,onLibrarySubfolders,folders,missing,onChange,onLink,onChooseLibrary,linkPath,unpackFolder,onChooseUnpackFolder,onUnpacked}:{unpackFolder:string;onChooseUnpackFolder:()=>void;onUnpacked:()=>void;desktop:boolean;library:string;librarySubfolders?:Record<string,SourceKind>;libraryKind?:SourceKind;onLibraryKind:(kind:SourceKind)=>void;onLibrarySubfolders:(subfolders:Record<string,SourceKind>)=>void;folders:SourceFolder[];missing:Set<string>;onChange:(folders:SourceFolder[])=>void;onLink:()=>void;onChooseLibrary:()=>void;linkPath:string}) {
 const [pending,setPending]=useState('');
 const main=library?librarySource(library,librarySubfolders,libraryKind):null;
 // The main library and folders split per subfolder start expanded, so their subfolders are visible.
 const [expanded,setExpanded]=useState(()=>new Set([...(main?[main]:[]),...folders].filter(folder=>folder===main||folder.kind==='unassigned'||Object.keys(folder.subfolders||{}).length).map(folder=>pathKey(folder.path))));
 const [listings,setListings]=useState<Record<string,Listing>>({});
 const dialog=useRef<HTMLDialogElement>(null);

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

 function setKind(folder:SourceFolder,kind:SourceKind|'unassigned') {
  // A subfolder that now matches its folder needs no assignment of its own.
  const subfolders=Object.fromEntries(Object.entries(folder.subfolders||{}).filter(([,sub])=>sub!==kind));
  if(folder===main&&kind!=='unassigned'){onLibraryKind(kind);onLibrarySubfolders(subfolders);return}
  update(folder,{path:folder.path,kind,...(Object.keys(subfolders).length?{subfolders}:{})});
  if(kind==='unassigned')setExpanded(current=>new Set(current).add(pathKey(folder.path)));
 }

 function setSubfolder(folder:SourceFolder,name:string,kind:SourceKind|'') {
  const subfolders={...folder.subfolders};
  delete subfolders[name];
  if(kind&&kind!==folder.kind)subfolders[name]=kind;
  if(folder===main){onLibrarySubfolders(subfolders);return}
  update(folder,{path:folder.path,kind:folder.kind,...(Object.keys(subfolders).length?{subfolders}:{})});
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

 function subfolderRows(folder:SourceFolder) {
  const listing=listings[pathKey(folder.path)];
  if(!listing)return <li className="source-subfolder-note"><small>Reading subfolders…</small></li>;
  if('error' in listing)return <li className="source-subfolder-note"><small>Subfolders could not be read: {listing.error}</small></li>;
  const assigned=folder.subfolders||{};
  const present=new Set(listing.names.map(name=>name.toLowerCase()));
  const gone=Object.keys(assigned).filter(name=>!present.has(name.toLowerCase()));
  if(!listing.names.length&&!gone.length)return <li className="source-subfolder-note"><small>This folder has no subfolders.</small></li>;
  const inherit=folder.kind==='unassigned'?'Not linked':'Same as folder ('+libraryLabel(folder.kind)+')';
  const options=[{value:'',label:inherit},...libraryOptions];
  return <>
   {listing.names.map(name=>{
    const own=Object.entries(assigned).find(([key])=>key.toLowerCase()===name.toLowerCase());
    return <li key={name}>
     <span><strong>{name}</strong></span>
     <LinkMenu label={'Library for '+name} value={own?.[1]||''} linked={!!own||folder.kind!=='unassigned'} options={options} onChange={value=>setSubfolder(folder,own?.[0]||name,value as SourceKind|'')}/>
    </li>;
   })}
   {gone.map(name=><li key={name} className="missing">
    <span><strong>{name}</strong><small className="source-missing-note">{missingNote}</small></span>
    <button className="icon-action source-unlink" title="Remove assignment" aria-label={'Remove assignment for '+name} onClick={()=>setSubfolder(folder,name,'')}><Glyph kind="unlink"/></button>
   </li>)}
  </>;
 }

 return <main className="source-library">
  <div className="catalogue-toolbar">
   <div className="catalogue-heading"><h1>Sources</h1></div>
   {desktop&&<div className="toolbar-actions"><button className="icon-action" title="Link folder" aria-label="Link folder" onClick={onLink}><Glyph kind="plus"/></button></div>}
  </div>
  {!desktop?<p>Local source browsing requires Asset Library Desktop.</p>:<>
   <ul className="source-folders" aria-label="Library folders">
    {(()=>{const shown=!!main&&expanded.has(pathKey(library))&&!libraryMissing;return <li className={'source-row'+(libraryMissing?' missing':'')}>
     <span className="source-main">
      <button className="icon-action source-folder" title="Change folder" aria-label={"Change folder for "+(library?folderName(library):"the library")} onClick={onChooseLibrary}><Glyph kind="folder"/></button>
      <span><strong>{library?folderName(library):'Folder'}</strong><small>{library||'Folder unavailable'}</small>{libraryMissing&&<small className="source-missing-note">{missingNote} Choose the folder again.</small>}</span>
     </span>
     {libraryMissing||!main?<span className="source-status"><span className="source-missing-label">Not found</span></span>:<LinkMenu label={'Library for '+folderName(library)} value={main.kind} linked options={libraryOptions} onChange={value=>setKind(main,value as SourceKind)}/>}
     <button type="button" className="source-expand" aria-expanded={shown} disabled={!main||libraryMissing} title={shown?'Hide subfolders':'Show subfolders'} aria-label={(shown?'Hide subfolders of ':'Show subfolders of ')+folderName(library)} onClick={()=>main&&toggle(main)}><span className="library-chevron" aria-hidden="true"/></button>
     {shown&&main&&<ul className="source-subfolders" aria-label={"Subfolders of "+folderName(library)}>{subfolderRows(main)}</ul>}
    </li>})()}
    {folders.map(folder=>{
     const key=pathKey(folder.path),lost=missing.has(key),shown=expanded.has(key)&&!lost;
     // Templates and Resources are not split per subfolder, so their rows only need the link icon.
     const fileLibrary=folder.kind==='templates'||folder.kind==='resources';
     const unlink=()=>onChange(folders.filter(row=>row!==folder));
     return <li key={key} className={'source-row'+(lost?' missing':'')}>
      <span className="source-main">
       <button className="icon-action source-folder" title="Change folder" aria-label={'Change folder for '+folderName(folder.path)} onClick={()=>void locate(folder)}><Glyph kind="folder"/></button>
       <span><strong>{folderName(folder.path)}</strong><small>{folder.path}</small>{lost&&<small className="source-missing-note">{missingNote}</small>}</span>
      </span>
      {lost?<span className="source-status"><span className="source-missing-label">Not found</span><button className="source-locate" onClick={()=>void locate(folder)}>Locate…</button><button className="icon-action source-unlink" title="Unlink folder" aria-label={'Unlink '+folder.path} onClick={unlink}><Glyph kind="unlink"/></button></span>:
       <LinkMenu label={'Library for '+folderName(folder.path)} value={folder.kind==='unassigned'?'':folder.kind} linked={folder.kind!=='unassigned'} options={libraryOptions} onChange={value=>setKind(folder,(value||'unassigned') as SourceKind|'unassigned')} onUnlink={unlink}/>}
      {fileLibrary?<span className="source-spacer" aria-hidden="true"/>:<button type="button" className="source-expand" aria-expanded={shown} disabled={lost} title={shown?'Hide subfolders':'Show subfolders'} aria-label={(shown?'Hide subfolders of ':'Show subfolders of ')+folderName(folder.path)} onClick={()=>toggle(folder)}><span className="library-chevron" aria-hidden="true"/></button>}
      {shown&&!fileLibrary&&<ul className="source-subfolders" aria-label={'Subfolders of '+folderName(folder.path)}>{subfolderRows(folder)}</ul>}
     </li>;
    })}
   </ul>
   <Volumes folders={[...(library&&!libraryMissing?[library]:[]),...folders.filter(folder=>!missing.has(pathKey(folder.path))).map(folder=>folder.path)]} destination={unpackFolder} onChooseDestination={onChooseUnpackFolder} onUnpacked={onUnpacked}/>
   <dialog className="source-type-dialog" ref={dialog} aria-labelledby="source-type-title">
    <h2 id="source-type-title">Choose a library</h2>
    <p>{pending}</p>
    <div className="source-type-options">
     <button onClick={()=>assign('objects')}>Objects<small>3D objecten, 2D objecten and Materialen; split per subfolder with the link icon</small></button>
     <button onClick={()=>assign('templates')}>Templates</button>
     <button onClick={()=>assign('resources')}>Resources</button>
    </div>
    <button className="source-type-cancel" onClick={()=>dialog.current?.close()}>Cancel</button>
   </dialog>
  </>}
 </main>;
}
