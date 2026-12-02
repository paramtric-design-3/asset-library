import {useState,useEffect} from 'react';
import {migrateSources,type SourceFolder} from './sourceFolders';
export type Preferences={favorites:string[];collections:Record<string,string[]>;library:string;textureFolder?:string;sources:SourceFolder[];linkedAxes?:Record<string,"Y"|"Z">;removedObjects?:Record<string,string>;discardedObjects?:string[]};
const empty:Preferences={favorites:[],collections:{},library:'',sources:[]};
export function usePreferences(){const [prefs,setPrefs]=useState<Preferences>(()=>{try{const p=JSON.parse(localStorage.getItem('archive.preferences')||'null');return p&&Array.isArray(p.favorites)&&p.collections&&typeof p.library==='string'?(Array.isArray(p.sources)?p:{...p,...migrateSources(p)}):{...empty,...migrateSources(empty)}}catch{return empty}});useEffect(()=>{try{localStorage.setItem('archive.preferences',JSON.stringify(prefs))}catch(e){console.error('Preferences could not be saved',e)}},[prefs]);return [prefs,setPrefs] as const}
