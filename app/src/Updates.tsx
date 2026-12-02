import {useEffect,useState} from 'react';
import {check,type Update} from '@tauri-apps/plugin-updater';
export function Updates(){
 const [update,setUpdate]=useState<Update|null>(null),[status,setStatus]=useState(''),[busy,setBusy]=useState(false);
 async function refresh(){setBusy(true);try{const next=await check();setUpdate(next);setStatus(next?'Update available':'You are up to date.')}catch(e){setStatus('Update check unavailable: '+String(e))}finally{setBusy(false)}}
 useEffect(()=>{void refresh()},[]);
 async function install(){if(!update||busy)return;setBusy(true);try{await update.downloadAndInstall(event=>{if(event.event==='Started')setStatus('Downloading signed update…');if(event.event==='Finished')setStatus('Download complete. Installing…')});setStatus('Installation complete. Reopen Object Archive if necessary.')}catch(e){setStatus(String(e))}finally{setBusy(false)}}
 return <section className="asset-editor"><h2>Software updates</h2><p>Signed public releases · no GitHub login required</p><button disabled={busy} onClick={()=>void refresh()}>Check for updates</button>{update&&<><p>Available: {update.version}</p><p>{update.body}</p><button disabled={busy} onClick={()=>void install()}>Download and install</button></>}<p role="status">{status}</p></section>
}
