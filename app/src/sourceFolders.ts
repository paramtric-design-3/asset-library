import {invoke} from '@tauri-apps/api/core';
import type {Asset} from './assets';
import {categoryFolder} from './objectCategory';
export type SourceKind = 'objects' | 'objects2d' | 'materials' | 'templates' | 'resources' | 'tools';
/** The libraries under Products; Templates, Resources and Tools stand on their own. */
export const productKinds:SourceKind[]=['objects','objects2d','materials'];
export type ImageKind = 'objects2d' | 'materials';
export type FileKind = 'templates' | 'resources';
/** Grasshopper definitions and Rhino scripts. */
export type ToolKind = 'tools';
/** A linked folder. `subfolders` assigns direct subfolders (by name) to a library other than the folder's own. */
export type SourceFolder = {path:string;kind:SourceKind | 'unassigned';subfolders?:Record<string,SourceKind>};
/** A folder to scan for one library, skipping the direct subfolders that belong to another library. */
export type ScanFolder = {path:string;exclude:string[]};

export const libraries:{kind:SourceKind;label:string;noun:string}[]=[
 {kind:'tools',label:'Tools',noun:'tools'},
 {kind:'objects',label:'3D objecten',noun:'3D objecten'},
 {kind:'objects2d',label:'2D objecten',noun:'2D objecten'},
 {kind:'materials',label:'Materialen',noun:'materialen'},
 {kind:'resources',label:'Bronnen',noun:'bronnen'},
 {kind:'templates',label:'Templates',noun:'templates'},
];
/** The fixed folders of the standard library: each links to its library by name, so the link needs no setting. 3D objecten follows the library itself. */
export const fixedLibraryFolders:Record<string,SourceKind>={'2D objecten':'objects2d',Materialen:'materials',Templates:'templates',Bronnen:'resources',Tools:'tools'};
/** The subfolder links of the standard library: the saved links, with the fixed folders always linked by name. */
export function standardSubfolders(saved:Record<string,SourceKind>|undefined):Record<string,SourceKind> {
 const fixed=new Set(Object.keys(fixedLibraryFolders).map(name=>name.toLowerCase()));
 return {...Object.fromEntries(Object.entries(saved||{}).filter(([name])=>!fixed.has(name.toLowerCase()))),...fixedLibraryFolders};
}
/** The parts of Bronnen in the menu: each is a folder of that name directly under a Bronnen folder. */
export const resourceGroups=['Regelgeving','Vuistregels','Details'] as const;
/** The part of Bronnen a file belongs to: the first folder under its Bronnen folder, matched without regard to case. */
export const resourceGroup=(folder:string)=>{const top=folder.split(/[\\/]/)[0]?.toLowerCase()||'';return resourceGroups.find(name=>name.toLowerCase()===top)||''};
export const libraryLabel=(kind:SourceKind)=>libraries.find(library=>library.kind===kind)?.label||kind;

/** Earlier versions had an Objects and a Textures library; Textures is now Materialen. */
function migrateKind(kind:unknown):SourceKind|'unassigned' {
 if(kind==='textures')return 'materials';
 return libraries.some(library=>library.kind===kind)?kind as SourceKind:'unassigned';
}
export function normalizeSources(sources:SourceFolder[]):SourceFolder[] {
 return sources.filter(source=>source&&typeof source.path==='string').map(source=>{
  const subfolders=Object.fromEntries(Object.entries(source.subfolders||{}).flatMap(([name,kind])=>{
   const migrated=migrateKind(kind);
   return migrated==='unassigned'?[]:[[name,migrated]];
  }));
  return {path:source.path,kind:migrateKind(source.kind),...(Object.keys(subfolders).length?{subfolders}:{})};
 });
}

/** A folder of the library folder, as the menu shows it. */
export type TreeFolder={name:string;children:TreeFolder[]};
/** The library folder the app used to make in its own data folder (AppData\Local\com.parametricdesign.objectarchive\library). It is no longer used by itself; its files stay where they are. */
export function isStandardLibrary(path:string){return /[\\/]com\.parametricdesign\.objectarchive[\\/]library[\\/]?$/i.test(path)}
/** Path of `path` below `folder`, with forward slashes, or null when it is not inside it. */
export function below(folder:string,path:string){const root=pathKey(folder),key=pathKey(path);return key===root?'':key.startsWith(root+'/')?key.slice(root.length+1):null}
/**
 * The menu now follows the library folder itself, without links. Earlier versions had a standard library in the app's data folder
 * with folders linked to it; the folder that held the person's own files becomes the library folder. Nothing on disk changes:
 * the earlier folders stay listed on Mappen and can be chosen again.
 */
export function treeLibrary(library:string,sources:SourceFolder[]):{library:string;previous:string[]} {
 const linked=sources.map(source=>source.path).filter(path=>path&&!isStandardLibrary(path)&&folderName(path).toLowerCase()!=='te sorteren');
 const previous=[...new Set([library,...linked].filter(Boolean))];
 if(library&&!isStandardLibrary(library))return {library,previous:previous.filter(path=>pathKey(path)!==pathKey(library))};
 if(!linked.length)return {library,previous:[]};
 // A folder that was split per subfolder is the folder with the whole layout (Bronnen, Objecten, Templates, …).
 const split=sources.find(source=>linked.includes(source.path)&&(source.kind==='unassigned'||Object.keys(source.subfolders||{}).length));
 const parent=(path:string)=>path.replace(/[\\/]+$/,'').replace(/[\\/][^\\/]+$/,'');
 const sameParent=linked.length>1&&linked.every(path=>pathKey(parent(path))===pathKey(parent(linked[0])))&&parent(linked[0]).split(/[\\/]/).filter(Boolean).length>2;
 const chosen=split?.path||(sameParent?parent(linked[0]):linked[0]);
 return {library:chosen,previous:previous.filter(path=>pathKey(path)!==pathKey(chosen))};
}

export function joinPath(folder:string,name:string) {
 const separator=folder.includes('\\')||!folder.includes('/')?'\\':'/';
 return folder.replace(/[\\/]+$/,'')+separator+name;
}

/** Every folder the Sources page lists: linked folders and their assigned subfolders. */
export function sourcePaths(sources:SourceFolder[]) {
 return sources.flatMap(source=>[source.path,...Object.keys(source.subfolders||{}).map(name=>joinPath(source.path,name))]);
}

/** The folders to scan for one library: whole sources of that kind, plus subfolders assigned to it elsewhere. */
export function scanFolders(kind:SourceKind,sources:SourceFolder[]):ScanFolder[] {
 const folders=new Map<string,ScanFolder>();
 for(const source of sources){
  const subfolders=Object.entries(source.subfolders||{});
  if(source.kind===kind)folders.set(pathKey(source.path),{path:source.path,exclude:subfolders.filter(([,sub])=>sub!==kind).map(([name])=>name)});
  else for(const [name,sub] of subfolders)if(sub===kind){const path=joinPath(source.path,name);folders.set(pathKey(path),{path,exclude:[]})}
 }
 return [...folders.values()];
}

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
 if(prefs.textureFolder) sources.set(pathKey(prefs.textureFolder),{path:prefs.textureFolder,kind:'materials'});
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

/** The main library as a source: it holds 3D objects unless linked to another library, except for subfolders assigned elsewhere. */
export function librarySource(library:string,subfolders?:Record<string,SourceKind>,kind:SourceKind|'unassigned'='objects'):SourceFolder {
 return {path:library,kind,...(subfolders&&Object.keys(subfolders).length?{subfolders}:{})};
}

export async function scanObjectFolders(library:string,sources:SourceFolder[],librarySubfolders?:Record<string,SourceKind>,libraryKind?:SourceKind|'unassigned') {
 const scans=new Map<string,ScanFolder>();
 for(const scan of scanFolders('objects',library?[librarySource(library,librarySubfolders,libraryKind),...sources]:sources))scans.set(pathKey(scan.path),scan);
 // Missing folders are marked on the Sources page; scanning them would only produce raw OS errors.
 const missing=await missingFolders([...scans.values()].map(scan=>scan.path));
 for(const key of missing)scans.delete(key);
 const folders=new Map([...scans].map(([key,scan])=>[key,scan.path]));
 const results=await Promise.all([...scans.values()].map(async ({path:folder,exclude})=>{
  try {
   const [files,managed]=await Promise.all([
    invoke<ModelFile[]>('scan_sources',{folder,modelsOnly:true,exclude}),
    invoke<Asset[]>('scan_library',{folder,exclude}),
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
   // Images next to models (same name, or preview.*) are previews; they are no model files themselves.
   const images=new Map<string,ModelFile>();
   const isImage=(file:ModelFile)=>/\.(jpe?g|png|webp)$/i.test(file.name);
   const sidecars=new Map<string,ModelFile>();
   for(const file of files){
    if(isImage(file)){images.set(pathKey(file.relative).replace(/\.[^.]+$/,''),file);continue}
    if(/\.json$/i.test(file.name)){sidecars.set(pathKey(file.relative).replace(/\.[^.]+$/,''),file);continue}
    if(used.has(pathKey(file.relative)))continue;
    const stem=pathKey(file.relative).replace(/\.[^.]+$/,'');
    const group=loose.get(stem)||[];
    group.push(file);
    loose.set(stem,group);
   }
   const withSidecar:{asset:Asset;relative:string}[]=[];
   const modelsPerFolder=new Map<string,number>();
   const folderOf=(key:string)=>key.includes('/')?key.replace(/\/[^/]*$/,''):'';
   for(const stem of loose.keys()){const dir=folderOf(stem);modelsPerFolder.set(dir,(modelsPerFolder.get(dir)||0)+1)}
   for(const [stem,files] of loose){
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
    const dir=folderOf(stem);
    const image=images.get(stem)||(modelsPerFolder.get(dir)===1?images.get(dir?dir+'/preview':'preview'):undefined);
    if(image)asset.preview=image.relative;
    // Models in the standard library are the person's own: a rendered preview may be saved next to them.
    if(folder===library)asset.owned=true;
    const sidecar=sidecars.get(stem);
    if(sidecar)withSidecar.push({asset,relative:sidecar.relative});
    // Unpacked volumes are laid out as <volume>/<model>/<model>.obj: the volume is the collection.
    const parts=representative.relative.split(/[\\/]/);
    if(parts.length>=3&&!categoryFolder(parts.slice(-3,-2).join('/')+'/x'))asset.collection=parts[parts.length-3];
    models.push({asset,files,primary:false});
   }
   if(withSidecar.length){
    const texts=await invoke<(string|null)[]>('read_sidecars',{folder,paths:withSidecar.map(entry=>entry.relative)}).catch(()=>[]);
    withSidecar.forEach(({asset},index)=>{const text=texts[index];if(text)applySidecar(asset,text)});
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

/**
 * The metadata file next to an item, `<naam>.json`, in the format the tools use. Dutch and English keys are read.
 * Fields: naam, categorie, beschrijving, bron, licentie, maten, materiaal, as (Y or Z).
 */
export function applySidecar(asset:Asset,text:string) {
 let data:Record<string,unknown>;
 try{data=JSON.parse(text)}catch{return}
 if(!data||typeof data!=='object')return;
 const text_=(...keys:string[])=>{for(const key of keys){const value=data[key];if(typeof value==='string'&&value.trim())return value.trim()}return undefined};
 const name=text_('naam','name');if(name)asset.name=name;
 const category=text_('categorie','category');if(category)asset.category=category;
 const material=text_('materiaal','material');if(material)asset.material=material;
 const source=text_('bron','source');if(source)asset.source=source;
 const license=text_('licentie','license');if(license)asset.license=license;
 const dimensions=text_('maten','dimensions');if(dimensions)asset.dimensions=dimensions;
 const axis=text_('as','upAxis');if(axis==='Y'||axis==='Z')asset.upAxis=axis;
}
