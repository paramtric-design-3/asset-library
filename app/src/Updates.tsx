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
    setStatus(installed+' · Update available');
   }else{
    setState('current');
    setStatus(installed+' · Up to date');
   }
  }catch(e){
   setState('error');
   setStatus((version||'unknown')+' · Update check failed: '+String(e));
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
   setUpdate(null);
   setState('complete');
   setStatus('Version '+update.version+' installed. Restart Asset Library if it does not reopen automatically.');
  }catch(e){
   setState('error');
   setStatus('Update failed: '+String(e));
  }finally{
   setBusy(false);
  }
 }

 return <section className="updates-panel settings-list" aria-label="Updates">
  <div className="settings-row">
   <span className="settings-label">Update channel</span>
   <span className="settings-choice" role="group" aria-label="Update channel">
    {(['stable','development'] as const).map(option=><button key={option} type="button" aria-pressed={channel===option} disabled={busy} onClick={()=>chooseChannel(option)}>{option==='stable'?'Stable':'Development'}</button>)}
   </span>
  </div>
  <div className="settings-row">
   <span className="settings-label">Version</span>
   <span className="settings-value">
    <span className={'update-status update-status--'+state} role="status" aria-live="polite">{status}</span>
    <button type="button" className="settings-link" disabled={busy} onClick={()=>update?void install():void refresh()}>{busy?"Please wait…":update?"Update to "+update.version:"Check for updates"}</button>
   </span>
  </div>
 </section>;
}
