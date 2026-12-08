import {useEffect,useState} from 'react';
import {errorLine} from './errorText';
import {getVersion} from '@tauri-apps/api/app';
import {invoke} from '@tauri-apps/api/core';
import {Glyph} from './Glyph';

type Channel='stable'|'development';
type UpdateInfo={version:string;notes?:string|null};
type UpdateState='checking'|'current'|'available'|'error'|'busy'|'complete';

export function Updates(){
 const [channel,setChannel]=useState<Channel>(()=>localStorage.getItem('archive.updateChannel')==='development'?'development':'stable');
 const [update,setUpdate]=useState<UpdateInfo|null>(null);
 const [version,setVersion]=useState('');
 const [status,setStatus]=useState('Controleren op updates…');
 const [state,setState]=useState<UpdateState>('checking');
 const [busy,setBusy]=useState(false);

 async function refresh(target:Channel=channel){
  setBusy(true);
  setUpdate(null);
  setState('checking');
  setStatus('Controleren op updates…');
  try{
   const installed=await getVersion();
   setVersion(installed);
   const next=await invoke<UpdateInfo|null>('check_channel_update',{channel:target});
   setUpdate(next);
   if(next){
    setState('available');
    setStatus(installed+' · Update beschikbaar');
   }else{
    setState('current');
    setStatus(installed+' · Actueel');
   }
  }catch(e){
   setState('error');
   setStatus((version||'onbekend')+' · '+errorLine(e,'Controle op updates mislukt.'));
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
  setStatus('Versie '+update.version+' installeren…');
  try{
   await invoke('install_channel_update',{channel:channel,expectedVersion:update.version});
   setUpdate(null);
   setState('complete');
   setStatus('Versie '+update.version+' geïnstalleerd. Start Asset Library opnieuw als de app niet vanzelf opent.');
  }catch(e){
   setState('error');
   setStatus(errorLine(e,'Update mislukt.'));
  }finally{
   setBusy(false);
  }
 }

 return <section className="updates-panel settings-list" aria-label="Updates">
  <div className="settings-row">
   <span className="settings-label">Updatekanaal</span>
   <span className="settings-choice" role="group" aria-label="Updatekanaal">
    {(['stable','development'] as const).map(option=><button key={option} type="button" aria-pressed={channel===option} disabled={busy} onClick={()=>chooseChannel(option)}>{option==='stable'?'Stabiel':'Ontwikkeling'}</button>)}
   </span>
  </div>
  <div className="settings-row">
   <span className="settings-label">Versie</span>
   <span className="settings-value">
    <span className={'update-status update-status--'+state} role="status" aria-live="polite">{state==='current'&&status.endsWith(' · Actueel')?<>{status.slice(0,-' · Actueel'.length)} · <span className="update-current">Actueel</span></>:status}</span>
    {update?<button type="button" className="settings-link" disabled={busy} onClick={()=>void install()}>{busy?"Even geduld…":"Bijwerken naar "+update.version}</button>:
     <button type="button" className={'icon-action update-check'+(state==='checking'?' refreshing':'')} title="Controleren op updates" aria-label="Controleren op updates" aria-busy={state==='checking'} disabled={busy} onClick={()=>void refresh()}><Glyph kind="refresh"/></button>}
   </span>
  </div>
 </section>;
}
