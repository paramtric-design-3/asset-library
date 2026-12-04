import {useEffect,useRef,useState} from 'react';
import {open} from '@tauri-apps/plugin-dialog';
import {Glyph} from './Glyph';
import {folderName,pathKey,pickerStart,type SourceFolder,type SourceKind} from './sourceFolders';

const missingNote='Folder not found. It may have been moved, renamed or not synced yet.';

export function Sources({desktop,library,folders,missing,onChange,onLink,onChooseLibrary,linkPath}:{desktop:boolean;library:string;folders:SourceFolder[];missing:Set<string>;onChange:(folders:SourceFolder[])=>void;onLink:()=>void;onChooseLibrary:()=>void;linkPath:string}) {
 const [pending,setPending]=useState('');
 const dialog=useRef<HTMLDialogElement>(null);

 useEffect(()=>{if(linkPath){setPending(linkPath);dialog.current?.showModal()}},[linkPath]);

 function assign(kind:SourceKind) {
  onChange([...folders.filter(folder=>pathKey(folder.path)!==pathKey(pending)),{path:pending,kind}]);
  dialog.current?.close();
 }

 async function locate(folder:SourceFolder) {
  const path=await open({directory:true,multiple:false,defaultPath:await pickerStart(folder.path)}).catch(()=>null);
  if(typeof path!=='string')return;
  onChange(folders.flatMap(row=>row===folder?[{...row,path}]:pathKey(row.path)===pathKey(path)?[]:[row]));
 }
 const libraryMissing=!!library&&missing.has(pathKey(library));

 return <main className="source-library">
  <div className="catalogue-toolbar">
   <div className="catalogue-heading"><h1>Sources</h1></div>
   {desktop&&<div className="toolbar-actions"><button className="icon-action" title="Link folder" aria-label="Link folder" onClick={onLink}><Glyph kind="plus"/></button></div>}
  </div>
  {!desktop?<p>Local source browsing requires Asset Library Desktop.</p>:<>
   <ul className="source-folders" aria-label="Library folders">
    <li className={libraryMissing?'missing':undefined}><Glyph kind="source-folder"/><span><strong>{library?folderName(library):'Library'}</strong><small>{library||'Folder unavailable'}</small>{libraryMissing&&<small className="source-missing-note">{missingNote} Choose the main library folder again.</small>}</span><span className="source-kind">{libraryMissing?<span className="source-missing-label">Main library not found</span>:'Main library'}</span><button className="icon-action source-unlink" title="Change main library folder" aria-label="Change main library folder" onClick={onChooseLibrary}><Glyph kind="folder"/></button></li>
    {folders.map(folder=>{const lost=missing.has(pathKey(folder.path));return <li key={pathKey(folder.path)} className={lost?'missing':undefined}>
     <Glyph kind="source-folder"/>
     <span><strong>{folderName(folder.path)}</strong><small>{folder.path}</small>{lost&&<small className="source-missing-note">{missingNote}</small>}</span>
     {lost?<span className="source-status"><span className="source-missing-label">Not found</span><button className="source-locate" onClick={()=>void locate(folder)}>Locate…</button></span>:folder.kind==='unassigned'?<button onClick={()=>{setPending(folder.path);dialog.current?.showModal()}}>Choose library</button>:<span className="source-kind">{folder.kind==='objects'?'Objects':'Textures'}</span>}
     <button className="icon-action source-unlink" title="Unlink folder" aria-label={'Unlink '+folder.path} onClick={()=>onChange(folders.filter(row=>row!==folder))}><Glyph kind="unlink"/></button>
    </li>})}
   </ul>
   <dialog className="source-type-dialog" ref={dialog} aria-labelledby="source-type-title">
    <h2 id="source-type-title">Choose a library</h2>
    <p>{pending}</p>
    <button onClick={()=>assign('objects')}>Objects</button>
    <button onClick={()=>assign('textures')}>Textures</button>
    <button onClick={()=>dialog.current?.close()}>Cancel</button>
   </dialog>
  </>}
 </main>;
}