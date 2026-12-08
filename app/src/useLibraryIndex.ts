import {useCallback,useEffect,useState} from 'react';
import {invoke} from '@tauri-apps/api/core';
import {splitMap} from './transferPlan';
import type {ScanProblem} from './Notice';
import {libraryLabel,missingFolders,pathKey,type FileKind,type ImageKind,type ScanFolder,type ToolKind} from './sourceFolders';

/** A picture, or a texture set: then `relative` is its colour map and `maps` lists every map of the set. */
export type ImageItem={name:string;relative:string;category:string;bytes:number;folder:string;maps?:TextureMap[]};
export type TextureMap={suffix:string;relative:string;bytes:number};
export type FileItem={name:string;relative:string;folder:string;extension:string;bytes:number;root:string};
/** A Grasshopper definition or Rhino script, with the metadata from the JSON file next to it. */
export type ToolItem=FileItem&{description:string;category:string;author:string;version:string;inputs:string[];plugins:string[];rhino:string;preview?:string};
type Kinds=ImageKind|FileKind|ToolKind;
type Rows={[K in ImageKind]:ImageItem[]}&{[K in FileKind]:FileItem[]}&{tools:ToolItem[]};
const kinds:Kinds[]=['objects2d','materials','templates','resources','tools'];
const empty=():Rows=>({objects2d:[],materials:[],templates:[],resources:[],tools:[]});

/** Scans the image and file libraries once, so their pages and the search share one index. */
/** `fixed` tells which folders belong to the fixed layout of the standard library: when one is missing, the page says so. */
export function useLibraryIndex(desktop:boolean,folders:Record<Kinds,ScanFolder[]>,fixed?:(folder:string)=>boolean) {
 const [rows,setRows]=useState<Rows>(empty);
 const [status,setStatus]=useState<Record<Kinds,string>>({objects2d:'',materials:'',templates:'',resources:'',tools:''});
 const [problems,setProblems]=useState<Record<Kinds,ScanProblem[]>>({objects2d:[],materials:[],templates:[],resources:[],tools:[]});
 const [revision,setRevision]=useState<Record<Kinds,number>>({objects2d:0,materials:0,templates:0,resources:0,tools:0});
 const refresh=useCallback((kind:Kinds)=>setRevision(current=>({...current,[kind]:current[kind]+1})),[]);

 for(const kind of kinds){
  const list=folders[kind],key=JSON.stringify(list);
  // eslint-disable-next-line react-hooks/rules-of-hooks -- fixed number of kinds, same order every render
  useEffect(()=>{
   let active=true;
   setRows(current=>({...current,[kind]:[]}));
   if(!desktop||!list.length){setStatus(current=>({...current,[kind]:''}));setProblems(current=>({...current,[kind]:[]}));return}
   setStatus(current=>({...current,[kind]:'Scannen van '+libraryLabel(kind).toLowerCase()+'…'}));
   const image=kind==='objects2d'||kind==='materials';
   Promise.all(list.map(async ({path:folder,exclude})=>{
    const scan=async():Promise<(ImageItem|FileItem)[]>=>image
     ?(await invoke<Omit<ImageItem,'folder'>[]>('scan_textures',{folder,exclude})).map(item=>({...item,folder}))
     :(await invoke<Omit<FileItem,'root'>[]>(kind==='tools'?'scan_tools':'scan_files',{folder,exclude})).map(item=>({...item,root:folder}));
    try{return {found:await scan(),problem:null}}
    catch(first){
     // A linked folder that is gone is marked on Mappen; only the fixed folders of the library (Materialen, …) are reported here, with a button to make them again.
     if((await missingFolders([folder])).size)return {found:[],problem:fixed?.(folder)?{folder,error:String(first)}:null};
     // The folder is there now: it was made at start while this scan ran, or a subfolder changed during the scan. One more try.
     try{return {found:await scan(),problem:null}}
     catch(error){return {found:[],problem:{folder,error:String(error)}}}
    }
   })).then(results=>{
    if(!active)return;
    const all=results.flatMap(result=>result.found);
    const unique=[...new Map(all.map(item=>[pathKey(('root' in item?item.root:item.folder)+'/'+item.relative),item])).values()];
    setRows(current=>({...current,[kind]:kind==='materials'?textureSets(unique as ImageItem[]):unique}));
    setStatus(current=>({...current,[kind]:''}));
    setProblems(current=>({...current,[kind]:results.flatMap(result=>result.problem?[result.problem]:[])}));
   });
   return()=>{active=false};
  },[desktop,key,revision[kind]]);
 }
 return {rows,status,problems,refresh};
}

/** Every word of the query appears in one of the texts. */
export function matches(query:string,...texts:string[]) {
 const haystack=texts.join(' ').toLowerCase();
 return query.toLowerCase().split(/\s+/).filter(Boolean).every(word=>haystack.includes(word));
}

const mapOrder=['Color','Normal','Roughness','Glossiness','Specular','Metallic','Displacement','Bump','AO','Opacity','Emissive','Translucency','Cavity'];
/** Two or more maps with the same base name in one folder, such as Eiken_Color.jpg and Eiken_Normal.jpg, become one item: one tile per set. */
export function textureSets(items:ImageItem[]):ImageItem[] {
 const sets=new Map<string,{base:string;items:{item:ImageItem;suffix:string}[]}>();
 for(const item of items){
  const stem=item.relative.split(/[\\/]/).pop()!.replace(/\.[^.]+$/,'');
  const split=splitMap(stem);if(!split||!split.base)continue;
  const dir=item.relative.split(/[\\/]/).slice(0,-1).join('/');
  const key=pathKey(item.folder+'/'+dir+'/'+split.base);
  const set=sets.get(key)||{base:split.base,items:[]};set.items.push({item,suffix:split.suffix});sets.set(key,set);
 }
 const grouped=new Map<ImageItem,ImageItem|null>();
 for(const set of sets.values()){
  if(set.items.length<2)continue;
  const sorted=[...set.items].sort((a,b)=>(mapOrder.indexOf(a.suffix)+99)%99-(mapOrder.indexOf(b.suffix)+99)%99||a.item.relative.localeCompare(b.item.relative));
  const main=sorted[0].item;
  const merged:ImageItem={...main,name:set.base.replace(/[_]+/g,' ').trim()||main.name,bytes:sorted.reduce((sum,{item})=>sum+item.bytes,0),maps:sorted.map(({item,suffix})=>({suffix,relative:item.relative,bytes:item.bytes}))};
  sorted.forEach(({item},index)=>grouped.set(item,index?null:merged));
 }
 return items.flatMap(item=>{const found=grouped.get(item);return found===undefined?[item]:found?[found]:[]});
}
