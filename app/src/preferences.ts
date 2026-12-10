import {useState,useEffect} from 'react';
import {migrateSources,normalizeSources,treeLibrary,type SourceFolder,type SourceKind} from './sourceFolders';
export type Preferences={favorites:string[];collections:Record<string,string[]>;library:string;libraryKind?:SourceKind|'unassigned';textureFolder?:string;sources:SourceFolder[];librarySubfolders?:Record<string,SourceKind>;linkedAxes?:Record<string,"Y"|"Z">;removedObjects?:Record<string,string>;discardedObjects?:string[];unpackFolder?:string;
 /** Set once the menu follows the library folder (December 2026); `previousFolders` are the folders used before, kept so they can be chosen again. */
 tree?:boolean;previousFolders?:string[]};
const empty:Preferences={favorites:[],collections:{},library:'',sources:[]};
/** Moves earlier settings to the library folder as the menu's tree, once. The old links stay in `sources`, unused. */
function toTree(p:Preferences):Preferences{if(p.tree)return p;const {library,previous}=treeLibrary(p.library,p.sources);return {...p,library,previousFolders:[...new Set([...(p.previousFolders||[]),...previous])],tree:true}}
export function usePreferences(){const [prefs,setPrefs]=useState<Preferences>(()=>toTree(load()));useEffect(()=>{try{localStorage.setItem('archive.preferences',JSON.stringify(prefs))}catch(e){console.error('Preferences could not be saved',e)}},[prefs]);return [prefs,setPrefs] as const}
function load():Preferences{{try{const p=JSON.parse(localStorage.getItem('archive.preferences')||'null');return p&&Array.isArray(p.favorites)&&p.collections&&typeof p.library==='string'?(Array.isArray(p.sources)?{...p,sources:normalizeSources(p.sources),librarySubfolders:normalizeSources([{path:'',kind:'objects',subfolders:p.librarySubfolders}])[0].subfolders}:{...p,...migrateSources(p)}):{...empty,...migrateSources(empty)}}catch{return empty}}}
