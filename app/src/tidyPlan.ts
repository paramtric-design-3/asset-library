/**
 * Bibliotheek opschonen: moves the old layout of the standard library into the fixed layout.
 * Objects from the old Modellen importeren (a folder "<Naam> - <hash>" with metadata.json) go to
 * 3D objecten\<Categorie>\<Naam>\, their metadata to <Naam>.json, the rest of the old folder to
 * .asset-library\oude indeling\. Unpacked volumes in Archmodels go to Te sorteren next to the library.
 */
import {invoke} from '@tauri-apps/api/core';
import type {Asset} from './assets';
import {categoryOf,cleanName,safeName} from './transferPlan';
import {folderName,pathKey} from './sourceFolders';

export type TidyRow={from:string;to:string;text?:string};
export type TidyPlan={rows:TidyRow[];objects:{from:string;to:string}[];volumes:string[];ids:Record<string,string>;axes:Record<string,'Y'|'Z'>};
type Entry=Asset&Record<string,unknown>;

/** The folder that holds the library: tidy paths are relative to it. */
export const libraryParent=(library:string)=>library.replace(/[\\/]+[^\\/]+[\\/]*$/,'');
/** The folder next to the standard library where unpacked volumes wait to be sorted. */
export const sortFolder='Te sorteren';

export async function tidyPlan(library:string):Promise<TidyPlan> {
 const lib=folderName(library),parent=libraryParent(library);
 const entries=await invoke<Entry[]>('scan_library',{folder:library}).catch(()=>[] as Entry[]);
 const rows:TidyRow[]=[],objects:TidyPlan['objects']=[],ids:Record<string,string>={},axes:Record<string,'Y'|'Z'>={};
 const taken=new Set<string>();
 for(const entry of entries){
  const files=[entry.obj,entry.rhino,entry.preview].filter((file):file is string=>!!file);
  const dir=files[0]?.split(/[\\/]/)[0];
  if(!dir)continue;
  const {name:clean,description}=cleanName(entry.name,'objects');
  const category=categoryOf('objects',description);
  let name=clean,n=1;
  while(taken.has((category+'/'+name).toLowerCase()))name=`${clean} ${++n}`;
  taken.add((category+'/'+name).toLowerCase());
  const base=`${lib}/3D objecten/${safeName(category)}/${name}`;
  const move=(file:string|undefined,ext:string)=>{if(file)rows.push({from:`${lib}/${file.replace(/\\/g,'/')}`,to:`${base}/${name}.${ext}`})};
  move(entry.obj,'obj');move(entry.rhino,'3dm');move(entry.preview,'png');
  // Fields that the name and folder do not already say go to the metadata file next to the model.
  const extra:Record<string,string>={};
  const pick=(key:string,value:unknown)=>{if(typeof value==='string'&&value.trim()&&!['Unspecified','Not specified','Imported','Unclassified'].includes(value))extra[key]=value.trim()};
  pick('materiaal',entry.material);pick('bron',entry.source||entry.brand);pick('licentie',entry.license);pick('maten',entry.dimensions);pick('beschrijving',entry.notes);
  if(Object.keys(extra).length)rows.push({from:'',to:`${base}/${name}.json`,text:JSON.stringify({naam:name,...extra},null,2)});
  rows.push({from:`${lib}/${dir}`,to:`${lib}/.asset-library/oude indeling/${dir}`});
  objects.push({from:dir,to:`3D objecten\\${category}\\${name}`});
  const model=entry.obj?`${name}.obj`:entry.rhino?`${name}.3dm`:'';
  if(model){
   const id='linked-'+pathKey(`${parent}\\${base.replace(/\//g,'\\')}\\${model}`);
   ids[entry.id]=id;
   const standard=/^WF_RES_/i.test(name)?'Y':'Z';
   if(entry.upAxis&&entry.upAxis!==standard)axes[id]=entry.upAxis;
  }
 }
 const volumes=await invoke<string[]>('list_subfolders',{folder:library.replace(/[\\/]+$/,'')+'\\Archmodels'}).catch(()=>[] as string[]);
 for(const volume of volumes)rows.push({from:`${lib}/Archmodels/${volume}`,to:`${sortFolder}/${volume}`});
 return {rows,objects,volumes,ids,axes};
}
