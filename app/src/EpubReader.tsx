import {useEffect,useRef,useState} from 'react';
import {errorLine} from './errorText';
import {invoke} from '@tauri-apps/api/core';

type Contents={title:string;chapters:{title:string;html:string}[]};

/** Page style inside the reader: the book's own styles are left out, so every book reads the same. */
const pageStyle=`body{margin:0 auto;max-width:620px;padding:40px 28px 80px;font:16px/1.6 Arial,Helvetica,sans-serif;color:#131313;background:#eaeaea}
h1,h2,h3{font-weight:500;line-height:1.25;letter-spacing:-.01em}h1{font-size:26px}h2{font-size:21px}h3{font-size:17px}
img,svg,image{max-width:100%;height:auto}figure{margin:24px 0}table{border-collapse:collapse}td,th{border-top:1px solid rgba(19,19,19,.15);padding:6px 8px}
a{color:inherit}blockquote{margin:16px 0;padding-left:16px;border-left:2px solid rgba(19,19,19,.15)}`;

/** An EPUB book inside the file viewer: one chapter at a time, with the table of contents and previous and next chapter.
 * The arrow keys stay with the viewer, which uses them to go to the previous or next file. */
export function EpubBook({folder,relative}:{folder:string;relative:string}) {
 const frame=useRef<HTMLIFrameElement>(null);
 const [book,setBook]=useState<Contents|null>(null),[error,setError]=useState(''),[index,setIndex]=useState(0);
 useEffect(()=>{let active=true;invoke<Contents>('epub_book',{folder,relative}).then(found=>{if(active)setBook(found)},e=>{if(active)setError(String(e))});return()=>{active=false}},[folder,relative]);
 useEffect(()=>{frame.current?.contentWindow?.scrollTo(0,0)},[index]);
 const chapter=book?.chapters[index];
 const go=(next:number)=>{if(book&&next>=0&&next<book.chapters.length)setIndex(next)};
 if(error)return <p className="viewer-message">{errorLine(error,'Dit boek kan niet worden geopend.')}</p>;
 if(!book||!chapter)return <p className="viewer-message">Boek laden…</p>;
 return <div className="epub-book">
  <iframe ref={frame} className="epub-page" title={chapter.title} sandbox="" srcDoc={`<!doctype html><html><head><meta charset="utf-8"><style>${pageStyle}</style></head><body>${chapter.html}</body></html>`}/>
  <div className="epub-bottom">
   <button type="button" disabled={index===0} onClick={()=>go(index-1)}>Vorig hoofdstuk</button>
   <select aria-label="Inhoud" value={index} onChange={e=>setIndex(Number(e.target.value))}>{book.chapters.map((c,i)=><option key={i} value={i}>{(i+1)+'. '+c.title}</option>)}</select>
   <button type="button" disabled={index===book.chapters.length-1} onClick={()=>go(index+1)}>Volgend hoofdstuk</button>
  </div>
 </div>;
}
