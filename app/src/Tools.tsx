import {useEffect,useRef,useState,type ReactNode} from 'react';
import {errorLine} from './errorText';
import {invoke} from '@tauri-apps/api/core';
import {LibraryToolbar} from './LibraryToolbar';
import {useCatalogueBatch} from './useCatalogueBatch';
import {catalogueTitle} from './assets';
import {Glyph,type GlyphKind} from './Glyph';
import {matches,type ToolItem} from './useLibraryIndex';
import {fileSize} from './Files';
import {LineTool} from './LineTool';
import {SiteTool} from './SiteTool';
import {SoilTool} from './SoilTool';
import {ShadowTool} from './ShadowTool';
import {ConvertTool} from './ConvertTool';
import {TemplateTool} from './TemplateTool';

/** Tools built into the app itself: they run without Rhino and without a linked folder, side by side with the
 * tools from linked folders. Each opens its own workspace on the Tools page. */
type BuiltinTool={id:'foto-naar-lijnen'|'omgeving'|'bodemonderzoek'|'schaduwstudie'|'fjbc-sjabloon'|'omzetten';name:string;category:string;description:string;short:string;logo:GlyphKind};
const builtinTools:BuiltinTool[]=[
 {id:'foto-naar-lijnen',name:'Foto naar lijnen',short:'Foto naar lijntekening, als SVG of DXF.',category:'Tekenen',logo:'trace',description:'Zet een foto om in een lijntekening, met de omtrek van het onderwerp als gesloten vorm. Opslaan als SVG of DXF.'},
 {id:'omgeving',name:'Omgeving importeren',short:'Gebouwen, percelen, wegen, water en groen rond een adres.',category:'Omgeving',logo:'buildings',description:'Haalt BAG-panden met hoogtes uit de 3D BAG, kadastrale percelen en wegen, water, groen en bomen uit OpenStreetMap op rond een adres. Gebouwen te kleuren naar bouwjaar of functie. Opslaan als plattegrond (DXF, SVG) of als 3D-volumes (DXF, OBJ).'},
 {id:'bodemonderzoek',name:'Bodemonderzoek',short:'Sonderingen en boringen uit de BRO.',category:'Bodem',logo:'layers',description:'Zoekt sonderingen en geotechnische boringen rond een adres in de Basisregistratie Ondergrond, met conusweerstand en grondlagen. Opslaan als DXF, SVG of CSV.'},
 {id:'schaduwstudie',name:'Schaduwstudie',short:'Zonnestand en schaduw per datum en tijd.',category:'Analyse',logo:'sun',description:'Zonnestand en schaduw van de omliggende gebouwen en een eigen volume, per datum en tijd. Opslaan als DXF met een laag per tijdstap.'},
 {id:'fjbc-sjabloon',name:'FJBC-sjabloon',short:'Rhino-sjabloon met de FJBC-lagen.',category:'Weergave',logo:'sheet',description:'Maakt een Rhino-bestand (.3dm) met de FJBC-lagen, kleuren, printdiktes (0,30 / 0,13 / 0,09 mm), lijntypen en maatstijl, te gebruiken als sjabloon.'},
 {id:'omzetten',name:'Bestanden omzetten',short:'PDF, SVG en beeld naar PNG, JPEG, TIFF of PDF.',category:'Weergave',logo:'convert',description:'Zet PDF, SVG en afbeeldingen om naar PNG, JPEG, TIFF en PDF op een gekozen resolutie, één bestand of een hele reeks tegelijk.'},
];

/** A built-in tool as a square card: icon, numbered name and a short line at the bottom. Opens its own workspace. */
function BuiltinTile({tool,index,onOpen}:{tool:BuiltinTool;index:number;onOpen:()=>void}) {
 return <li><button type="button" className="toolkit-card" title={tool.description} onClick={onOpen}>
  <Glyph kind={tool.logo}/>
  <strong><span>{index}.</span>{"\u00a0"+tool.name}</strong>
  <small>{tool.short}</small>
 </button></li>;
}

/** A tool from a linked folder as the same card: its line icon, numbered name, and category and file type.
 * Opens its details, from where it starts in Rhino. */
function LinkedTile({item,index,onOpen}:{item:ToolItem;index:number;onOpen:(item:ToolItem)=>void}) {
 return <li><button type="button" className="toolkit-card" title={item.description||item.relative} onClick={()=>onOpen(item)}>
  <Glyph kind={toolLogo(item)}/>
  <strong><span>{index}.</span>{"\u00a0"+catalogueTitle(item.name)}</strong>
  <small>{[item.category,toolType(item)].filter(Boolean).join(' · ')}</small>
 </button></li>;
}

/** What a tool is, read from its file type. */
export const toolType=(item:ToolItem)=>({GH:'Grasshopper-definitie',GHX:'Grasshopper-definitie (XML)',PY:'Python-script',RVB:'RhinoScript'} as Record<string,string>)[item.extension]||item.extension;

/** Placeholder logo until the tool has its own: a line icon for the category, otherwise for the file type. */
const categoryLogos:Record<string,GlyphKind>={analyse:'sun',bodem:'layers',omgeving:'buildings',weergave:'eye'};
export const toolLogo=(item:ToolItem):GlyphKind=>categoryLogos[item.category.trim().toLowerCase()]||(item.extension.startsWith('GH')?'nodes':'script');

/** The tool's logo: the picture next to it or named in its JSON file, the thumbnail Grasshopper saved in the file,
 * or else a placeholder line icon. Loaded once in view. */
function ToolPreview({item,large=false}:{item:ToolItem;large?:boolean}) {
 const box=useRef<HTMLDivElement>(null),[url,setUrl]=useState(''),[done,setDone]=useState(false);
 useEffect(()=>{
  let active=true,made='';const el=box.current;if(!el)return;
  const watch=new IntersectionObserver(entries=>{
   if(!entries.some(entry=>entry.isIntersecting))return;
   watch.disconnect();
   invoke<ArrayBuffer>('tool_thumbnail',{folder:item.root,relative:item.relative}).then(bytes=>{
    if(!active)return;
    const data=new Uint8Array(bytes),type=item.preview?.toLowerCase().endsWith('.svg')?'image/svg+xml':data[0]===0xff?'image/jpeg':data[0]===0x52?'image/webp':'image/png';
    made=URL.createObjectURL(new Blob([data],{type}));setUrl(made);
   },()=>undefined).finally(()=>{if(active)setDone(true)});
  },{rootMargin:'400px'});
  watch.observe(el);
  return()=>{active=false;watch.disconnect();if(made)URL.revokeObjectURL(made)};
 },[item.root,item.relative,item.preview]);
 return <div className={'file-preview tool-preview'+(url?' tool-preview-image':'')+(large?' tool-preview-large':'')+(!done&&!url?' is-loading':'')} aria-busy={!done||undefined} ref={box}>{url?<img src={url} alt="" onError={()=>setUrl('')}/>:done&&<Glyph kind={toolLogo(item)}/>}</div>;
}

async function startTool(item:ToolItem,report:(message:string)=>void) {
 report('Bezig met starten…');
 try{report(await invoke<string>('run_tool',{folder:item.root,relative:item.relative}))}
 catch(error){report(errorLine(error,'Starten is niet gelukt.'))}
}

/** A tool's details, with buttons to start it in Rhino and to show it in its folder. */
function ToolSheet({item,onClose}:{item:ToolItem;onClose:()=>void}) {
 const dialog=useRef<HTMLDialogElement>(null),[note,setNote]=useState('');
 useEffect(()=>{dialog.current?.showModal()},[]);
 const facts:[string,string][]=([
  ['Type',toolType(item)],['Categorie',item.category],['Rhino',item.rhino],['Plug-ins',item.plugins.join(', ')],
  ['Auteur',item.author],['Versie',item.version],['Bestand',item.relative+' · '+fileSize(item.bytes)],
 ] as [string,string][]).filter(([,value])=>!!value);
 return <dialog className="tool-sheet" ref={dialog} onClose={onClose} aria-labelledby="tool-sheet-title">
  <div className="tool-sheet-head">
   <h2 id="tool-sheet-title">{catalogueTitle(item.name)}</h2>
   <button type="button" className="icon-action" title="Sluiten" aria-label="Sluiten" onClick={()=>dialog.current?.close()}><Glyph kind="close"/></button>
  </div>
  <div className="tool-sheet-body">
   <ToolPreview item={item} large/>
   <div className="tool-sheet-text">
    {item.description?<p>{item.description}</p>:<p className="tool-sheet-empty">Geen beschrijving. Zet een JSON-bestand met dezelfde naam naast de tool om een beschrijving, invoer en plug-ins toe te voegen.</p>}
    {item.inputs.length>0&&<><h3>Invoer</h3><ul>{item.inputs.map(input=><li key={input}>{input}</li>)}</ul></>}
    <dl>{facts.map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
    <div className="tool-sheet-actions">
     <button type="button" className="tool-run" onClick={()=>void startTool(item,setNote)}>Starten in Rhino</button>
     <button type="button" onClick={()=>invoke('reveal_file',{folder:item.root,relative:item.relative}).catch(error=>setNote(errorLine(error,'De map kon niet worden geopend.')))}>Toon in map</button>
    </div>
    {note&&<p className="tool-sheet-note" role="status">{note}</p>}
   </div>
  </div>
 </dialog>;
}

/** A tool as a tile: preview, name and category. Opens the details. */
export function ToolTile({item,onOpen}:{item:ToolItem;onOpen:(item:ToolItem)=>void}) {
 return <button type="button" className="object file-tile tool-tile" title={'Details: '+item.relative} onClick={()=>onOpen(item)}>
  <ToolPreview item={item}/>
  <span className="label"><strong>{catalogueTitle(item.name)}</strong><small>{[item.category,toolType(item)].filter(Boolean).join(' · ')}</small></span>
 </button>;
}

/** On Tools itself the tools in the app come first; a folder page (`title`) shows only the tools in that folder, `embedded` as one part of the page. */
export function Tools({title,embedded,rows,status,problems,onRefresh,hasFolders,desktop,query,clearQuery}:{title?:string;embedded?:boolean;rows:ToolItem[];status:string;problems?:ReactNode;onRefresh:()=>void;hasFolders:boolean;desktop:boolean;query:string;clearQuery:()=>void}) {
 const [category,setCategory]=useState(''),[type,setType]=useState(''),[filtersOpen,setFiltersOpen]=useState(false),[note,setNote]=useState('');
 const [open,setOpen]=useState<ToolItem|null>(null),[builtin,setBuiltin]=useState<BuiltinTool['id']|null>(null);
 const group=(item:ToolItem)=>item.category||'Overig';
 const filtered=rows.filter(item=>(!category||group(item)===category)&&(!type||item.extension===type)&&matches(query,item.name,item.relative,item.description,item.category,...item.plugins));
 const {limit,marker,hasMore}=useCatalogueBatch(filtered.length,JSON.stringify(['tools',rows.length,query,category,type]));
 const builtins=title?[]:builtinTools.filter(tool=>!type&&(!category||tool.category===category)&&matches(query,tool.name,tool.description,tool.category));
 const items=filtered.slice().sort((a,b)=>catalogueTitle(a.name).localeCompare(catalogueTitle(b.name),'nl',{numeric:true})).slice(0,limit);

 const close=()=>setBuiltin(null);
 if(builtin==='foto-naar-lijnen')return <LineTool onClose={close}/>;
 if(builtin==='omgeving')return <SiteTool onClose={close}/>;
 if(builtin==='bodemonderzoek')return <SoilTool onClose={close}/>;
 if(builtin==='schaduwstudie')return <ShadowTool onClose={close}/>;
 if(builtin==='fjbc-sjabloon')return <TemplateTool onClose={close}/>;
 if(builtin==='omzetten')return <ConvertTool onClose={close}/>;
 const openBuiltin=(tool:BuiltinTool)=>()=>{setBuiltin(tool.id);window.scrollTo({top:0})};
 const builtinTiles=builtins.map((tool,i)=><BuiltinTile key={tool.id} tool={tool} index={i+1} onOpen={openBuiltin(tool)}/>);
 const Wrapper=embedded?'section':'main';
 return <Wrapper className={embedded?'folder-section file-library tool-library':'file-library tool-library'} aria-label={embedded?title:undefined}>
  {embedded?<h2 className="folder-section-title">{title}</h2>:<LibraryToolbar title={title||'Tools'} count={filtered.length+builtins.length} library="tools" onRefresh={desktop?()=>{setNote('');onRefresh()}:undefined} refreshDisabled={!hasFolders||status.startsWith('Scannen')} filters={[query&&{label:'“'+query+'”',clear:clearQuery},category&&{label:category,clear:()=>setCategory('')},type&&{label:type,clear:()=>setType('')}].filter((f):f is {label:string;clear:()=>void}=>!!f)} addLabel="" filtersOpen={filtersOpen} onFilters={()=>{if(!filtersOpen)window.scrollTo({top:0});setFiltersOpen(!filtersOpen)}}/>}
  {!desktop?<>
   {builtins.length>0&&<section className="toolkit-group" aria-labelledby="toolkit-app"><h2 id="toolkit-app">In de app</h2><ol className="toolkit-row">{builtinTiles}</ol></section>}
  </>:<>
   <div hidden={!filtersOpen}><aside className="sidebar"><div className="library-tools">
    <select aria-label="Categorie" value={category} onChange={e=>setCategory(e.target.value)}><option value="">Alle categorieën</option>{[...new Set([...rows.map(group),...builtinTools.map(tool=>tool.category)])].sort().map(name=><option key={name}>{name}</option>)}</select>
    <select aria-label="Bestandstype" value={type} onChange={e=>setType(e.target.value)}><option value="">Alle bestandstypen</option>{[...new Set(rows.map(item=>item.extension))].sort().map(ext=><option key={ext}>{ext}</option>)}</select>
    <button className="text-action" onClick={()=>{setCategory('');setType('');clearQuery()}}>Filters wissen</button>
   </div></aside></div>
   {problems}{(note||status)&&<p role="status" className="scan-status">{note||status}</p>}
   {builtins.length>0&&<section className="toolkit-group" aria-labelledby="toolkit-app"><h2 id="toolkit-app">In de app</h2><ol className="toolkit-row">{builtinTiles}</ol></section>}
   {items.length>0&&<section className="toolkit-group" aria-labelledby={title?undefined:"toolkit-scripts"} aria-label={title?"Rhino- en Grasshopper-scripts":undefined}>{!title&&<h2 id="toolkit-scripts">Rhino- en Grasshopper-scripts</h2>}<ol className="toolkit-row">{items.map((item,i)=><LinkedTile key={item.root+'/'+item.relative} item={item} index={i+1} onOpen={setOpen}/>)}</ol></section>}
   {!status&&hasFolders&&!filtered.length&&!builtins.length&&<p>Geen resultaten.</p>}
   {hasMore&&<div className="catalogue-marker" ref={marker} aria-hidden="true"/>}
   {open&&<ToolSheet key={open.root+'/'+open.relative} item={open} onClose={()=>setOpen(null)}/>}
  </>}
 </Wrapper>;
}
