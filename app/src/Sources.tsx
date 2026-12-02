import {useRef,useState} from 'react';
import {open} from '@tauri-apps/plugin-dialog';
import {Glyph} from './Glyph';
import {folderName,pathKey,type SourceFolder,type SourceKind} from './sourceFolders';

export function Sources({desktop,library,folders,onChange}:{desktop:boolean;library:string;folders:SourceFolder[];onChange:(folders:SourceFolder[])=>void}) {
 const [pending,setPending]=useState('');
 const [status,setStatus]=useState('');
 const dialog=useRef<HTMLDialogElement>(null);

 async function choose() {
  setStatus('');
  try {
   const path=await open({directory:true,multiple:false});
   if(typeof path!=='string') return;
   if([library,...folders.map(folder=>folder.path)].some(folder=>pathKey(folder)===pathKey(path))){
    setStatus('This folder is already listed.');
    return;
   }
   setPending(path);
   dialog.current?.showModal();
  } catch(error) {setStatus(String(error));}
 }

 function assign(kind:SourceKind) {
  onChange([...folders.filter(folder=>pathKey(folder.path)!==pathKey(pending)),{path:pending,kind}]);
  dialog.current?.close();
 }

 return <main className="source-library">
  <div className="catalogue-toolbar">
   <div className="catalogue-heading"><h1>Sources</h1></div>
   {desktop&&<button onClick={()=>void choose()}>Link folder</button>}
  </div>
  {!desktop?<p>Local source browsing requires Object Archive Desktop.</p>:<>
   <ul className="source-folders" aria-label="Library folders">
    <li><Glyph kind="folder"/><span><strong>{library?folderName(library):'Library'}</strong><small>{library||'Folder unavailable'}</small></span><span className="source-kind">Main library</span></li>
    {folders.map(folder=><li key={pathKey(folder.path)}>
     <Glyph kind="folder"/>
     <span><strong>{folderName(folder.path)}</strong><small>{folder.path}</small></span>
     {folder.kind==='unassigned'?<button onClick={()=>{setPending(folder.path);dialog.current?.showModal()}}>Choose library</button>:<span className="source-kind">{folder.kind==='objects'?'Objects':'Textures'}</span>}
     <button className="icon-action source-unlink" title="Unlink folder" aria-label={'Unlink '+folder.path} onClick={()=>onChange(folders.filter(row=>row!==folder))}><Glyph kind="unlink"/></button>
    </li>)}
   </ul>
   {status&&<p role="status">{status}</p>}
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