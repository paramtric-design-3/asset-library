import {useEffect,useState} from 'react';
import {invoke} from '@tauri-apps/api/core';
type Release={tag_name:string;body?:string};
export function Updates(){
 const [release,setRelease]=useState<Release|null>(null),[status,setStatus]=useState(''),[busy,setBusy]=useState(false);
 async function check(){try{setRelease(await invoke<Release|null>('check_update'));setStatus('Update check completed')}catch(e){setStatus(String(e))}}
 useEffect(()=>{void check();const timer=window.setInterval(()=>void check(),3600000);return()=>window.clearInterval(timer)},[]);
 async function install(){if(!release||busy)return;setBusy(true);try{await invoke('install_update',{tag:release.tag_name})}catch(e){setStatus(String(e));setBusy(false)}}
 return <section className="asset-editor"><h2>Software updates</h2><p>Development channel · private GitHub releases</p><button disabled={busy} onClick={()=>void check()}>Check for updates</button>{release&&<><p>Available: {release.tag_name}</p><p>{release.body}</p><button disabled={busy} onClick={()=>void install()}>{busy?'Downloading…':'Download and install'}</button></>}<p role="status">{status}</p></section>
}
