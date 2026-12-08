import {useEffect,useRef,useState} from 'react';
import {errorLine} from './errorText';
import {invoke} from '@tauri-apps/api/core';
import type {PDFDocumentProxy} from 'pdfjs-dist';
import {Glyph} from './Glyph';
import {catalogueTitle} from './assets';
import type {FileItem} from './useLibraryIndex';
import {EpubBook} from './EpubReader';
import {fileText,fileThumbnail,openPdf} from './pdfThumbnail';

/** Pictures the desktop app reads whole (read_texture). */
const pictures=new Set(['jpg','jpeg','png','webp','bmp','svg']);
const texts=new Set(['txt','doc','docx']);

export const fileTypeLabel=(item:FileItem)=>(item.extension||'').toUpperCase()||'—';
const fileSize=(bytes:number)=>bytes<1048576?Math.max(1,Math.round(bytes/1024))+' KB':(bytes/1048576).toFixed(1)+' MB';

/** One PDF page, drawn once it comes near the visible part of the viewer, at the width of the viewer. */
function PdfPage({pdf,number,width}:{pdf:PDFDocumentProxy;number:number;width:number}) {
 const canvas=useRef<HTMLCanvasElement>(null),[ratio,setRatio]=useState(297/210),[drawn,setDrawn]=useState(false);
 useEffect(()=>{
  let active=true;const el=canvas.current;if(!el||!width)return;
  let task:{cancel:()=>void}|null=null;
  const watch=new IntersectionObserver(entries=>{
   if(!entries.some(entry=>entry.isIntersecting))return;
   watch.disconnect();
   void pdf.getPage(number).then(page=>{
    if(!active)return;
    const base=page.getViewport({scale:1});
    const scale=width*Math.min(2,window.devicePixelRatio||1)/base.width;
    const viewport=page.getViewport({scale});
    setRatio(base.height/base.width);
    el.width=Math.ceil(viewport.width);el.height=Math.ceil(viewport.height);
    const render=page.render({canvas:el,viewport});task=render;
    return render.promise.then(()=>{if(active)setDrawn(true)});
   }).catch(()=>undefined);
  },{rootMargin:'600px'});
  watch.observe(el);
  return()=>{active=false;watch.disconnect();task?.cancel()};
 },[pdf,number,width]);
 return <canvas ref={canvas} className={'viewer-pdf-page'+(drawn?'':' is-loading')} style={{width,height:Math.round(width*ratio)}} aria-label={'Pagina '+number}/>;
}

/** All pages of a PDF under each other. */
function PdfDocument({item}:{item:FileItem}) {
 const box=useRef<HTMLDivElement>(null),[pdf,setPdf]=useState<PDFDocumentProxy|null>(null),[error,setError]=useState(''),[width,setWidth]=useState(0);
 useEffect(()=>{
  let active=true,opened:PDFDocumentProxy|null=null;
  openPdf(item.root,item.relative).then(found=>{opened=found;if(active)setPdf(found);else void found.destroy()},e=>{if(active)setError(String(e))});
  return()=>{active=false;void opened?.destroy()};
 },[item.root,item.relative]);
 useEffect(()=>{
  const el=box.current;if(!el)return;
  const measure=()=>setWidth(Math.min(1000,el.clientWidth-48));
  measure();const watch=new ResizeObserver(measure);watch.observe(el);
  return()=>watch.disconnect();
 },[]);
 return <div className="viewer-scroll viewer-pdf" ref={box}>
  {error?<p className="viewer-message">{errorLine(error,'Deze PDF kan niet worden getoond.')}</p>:!pdf?<p className="viewer-message">PDF laden…</p>:
   <>{Array.from({length:pdf.numPages},(_,i)=><PdfPage key={i} pdf={pdf} number={i+1} width={width}/>)}<p className="viewer-pages">{pdf.numPages===1?'1 pagina':pdf.numPages+' pagina’s'}</p></>}
 </div>;
}

/** A picture, whole, fitted to the viewer. */
function Picture({item,command}:{item:FileItem;command:'read_texture'|'file_thumbnail'}) {
 const [url,setUrl]=useState(''),[error,setError]=useState(false);
 useEffect(()=>{
  let active=true,owned='';
  const load=command==='file_thumbnail'?fileThumbnail(item.root,item.relative):invoke<ArrayBuffer>('read_texture',{folder:item.root,relative:item.relative}).then(bytes=>{
   const data=new Uint8Array(bytes),svg=item.extension.toLowerCase()==='svg'&&data[0]!==0x89;
   return owned=URL.createObjectURL(new Blob([data],svg?{type:'image/svg+xml'}:undefined));
  });
  load.then(found=>{if(active)setUrl(found)},()=>{if(active)setError(true)});
  return()=>{active=false;if(owned)URL.revokeObjectURL(owned)};
 },[item.root,item.relative,command]);
 if(error)return <NoPreview item={item}/>;
 return <div className={'viewer-picture'+(command==='file_thumbnail'?' viewer-drawing':'')}>{url?<img src={url} alt={catalogueTitle(item.name)} onError={()=>setError(true)}/>:<p className="viewer-message">Laden…</p>}</div>;
}

/** The text of a .txt, .doc or .docx file on a page. */
function TextPage({item}:{item:FileItem}) {
 const [text,setText]=useState(''),[error,setError]=useState(false);
 useEffect(()=>{let active=true;fileText(item.root,item.relative).then(found=>{if(active)setText(found)},()=>{if(active)setError(true)});return()=>{active=false}},[item.root,item.relative]);
 if(error)return <NoPreview item={item}/>;
 return <div className="viewer-scroll">{text?<div className="viewer-text">{text}</div>:<p className="viewer-message">Tekst laden…</p>}</div>;
}

function NoPreview({item}:{item:FileItem}) {
 return <p className="viewer-message">Voor dit bestand ({fileTypeLabel(item)}) is geen voorbeeld beschikbaar. Open het in het eigen programma.</p>;
}

function Contents({item}:{item:FileItem}) {
 const extension=item.extension.toLowerCase();
 if(extension==='pdf')return <PdfDocument item={item}/>;
 if(extension==='epub')return <EpubBook folder={item.root} relative={item.relative}/>;
 if(pictures.has(extension))return <Picture item={item} command="read_texture"/>;
 if(texts.has(extension))return <TextPage item={item}/>;
 return <Picture item={item} command="file_thumbnail"/>;
}

/** A viewer for library files: PDF, EPUB, pictures and text in the app, with previous and next over the files in the current view.
 * The arrow keys left and right go to the previous or next file. Other files show their preview, or open in their own program. */
export function FileViewer({items,index,onIndex,onClose,onError}:{items:FileItem[];index:number;onIndex:(index:number)=>void;onClose:()=>void;onError:(message:string)=>void}) {
 const dialog=useRef<HTMLDialogElement>(null),body=useRef<HTMLDivElement>(null);
 const item=items[index];
 // Focus goes to the file itself, not to the first button, so Page Down and the arrow keys work straight away.
 useEffect(()=>{dialog.current?.showModal();body.current?.focus()},[]);
 useEffect(()=>{
  const key=(e:KeyboardEvent)=>{
   if(e.target instanceof HTMLSelectElement||e.target instanceof HTMLInputElement||e.altKey||e.ctrlKey||e.metaKey)return;
   if(e.key==='ArrowRight'&&index<items.length-1){e.preventDefault();onIndex(index+1)}
   if(e.key==='ArrowLeft'&&index>0){e.preventDefault();onIndex(index-1)}
  };
  window.addEventListener('keydown',key);
  return()=>window.removeEventListener('keydown',key);
 },[index,items.length,onIndex]);
 if(!item)return null;
 const run=(command:string)=>invoke(command,{folder:item.root,relative:item.relative}).catch(error=>onError(String(error)));
 return <dialog className="file-viewer" ref={dialog} onClose={onClose} aria-labelledby="file-viewer-title">
  <div className="viewer-top">
   <div className="viewer-title">
    <strong id="file-viewer-title">{catalogueTitle(item.name)}</strong>
    <small><span className="file-kind">{fileTypeLabel(item)}</span> · {fileSize(item.bytes)}{item.folder&&' · '+item.folder}</small>
   </div>
   <button type="button" className="viewer-action" onClick={()=>void run('open_file')}>Openen in programma</button>
   <button type="button" className="viewer-action" onClick={()=>void run('reveal_file')}>Toon in map</button>
   <button type="button" className="sheet-close" aria-label="Sluiten" title="Sluiten (Esc)" onClick={()=>dialog.current?.close()}><Glyph kind="close"/></button>
  </div>
  <div className="viewer-body" ref={body} tabIndex={-1}><Contents key={item.root+'/'+item.relative} item={item}/></div>
  <div className="viewer-bottom">
   <button type="button" disabled={index===0} onClick={()=>onIndex(index-1)} title="Vorig bestand (pijl links)">Vorige</button>
   <span>{index+1} / {items.length}</span>
   <button type="button" disabled={index===items.length-1} onClick={()=>onIndex(index+1)} title="Volgend bestand (pijl rechts)">Volgende</button>
  </div>
 </dialog>;
}
