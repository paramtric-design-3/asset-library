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
   const bytes=await invoke<number[]>('read_document',{folder,relative});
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

/** A preview for any other file: the image stored in a DWG, or the Windows thumbnail (Office, AutoCAD). */
export function fileThumbnail(folder:string,relative:string) {
 const key=folder+'\n'+relative;
 let found=shellCache.get(key);
 if(!found){
  found=slot(async()=>{
   const bytes=await invoke<number[]>('file_thumbnail',{folder,relative});
   return URL.createObjectURL(new Blob([new Uint8Array(bytes)]));
  });
  shellCache.set(key,found);
 }
 return found;
}
