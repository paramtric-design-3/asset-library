import {useEffect,useRef,useState} from 'react';

const batchSize=12;

export function useCatalogueBatch(total:number,queryKey:string) {
 const [batch,setBatch]=useState({key:queryKey,limit:batchSize});
 const marker=useRef<HTMLDivElement>(null);
 const limit=batch.key===queryKey?batch.limit:batchSize;
 const hasMore=limit<total;

 useEffect(()=>{
  setBatch({key:queryKey,limit:batchSize});
  window.scrollTo({top:0});
 },[queryKey]);

 useEffect(()=>{
  const target=marker.current;
  if(!target||!hasMore)return;
  // Older webviews can still show the full catalogue.
  if(typeof IntersectionObserver==='undefined'){
   setBatch({key:queryKey,limit:total});
   return;
  }
  const observer=new IntersectionObserver(entries=>{
   if(!entries.some(entry=>entry.isIntersecting))return;
   observer.disconnect();
   setBatch({key:queryKey,limit:Math.min(total,limit+batchSize)});
  },{rootMargin:'320px 0px'});
  observer.observe(target);
  return()=>observer.disconnect();
 },[hasMore,limit,total,queryKey]);

 return {limit,marker,hasMore};
}
