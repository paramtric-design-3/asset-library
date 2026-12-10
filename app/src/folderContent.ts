import type {Asset} from './assets';
import type {FileItem,ImageItem,ToolItem} from './useLibraryIndex';
import {below,pathKey} from './sourceFolders';

/**
 * The library folder is scanned as a whole, once per kind of file; each file then gets the preview and viewer of its type,
 * as on the pages before: 3D models as objects, pictures as 2D objects or materials, tools as tools, every other file as a document.
 */
const modelTypes=new Set(['obj','3dm','mtl']);
const imageTypes=new Set(['jpg','jpeg','png','webp','bmp','svg']);
const toolTypes=new Set(['gh','ghx','py','rvb']);
/** 3D formats the app cannot show itself: they show as files and open in their own program. */
export const otherModelTypes=new Set(['fbx','skp','max','3ds','blend','c4d','dae','stl','ply','gltf','glb','ifc','usd','usdz','lwo','ma','mb']);
/** A folder whose name starts with 3D (3D objecten, 3D modellen) holds only 3D models: pictures, PDFs and other files there are hidden (Friso). */
const modelFolder=/^3d(\b|[ _-])/i;
const extensionOf=(path:string)=>path.split('.').pop()?.toLowerCase()||'';
const stemKey=(path:string)=>pathKey(path).replace(/\.[^./]+$/,'');
const dirKey=(path:string)=>pathKey(path).replace(/\/[^/]*$/,'');
/** Hidden folders (.asset-library, .overzettingen) hold the app's own files, not the person's. */
const hiddenPath=(relative:string)=>relative.split(/[\\/]/).some(part=>part.startsWith('.'));

export const assetPath=(asset:Asset)=>asset.localFolder&&(asset.rhino||asset.obj)?asset.localFolder.replace(/[\\/]+$/,'')+'/'+(asset.rhino||asset.obj):'';
export const imagePath=(item:ImageItem)=>item.folder.replace(/[\\/]+$/,'')+'/'+item.relative;
export const filePath=(item:FileItem)=>item.root.replace(/[\\/]+$/,'')+'/'+item.relative;

/** Pictures in a folder called Materialen or Texturen (or below it) are materials: they can be tested as a seamless tile. */
const materialFolder=/^(materialen|materials|texturen|textures)$/i;
/** Files in a folder called Templates are templates: they open in their own program, to be filled in. */
const templateFolder=/^(templates?|sjablonen)$/i;
const inFolder=(relative:string,test:RegExp)=>relative.split(/[\\/]/).slice(0,-1).some(part=>test.test(part));

export function sortContent({assets,images,files,tools}:{assets:Asset[];images:ImageItem[];files:FileItem[];tools:ToolItem[]}) {
 // A picture next to a model (same name, or preview.*) or next to a tool (its logo) is that item's preview, not a picture of its own.
 const modelStems=new Set<string>(),modelDirs=new Set<string>();
 for(const asset of assets){const path=assetPath(asset);if(!path)continue;modelStems.add(stemKey(path));modelDirs.add(dirKey(path))}
 for(const item of files)if(modelTypes.has(extensionOf(item.relative))&&extensionOf(item.relative)!=='mtl'){const path=filePath(item);modelStems.add(stemKey(path));modelDirs.add(dirKey(path))}
 const toolStems=new Set(tools.map(item=>stemKey(filePath(item))));
 const previews=new Set(tools.flatMap(item=>item.preview?[pathKey(item.root+'/'+item.preview)]:[]));
 const isPreview=(path:string)=>{const stem=stemKey(path);return modelStems.has(stem)||toolStems.has(stem)||previews.has(pathKey(path))||(/\/preview$/.test(stem)&&modelDirs.has(dirKey(path)))};
 const pictures=images.filter(item=>!hiddenPath(item.relative)&&!isPreview(imagePath(item))&&!inFolder(item.relative,modelFolder));
 const documents=files.filter(item=>{const extension=extensionOf(item.relative);return !hiddenPath(item.relative)&&!modelTypes.has(extension)&&!imageTypes.has(extension)&&!toolTypes.has(extension)&&!(extension==='json'&&(modelStems.has(stemKey(filePath(item)))||toolStems.has(stemKey(filePath(item)))))&&(!inFolder(item.relative,modelFolder)||otherModelTypes.has(extension))});
 return {
  objects2d:pictures.filter(item=>!inFolder(item.relative,materialFolder)),
  materials:pictures.filter(item=>inFolder(item.relative,materialFolder)),
  templates:documents.filter(item=>inFolder(item.relative,templateFolder)),
  resources:documents.filter(item=>!inFolder(item.relative,templateFolder)),
  tools:tools.filter(item=>!hiddenPath(item.relative)),
 };
}

/** The number of items in every folder of the library folder, counted in each folder above them too. */
export function folderCounts(library:string,paths:string[]) {
 const counts=new Map<string,number>();
 if(!library)return counts;
 const root=pathKey(library);
 for(const path of paths){
  const relative=below(library,path);
  if(!relative)continue;
  const parts=relative.split('/').slice(0,-1);
  for(let i=1;i<=parts.length;i++){const key=root+'/'+parts.slice(0,i).join('/');counts.set(key,(counts.get(key)||0)+1)}
 }
 return counts;
}

/** An item seen from a folder page: its subfolder and category start below that folder, so the page groups by the folder's own subfolders. */
export function relativeTo(folder:string,path:string) {
 if(below(folder,path)===null)return null;
 // Same test as `below`, but the names keep their own capitals for the page.
 const plain=(value:string)=>value.replace(/^\\\\\?\\/,'').replace(/\\/g,'/').replace(/\/+$/,'');
 const relative=plain(path).slice(plain(folder).length).replace(/^\/+/,'');
 const parts=relative.split('/');
 return {subfolder:parts.slice(0,-1).join('\\'),top:parts.length>1?parts[0]:''};
}
