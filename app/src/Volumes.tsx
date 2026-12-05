import {useCallback,useEffect,useRef,useState} from 'react';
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
  for(const source of sources)await invoke('queue_volume',{source,destination}).catch(error=>setJobs(current=>({...current,errors:{...current.errors,[source]:String(error)}})));
  setJobs(await invoke<Jobs>('volume_jobs'));
 }
 async function stop(source:string) {await invoke('stop_volume',{source});setJobs(await invoke<Jobs>('volume_jobs'))}
 async function inspect(source:string) {
  setContents(current=>({...current,[source]:'Reading contents…'}));
  const result=await invoke<Inspection>('inspect_volume',{source}).catch(error=>String(error));
  setContents(current=>({...current,[source]:result}));
 }

 function describe(volume:VolumeFile) {
  const status=statuses[volume.path];
  const error=Object.entries(jobs.errors).find(([source])=>same(source,volume.path))?.[1];
  if(jobs.running&&same(jobs.running.source,volume.path)){
   const {done,total,model}=jobs.running;
   return {text:total?`Unpacking ${done} of ${total}`+(model?' · '+model:''):'Reading volume…',action:<button onClick={()=>void stop(volume.path)}>Pause</button>};
  }
  if(jobs.waiting.some(source=>same(source,volume.path)))return {text:'Queued',action:<button onClick={()=>void stop(volume.path)}>Remove from queue</button>};
  if(error)return {text:error,error:true,action:<button onClick={()=>void queue([volume.path])}>Try again</button>};
  if(status?.finished)return {text:`Unpacked · ${status.done} models`+(status.skipped?` · ${status.skipped} skipped`:''),action:null};
  if(status)return {text:`${status.done} of ${status.total} unpacked`,action:<button onClick={()=>void queue([volume.path])}>Continue</button>};
  return {text:'Not unpacked',action:<button onClick={()=>void queue([volume.path])}>Unpack</button>};
 }

 const open=(volumes||[]).filter(volume=>!statuses[volume.path]?.finished);
 return <section className="volumes" aria-labelledby="volumes-title">
  <div className="volumes-heading">
   <h2 id="volumes-title">Volumes</h2>
   <div className="volumes-actions">
    <button onClick={()=>setRevision(n=>n+1)}>Search again</button>
    {open.length>1&&<button onClick={()=>void queue(open.map(volume=>volume.path))}>Unpack all ({open.length})</button>}
   </div>
  </div>
  <p className="volumes-note">Volumes are unpacked one at a time. Each model gets its own folder with only the OBJ, MTL, textures and preview. A paused volume continues with the next unfinished model.</p>
  <p className="volumes-destination"><span><strong>Unpack to</strong><small>{destination||'Choose a folder'}</small></span><button onClick={onChooseDestination}>Change…</button></p>
  {volumes===null?<p className="volumes-note">Searching linked folders for .isz and .iso files…</p>:!volumes.length?<p className="volumes-note">No .isz or .iso files found in the linked folders.</p>:
  <ul className="volume-list">
   {volumes.map(volume=>{
    const state=describe(volume),status=statuses[volume.path],content=contents[volume.path];
    const notes=[...(status?.skippedModels||[]).map(s=>'Skipped '+s.model+': '+s.reason),...(status?.warnings||[])];
    return <li key={volume.path}>
     <span className="volume-name"><strong>{volume.name}</strong><small>{volume.path} · {size(volume.bytes)}</small>
      {content&&<small>{typeof content==='string'?content:`${content.models} OBJ models · ${content.files} files · ${size(content.bytes)} · `+Object.entries(content.formats).sort((a,b)=>b[1]-a[1]).slice(0,8).map(([ext,n])=>`${n} ${ext||'other'}`).join(', ')}</small>}
      {notes.length>0&&<details><summary>{notes.length} note{notes.length===1?'':'s'}</summary><ul>{notes.slice(0,50).map((note,i)=><li key={i}>{note}</li>)}</ul></details>}
     </span>
     <span className={'volume-status'+(state.error?' error':'')} role="status">{state.text}</span>
     <span className="volume-buttons">{!content&&<button onClick={()=>void inspect(volume.path)}>Contents</button>}{state.action}</span>
    </li>;
   })}
  </ul>}
 </section>;
}
