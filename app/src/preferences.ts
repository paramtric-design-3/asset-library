import {useState,useEffect} from 'react';
import {migrateSources,normalizeSources,type SourceFolder,type SourceKind} from './sourceFolders';
export type Preferences={favorites:string[];collections:Record<string,string[]>;library:string;libraryKind?:SourceKind|'unassigned';textureFolder?:string;sources:SourceFolder[];librarySubfolders?:Record<string,SourceKind>;linkedAxes?:Record<string,"Y"|"Z">;removedObjects?:Record<string,string>;discardedObjects?:string[];unpackFolder?:string};
const empty:Preferences={favorites:[],collections:{},library:'',sources:[]};
/**
 * Version 0.9 briefly made the menu follow one library folder (December 2026) and then went back to linked folders (Friso).
 * That version had made a linked folder the library and kept the earlier library in `previousFolders`: this puts the earlier library back,
 * so the links set up before work again. Files on disk were never moved.
 */
function undoTree(p:any){
 if(!p||!p.tree)return p;
 const {tree:_tree,previousFolders,...rest}=p;
 const previous:string[]=Array.isArray(previousFolders)?previousFolders.filter((path:unknown):path is string=>typeof path==='string'):[];
 const key=(path:string)=>path.replace(/\\/g,'/').replace(/\/+$/,'').toLowerCase();
 const wasLinked=Array.isArray(rest.sources)&&rest.sources.some((source:{path?:unknown})=>typeof source?.path==='string'&&key(source.path)===key(rest.library||''));
 if(!wasLinked)return rest;
 const standard=previous.find(path=>/[\\/]com\.parametricdesign\.objectarchive[\\/]library[\\/]?$/i.test(path));
 return {...rest,library:standard||''};
}
export function usePreferences(){const [prefs,setPrefs]=useState<Preferences>(()=>{try{const p=undoTree(JSON.parse(localStorage.getItem('archive.preferences')||'null'));return p&&Array.isArray(p.favorites)&&p.collections&&typeof p.library==='string'?(Array.isArray(p.sources)?{...p,sources:normalizeSources(p.sources),librarySubfolders:normalizeSources([{path:'',kind:'objects',subfolders:p.librarySubfolders}])[0].subfolders}:{...p,...migrateSources(p)}):{...empty,...migrateSources(empty)}}catch{return empty}});useEffect(()=>{try{localStorage.setItem('archive.preferences',JSON.stringify(prefs))}catch(e){console.error('Preferences could not be saved',e)}},[prefs]);return [prefs,setPrefs] as const}
