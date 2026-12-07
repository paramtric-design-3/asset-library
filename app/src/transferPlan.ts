/**
 * Overzetten: turns the files of a linked folder into a plan for the standard library.
 * Every item is one thing in the library (an object with its MTL and textures, a texture set, an image, a tool)
 * with a tidy name, a library and a category. Paths follow from those three, so editing a row moves its files.
 */
import {objectCategory,mentionsPeople,otherCategory,words} from './objectCategory';
import {libraries,libraryLabel,type SourceFolder,type SourceKind} from './sourceFolders';

export type TransferFile={relative:string;bytes:number;links:string[]};
/** How a file of an item is named in the library. */
type Role=
 | {type:'main'}                 // the item's own file: <name>.<ext>
 | {type:'map';suffix:string}    // a map of a texture set: <name>_<Suffix>.<ext>
 | {type:'keep';path:string};    // an MTL or texture an OBJ refers to: keeps its place next to the OBJ
export type PlanFile={from:string;bytes:number;role:Role};
export type PlanItem={
 id:string;
 /** The path in the linked folder that names the item in the preview. */
 origin:string;
 files:PlanFile[];
 kind:SourceKind;
 category:string;
 name:string;
 checked:boolean;
 note:string;
};

const ext=(path:string)=>(path.match(/\.([^.\\/]+)$/)?.[1]||'').toLowerCase();
const stemOf=(path:string)=>path.split(/[\\/]/).pop()!.replace(/\.[^.]+$/,'');
const dirOf=(path:string)=>path.split(/[\\/]/).slice(0,-1).join('/');
const norm=(path:string)=>path.replace(/\\/g,'/');

const MODEL=new Set(['obj','3dm']);
const IMAGE=new Set(['jpg','jpeg','png','webp','bmp','svg']);
const TOOL=new Set(['gh','ghx','rvb']);
const ARCHIVE=new Set(['zip','rar','7z','isz','iso']);
const DOCUMENT=new Set(['pdf','epub','doc','docx','txt','md','rtf','xls','xlsx','ppt','pptx','csv']);
/** Files that belong with 2D drawings, and with 3D models, when the app cannot show them. */
const DRAWING=new Set(['dwg','dxf']);
const MODEL_OTHER=new Set(['fbx','3ds','max','c4d','skp','blend','dae','stl','ifc','rfa','gsm','lwo','gltf','glb','usd','usdz']);

// ——— Categories of materials ———
const materialCategories:[string,string[]][]=[
 ['Beton',['concrete','beton','cement','screed','gietvloer']],
 ['Hout',['wood','wooden','hout','houten','oak','eiken','walnut','noten','pine','grenen','timber','plywood','multiplex','osb','parquet','parket','floorboard','floorboards','planks','veneer','fineer','bamboo','bamboe','ash','essen','beech','beuken','birch','berken','teak','larch','lariks','douglas','cedar','ceder','mdf','chipboard','spaanplaat']],
 ['Baksteen',['brick','bricks','baksteen','bakstenen','metselwerk','masonry','klinker','klinkers','brickwork']],
 ['Natuursteen',['marble','marmer','granite','graniet','travertine','travertin','limestone','kalksteen','slate','leisteen','terrazzo','basalt','sandstone','zandsteen','stone','steen','stones','rock','rocks','quartzite','onyx','bluestone','hardsteen','natuursteen']],
 ['Tegels',['tile','tiles','tegel','tegels','mosaic','mozaiek','zellige','terracotta']],
 ['Metaal',['metal','metaal','steel','staal','iron','ijzer','aluminium','aluminum','copper','koper','brass','messing','zinc','zink','corten','rust','rusted','roest','chrome','chroom','bronze','brons','galvanized','perforated']],
 ['Glas',['glass','glas','mirror','spiegel']],
 ['Textiel',['fabric','textile','textiel','cloth','stof','linen','linnen','wool','wol','velvet','fluweel','leather','leer','carpet','tapijt','rug','felt','vilt','cotton','katoen','boucle','upholstery']],
 ['Pleisterwerk',['plaster','pleister','pleisterwerk','stucco','stuc','stucwerk','microcement','tadelakt','paint','painted','verf','render','lime','kalk']],
 ['Kunststof',['plastic','kunststof','rubber','acrylic','vinyl','linoleum','epoxy','resin','hars','pvc','corian','polycarbonate']],
 ['Terrein',['grass','gras','gravel','grind','soil','ground','dirt','aarde','sand','zand','asphalt','asfalt','paving','pavers','bestrating','cobblestone','cobble','mulch','leaves','moss','mos','water','snow']],
];
export const materialCategoryNames=[...materialCategories.map(([name])=>name),otherCategory];
const materialWord=new Map(materialCategories.flatMap(([name,list])=>list.map(word=>[word,name] as const)));
export function materialCategory(name:string) {
 const list=words(name);
 for(let i=list.length-1;i>=0;i--){const found=materialWord.get(list[i]);if(found)return found}
 return otherCategory;
}
/** Material words that are translated in a name. Free descriptions stay as they are. */
const translations:Record<string,string>={
 concrete:'Beton',wood:'Hout',wooden:'Hout',brick:'Baksteen',bricks:'Baksteen',brickwork:'Metselwerk',masonry:'Metselwerk',marble:'Marmer',granite:'Graniet',stone:'Steen',stones:'Steen',
 metal:'Metaal',steel:'Staal',iron:'IJzer',copper:'Koper',brass:'Messing',zinc:'Zink',bronze:'Brons',rust:'Roest',rusted:'Roestig',plaster:'Pleisterwerk',paint:'Verf',painted:'Geverfd',
 tile:'Tegel',tiles:'Tegels',fabric:'Stof',textile:'Textiel',glass:'Glas',gravel:'Grind',grass:'Gras',asphalt:'Asfalt',paving:'Bestrating',pavers:'Klinkers',leather:'Leer',
 oak:'Eiken',walnut:'Noten',pine:'Grenen',birch:'Berken',beech:'Beuken',ash:'Essen',plywood:'Multiplex',parquet:'Parket',carpet:'Tapijt',cork:'Kurk',sand:'Zand',soil:'Aarde',
 limestone:'Kalksteen',sandstone:'Zandsteen',slate:'Leisteen',travertine:'Travertin',linen:'Linnen',wool:'Wol',velvet:'Fluweel',
 rough:'Ruw',smooth:'Glad',polished:'Gepolijst',old:'Oud',white:'Wit',black:'Zwart',grey:'Grijs',gray:'Grijs',red:'Rood',dark:'Donker',light:'Licht',
};

// ——— Names ———
/** Makers and shops whose name moves to the end of a name, as "Omschrijving - Bron". */
const brands:[RegExp,string][]=[
 [/^upstairs$/i,'Upstairs'],[/^poliigon$/i,'Poliigon'],[/^quixel$/i,'Quixel'],[/^megascans$/i,'Megascans'],[/^ambient ?cg$/i,'ambientCG'],
 [/^textures\.?com$/i,'Textures.com'],[/^poly ?haven$/i,'Poly Haven'],[/^3d ?sky$/i,'3dsky'],[/^cg ?axis$/i,'CGAxis'],[/^evermotion$/i,'Evermotion'],
 [/^archmodels$/i,'Archmodels'],[/^viz-?people$/i,'Viz-People'],[/^skalgubbar$/i,'Skalgubbar'],[/^design ?connected$/i,'Design Connected'],
 [/^arroway$/i,'Arroway'],[/^sketchfab$/i,'Sketchfab'],[/^turbosquid$/i,'TurboSquid'],[/^cosmos$/i,'Cosmos'],[/^enscape$/i,'Enscape'],[/^chaos$/i,'Chaos'],
 [/^cgtrader$/i,'CGTrader'],[/^freepik$/i,'Freepik'],[/^texturise$/i,'Texturise'],[/^cc0 ?textures$/i,'CC0 Textures'],[/^share ?textures$/i,'Share Textures'],
];
/** Words that only describe the pack or the file, not the thing itself. */
const noise=[
 /\b(texture|textures|material|materials|model|models|asset|assets|cut-?out|cutout)s?\s+(pack|set|collection|bundle|library)\b/gi,
 /\b(collage|free|texture|textures|pbr|pack|bundle|collection|library|seamless|tileable|hi-?res|high ?res|low ?poly|lowpoly|copy|kopie|final|preview|thumbnail|thumb)\b/gi,
 /\bcut-?outs?\b/gi,
 /\bvol(ume)?\.?\s*\d+\b/gi,
 /\b\d+\s?k\b/gi,
 /\b(512|1024|2048|4096|8192)(\s?px)?\b/gi,
 /\(\d+\)/g,
];
const capital=(text:string)=>text.charAt(0).toUpperCase()+text.slice(1);
/** Words in capitals of four letters or more become "Upstairs"; abbreviations such as "CLT" stay. */
const tidyWord=(word:string)=>/^[A-Z]{4,}$/.test(word)?word.charAt(0)+word.slice(1).toLowerCase():word;
function brandOf(segment:string) {
 return brands.find(([pattern])=>pattern.test(segment.trim()))?.[1];
}

/** A clean name, "Omschrijving - Bron", from a file name, and the description alone, for the category. */
export function cleanName(stem:string,kind:SourceKind):{name:string;description:string} {
 const spaced=stem
  .replace(/[_]+/g,' ')
  .replace(/([a-z])([A-Z])/g,'$1 $2')
  .replace(/([A-Za-z]{3,})(\d)/g,'$1 $2')
  .replace(/\s+/g,' ').trim();
 let source='';
 const parts:string[]=[];
 for(let segment of spaced.split(/\s+[-–—|]\s+|\s*[|]\s*/)){
  const brand=brandOf(segment);
  if(brand){source||=brand;continue}
  // A segment that names a maker inside it, as "UPSTAIRS Collage": the maker moves to the end.
  segment=segment.split(' ').filter(word=>{const found=brandOf(word);if(found){source||=found;return false}return true}).join(' ');
  for(const pattern of noise)segment=segment.replace(pattern,' ');
  segment=segment.replace(/\s+/g,' ').replace(/^[\s\-–.,]+|[\s\-–.,]+$/g,'');
  // A segment of only numbers ("01") is a position in a pack, not a name.
  if(!segment||/^\d+$/.test(segment))continue;
  parts.push(segment);
 }
 let description=parts.join(' ');
 if(!description)description=spaced.replace(/\s+[-–—|]\s+/g,' ');
 // Repeated words, as in "Concrete Concrete 17", appear once.
 const seen=new Set<string>();
 let list=description.split(' ').filter(word=>{const key=word.toLowerCase();if(seen.has(key)&&!/^\d+$/.test(word))return false;seen.add(key);return true});
 // A material name is translated only when every word is known, so no name ends up half Dutch, half English.
 if(kind==='materials'&&list.every(word=>/^\d+$/.test(word)||translations[word.toLowerCase()]))
  list=list.map((word,index)=>{const dutch=translations[word.toLowerCase()];return dutch?(index?dutch.toLowerCase():dutch):word});
 description=capital(list.map(tidyWord).join(' '));
 return {name:safeName(source?`${description} - ${source}`:description),description};
}

/** A name Windows accepts: no reserved characters, no dot or space at the end, at most 90 characters. */
export function safeName(name:string) {
 const clean=name.replace(/[<>:"/\\|?*\u0000-\u001f]/g,' ').replace(/\s+/g,' ').trim().slice(0,90).replace(/[ .]+$/,'');
 return clean||'Naamloos';
}

// ——— Texture sets ———
const maps:[RegExp,string][]=[
 [/^(base ?colou?r|albedo|diffuse|diff|colou?r|col|basecol|kleur)$/i,'Color'],
 [/^(normal ?(gl|dx|opengl|directx)?|nrm|nor|nrml)$/i,'Normal'],
 [/^(roughness|rough|rgh)$/i,'Roughness'],
 [/^(gloss|glossiness)$/i,'Glossiness'],
 [/^(specular|spec|reflection|refl)$/i,'Specular'],
 [/^(metallic|metalness|metal)$/i,'Metallic'],
 [/^(displacement|disp|height|heightmap)$/i,'Displacement'],
 [/^(bump)$/i,'Bump'],
 [/^(ao|ambient ?occlusion|occlusion)$/i,'AO'],
 [/^(opacity|alpha|mask|transparency)$/i,'Opacity'],
 [/^(emissive|emission)$/i,'Emissive'],
 [/^(translucency|sss|subsurface)$/i,'Translucency'],
 [/^(cavity)$/i,'Cavity'],
];
/** The base and the map of a texture file name, as "Concrete 17" and "Normal" for "Concrete17_Normal_4K". */
export function splitMap(stem:string):{base:string;suffix:string}|null {
 const parts=stem.split(/[\s_\-.]+/).filter(Boolean);
 // Resolution and version words at the end ("4K", "2048", "v2") do not name the map.
 while(parts.length>1&&/^(\d+k|\d{3,4}(px)?|v\d+|lod\d+)$/i.test(parts[parts.length-1]))parts.pop();
 for(const take of [2,1]){
  if(parts.length<=take)continue;
  const tail=parts.slice(-take).join(' ');
  const found=maps.find(([pattern])=>pattern.test(tail));
  if(found)return {base:parts.slice(0,-take).join(' '),suffix:found[1]};
 }
 return null;
}

// ——— The plan ———
const kindFolder=(kind:SourceKind)=>libraryLabel(kind);
const sorted=(kind:SourceKind)=>kind==='objects'||kind==='objects2d'||kind==='materials';

/** The category menu for a library; only the three object libraries have categories. */
export function categoriesFor(kind:SourceKind,objectNames:string[]) {
 return kind==='materials'?materialCategoryNames:sorted(kind)?objectNames:[];
}

/** The category a description points to; used again when a row moves to another library. */
export function categoryOf(kind:SourceKind,description:string) {
 if(kind==='materials')return materialCategory(description);
 if(kind==='objects2d'&&mentionsPeople(description))return 'Mensen';
 return sorted(kind)?objectCategory({name:description}):otherCategory;
}

/**
 * The category of a template, source or tool: the top folder it sits in within the linked folder, as Tekenbladen
 * in Tekenbladen\A1.pdf. A folder named after a library (Templates\Tekenbladen\…) is skipped. Files at the top are Overig.
 */
export function folderCategory(relative:string) {
 const folders=norm(relative).split('/').slice(0,-1);
 if(folders.length>1&&libraries.some(library=>library.label.toLowerCase()===folders[0].toLowerCase()))folders.shift();
 return folders.length?safeName(folders[0]):otherCategory;
}

/** The path in the library of every file of an item, relative to the library folder. */
export function targets(item:PlanItem):{from:string;to:string;unique:boolean}[] {
 // Every library has a category folder: <Bibliotheek>\<Categorie>\…
 const folder=[kindFolder(item.kind),safeName(item.category||otherCategory)];
 const name=safeName(item.name);
 // An object or a texture set gets a folder of its own, so its files stay together.
 const own=item.kind==='objects'||item.files.some(file=>file.role.type==='map');
 const base=[...folder,...(own?[name]:[])].join('/');
 return item.files.map((file,index)=>{
  const extension=ext(file.from);
  const to=file.role.type==='main'?`${base}/${name}.${extension}`:
   file.role.type==='map'?`${base}/${name}_${file.role.suffix}.${extension}`:
   `${base}/${file.role.path}`;
  // Only the item's first file is compared with earlier transfers; shared textures always go along.
  return {from:file.from,to,unique:index===0};
 });
}

/** The library a folder of the linked folder belongs to, from the links on the Mappen page. */
function folderKind(source:SourceFolder,relative:string):SourceKind|null {
 const top=norm(relative).split('/')[0];
 const own=Object.entries(source.subfolders||{}).find(([name])=>name.toLowerCase()===top.toLowerCase())?.[1];
 if(own)return own;
 return source.kind==='unassigned'?null:source.kind;
}

/** Image words that point to a material rather than a 2D object. */
const materialHint=(name:string)=>materialCategory(name)!==otherCategory||/\b(texture|textures|material|pbr|seamless|tileable)\b/i.test(name);

export function buildPlan(files:TransferFile[],source:SourceFolder):PlanItem[] {
 const items:PlanItem[]=[];
 const taken=new Set<string>();
 const byStem=new Map<string,TransferFile[]>();
 for(const file of files){const key=(dirOf(norm(file.relative))+'/'+stemOf(file.relative)).toLowerCase();byStem.set(key,[...(byStem.get(key)||[]),file])}
 const byPath=new Map(files.map(file=>[norm(file.relative).toLowerCase(),file]));
 const sameStem=(file:TransferFile)=>byStem.get((dirOf(norm(file.relative))+'/'+stemOf(file.relative)).toLowerCase())||[];
 const add=(item:Omit<PlanItem,'id'|'name'|'category'>&{stem:string;category?:string})=>{
  const {stem,category,...rest}=item;
  const {name,description}=cleanName(stem,item.kind);
  items.push({...rest,id:item.origin,name,category:category??(sorted(item.kind)?categoryOf(item.kind,description):folderCategory(item.origin))});
  for(const file of item.files)taken.add(norm(file.from).toLowerCase());
 };

 // 1. Models, with the files of the same name (a 3DM next to an OBJ, a preview image, an SKP) and the MTL and textures the OBJ uses.
 const models=files.filter(file=>MODEL.has(ext(file.relative)));
 const groups=new Map<string,TransferFile[]>();
 for(const model of models){const key=(dirOf(norm(model.relative))+'/'+stemOf(model.relative)).toLowerCase();groups.set(key,[...(groups.get(key)||[]),model])}
 for(const group of groups.values()){
  const primary=group.find(file=>ext(file.relative)==='obj')||group[0];
  const dir=dirOf(norm(primary.relative));
  const list:PlanFile[]=[];
  const push=(file:TransferFile,role:Role)=>{if(!list.some(entry=>entry.from===file.relative))list.push({from:file.relative,bytes:file.bytes,role})};
  push(primary,{type:'main'});
  for(const file of sameStem(primary))if(file!==primary&&ext(file.relative)!=='mtl')push(file,{type:'main'});
  // The OBJ's MTL, and the MTL's textures, keep their place relative to the OBJ, so the references stay valid.
  const linked=[...primary.links];
  for(let i=0;i<linked.length;i++){
   const file=byPath.get(norm(linked[i]).toLowerCase());if(!file)continue;
   const relative=norm(file.relative);
   const path=relative.toLowerCase().startsWith(dir.toLowerCase()+'/')||!dir?relative.slice(dir?dir.length+1:0):relative.split('/').pop()!;
   push(file,{type:'keep',path});
   for(const next of file.links)if(!linked.includes(next))linked.push(next);
  }
  // A lone model in a folder takes preview.jpg along.
  const preview=files.find(file=>dirOf(norm(file.relative))===dir&&/^preview$/i.test(stemOf(file.relative))&&IMAGE.has(ext(file.relative)));
  if(preview&&[...groups.keys()].filter(key=>key.startsWith(dir.toLowerCase()+'/')&&!key.slice(dir.length+1).includes('/')).length===1)push(preview,{type:'main'});
  // Two files with the same extension cannot both be <name>.<ext>; the second keeps its own name.
  const seenExt=new Set<string>();
  for(const entry of list)if(entry.role.type==='main'){const e=ext(entry.from);if(seenExt.has(e))entry.role={type:'keep',path:entry.from.split(/[\\/]/).pop()!};seenExt.add(e)}
  add({origin:primary.relative,files:list,kind:'objects',checked:true,note:list.length>1?`Met ${list.length-1} ${list.length===2?'bijbehorend bestand':'bijbehorende bestanden'}`:'',stem:stemOf(primary.relative)});
 }
 const free=(file:TransferFile)=>!taken.has(norm(file.relative).toLowerCase());

 // 2. Texture sets: two or more maps with the same base in one folder.
 const sets=new Map<string,{base:string;files:{file:TransferFile;suffix:string}[]}>();
 for(const file of files.filter(file=>free(file)&&IMAGE.has(ext(file.relative)))){
  const split=splitMap(stemOf(file.relative));if(!split||!split.base)continue;
  const key=(dirOf(norm(file.relative))+'/'+split.base).toLowerCase();
  const set=sets.get(key)||{base:split.base,files:[]};set.files.push({file,suffix:split.suffix});sets.set(key,set);
 }
 for(const set of sets.values()){
  if(set.files.length<2)continue;
  const kind=folderKind(source,set.files[0].file.relative);
  const used=new Set<string>();
  const list:PlanFile[]=set.files.map(({file,suffix})=>{
   let unique=suffix,n=2;while(used.has(unique.toLowerCase()+'.'+ext(file.relative)))unique=suffix+n++;
   used.add(unique.toLowerCase()+'.'+ext(file.relative));
   return {from:file.relative,bytes:file.bytes,role:{type:'map' as const,suffix:unique}};
  }).sort((a,b)=>a.from.localeCompare(b.from));
  add({origin:list[0].from,files:list,kind:kind==='objects2d'?'objects2d':'materials',checked:true,note:`Textuurset met ${list.length} kaarten`,stem:set.base});
 }

 // 3. Everything else, one file at a time.
 for(const file of files.filter(free)){
  const e=ext(file.relative),stem=stemOf(file.relative),hint=folderKind(source,file.relative);
  // A JSON next to a tool belongs to that tool.
  if(e==='json'&&sameStem(file).some(other=>TOOL.has(ext(other.relative))||ext(other.relative)==='py'&&hint==='tools'))continue;
  let kind:SourceKind,checked=true,note='';
  if(IMAGE.has(e)){
   kind=hint==='objects2d'||hint==='materials'||hint==='templates'||hint==='resources'?hint:materialHint(stem)?'materials':'objects2d';
  }else if(TOOL.has(e)||e==='py'&&hint==='tools'){
   kind='tools';
  }else if(DOCUMENT.has(e)){
   kind=hint==='templates'||hint==='resources'?hint:'resources';
   if(/\b(licen[cs]e|readme|read me|leesmij|terms|eula)\b/i.test(stem.replace(/[_-]/g,' '))){checked=false;note='Licentie- of leesmij-bestand'}
   else if(!hint||hint!=='resources'&&hint!=='templates'){checked=false;note='Los document; controleer of dit een bron is'}
  }else if(ARCHIVE.has(e)){
   kind=hint&&hint!=='tools'?hint:'resources';checked=false;note='Archief; pak het eerst uit onder Aandacht vereist';
  }else{
   kind=hint&&hint!=='tools'?hint:DRAWING.has(e)?'objects2d':MODEL_OTHER.has(e)?'objects':'resources';
   if(hint!=='templates'&&hint!=='resources'){checked=false;note='Asset Library kan dit bestand niet tonen'}
  }
  const list:PlanFile[]=[{from:file.relative,bytes:file.bytes,role:{type:'main'}}];
  if(kind==='tools')for(const other of sameStem(file))if(ext(other.relative)==='json')list.push({from:other.relative,bytes:other.bytes,role:{type:'main'}});
  add({origin:file.relative,files:list,kind,checked,note,stem});
 }

 // Two items with the same place get a number, so nothing is overwritten.
 const places=new Set<string>();
 for(const item of items.sort((a,b)=>a.origin.localeCompare(b.origin))){
  const own=item.kind==='objects'||item.files.some(file=>file.role.type==='map');
  const key=(name:string)=>[item.kind,item.category,name].join('/').toLowerCase()+(own?'':'.'+ext(item.files[0].from));
  const base=item.name;let n=1;
  while(places.has(key(item.name)))item.name=`${base} ${++n}`;
  places.add(key(item.name));
 }
 return items;
}

/** The library folders that hold transferred files, and the library each one belongs to. */
export function libraryFolders(kinds:Iterable<SourceKind>) {
 return Object.fromEntries([...new Set(kinds)].map(kind=>[kindFolder(kind),kind])) as Record<string,SourceKind>;
}
