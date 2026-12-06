import {useCallback,useEffect,useState} from 'react';
import {invoke} from '@tauri-apps/api/core';
import {libraryLabel,missingFolders,pathKey,type FileKind,type ImageKind,type ScanFolder,type ToolKind} from './sourceFolders';

export type ImageItem={name:string;relative:string;category:string;bytes:number;folder:string};
export type FileItem={name:string;relative:string;folder:string;extension:string;bytes:number;root:string};
/** A Grasshopper definition or Rhino script, with the metadata from the JSON file next to it. */
export type ToolItem=FileItem&{description:string;category:string;author:string;version:string;inputs:string[];plugins:string[];rhino:string;preview?:string};
type Kinds=ImageKind|FileKind|ToolKind;
type Rows={[K in ImageKind]:ImageItem[]}&{[K in FileKind]:FileItem[]}&{tools:ToolItem[]};
const kinds:Kinds[]=['objects2d','materials','templates','resources','tools'];
const empty=():Rows=>({objects2d:[],materials:[],templates:[],resources:[],tools:[]});

/** Scans the image and file libraries once, so their pages and the search share one index. */
export function useLibraryIndex(desktop:boolean,folders:Record<Kinds,ScanFolder[]>) {
 const [rows,setRows]=useState<Rows>(empty);
 const [status,setStatus]=useState<Record<Kinds,string>>({objects2d:'',materials:'',templates:'',resources:'',tools:''});
 const [revision,setRevision]=useState<Record<Kinds,number>>({objects2d:0,materials:0,templates:0,resources:0,tools:0});
 const refresh=useCallback((kind:Kinds)=>setRevision(current=>({...current,[kind]:current[kind]+1})),[]);

 for(const kind of kinds){
  const list=folders[kind],key=JSON.stringify(list);
  // eslint-disable-next-line react-hooks/rules-of-hooks -- fixed number of kinds, same order every render
  useEffect(()=>{
   let active=true;
   setRows(current=>({...current,[kind]:[]}));
   if(!desktop||!list.length){setStatus(current=>({...current,[kind]:''}));return}
   setStatus(current=>({...current,[kind]:'Scannen van '+libraryLabel(kind).toLowerCase()+'…'}));
   const image=kind==='objects2d'||kind==='materials';
   Promise.all(list.map(async ({path:folder,exclude})=>{
    try{
     const found:(ImageItem|FileItem)[]=image
      ?(await invoke<Omit<ImageItem,'folder'>[]>('scan_textures',{folder,exclude})).map(item=>({...item,folder}))
      :(await invoke<Omit<FileItem,'root'>[]>(kind==='tools'?'scan_tools':'scan_files',{folder,exclude})).map(item=>({...item,root:folder}));
     return {found,error:''};
    }catch(error){return {found:[],error:(await missingFolders([folder])).size?'':folder+': '+String(error)}}
   })).then(results=>{
    if(!active)return;
    const all=results.flatMap(result=>result.found);
    const unique=[...new Map(all.map(item=>[pathKey(('root' in item?item.root:item.folder)+'/'+item.relative),item])).values()];
    setRows(current=>({...current,[kind]:unique}));
    setStatus(current=>({...current,[kind]:results.map(result=>result.error).filter(Boolean).join('\n')}));
   });
   return()=>{active=false};
  },[desktop,key,revision[kind]]);
 }
 return {rows,status,refresh};
}

/** Every word of the query appears in one of the texts. */
export function matches(query:string,...texts:string[]) {
 const haystack=texts.join(' ').toLowerCase();
 return query.toLowerCase().split(/\s+/).filter(Boolean).every(word=>haystack.includes(word));
}
