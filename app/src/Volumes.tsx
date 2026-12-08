import {useCallback,useEffect,useRef,useState} from 'react';
import {errorLine} from './errorText';
import {invoke} from '@tauri-apps/api/core';
import {pathKey} from './sourceFolders';

type VolumeFile={name:string;path:string;bytes:number};
type VolumeStatus={total:number;done:number;skipped:number;warnings:string[];skippedModels:{model:string;reason:string}[];finished:boolean;folder:string};
type Jobs={running:{source:string;done:number;total:number;model:string}|null;waiting:string[];errors:Record<string,string>};
type Inspection={files:number;bytes:number;models:number;formats:Record<string,number>};

const size=(bytes:number)=>bytes>=1e9?(bytes/1e9).toFixed(1)+' GB':Math.max(1,Math.round(bytes/1e6))+' MB';
const same=(a:string,b:string)=>pathKey(a)===pathKey(b);

/**
 * The .isz and .iso volumes in the linked folders. Each volume is unpacked one model at a time into
 * `<destination>/<volume>/<model>/` with only the OBJ, MTL, textures and preview; volumes run one after the other.
 */
export function Volumes({folders,destination,onChooseDestination,onUnpacked}:{folders:string[];destination:string;onChooseDestination:()=>void;onUnpacked:()=>void}) {
 const [volumes,setVolumes]=useState<VolumeFile[]|null>(null);
 const [statuses,setStatuses]=useState<Record<string,VolumeStatus>>({});
 const [jobs,setJobs]=useState<Jobs>({running:null,waiting:[],errors:{}});
 const [contents,setContents]=useState<Record<string,Inspection|string>>({});
 const [revision,setRevision]=useState(0);
 const [expanded,setExpanded]=useState(false);
 const folderKey=folders.map(pathKey).join('|');
 const active=!!jobs.running||jobs.waiting.length>0;
 const lastRunning=useRef('');

 useEffect(()=>{
  let live=true;setVolumes(null);
  invoke<VolumeFile[]>('find_volumes',{folders}).then(rows=>{if(live)setVolumes(rows)}).catch(()=>{if(live)setVolumes([])});
  return()=>{live=false};
  // eslint-disable-next-line react-hooks/exhaustive-deps
 },[folderKey,revision]);

 const readStatus=useCallback(async()=>{
  if(!volumes?.length||!destination)return;
  setStatuses(await invoke<Record<string,VolumeStatus>>('volume_status',{sources:volumes.map(v=>v.path),destination}).catch(()=>({})));
 },[volumes,destination]);
 useEffect(()=>{void readStatus()},[readStatus]);

 // Polls the queue while a volume is running or waiting; a finished or paused volume refreshes the library.
 useEffect(()=>{
  let live=true;
  const poll=async()=>{
   const next=await invoke<Jobs>('volume_jobs').catch(()=>null);
   if(!live||!next)return;
   setJobs(next);
   const running=next.running?.source||'';
   if(running!==lastRunning.current){if(lastRunning.current){void readStatus();onUnpacked()}lastRunning.current=running}
   else if(next.running&&next.running.done%5===0)void readStatus();
  };
  void poll();
  const timer=window.setInterval(()=>void poll(),active?1500:6000);
  return()=>{live=false;window.clearInterval(timer)};
 },[active,readStatus,onUnpacked]);

 async function queue(sources:string[]) {
  for(const source of sources)await invoke('queue_volume',{source,destination}).catch(error=>setJobs(current=>({...current,errors:{...current.errors,[source]:errorLine(error)}})));
  setJobs(await invoke<Jobs>('volume_jobs'));
 }
 async function stop(source:string) {await invoke('stop_volume',{source});setJobs(await invoke<Jobs>('volume_jobs'))}
 async function inspect(source:string) {
  setContents(current=>({...current,[source]:'Inhoud lezen…'}));
  const result=await invoke<Inspection>('inspect_volume',{source}).catch(error=>errorLine(error));
  setContents(current=>({...current,[source]:result}));
 }

 function describe(volume:VolumeFile) {
  const status=statuses[volume.path];
  const error=Object.entries(jobs.errors).find(([source])=>same(source,volume.path))?.[1];
  const action=(label:string,run:()=>void)=><button className="text-action" onClick={run}>{label}</button>;
  if(jobs.running&&same(jobs.running.source,volume.path)){
   const {done,total,model}=jobs.running;
   return {text:total?`Uitpakken ${done} van ${total}`+(model?' · '+model:''):'Volume lezen…',action:action('Pauzeren',()=>void stop(volume.path))};
  }
  if(jobs.waiting.some(source=>same(source,volume.path)))return {text:'In de wachtrij',action:action('Uit wachtrij',()=>void stop(volume.path))};
  if(error)return {text:error,error:true,action:action('Opnieuw',()=>void queue([volume.path]))};
  if(status?.finished)return {text:`Uitgepakt · ${status.done} modellen`+(status.skipped?` · ${status.skipped} overgeslagen`:''),action:null};
  if(status)return {text:`${status.done} van ${status.total} uitgepakt`,action:action('Verder',()=>void queue([volume.path]))};
  return {text:'',action:action('Uitpakken',()=>void queue([volume.path]))};
 }

 if(volumes!==null&&!volumes.length)return null;
 const open=(volumes||[]).filter(volume=>!statuses[volume.path]?.finished);
 const parent=(path:string)=>path.replace(/[\\/][^\\/]*$/,'');
 // Volumes grouped per folder: the folder is shown once, each row only names the volume.
 const groups=new Map<string,{path:string;items:VolumeFile[]}>();
 for(const volume of volumes||[]){const path=parent(volume.path),key=pathKey(path);const group=groups.get(key)||{path,items:[]};group.items.push(volume);groups.set(key,group)}
 const count=volumes?.length??0;
 return <section className="attention" aria-labelledby="attention-title">
  <div className="attention-heading">
   <h2 id="attention-title">Aandacht vereist{volumes?<span className="attention-count">{open.length<count?`${open.length} van ${count}`:count}</span>:null}</h2>

   <button type="button" className="source-expand" aria-expanded={expanded} aria-controls="attention-list" title={expanded?'Inklappen':'Uitklappen'} aria-label={expanded?'Bestanden verbergen':'Bestanden tonen'} onClick={()=>setExpanded(!expanded)}><span className="library-chevron" aria-hidden="true"/></button>
  </div>
  {/* The explanation shows only when the block is open; folded, only the heading and count remain. */}
  {expanded&&<div className="attention-note">
   <p>Asset Library kan onderstaande bestanden niet uitlezen.</p>
   <p>Pak uit of converteer naar een van de volgende bestandstypen:</p>
   <dl className="attention-types">
    <dt>3D objecten</dt><dd><code>.obj</code> <code>.3dm</code></dd>
    <dt>2D objecten en materialen</dt><dd><code>.jpg</code> <code>.png</code> <code>.webp</code> <code>.bmp</code> <code>.svg</code></dd>
   </dl>
  </div>}
  {expanded&&<div id="attention-list">
   <dl className="attention-target"><dt>Uitpakken naar</dt><dd><code title={destination}>{destination||'Geen map gekozen'}</code></dd><dd><button className="text-action" onClick={onChooseDestination}>Wijzigen</button></dd></dl>
   {volumes===null?<p className="attention-note">Gekoppelde mappen doorzoeken…</p>:[...groups.values()].map(group=><section className="volume-group" key={group.path} aria-label={group.path}>
    <h3 title={group.path}><span>{group.path.split(/[\\/]/).filter(Boolean).pop()}</span><small>{group.items.length} {group.items.length===1?'bestand':'bestanden'} · {size(group.items.reduce((sum,v)=>sum+v.bytes,0))}</small></h3>
    <ul className="volume-list">
     {group.items.map(volume=>{
      const state=describe(volume),status=statuses[volume.path],content=contents[volume.path];
      const notes=[...(status?.skippedModels||[]).map(s=>'Overgeslagen '+s.model+': '+s.reason),...(status?.warnings||[])];
      return <li key={volume.path} className={state.text?'has-status':''}>
       <span className="volume-name">{volume.name.replace(/\.(isz|iso)$/i,'')}<code className="volume-size">.{volume.name.split('.').pop()?.toLowerCase()} · {size(volume.bytes)}</code></span>
       <span className={'volume-status'+(state.error?' error':'')} role="status">{state.text}</span>
       <span className="volume-buttons">{!content&&<button className="text-action" onClick={()=>void inspect(volume.path)}>Inhoud</button>}{state.action}</span>
       {(content||notes.length>0)&&<div className="volume-details">
        {content&&<small>{typeof content==='string'?content:`${content.models} OBJ-modellen · ${content.files} bestanden · `+Object.entries(content.formats).sort((a,b)=>b[1]-a[1]).slice(0,8).map(([ext,n])=>`${n} ${ext||'overig'}`).join(', ')}</small>}
        {notes.length>0&&<details><summary>{notes.length} {notes.length===1?'melding':'meldingen'}</summary><ul>{notes.slice(0,50).map((note,i)=><li key={i}>{note}</li>)}</ul></details>}
       </div>}
      </li>;
     })}
    </ul>
   </section>)}
  </div>}
 </section>;
}
