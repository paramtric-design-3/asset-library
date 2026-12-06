import {useSyncExternalStore} from 'react';

/** How a library page shows its items: as a gallery of tiles in one of three sizes, or as a list. */
export type LibraryView={layout:'gallery'|'list';size:'small'|'medium'|'large'};

const key='archive.libraryView';
const fallback:LibraryView={layout:'gallery',size:'medium'};
const listeners=new Set<()=>void>();
let current=read();

function read():LibraryView {
 try{
  const stored=JSON.parse(localStorage.getItem(key)||'null');
  return {layout:stored?.layout==='list'?'list':'gallery',size:['small','large'].includes(stored?.size)?stored.size:'medium'};
 }catch{return fallback}
}

export function setLibraryView(next:Partial<LibraryView>) {
 current={...current,...next};
 try{localStorage.setItem(key,JSON.stringify(current))}catch{/* the choice then lasts until the app closes */}
 listeners.forEach(listener=>listener());
}

/** One view setting for every library page, kept between sessions. */
export function useLibraryView() {
 return useSyncExternalStore(listener=>{listeners.add(listener);return()=>listeners.delete(listener)},()=>current);
}

/** Classes for a catalogue grid in the chosen view. */
export const viewClass=(view:LibraryView)=>view.layout==='list'?' view-list':' view-'+view.size;
