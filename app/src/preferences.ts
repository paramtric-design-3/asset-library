import {useState,useEffect} from 'react';
export type Preferences={favorites:string[];collections:Record<string,string[]>;library:string;textureFolder?:string};
const empty:Preferences={favorites:[],collections:{},library:''};
export function usePreferences(){const [prefs,setPrefs]=useState<Preferences>(()=>{try{const p=JSON.parse(localStorage.getItem('archive.preferences')||'null');return p&&Array.isArray(p.favorites)&&p.collections&&typeof p.library==='string'?p:empty}catch{return empty}});useEffect(()=>{try{localStorage.setItem('archive.preferences',JSON.stringify(prefs))}catch(e){console.error('Preferences could not be saved',e)}},[prefs]);return [prefs,setPrefs] as const}
