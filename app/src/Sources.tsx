import {useEffect,useRef,useState} from 'react';
import {Glyph} from './Glyph';
import {folderName,pathKey,type SourceFolder,type SourceKind} from './sourceFolders';

export function Sources({desktop,library,folders,onChange,onLink,onChooseLibrary,linkPath}:{desktop:boolean;library:string;folders:SourceFolder[];onChange:(folders:SourceFolder[])=>void;onLink:()=>void;onChooseLibrary:()=>void;linkPath:string}) {
 const [pending,setPending]=useState('');
 const dialog=useRef<HTMLDialogElement>(null);

 useEffect(()=>{if(linkPath){setPending(linkPath);dialog.current?.showModal()}},[linkPath]);

 function assign(kind:SourceKind) {
  onChange([...folders.filter(folder=>pathKey(folder.path)!==pathKey(pending)),{path:pending,kind}]);
  dialog.current?.close();
 }

 return <main className="source-library">
  <div className="catalogue-toolbar">
   <div className="catalogue-heading"><h1>Sources</h1></div>
   {desktop&&<div className="toolbar-actions"><button className="icon-action" title="Link folder" aria-label="Link folder" onClick={onLink}><Glyph kind="plus"/></button></div>}
  </div>
  {!desktop?<p>Local source browsing requires Asset Library Desktop.</p>:<>
   <ul className="source-folders" aria-label="Library folders">
    <li><Glyph kind="source-folder"/><span><strong>{library?folderName(library):'Library'}</strong><small>{library||'Folder unavailable'}</small></span><span className="source-kind">Main library</span><button className="icon-action source-unlink" title="Change main library folder" aria-label="Change main library folder" onClick={onChooseLibrary}><Glyph kind="folder"/></button></li>
    {folders.map(folder=><li key={pathKey(folder.path)}>
     <Glyph kind="source-folder"/>
     <span><strong>{folderName(folder.path)}</strong><small>{folder.path}</small></span>
     {folder.kind==='unassigned'?<button onClick={()=>{setPending(folder.path);dialog.current?.showModal()}}>Choose library</button>:<span className="source-kind">{folder.kind==='objects'?'Objects':'Textures'}</span>}
     <button className="icon-action source-unlink" title="Unlink folder" aria-label={'Unlink '+folder.path} onClick={()=>onChange(folders.filter(row=>row!==folder))}><Glyph kind="unlink"/></button>
    </li>)}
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