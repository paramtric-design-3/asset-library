import {useSyncExternalStore} from 'react';

/** How a library page shows its items: as a gallery with a set number of tiles per row, or as a list. */
export type LibraryView={layout:'gallery'|'list';columns:number};

/** The tile counts per row on offer. */
export const columnChoices=[3,4,5,6];
const oldSizes:Record<string,number>={small:6,medium:4,large:3};

const key='archive.libraryView';
const fallback:LibraryView={layout:'gallery',columns:4};
const listeners=new Set<()=>void>();
let current=read();

function read():LibraryView {
 try{
  const stored=JSON.parse(localStorage.getItem(key)||'null');
  const columns=columnChoices.includes(stored?.columns)?stored.columns:oldSizes[stored?.size]||fallback.columns;
  return {layout:stored?.layout==='list'?'list':'gallery',columns};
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
export const viewClass=(view:LibraryView)=>view.layout==='list'?' view-list':' view-columns-'+view.columns;
