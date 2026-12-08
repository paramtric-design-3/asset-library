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

/** A preview for any other file: the image stored in a DWG, or the Windows thumbnail (Office, AutoCAD). */
/**
 * A drawing thumbnail as black lines on white: the background is the most common colour, every other pixel becomes black,
 * and the image is cut to the drawn part with a small margin. It is enlarged by a whole factor without smoothing, so lines stay sharp.
 */
async function drawingInBlackAndWhite(blob:Blob) {
 const bitmap=await createImageBitmap(blob);
 const {width,height}=bitmap;
 const source=new OffscreenCanvas(width,height),sc=source.getContext('2d')!;
 sc.drawImage(bitmap,0,0);
 const pixels=sc.getImageData(0,0,width,height).data;
 const counts=new Map<number,number>();
 for(let i=0;i<pixels.length;i+=4){const key=(pixels[i]>>3)<<10|(pixels[i+1]>>3)<<5|pixels[i+2]>>3;counts.set(key,(counts.get(key)||0)+1)}
 const background=[...counts].sort((a,b)=>b[1]-a[1])[0][0];
 const br=(background>>10&31)<<3,bg=(background>>5&31)<<3,bb=(background&31)<<3;
 const ink=new Uint8Array(width*height);
 let left=width,right=-1,top=height,bottom=-1;
 for(let y=0;y<height;y++)for(let x=0;x<width;x++){
  const i=(y*width+x)*4;
  if(Math.abs(pixels[i]-br)+Math.abs(pixels[i+1]-bg)+Math.abs(pixels[i+2]-bb)<48)continue;
  ink[y*width+x]=1;if(x<left)left=x;if(x>right)right=x;if(y<top)top=y;if(y>bottom)bottom=y;
 }
 if(right<0)throw new Error('Lege tekening');
 const margin=2;left=Math.max(0,left-margin);top=Math.max(0,top-margin);right=Math.min(width-1,right+margin);bottom=Math.min(height-1,bottom+margin);
 const w=right-left+1,h=bottom-top+1,scale=Math.max(1,Math.floor(640/Math.max(w,h)));
 const out=new OffscreenCanvas(w*scale,h*scale),oc=out.getContext('2d')!;
 oc.fillStyle='#fff';oc.fillRect(0,0,out.width,out.height);oc.fillStyle='#000';
 for(let y=0;y<h;y++)for(let x=0;x<w;x++)if(ink[(y+top)*width+x+left])oc.fillRect(x*scale,y*scale,scale,scale);
 return out.convertToBlob({type:'image/png'});
}

export function fileThumbnail(folder:string,relative:string) {
 const key=folder+'\n'+relative;
 let found=shellCache.get(key);
 if(!found){
  found=slot(async()=>{
   const bytes=await invoke<ArrayBuffer>('file_thumbnail',{folder,relative});
   let blob=new Blob([new Uint8Array(bytes)]);
   if(/\.dwg$/i.test(relative))blob=await drawingInBlackAndWhite(blob);
   return URL.createObjectURL(blob);
  });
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
