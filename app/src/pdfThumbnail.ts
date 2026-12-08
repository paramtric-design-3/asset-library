import {invoke} from '@tauri-apps/api/core';
import * as pdfjs from 'pdfjs-dist';
import worker from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

pdfjs.GlobalWorkerOptions.workerSrc=worker;

/** Thumbnails already drawn this session, by file. */
const cache=new Map<string,Promise<string>>();
// PDFs are drawn two at a time, so a large folder does not load every file at once.
let running=0;
const queue:(()=>void)[]=[];
async function slot<T>(work:()=>Promise<T>) {
 if(running>=2)await new Promise<void>(resolve=>queue.push(resolve));
 running++;
 try{return await work()}finally{running--;queue.shift()?.()}
}

/** The first page of a PDF as an image URL, 480px wide. */
export function pdfThumbnail(folder:string,relative:string) {
 const key=folder+'\n'+relative;
 let found=cache.get(key);
 if(!found){
  found=slot(async()=>{
   const bytes=await invoke<ArrayBuffer>('read_document',{folder,relative});
   const pdf=await pdfjs.getDocument({data:new Uint8Array(bytes)}).promise;
   try{
    const page=await pdf.getPage(1);
    const base=page.getViewport({scale:1});
    const viewport=page.getViewport({scale:480/base.width});
    const canvas=document.createElement('canvas');
    canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height);
    await page.render({canvas,viewport}).promise;
    return canvas.toDataURL('image/jpeg',.85);
   }finally{void pdf.destroy()}
  });
  found.catch(()=>cache.delete(key));
  cache.set(key,found);
 }
 return found;
}

const shellCache=new Map<string,Promise<string>>();

/** Reads DWG and DXF drawings in a worker, one at a time, and answers with an SVG of the model space. */
let drawings:Worker|null=null,request=0;
const waiting=new Map<number,{resolve:(svg:string)=>void;reject:(error:Error)=>void}>();
function drawingWorker() {
 if(!drawings){
  drawings=new Worker(new URL('./dwg.worker.ts',import.meta.url),{type:'module'});
  drawings.onmessage=(event:MessageEvent<{id:number;svg?:string|null;error?:string}>)=>{
   const job=waiting.get(event.data.id);if(!job)return;
   waiting.delete(event.data.id);
   if(event.data.svg)job.resolve(event.data.svg);else job.reject(new Error(event.data.error||'Lege tekening'));
  };
  drawings.onerror=()=>{for(const job of waiting.values())job.reject(new Error('Tekening niet leesbaar'));waiting.clear();drawings?.terminate();drawings=null};
 }
 return drawings;
}

/** A DWG or DXF drawn from its own lines as an SVG: thin black lines on white, sharp at every size. */
function drawingPreview(folder:string,relative:string) {
 return slot(async()=>{
  const bytes=await invoke<ArrayBuffer>('read_document',{folder,relative});
  const svg=await new Promise<string>((resolve,reject)=>{
   const id=++request,worker=drawingWorker();
   // A drawing that LibreDWG cannot finish within 30 seconds stops the worker; the next drawing starts a fresh one.
   const timer=setTimeout(()=>{if(!waiting.has(id))return;waiting.delete(id);reject(new Error('Tekening te groot of niet leesbaar'));for(const job of waiting.values())job.reject(new Error('Opnieuw proberen'));waiting.clear();worker.terminate();if(drawings===worker)drawings=null},30000);
   waiting.set(id,{resolve:found=>{clearTimeout(timer);resolve(found)},reject:error=>{clearTimeout(timer);reject(error)}});
   worker.postMessage({id,bytes,dxf:/\.dxf$/i.test(relative)},[bytes]);
  });
  return URL.createObjectURL(new Blob([svg],{type:'image/svg+xml'}));
 });
}

/** Drawings that the app draws itself; other files use the Windows thumbnail. */
export const isDrawing=(relative:string)=>/\.(dwg|dxf)$/i.test(relative);

/** A preview for any other file: a DWG or DXF drawn from its lines, or the Windows thumbnail (Office and others). */
export function fileThumbnail(folder:string,relative:string) {
 const key=folder+'\n'+relative;
 let found=shellCache.get(key);
 if(!found){
  found=isDrawing(relative)?drawingPreview(folder,relative):slot(async()=>{
   const bytes=await invoke<ArrayBuffer>('file_thumbnail',{folder,relative});
   return URL.createObjectURL(new Blob([new Uint8Array(bytes)]));
  });
  if(isDrawing(relative))found.catch(()=>shellCache.delete(key));
  shellCache.set(key,found);
 }
 return found;
}

const textCache=new Map<string,Promise<string>>();

/** The opening text of a .txt, .docx or .doc file, read by the desktop app. */
export function fileText(folder:string,relative:string) {
 const key=folder+'\n'+relative;
 let found=textCache.get(key);
 if(!found){found=slot(()=>invoke<string>('file_text',{folder,relative}));textCache.set(key,found)}
 return found;
}

/** A whole PDF for the file viewer. The caller destroys it when the viewer moves on. */
export async function openPdf(folder:string,relative:string) {
 const bytes=await invoke<ArrayBuffer>('read_document',{folder,relative});
 return pdfjs.getDocument({data:new Uint8Array(bytes)}).promise;
}
