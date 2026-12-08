import {useCallback,useEffect,useRef,useState} from 'react';
import {isTauri,invoke} from '@tauri-apps/api/core';
import {save} from '@tauri-apps/plugin-dialog';
import {Glyph} from './Glyph';
import {errorLine} from './errorText';
import {showToast} from './toast';
import {svgPath,toDxf,toSvg} from './lineExport';
import type {Pixels,TraceOptions,TraceResult} from './lineTrace';

/** Longest side the photo is scaled to before tracing: enough for a drawing, and a trace stays under a second. */
const MAX_SIDE=1600;
const detailLabels=['Hoofdlijnen','Weinig','Middel','Veel','Fijn'];

type Photo={name:string;url:string;pixels:Pixels};

async function readPhoto(file:Blob,name:string):Promise<Photo> {
 const bitmap=await createImageBitmap(file);
 const scale=Math.min(1,MAX_SIDE/Math.max(bitmap.width,bitmap.height));
 const width=Math.max(1,Math.round(bitmap.width*scale)),height=Math.max(1,Math.round(bitmap.height*scale));
 const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;
 const context=canvas.getContext('2d',{willReadFrequently:true})!;
 context.fillStyle='#fff';context.fillRect(0,0,width,height);
 context.drawImage(bitmap,0,0,width,height);bitmap.close();
 const data=context.getImageData(0,0,width,height).data;
 return {name,url:URL.createObjectURL(file),pixels:{width,height,data}};
}

const baseName=(name:string)=>name.replace(/\.[^.]+$/,'').replace(/[<>:"/\\|?*\u0000-\u001f]/g,'').trim()||'Tekening';

/** Foto naar lijnen: a photo becomes a line drawing, shown next to the photo, saved as SVG or DXF.
 * Everything runs inside the app; the photo is not sent anywhere. */
export function LineTool({onClose}:{onClose:()=>void}) {
 const [photo,setPhoto]=useState<Photo|null>(null),[result,setResult]=useState<TraceResult|null>(null);
 const [detail,setDetail]=useState(2),[lines,setLines]=useState(true),[outline,setOutline]=useState(false);
 const [smooth,setSmooth]=useState(true),[underlay,setUnderlay]=useState(false),[widthMm,setWidthMm]=useState(1000);
 const [busy,setBusy]=useState(false),[status,setStatus]=useState(''),[dragging,setDragging]=useState(false);
 const input=useRef<HTMLInputElement>(null),worker=useRef<Worker|null>(null),request=useRef(0);

 useEffect(()=>{
  const w=new Worker(new URL('./lineTrace.worker.ts',import.meta.url),{type:'module'});worker.current=w;
  return()=>w.terminate();
 },[]);
 useEffect(()=>()=>{if(photo)URL.revokeObjectURL(photo.url)},[photo]);

 const load=useCallback(async(file:Blob,name:string)=>{
  if(!file.type.startsWith('image/')){setStatus('Dit bestand is geen afbeelding. Kies een JPG, PNG of WebP.');return}
  try{setStatus('Foto inlezen…');setResult(null);setPhoto(await readPhoto(file,name))}
  catch(error){setStatus(errorLine(error,'De foto kon niet worden gelezen.'))}
 },[]);

 // Ctrl+V with a picture on the clipboard loads it.
 useEffect(()=>{
  const paste=(event:ClipboardEvent)=>{
   const item=[...event.clipboardData?.items||[]].find(entry=>entry.type.startsWith('image/'));
   const file=item?.getAsFile();if(file){event.preventDefault();void load(file,'Geplakte afbeelding')}
  };
  window.addEventListener('paste',paste);return()=>window.removeEventListener('paste',paste);
 },[load]);

 // Trace again shortly after a setting changes; an older answer that arrives late is ignored.
 useEffect(()=>{
  const w=worker.current;if(!photo||!w)return;
  const options:TraceOptions={detail,lines,outline};
  const timer=window.setTimeout(()=>{
   const id=++request.current;setBusy(true);
   w.onmessage=(event:MessageEvent<{id:number;result?:TraceResult;error?:string;ms:number}>)=>{
    if(event.data.id!==request.current)return;
    setBusy(false);
    if(event.data.error||!event.data.result){setStatus(errorLine(event.data.error,'Omzetten is niet gelukt.'));return}
    const r=event.data.result;setResult(r);
    const parts=[r.lines.length+(r.lines.length===1?' lijn':' lijnen')];
    if(outline)parts.push(r.outline.length?'omtrek gevonden':'geen omtrek gevonden');
    parts.push(r.width+' × '+r.height+' px',(event.data.ms/1000).toLocaleString('nl-NL',{maximumFractionDigits:1})+' s');
    setStatus(parts.join(' · '));
   };
   w.postMessage({id,pixels:photo.pixels,options});
  },120);
  return()=>window.clearTimeout(timer);
 },[photo,detail,lines,outline]);

 const saveAs=async(format:'svg'|'dxf')=>{
  if(!result||!photo)return;
  const contents=format==='svg'?toSvg(result,{smooth,widthMm}):toDxf(result,{smooth,widthMm});
  const name=baseName(photo.name)+' - lijnen.'+format;
  try{
   if(isTauri()){
    const target=await save({defaultPath:name,filters:[{name:format.toUpperCase(),extensions:[format]}]});
    if(!target)return;
    await invoke('save_drawing',{target,contents});
   }else{
    const url=URL.createObjectURL(new Blob([contents],{type:format==='svg'?'image/svg+xml':'application/dxf'}));
    const link=document.createElement('a');link.href=url;link.download=name;link.click();
    window.setTimeout(()=>URL.revokeObjectURL(url),1000);
   }
   showToast('Opgeslagen als '+format.toUpperCase());
  }catch(error){setStatus(errorLine(error,'Opslaan is niet gelukt.'))}
 };

 const empty=!!result&&!result.lines.length&&!result.outline.length;
 const stroke=result?Math.max(1,result.width/700):1;
 return <main className="line-tool">
  <div className="line-tool-head">
   <button type="button" className="line-tool-back" onClick={onClose}><span aria-hidden="true">‹</span> Tools</button>
   <h1>Foto naar lijnen</h1>
  </div>
  <div className="line-tool-body">
   <aside className="line-tool-panel" aria-label="Instellingen">
    <button type="button" className="tool-run" onClick={()=>input.current?.click()}>{photo?'Andere foto kiezen…':'Foto kiezen…'}</button>
    <input ref={input} type="file" accept="image/png,image/jpeg,image/webp,image/bmp,image/gif" hidden onChange={e=>{const file=e.target.files?.[0];if(file)void load(file,file.name);e.target.value=''}}/>
    <p className="line-tool-hint">Of sleep een foto hierheen, of plak er een met Ctrl+V. Een foto met een duidelijk onderwerp en gelijkmatig licht geeft de schoonste lijnen.</p>
    <label className="line-tool-field"><span>Detail <b>{detailLabels[detail-1]}</b></span>
     <input type="range" min={1} max={5} step={1} value={detail} onChange={e=>setDetail(+e.target.value)}/>
    </label>
    <fieldset className="line-tool-checks">
     <label><input type="checkbox" checked={lines} onChange={e=>setLines(e.target.checked)}/> Lijnen</label>
     <label title="Eén gesloten vorm om het onderwerp, op een eigen laag. Werkt het best bij een onderwerp tegen een rustige achtergrond."><input type="checkbox" checked={outline} onChange={e=>setOutline(e.target.checked)}/> Omtrek van het onderwerp</label>
     <label><input type="checkbox" checked={smooth} onChange={e=>setSmooth(e.target.checked)}/> Vloeiende lijnen</label>
     <label><input type="checkbox" checked={underlay} onChange={e=>setUnderlay(e.target.checked)}/> Foto als onderlegger</label>
    </fieldset>
    <label className="line-tool-field"><span>Breedte van de tekening in mm</span>
     <input type="number" min={1} max={1000000} step={1} value={widthMm} onChange={e=>setWidthMm(Math.max(1,+e.target.value||1))}/>
    </label>
    <div className="line-tool-actions">
     <button type="button" disabled={!result||empty} onClick={()=>void saveAs('svg')}>Opslaan als SVG</button>
     <button type="button" disabled={!result||empty} onClick={()=>void saveAs('dxf')}>Opslaan als DXF</button>
    </div>
    <p className="line-tool-hint">SVG voor Illustrator, Inkscape en Figma. DXF voor AutoCAD en Rhino, in millimeters, met de lagen Lijnen en Omtrek.</p>
    {status&&<p className="line-tool-status" role="status">{busy?'Bezig… ':''}{status}</p>}
   </aside>
   <div className={'line-tool-views'+(dragging?' is-dragging':'')}
    onDragOver={e=>{if([...e.dataTransfer.items].some(item=>item.kind==='file')){e.preventDefault();setDragging(true)}}}
    onDragLeave={()=>setDragging(false)}
    onDrop={e=>{e.preventDefault();setDragging(false);const file=e.dataTransfer.files[0];if(file)void load(file,file.name)}}>
    {!photo?<button type="button" className="line-tool-drop" onClick={()=>input.current?.click()}><Glyph kind="trace"/><span>Kies of sleep een foto</span></button>:<>
     <figure><figcaption>Foto</figcaption><div className="line-tool-frame" style={{aspectRatio:photo.pixels.width+'/'+photo.pixels.height}}><img src={photo.url} alt={photo.name}/></div></figure>
     <figure><figcaption>Lijntekening{busy?' · bezig…':''}</figcaption><div className="line-tool-frame" style={{aspectRatio:photo.pixels.width+'/'+photo.pixels.height}}>
      {result&&<svg viewBox={`0 0 ${result.width} ${result.height}`} role="img" aria-label="Lijntekening">
       {underlay&&<image href={photo.url} width={result.width} height={result.height} opacity={0.25}/>}
       {result.outline.map((line,i)=><path key={'o'+i} d={svgPath(line,smooth)} fill="var(--accent)" fillOpacity={0.12} stroke="var(--accent)" strokeWidth={stroke*1.4} strokeLinejoin="round"/>)}
       <g fill="none" stroke="var(--ink)" strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round">{result.lines.map((line,i)=><path key={i} d={svgPath(line,smooth)}/>)}</g>
      </svg>}
      {empty&&<p className="line-tool-empty">Geen lijnen gevonden. Zet Detail hoger of kies een foto met meer contrast.</p>}
     </div></figure>
    </>}
   </div>
  </div>
 </main>;
}
