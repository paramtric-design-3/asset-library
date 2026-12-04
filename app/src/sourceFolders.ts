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
/** Path keys of the given folders that cannot be found on disk (moved, renamed or not synced). */
export async function missingFolders(paths:string[]) {
 const unique=[...new Set(paths.filter(Boolean))];
 if(!unique.length)return new Set<string>();
 try { return new Set((await invoke<string[]>('missing_folders',{paths:unique})).map(pathKey)); }
 catch { return new Set<string>(); }
}

/** The folder itself when it exists, otherwise its nearest existing parent: where a folder picker should open. */
export async function pickerStart(path:string) {
 const chain:string[]=[];
 let current=path.replace(/[\\/]+$/,'');
 while(current){
  chain.push(/^[a-z]:$/i.test(current)?current+'\\':current);
  const cut=Math.max(current.lastIndexOf('\\'),current.lastIndexOf('/'));
  if(cut<=0)break;
  current=current.slice(0,cut);
 }
 if(!chain.length)return undefined;
 const missing=await missingFolders(chain);
 return chain.find(folder=>!missing.has(pathKey(folder)));
}

type ModelFile = {name:string;path:string;relative:string;bytes:number};
type IndexedModel = {asset:Asset;files:ModelFile[];primary:boolean};

export async function scanObjectFolders(library:string,sources:SourceFolder[]) {
 const folders=new Map<string,string>();
 for(const source of sources) if(source.kind==='objects')folders.set(pathKey(source.path),source.path);
 if(library)folders.set(pathKey(library),library);
 // Missing folders are marked on the Sources page; scanning them would only produce raw OS errors.
 const missing=await missingFolders([...folders.values()]);
 for(const key of missing)folders.delete(key);
 const results=await Promise.all([...folders.values()].map(async folder=>{
  try {
   const [files,managed]=await Promise.all([
    invoke<ModelFile[]>('scan_sources',{folder,modelsOnly:true}),
    invoke<Asset[]>('scan_library',{folder}),
   ]);
   const byRelative=new Map(files.map(file=>[pathKey(file.relative),file]));
   const used=new Set<string>();
   const models:IndexedModel[]=managed.map(item=>{
    const primary=folder===library;
    const files=[item.obj,item.rhino].flatMap(path=>{
     if(!path)return [];
     const key=pathKey(path);
     used.add(key);
     const file=byRelative.get(key);
     return file?[file]:[];
    });
    const asset=primary?{...item,localFolder:folder}:{...item,id:'linked-'+pathKey(folder)+'/'+item.id,linked:true,localFolder:folder};
    return {asset,files,primary};
   });
   const loose=new Map<string,ModelFile[]>();
   for(const file of files){
    if(used.has(pathKey(file.relative)))continue;
    const stem=pathKey(file.relative).replace(/\.[^.]+$/,'');
    const group=loose.get(stem)||[];
    group.push(file);
    loose.set(stem,group);
   }
   for(const files of loose.values()){
    const obj=files.find(file=>/\.obj$/i.test(file.name));
    const rhino=files.find(file=>/\.3dm$/i.test(file.name));
    const representative=obj||rhino;
    if(!representative)continue;
    const name=representative.name.replace(/\.[^.]+$/,'');
    const asset:Asset={
     id:'linked-'+pathKey(representative.path),name,category:'Linked',material:'Unspecified',
     linked:true,localFolder:folder,status:'linked',obj:obj?.relative,rhino:rhino?.relative,
     upAxis:/^WF_RES_/i.test(name)?'Y':'Z',
    };
    models.push({asset,files,primary:false});
   }
   return {models,error:''};
  } catch(error) {
   return {models:[],error:folder+': '+String(error)};
  }
 }));

 const models=results.flatMap(result=>result.models);
 const errors=results.map(result=>result.error).filter(Boolean);
 const paths=new Map<string,Set<string>>();
 for(const {files} of models)for(const file of files){
  const key=file.bytes+':'+file.name.split('.').pop()?.toLowerCase();
  const candidates=paths.get(key)||new Set<string>();
  candidates.add(pathKey(file.path));
  paths.set(key,candidates);
 }
 const fingerprints=new Map<string,string>();
 await Promise.all([...folders.values()].map(async folder=>{
  const candidates=new Map<string,ModelFile>();
  for(const {asset,files} of models){
   if(asset.localFolder!==folder)continue;
   for(const file of files){
    const key=file.bytes+':'+file.name.split('.').pop()?.toLowerCase();
    if((paths.get(key)?.size||0)>1)candidates.set(pathKey(file.path),file);
   }
  }
  if(!candidates.size)return;
  const entries=[...candidates.entries()];
  try {
   const hashes=await invoke<(string|null)[]>('model_fingerprints',{folder,paths:entries.map(([,file])=>file.relative)});
   entries.forEach(([path],index)=>{if(hashes[index])fingerprints.set(path,hashes[index]);});
  } catch(error) {errors.push(folder+': '+String(error));}
 }));

 const seenIds=new Set<string>();
 const seenFiles=new Set<string>();
 const items:Asset[]=[];
 // Keep managed main-library entries first, then prefer cards with both formats.
 models.sort((a,b)=>Number(b.primary)-Number(a.primary)||b.files.length-a.files.length);
 for(const {asset,files,primary} of models){
  const keys=files.map(file=>{
   const path=pathKey(file.path);
   const hash=fingerprints.get(path);
   return hash?file.name.split('.').pop()?.toLowerCase()+':'+hash:path;
  });
  if(seenIds.has(asset.id)||(!primary&&keys.length>0&&keys.every(key=>seenFiles.has(key))))continue;
  seenIds.add(asset.id);
  keys.forEach(key=>seenFiles.add(key));
  if(!primary)items.push(asset);
 }
 return {items,errors,missing};
}
