import {useEffect,useState} from 'react';
import {getVersion} from '@tauri-apps/api/app';
import {check,type Update} from '@tauri-apps/plugin-updater';

type UpdateState='checking'|'current'|'available'|'error'|'busy'|'complete';

export function Updates(){
 const [update,setUpdate]=useState<Update|null>(null);
 const [version,setVersion]=useState('');
 const [status,setStatus]=useState('Checking for updates…');
 const [state,setState]=useState<UpdateState>('checking');
 const [busy,setBusy]=useState(false);

 async function refresh(){
  setBusy(true);
  setState('checking');
  setStatus('Checking for updates…');
  try{
   const installed=await getVersion();
   setVersion(installed);
   const next=await check();
   setUpdate(next);
   if(next){
    setState('available');
    setStatus(`Version ${installed} · Update available: ${next.version}`);
   }else{
    setState('current');
    setStatus(`Version ${installed} · Up to date`);
   }
  }catch(e){
   setState('error');
   setStatus(`Version ${version||'unknown'} · Update check failed: ${String(e)}`);
  }finally{
   setBusy(false);
  }
 }

 useEffect(()=>{void refresh()},[]);

 async function install(){
  if(!update||busy)return;
  setBusy(true);
  setState('busy');
  setStatus(`Downloading version ${update.version}…`);
  try{
   await update.downloadAndInstall(event=>{
    if(event.event==='Started')setStatus(`Downloading version ${update.version}…`);
    if(event.event==='Finished')setStatus('Download complete. Installing…');
   });
   setState('complete');
   setStatus(`Version ${update.version} installed. Restart Object Archive to finish.`);
  }catch(e){
   setState('error');
   setStatus(`Update failed: ${String(e)}`);
  }finally{
   setBusy(false);
  }
 }

 return <section className="asset-editor updates-panel">
  <h2>Software updates</h2>
  <p className={`update-status update-status--${state}`} role="status" aria-live="polite">{status}</p>
  <button disabled={busy} onClick={()=>void refresh()}>{busy?'Please wait…':'Check for updates'}</button>
  {update&&<button className="update-install" disabled={busy} onClick={()=>void install()}>Update to {update.version}</button>}
 </section>;
}
