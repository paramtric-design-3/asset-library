import {useEffect,useState} from 'react';
import {invoke} from '@tauri-apps/api/core';
import {Glyph} from './Glyph';
import {pathKey} from './sourceFolders';
type Texture={name:string;relative:string;category:string;bytes:number;folder:string};
function TextureImage({folder,item,tile=false}:{folder:string;item:Texture;tile?:boolean}){
 const [url,setUrl]=useState(''),[error,setError]=useState(false);
 useEffect(()=>{let active=true,owned='';setUrl('');setError(false);invoke<number[]>('read_texture',{folder,relative:item.relative}).then(bytes=>{if(active){owned=URL.createObjectURL(new Blob([new Uint8Array(bytes)]));setUrl(owned)}}).catch(()=>{if(active)setError(true)});return()=>{active=false;if(owned)URL.revokeObjectURL(owned)}},[folder,item.relative,item.bytes]);
 return <div className={'texture-image'+(tile?' tiled':'')} style={tile&&url?{backgroundImage:'url('+url+')'}:undefined}>{error?'Preview unavailable':!url?'Loading…':!tile?<img src={url} alt={item.name} onError={()=>setError(true)}/>:null}</div>
}
export function Textures({folders,onSources,desktop}:{folders:string[];onSources:()=>void;desktop:boolean}){
 const [rows,setRows]=useState<Texture[]>([]),[query,setQuery]=useState(''),[category,setCategory]=useState(''),[page,setPage]=useState(0),[status,setStatus]=useState(''),[selected,setSelected]=useState<Texture|null>(null),[tile,setTile]=useState(false),[revision,setRevision]=useState(0);
 useEffect(()=>{
  let active=true;setRows([]);setSelected(null);setPage(0);setCategory('');
  if(!desktop||!folders.length)return;
  setStatus('Scanning textures…');
  Promise.all(folders.map(async folder=>{
   try{return {rows:(await invoke<Omit<Texture,'folder'>[]>('scan_textures',{folder})).map(item=>({...item,folder})),error:''}}
   catch(error){return {rows:[],error:folder+": "+String(error)}}
  })).then(results=>{
   if(!active)return;
   setRows([...new Map(results.flatMap(result=>result.rows).map(item=>[pathKey(item.folder+'/'+item.relative),item])).values()]);
   setStatus(results.map(result=>result.error).filter(Boolean).join('\n'));
  });
  return()=>{active=false};
 },[folders,desktop,revision]);
 const filtered=rows.filter(t=>(!category||t.category===category)&&query.toLowerCase().split(/\s+/).every(q=>t.relative.toLowerCase().includes(q)));const pages=Math.max(1,Math.ceil(filtered.length/12)),current=Math.min(page,pages-1);
 async function copyPath(){if(!selected)return;try{await navigator.clipboard.writeText(selected.folder.replace(/[\\/]$/,'')+'\\'+selected.relative);setStatus('Texture path copied')}catch{setStatus('Clipboard unavailable; copy the displayed path manually')}}
 return <main className="texture-library"><div className="catalogue-toolbar"><div><p className="eyebrow">Home / Textures</p><div className="catalogue-heading"><h1>All textures</h1>{desktop&&<button className="heading-refresh" title="Refresh library" aria-label="Refresh library" disabled={!folders.length||status==='Scanning textures…'} onClick={()=>setRevision(n=>n+1)}><Glyph kind="refresh"/></button>}</div></div><div className="toolbar-actions"><span>{filtered.length} textures</span>{desktop&&<><button onClick={onSources}>Sources</button></>}</div></div>{!desktop?<p>Local texture browsing requires Object Archive Desktop.</p>:<>{!folders.length&&<p>Link a texture folder in Sources to begin.</p>}<div className="texture-tools"><input type="search" placeholder="Search textures…" aria-label="Search textures" value={query} onChange={e=>{setQuery(e.target.value);setPage(0)}}/><select aria-label="Texture category" value={category} onChange={e=>{setCategory(e.target.value);setPage(0)}}><option value="">All categories</option>{[...new Set(rows.map(r=>r.category))].sort().map(c=><option key={c}>{c}</option>)}</select></div><p role="status" style={{whiteSpace:'pre-wrap'}}>{status}</p><section className="texture-grid" aria-label="Texture catalogue">{filtered.slice(current*12,current*12+12).map(item=><button className="object" key={pathKey(item.folder+"/"+item.relative)} onClick={()=>{setSelected(item);setTile(false)}}><TextureImage folder={item.folder} item={item}/><span className="label"><span><strong>{item.name}</strong><small>{item.category}</small></span></span></button>)}</section><nav className="pagination"><button disabled={current===0} onClick={()=>setPage(current-1)}>Previous</button><span>{current+1} / {pages}</span><button disabled={current+1>=pages} onClick={()=>setPage(current+1)}>Next</button></nav>{selected&&<section className="asset-editor"><div className="catalogue-toolbar"><h2>{selected.name}</h2><button onClick={()=>setSelected(null)}>Close</button></div><TextureImage folder={selected.folder} item={selected} tile={tile}/><p>{selected.category} · {(selected.bytes/1048576).toFixed(2)} MB</p><button onClick={()=>setTile(v=>!v)}>{tile?'Single texture':'Test seamless tiling'}</button> <button onClick={()=>void copyPath()}>Copy file path</button><p className="library-path">{selected.folder}\\{selected.relative}</p></section>}</>}</main>
}
