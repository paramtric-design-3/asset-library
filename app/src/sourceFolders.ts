import {invoke} from '@tauri-apps/api/core';
import type {Asset} from './assets';
export type SourceKind = 'objects' | 'textures';
export type SourceFolder = {path:string;kind:SourceKind | 'unassigned'};

export function pathKey(path:string) {
 return path.replace(/^\\\\\?\\UNC\\/i,'\\\\').replace(/^\\\\\?\\/,'')
  .replace(/\\/g,'/').replace(/\/+$/,'').toLowerCase();
}

export function folderName(path:string) {
 return path.split(/[\\/]/).filter(Boolean).pop() || path;
}

export function migrateSources(prefs:{library:string;textureFolder?:string}) {
 let oldPaths:unknown = null;
 try { oldPaths=JSON.parse(localStorage.getItem('archive.sourceFolders') || 'null'); } catch {}
 const legacy=localStorage.getItem('archive.sources');
 const paths=Array.isArray(oldPaths) ? oldPaths.filter((path):path is string=>typeof path==='string'&&!!path) : legacy?[legacy]:[];
 const main=paths.find(path=>/^_l[ai]brary$/i.test(folderName(path))) || prefs.library;
 const sources=new Map<string,SourceFolder>();
 for(const path of paths) sources.set(pathKey(path),{path,kind:'unassigned'});
 if(prefs.library&&pathKey(prefs.library)!==pathKey(main)) sources.set(pathKey(prefs.library),{path:prefs.library,kind:'objects'});
 if(prefs.textureFolder) sources.set(pathKey(prefs.textureFolder),{path:prefs.textureFolder,kind:'textures'});
 sources.delete(pathKey(main));
 return {library:main,sources:[...sources.values()]};
}
export async function scanObjectFolders(library:string,sources:SourceFolder[]) {
 const folders=new Map<string,string>();
 for(const source of sources) if(source.kind==='objects')folders.set(pathKey(source.path),source.path);
 if(library)folders.set(pathKey(library),library);
 const results=await Promise.all([...folders.values()].map(async folder=>{
  try {
   const [files,managed]=await Promise.all([
    invoke<{name:string;path:string;relative:string}[]>('scan_sources',{folder,modelsOnly:true}),
    invoke<Asset[]>('scan_library',{folder}),
   ]);
   const managedFiles=new Set(managed.flatMap(item=>[item.obj,item.rhino].filter((path):path is string=>!!path).map(pathKey)));
   const items:Asset[]=files.filter(file=>/\.(obj|3dm)$/i.test(file.name)&&!managedFiles.has(pathKey(file.relative))).map(file=>({
    id:'linked-'+pathKey(file.path),name:file.name.replace(/\.[^.]+$/,''),category:'Linked',material:'Unspecified',
    linked:true,localFolder:folder,status:'linked',
    ...(/\.obj$/i.test(file.name)?{obj:file.relative}:{rhino:file.relative}),
   }));
   if(folder!==library)items.push(...managed.map(item=>({...item,id:'linked-'+pathKey(folder)+'/'+item.id,linked:true,localFolder:folder})));
   return {items,error:''};
  } catch(error) {
   return {items:[],error:folder+': '+String(error)};
  }
 }));
 return {items:[...new Map(results.flatMap(result=>result.items).map(item=>[item.id,item])).values()],errors:results.map(result=>result.error).filter(Boolean)};
}
