import {useCallback,useEffect,useRef,useState} from 'react';
import * as pdfjs from 'pdfjs-dist';
import worker from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import {Glyph} from './Glyph';
import {Actions,CheckSpec,Hint,NumberSpec,Spec,Specs,ToolPage} from './GeoTool';
import {chooseOutputFolder,fileName} from './cadExport';
import {toJpeg,toPdf,toPng,toTiff,type Picture} from './imageEncode';
import {errorLine} from './errorText';
import {showToast} from './toast';

pdfjs.GlobalWorkerOptions.workerSrc=worker;

type Format='png'|'jpg'|'tif'|'pdf';
const formatNames:Record<Format,string>={png:'PNG',jpg:'JPEG',tif:'TIFF',pdf:'PDF'};
type Source={id:number;file:File;name:string;kind:'pdf'|'svg'|'image';pages:number;thumb:string;size:string};

/** Longest side of one page in pixels. Larger pages are drawn smaller, so the app does not run out of memory. */
const MAX_SIDE=12000;
const ACCEPT='.pdf,.svg,.png,.jpg,.jpeg,.webp,.bmp,.gif,application/pdf,image/*';

function kindOf(file:File):Source['kind']|null {
 const ext=file.name.split('.').pop()?.toLowerCase()||'';
 if(ext==='pdf'||file.type==='application/pdf')return 'pdf';
 if(ext==='svg'||file.type==='image/svg+xml')return 'svg';
 if(['png','jpg','jpeg','webp','bmp','gif'].includes(ext)||/^image\/(png|jpeg|webp|bmp|gif)$/.test(file.type))return 'image';
 return null;
}

const stem=(name:string)=>fileName(name.replace(/\.[^.]+$/,''));

function blank(width:number,height:number) {
 const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(width));canvas.height=Math.max(1,Math.round(height));
 const context=canvas.getContext('2d',{willReadFrequently:true})!;context.fillStyle='#fff';context.fillRect(0,0,canvas.width,canvas.height);
 return {canvas,context};
}
const picture=(canvas:HTMLCanvasElement):Picture=>({canvas,width:canvas.width,height:canvas.height,rgba:canvas.getContext('2d')!.getImageData(0,0,canvas.width,canvas.height).data});
/** Scale so the longest side fits MAX_SIDE and, when given, the width fits maxWidth. */
const fit=(width:number,height:number,maxWidth:number)=>Math.min(1,MAX_SIDE/Math.max(width,height),maxWidth>0?maxWidth/width:1);

async function loadImage(file:Blob) {
 const url=URL.createObjectURL(file);
 try{
  const image=new Image();image.src=url;await image.decode();
  return {image,width:image.naturalWidth||1000,height:image.naturalHeight||1000};
 }finally{window.setTimeout(()=>URL.revokeObjectURL(url),1000)}
}

/** Every page of a source as a picture at the resolution: PDF at dpi/72 per point, SVG at dpi/96 per CSS pixel,
 * a photo or scan at its own pixels. */
async function* render(source:Source,dpi:number,maxWidth:number):AsyncGenerator<Picture> {
 if(source.kind==='pdf'){
  const pdf=await pdfjs.getDocument({data:new Uint8Array(await source.file.arrayBuffer())}).promise;
  try{
   for(let n=1;n<=pdf.numPages;n++){
    const page=await pdf.getPage(n),base=page.getViewport({scale:dpi/72});
    const viewport=page.getViewport({scale:dpi/72*fit(base.width,base.height,maxWidth)});
    const {canvas}=blank(viewport.width,viewport.height);
    await page.render({canvas,viewport,background:'#ffffff'}).promise;
    yield picture(canvas);page.cleanup();
   }
  }finally{void pdf.destroy()}
  return;
 }
 const {image,width,height}=await loadImage(source.file);
 const scale=(source.kind==='svg'?dpi/96:1),w=width*scale,h=height*scale,f=fit(w,h,maxWidth);
 const {canvas,context}=blank(w*f,h*f);
 context.drawImage(image,0,0,canvas.width,canvas.height);
 yield picture(canvas);
}

async function describe(file:File,id:number):Promise<Source|null> {
 const kind=kindOf(file);if(!kind)return null;
 const size=file.size<1024*1024?Math.max(1,Math.round(file.size/1024))+' kB':(file.size/1024/1024).toLocaleString('nl-NL',{maximumFractionDigits:1})+' MB';
 if(kind==='pdf'){
  const pdf=await pdfjs.getDocument({data:new Uint8Array(await file.arrayBuffer())}).promise;
  try{
   const page=await pdf.getPage(1),base=page.getViewport({scale:1}),viewport=page.getViewport({scale:240/base.width});
   const {canvas}=blank(viewport.width,viewport.height);await page.render({canvas,viewport}).promise;
   return {id,file,name:file.name,kind,pages:pdf.numPages,thumb:canvas.toDataURL('image/jpeg',.8),size};
  }finally{void pdf.destroy()}
 }
 const {image,width,height}=await loadImage(file),f=240/Math.max(width,height);
 const {canvas,context}=blank(width*f,height*f);context.drawImage(image,0,0,canvas.width,canvas.height);
 return {id,file,name:file.name,kind,pages:1,thumb:canvas.toDataURL('image/png'),size};
}

/** Bestanden omzetten: PDF, SVG and pictures to PNG, JPEG, TIFF and PDF at a chosen resolution, in the app itself.
 * Replaces the Rhino script Exporteren, which captured viewports; this tool works on files. */
export function ConvertTool({onClose}:{onClose:()=>void}) {
 const [sources,setSources]=useState<Source[]>([]),[formats,setFormats]=useState<Record<Format,boolean>>({png:true,jpg:false,tif:false,pdf:true});
 const [dpi,setDpi]=useState(300),[maxWidth,setMaxWidth]=useState(0),[quality,setQuality]=useState(90),[combine,setCombine]=useState(false);
 const [busy,setBusy]=useState(false),[status,setStatus]=useState(''),[dragging,setDragging]=useState(false);
 const input=useRef<HTMLInputElement>(null),next=useRef(1);

 const add=useCallback(async(files:File[])=>{
  const skipped:string[]=[];setStatus('Bestanden inlezen…');
  for(const file of files){
   try{const source=await describe(file,next.current++);if(source)setSources(list=>[...list,source]);else skipped.push(file.name)}
   catch(error){skipped.push(file.name+' ('+errorLine(error,'niet leesbaar')+')')}
  }
  setStatus(skipped.length?'Niet toegevoegd: '+skipped.join(', ')+'. De tool leest PDF, SVG, PNG, JPEG, WebP, BMP en GIF.':'');
 },[]);

 useEffect(()=>{
  const paste=(event:ClipboardEvent)=>{const files=[...event.clipboardData?.files||[]];if(files.length){event.preventDefault();void add(files)}};
  window.addEventListener('paste',paste);return()=>window.removeEventListener('paste',paste);
 },[add]);

 const chosen=(Object.keys(formats) as Format[]).filter(f=>formats[f]);
 const pages=sources.reduce((n,s)=>n+s.pages,0);

 const run=async()=>{
  if(!sources.length||!chosen.length)return;
  const write=await chooseOutputFolder();if(!write)return;
  setBusy(true);let written=0;const combined:Picture[]=[];
  try{
   for(const [i,source] of sources.entries()){
    const pdfPages:Picture[]=[];let n=0;
    for await(const pic of render(source,dpi,maxWidth)){
     n++;setStatus(`Bestand ${i+1} van ${sources.length}, pagina ${n} van ${source.pages}…`);
     const name=stem(source.name)+(source.pages>1?` - p${n}`:'');
     if(formats.png){await write(name+'.png',await toPng(pic,dpi));written++}
     if(formats.jpg){await write(name+'.jpg',await toJpeg(pic,dpi,quality/100));written++}
     if(formats.tif){await write(name+'.tif',toTiff(pic,dpi));written++}
     if(formats.pdf){if(combine)combined.push(pic);else pdfPages.push(pic)}
    }
    if(formats.pdf&&!combine&&pdfPages.length){await write(stem(source.name)+(source.kind==='pdf'?' - omgezet':'')+'.pdf',await toPdf(pdfPages,dpi));written++}
   }
   if(formats.pdf&&combine&&combined.length){await write(stem(sources.length===1?sources[0].name:'Samengevoegd')+'.pdf',await toPdf(combined,dpi));written++}
   setStatus(`${written} ${written===1?'bestand':'bestanden'} opgeslagen.`);showToast(`${written} ${written===1?'bestand':'bestanden'} opgeslagen`);
  }catch(error){setStatus(errorLine(error,'Omzetten is niet gelukt.'))}
  finally{setBusy(false)}
 };

 const drop={
  onDragOver:(e:React.DragEvent)=>{if([...e.dataTransfer.items].some(item=>item.kind==='file')){e.preventDefault();setDragging(true)}},
  onDragLeave:()=>setDragging(false),
  onDrop:(e:React.DragEvent)=>{e.preventDefault();setDragging(false);void add([...e.dataTransfer.files])},
 };
 const move=(id:number,by:number)=>setSources(list=>{const i=list.findIndex(s=>s.id===id),j=i+by;if(j<0||j>=list.length)return list;const out=list.slice();[out[i],out[j]]=[out[j],out[i]];return out});

 return <ToolPage reference="Tool · Weergave" title="Bestanden omzetten" onClose={onClose}
  preview={<div className={'convert-sources'+(dragging?' is-dragging':'')} {...drop}>
   {!sources.length?<button type="button" className="line-tool-drop" onClick={()=>input.current?.click()}><Glyph kind="layers"/><span>Kies of sleep PDF, SVG of afbeeldingen</span></button>:
    <ol>{sources.map((s,i)=><li key={s.id}>
     <div className="convert-thumb"><img src={s.thumb} alt=""/></div>
     <span className="convert-name"><strong>{s.name}</strong><small>{s.kind==='pdf'?s.pages+(s.pages===1?' pagina':' pagina’s')+' · ':''}{s.size}</small></span>
     <span className="convert-row-actions">
      <button type="button" disabled={i===0} aria-label="Eerder" title="Eerder in de PDF" onClick={()=>move(s.id,-1)}>↑</button>
      <button type="button" disabled={i===sources.length-1} aria-label="Later" title="Later in de PDF" onClick={()=>move(s.id,1)}>↓</button>
      <button type="button" aria-label="Weghalen" title="Weghalen" onClick={()=>setSources(list=>list.filter(x=>x.id!==s.id))}><Glyph kind="close"/></button>
     </span>
    </li>)}</ol>}
  </div>}
  caption={<span role="status">{busy?'Bezig… ':''}{status||(sources.length?`${sources.length} ${sources.length===1?'bestand':'bestanden'}, ${pages} ${pages===1?'pagina':'pagina’s'}. Sleep meer bestanden hierheen of plak ze met Ctrl+V.`:'Sleep bestanden hierheen of plak ze met Ctrl+V.')}</span>}>
  <input ref={input} type="file" multiple accept={ACCEPT} hidden onChange={e=>{const files=[...e.target.files||[]];if(files.length)void add(files);e.target.value=''}}/>
  <Specs title="Formaten">
   {(Object.keys(formatNames) as Format[]).map(f=><CheckSpec key={f} label={formatNames[f]} checked={formats[f]} onChange={on=>setFormats(v=>({...v,[f]:on}))}/>)}
   {formats.pdf&&<CheckSpec label="Alles in één PDF" checked={combine} onChange={setCombine}/>}
  </Specs>
  <Specs title="Instellingen">
   <NumberSpec label="Resolutie" unit="dpi" value={dpi} min={36} max={1200} step={1} onChange={setDpi}/>
   <NumberSpec label="Maximale breedte" unit="px" value={maxWidth} min={0} max={MAX_SIDE} step={100} onChange={setMaxWidth}/>
   {formats.jpg&&<Spec label={<>JPEG-kwaliteit <b>{quality}</b></>}><input type="range" aria-label="JPEG-kwaliteit" min={50} max={100} value={quality} onChange={e=>setQuality(+e.target.value)}/></Spec>}
  </Specs>
  <Actions>
   <button type="button" className="tool-primary" onClick={()=>input.current?.click()}>Bestanden kiezen</button>
   <button type="button" className="btn-secondary" disabled={busy||!sources.length||!chosen.length} onClick={()=>void run()}>Omzetten naar map…</button>
   {sources.length>0&&<button type="button" disabled={busy} onClick={()=>{setSources([]);setStatus('')}}>Lijst leegmaken</button>}
  </Actions>
  <Hint>PDF en SVG worden op de gekozen resolutie getekend, een foto of scan houdt zijn eigen pixels en krijgt de resolutie als gegeven mee. Maximale breedte 0 betekent geen grens. Een pagina wordt nooit groter dan {MAX_SIDE.toLocaleString('nl-NL')} pixels. Bestaande bestanden in de map worden niet overschreven.</Hint>
 </ToolPage>;
}
