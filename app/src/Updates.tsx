import {useEffect,useState} from 'react';
import {getVersion} from '@tauri-apps/api/app';
import {invoke} from '@tauri-apps/api/core';

type Channel='stable'|'development';
type UpdateInfo={version:string;notes?:string|null};
type UpdateState='checking'|'current'|'available'|'error'|'busy'|'complete';

export function Updates(){
 const [channel,setChannel]=useState<Channel>(()=>localStorage.getItem('archive.updateChannel')==='development'?'development':'stable');
 const [update,setUpdate]=useState<UpdateInfo|null>(null);
 const [version,setVersion]=useState('');
 const [status,setStatus]=useState('Checking for updates…');
 const [state,setState]=useState<UpdateState>('checking');
 const [busy,setBusy]=useState(false);

 async function refresh(target:Channel=channel){
  setBusy(true);
  setUpdate(null);
  setState('checking');
  setStatus('Checking for updates…');
  try{
   const installed=await getVersion();
   setVersion(installed);
   const next=await invoke<UpdateInfo|null>('check_channel_update',{channel:target});
   setUpdate(next);
   if(next){
    setState('available');
    setStatus('Version '+installed+' · Update available: '+next.version);
   }else{
    setState('current');
    setStatus('Version '+installed+' · '+(target==='development'?'Development':'Stable')+' · Up to date');
   }
  }catch(e){
   setState('error');
   setStatus('Version '+(version||'unknown')+' · Update check failed: '+String(e));
  }finally{
   setBusy(false);
  }
 }

 useEffect(()=>{void refresh(channel)},[channel]);

 function chooseChannel(next:Channel){
  if(busy||next===channel)return;
  localStorage.setItem('archive.updateChannel',next);
  setChannel(next);
 }

 async function install(){
  if(!update||busy)return;
  setBusy(true);
  setState('busy');
  setStatus('Installing version '+update.version+'…');
  try{
   await invoke('install_channel_update',{channel:channel,expectedVersion:update.version});
   setState('complete');
   setStatus('Version '+update.version+' installed. Restart Object Archive if it does not reopen automatically.');
  }catch(e){
   setState('error');
   setStatus('Update failed: '+String(e));
  }finally{
   setBusy(false);
  }
 }

 return <section className="asset-editor updates-panel">
  <h2>Software updates</h2>
  <div className="update-channel-switch" role="group" aria-label="Update channel">
   <button type="button" className={channel==='stable'?'selected':''} aria-pressed={channel==='stable'} disabled={busy} onClick={()=>chooseChannel('stable')}>Stable</button>
   <button type="button" className={channel==='development'?'selected':''} aria-pressed={channel==='development'} disabled={busy} onClick={()=>chooseChannel('development')}>Development</button>
  </div>
  {channel==='development'&&<p className="update-channel-warning">Development builds may contain unfinished features.</p>}
  <p className={'update-status update-status--'+state} role="status" aria-live="polite">{status}</p>
  <div className="update-actions">
   <button disabled={busy} onClick={()=>void refresh()}>{busy?'Please wait…':'Check for updates'}</button>
   {update&&<button className="update-install" disabled={busy} onClick={()=>void install()}>Update to {update.version}</button>}
  </div>
 </section>;
}
