import {useEffect,useMemo,useRef,useState} from 'react';
import {ErrorNotice} from './Notice';
import {describeFolderError,errorLine} from './errorText';
import {invoke} from '@tauri-apps/api/core';
import {objectCategories} from './objectCategory';
import {folderName,libraries,type SourceFolder,type SourceKind} from './sourceFolders';
import {tidyPlan,sortFolder,type TidyPlan} from './tidyPlan';
import {buildPlan,categoriesFor,categoryOf,folderCategory,targets,type PlanItem,type TransferFile} from './transferPlan';

type CopyResult={from:string;to:string;status:'gekopieerd'|'identiek'|'fout';message:string};
type LogSummary={id:string;source:string;created:number;undone:boolean;count:number;bytes:number};

const BATCH=25;
const PAGE=200;

export function size(bytes:number) {
 if(bytes<1024)return bytes+' B';
 const units=['kB','MB','GB','TB'];let value=bytes/1024,unit=0;
 while(value>=1024&&unit<units.length-1){value/=1024;unit++}
 return value.toLocaleString('nl-NL',{maximumFractionDigits:value<10?1:0})+' '+units[unit];
}
const count=(n:number,one:string,more:string)=>`${n.toLocaleString('nl-NL')} ${n===1?one:more}`;
/** The description of a name, without " - Bron", to find a category again. */
const description=(name:string)=>name.replace(/\s+-\s+[^-]+$/,'');

/**
 * Overzetten: a preview of every item of a linked folder with its new name and place in the standard library.
 * Nothing is written until Overzetten; the files are copied, the originals stay where they are.
 */
export function Transfer({source,library,onClose,onDone,onUnlink}:{source:SourceFolder;library:string;onClose:()=>void;onDone:(kinds:SourceKind[])=>void;onUnlink:()=>void}) {
 const [items,setItems]=useState<PlanItem[]|null>(null);
 const [error,setError]=useState('');
 const [filter,setFilter]=useState<string>('');
 const [query,setQuery]=useState('');
 const [limit,setLimit]=useState(PAGE);
 const [progress,setProgress]=useState<{done:number;total:number}|null>(null);
 const [results,setResults]=useState<CopyResult[]|null>(null);
 const stop=useRef(false);

 useEffect(()=>{
  let live=true;
  invoke<TransferFile[]>('transfer_scan',{folder:source.path})
   .then(files=>{if(live)setItems(buildPlan(files,source))})
   .catch(e=>{if(live)setError(String(e))});
  return()=>{live=false};
 },[source]);

 const shown=useMemo(()=>{
  const needle=query.trim().toLowerCase();
  return (items||[]).filter(item=>(filter===''||(filter==='skipped'?!item.checked:item.kind===filter))
   &&(!needle||item.name.toLowerCase().includes(needle)||item.origin.toLowerCase().includes(needle)));
 },[items,filter,query]);
 const chosen=(items||[]).filter(item=>item.checked);
 const chosenFiles=chosen.reduce((sum,item)=>sum+item.files.length,0);
 const chosenBytes=chosen.reduce((sum,item)=>sum+item.files.reduce((s,f)=>s+f.bytes,0),0);
 const busy=!!progress&&!results;

 function change(id:string,next:Partial<PlanItem>) {
  setItems(current=>current&&current.map(item=>item.id===id?{...item,...next}:item));
 }
 function setKind(item:PlanItem,kind:SourceKind) {
  // Templates, Bronnen and Tools take the folder the file came from; the object libraries a category from the name.
  change(item.id,{kind,category:kind==='objects'||kind==='objects2d'||kind==='materials'?categoryOf(kind,description(item.name)):folderCategory(item.origin)});
 }
 function checkShown(checked:boolean) {
  const ids=new Set(shown.map(item=>item.id));
  setItems(current=>current&&current.map(item=>ids.has(item.id)?{...item,checked}:item));
 }

 async function run() {
  const rows=chosen.flatMap(targets);
  if(!rows.length)return;
  stop.current=false;
  const log='overzetting-'+Date.now();
  const done:CopyResult[]=[];
  setProgress({done:0,total:rows.length});
  for(let i=0;i<rows.length&&!stop.current;i+=BATCH){
   try{done.push(...await invoke<CopyResult[]>('transfer_copy',{library,log,source:source.path,rows:rows.slice(i,i+BATCH)}))}
   catch(e){for(const row of rows.slice(i,i+BATCH))done.push({from:row.from,to:row.to,status:'fout',message:String(e)})}
   setProgress({done:Math.min(i+BATCH,rows.length),total:rows.length});
  }
  setResults(done);
  const copied=new Set(done.filter(row=>row.status==='gekopieerd').map(row=>row.from));
  onDone([...new Set(chosen.filter(item=>item.files.some(file=>copied.has(file.from))).map(item=>item.kind))]);
 }

 const kindOptions=libraries.map(library=><option key={library.kind} value={library.kind}>{library.label}</option>);
 const counts=new Map<string,number>();
 for(const item of items||[])counts.set(item.kind,(counts.get(item.kind)||0)+1);
 const skipped=(items||[]).filter(item=>!item.checked).length;

 return <main className="source-library transfer">
  <div className="catalogue-toolbar">
   <div className="catalogue-heading"><h1>Hernoemen en sorteren</h1></div>
   <div className="toolbar-actions"><button className="text-action" disabled={busy} onClick={onClose}>Terug naar Mappen</button></div>
  </div>
  <dl className="transfer-route">
   <dt>Van</dt><dd><code title={source.path}>{source.path}</code></dd>
   <dt>Naar</dt><dd><code title={library}>{library}</code></dd>
  </dl>
  <p className="transfer-note">Asset Library geeft elk bestand een nieuwe naam en zet het in de juiste map van de standaard bibliotheek. De bestanden worden gekopieerd; de originelen blijven staan. Controleer de nieuwe namen en doelmappen. Elke regel is aan te passen of uit te vinken. Na het overzetten staat de overzetting onder Overzettingen op de pagina Mappen, waar je hem ongedaan kunt maken.</p>

  {error&&<ErrorNotice friendly={describeFolderError(source.path,error)}/>}
  {!items&&!error&&<p className="transfer-note" role="status">Bestanden lezen…</p>}

  {items&&!results&&<>
   <div className="transfer-filters">
    <select aria-label="Toon" value={filter} disabled={busy} onChange={e=>{setFilter(e.target.value);setLimit(PAGE)}}>
     <option value="">Alles ({items.length.toLocaleString('nl-NL')})</option>
     {libraries.filter(library=>counts.get(library.kind)).map(library=><option key={library.kind} value={library.kind}>{library.label} ({counts.get(library.kind)!.toLocaleString('nl-NL')})</option>)}
     {skipped>0&&<option value="skipped">Uitgevinkt ({skipped.toLocaleString('nl-NL')})</option>}
    </select>
    <input type="search" placeholder="Zoeken in namen" aria-label="Zoeken in namen" value={query} disabled={busy} onChange={e=>{setQuery(e.target.value);setLimit(PAGE)}}/>
    <span className="transfer-bulk">
     <button className="text-action" disabled={busy||!shown.length} onClick={()=>checkShown(true)}>Alles aanvinken</button>
     <button className="text-action" disabled={busy||!shown.length} onClick={()=>checkShown(false)}>Alles uitvinken</button>
    </span>
   </div>
   <table className="transfer-table">
    <thead><tr><th aria-label="Overzetten"/><th>Origineel</th><th>Nieuwe naam</th><th>Bibliotheek</th><th>Categorie</th></tr></thead>
    <tbody>
     {shown.slice(0,limit).map(item=>{
      const categories=categoriesFor(item.kind,objectCategories);
      const first=targets(item)[0]?.to||'';
      return <tr key={item.id} className={item.checked?'':'unchecked'}>
       <td><input type="checkbox" checked={item.checked} disabled={busy} aria-label={'Overzetten: '+item.origin} onChange={e=>change(item.id,{checked:e.target.checked})}/></td>
       <td className="transfer-origin"><code title={item.origin}>{item.origin}</code>{item.note&&<small>{item.note}</small>}</td>
       <td className="transfer-name"><input value={item.name} disabled={busy} aria-label={'Nieuwe naam voor '+item.origin} onChange={e=>change(item.id,{name:e.target.value})}/><small title={first}>{first}</small></td>
       <td><select value={item.kind} disabled={busy} aria-label={'Bibliotheek voor '+item.origin} onChange={e=>setKind(item,e.target.value as SourceKind)}>{kindOptions}</select></td>
       <td>{categories.length?<select value={item.category} disabled={busy} aria-label={'Categorie voor '+item.origin} onChange={e=>change(item.id,{category:e.target.value})}>{categories.map(name=><option key={name}>{name}</option>)}</select>:<input value={item.category} disabled={busy} aria-label={'Categorie voor '+item.origin} onChange={e=>change(item.id,{category:e.target.value})}/>}</td>
      </tr>;
     })}
    </tbody>
   </table>
   {shown.length>limit&&<p><button className="text-action" onClick={()=>setLimit(limit+PAGE)}>Meer tonen ({(shown.length-limit).toLocaleString('nl-NL')} over)</button></p>}
   {!shown.length&&<p className="transfer-note">Geen bestanden in deze weergave.</p>}
   <div className="transfer-actions">
    <span role="status">{progress?`${progress.done.toLocaleString('nl-NL')} van ${count(progress.total,'bestand','bestanden')} gekopieerd`:`${count(chosen.length,'item','items')} gekozen · ${count(chosenFiles,'bestand','bestanden')} · ${size(chosenBytes)}`}</span>
    {busy?<button onClick={()=>{stop.current=true}}>Stoppen na deze reeks</button>:<button className="transfer-run" disabled={!chosen.length} onClick={()=>void run()}>Overzetten</button>}
   </div>
  </>}

  {results&&<TransferReport results={results} stopped={stop.current} folder={folderName(source.path)} onUnlink={onUnlink} onClose={onClose}/>}
 </main>;
}

function TransferReport({results,stopped,folder,onUnlink,onClose}:{results:CopyResult[];stopped:boolean;folder:string;onUnlink:()=>void;onClose:()=>void}) {
 const copied=results.filter(row=>row.status==='gekopieerd').length;
 const same=results.filter(row=>row.status==='identiek').length;
 const failed=results.filter(row=>row.status==='fout');
 const renamed=results.filter(row=>row.status==='gekopieerd'&&row.message);
 return <section className="transfer-report" aria-live="polite">
  <h2>{stopped?'Overzetten gestopt':'Overzetten voltooid'}</h2>
  <p>{count(copied,'bestand','bestanden')} gekopieerd.{same>0&&` ${count(same,'bestand','bestanden')} overgeslagen omdat de inhoud al in de bibliotheek staat.`}{failed.length>0&&` ${count(failed.length,'bestand','bestanden')} niet gelukt.`}</p>
  {renamed.length>0&&<details><summary>{count(renamed.length,'bestand kreeg','bestanden kregen')} een volgnummer omdat de naam al bestond</summary><ul>{renamed.slice(0,200).map(row=><li key={row.from}><code>{row.to}</code></li>)}</ul></details>}
  {failed.length>0&&<details open><summary>Niet gelukt</summary><ul>{failed.slice(0,200).map(row=><li key={row.from}><code>{row.from}</code> <small>{errorLine(row.message)}</small></li>)}</ul></details>}
  <p className="transfer-note">De map {folder} is nog gekoppeld. Zolang dat zo is, staat elk overgezet bestand twee keer in de app. Het is verstandig om de map te ontkoppelen zodra de overzetting klopt.</p>
  <div className="transfer-actions"><button onClick={onUnlink}>Map {folder} ontkoppelen</button><button className="text-action" onClick={onClose}>Terug naar Mappen</button></div>
 </section>;
}

/**
 * Bibliotheek opschonen: shown on Mappen while the standard library still has objects in the old layout or unpacked
 * volumes in Archmodels. Shows what moves where, and moves it after a click. The move is in the logbook and can be undone.
 */
/** The source name of a Bibliotheek opschonen logbook. */
const tidySource='Bibliotheek opschonen';
export function TidyLibrary({library,revision,onTidied}:{library:string;revision:number;onTidied:(plan:TidyPlan)=>void}) {
 const [plan,setPlan]=useState<TidyPlan|null>(null),[open,setOpen]=useState(false),[working,setWorking]=useState(false),[note,setNote]=useState('');
 useEffect(()=>{let live=true;tidyPlan(library).then(next=>{if(live)setPlan(next)});return()=>{live=false}},[library,revision]);
 if(!plan||(!plan.objects.length&&!plan.volumes.length))return note?<p className="transfer-note" role="status">{note}</p>:null;
 async function run(){
  if(!plan)return;setWorking(true);
  try{
   const results=await invoke<CopyResult[]>('tidy_library',{library,log:'opschonen-'+Date.now(),rows:plan.rows});
   const failed=results.filter(result=>result.status==='fout');
   onTidied(plan);
   setNote(failed.length?`Opgeschoond, ${count(failed.length,'onderdeel','onderdelen')} niet: ${failed.slice(0,3).map(result=>result.from+' ('+errorLine(result.message)+')').join('; ')}`:'De bibliotheek is opgeschoond. Terugzetten kan onder Overzettingen.');
   setOpen(false);setPlan(await tidyPlan(library));
  }catch(e){setNote(errorLine(e))}
  setWorking(false);
 }
 const summary=[plan.objects.length?count(plan.objects.length,'object staat','objecten staan')+' nog in de oude indeling':'',plan.volumes.length?count(plan.volumes.length,'uitgepakt volume staat','uitgepakte volumes staan')+' nog in Archmodels':''].filter(Boolean).join(' en ');
 return <section className="transfer-logs tidy-library" aria-labelledby="tidy-title">
  <h2 id="tidy-title">Bibliotheek opschonen</h2>
  <p className="transfer-note">In de standaard bibliotheek {summary}. Opschonen zet objecten in 3D objecten\&lt;Categorie&gt;\&lt;Naam&gt;\ en volumes in {sortFolder}, naast de bibliotheek. De oude mappen met metadata gaan naar .asset-library\oude indeling. Niets wordt verwijderd.</p>
  {note&&<p className="transfer-note" role="status">{note}</p>}
  {!open?<button className="text-action" onClick={()=>setOpen(true)}>Bekijken</button>:<>
   <ul>{[...plan.objects.map(item=>[item.from,item.to]),...plan.volumes.map(volume=>['Archmodels\\'+volume,sortFolder+'\\'+volume])].map(([from,to])=><li key={from}><span><strong>{to}</strong><small>{from}</small></span></li>)}</ul>
   <span className="transfer-confirm">{working?<small>Bezig…</small>:<><button className="text-action" onClick={()=>void run()}>Opschonen</button><button className="text-action" onClick={()=>setOpen(false)}>Annuleren</button></>}</span>
  </>}
 </section>;
}

/** Earlier transfers into the library, each with a button to undo it. */
export function TransferLogs({library,revision,onUndone}:{library:string;revision:number;onUndone:()=>void}) {
 const [logs,setLogs]=useState<LogSummary[]>([]);
 const [confirm,setConfirm]=useState('');
 const [working,setWorking]=useState('');
 const [notes,setNotes]=useState<Record<string,string>>({});
 const [reload,setReload]=useState(0);
 useEffect(()=>{
  let live=true;
  invoke<LogSummary[]>('transfer_logs',{library}).then(rows=>{if(live)setLogs(rows)}).catch(()=>{if(live)setLogs([])});
  return()=>{live=false};
 },[library,revision,reload]);
 if(!logs.length)return null;

 async function undo(id:string) {
  setWorking(id);setConfirm('');
  try{
   const result=await invoke<{removed:number;kept:string[]}>('transfer_undo',{library,log:id});
   const tidy=logs.find(log=>log.id===id)?.source===tidySource;
   setNotes(current=>({...current,[id]:tidy?`${count(result.removed,'onderdeel','onderdelen')} teruggezet.`+(result.kept.length?` ${count(result.kept.length,'onderdeel blijft','onderdelen blijven')} staan.`:''):`${count(result.removed,'bestand','bestanden')} verwijderd.`+(result.kept.length?` ${count(result.kept.length,'bestand is','bestanden zijn')} sinds het overzetten gewijzigd en blijft staan.`:'')}));
   onUndone();
  }catch(e){setNotes(current=>({...current,[id]:errorLine(e)}))}
  setWorking('');setReload(n=>n+1);
 }

 return <section className="transfer-logs" aria-labelledby="transfer-logs-title">
  <h2 id="transfer-logs-title">Overzettingen</h2>
  <ul>
   {logs.map(log=><li key={log.id}>
    <span><strong>{folderName(log.source)}</strong><small>{new Date(log.created*1000).toLocaleString('nl-NL',{dateStyle:'medium',timeStyle:'short'})} · {count(log.count,'bestand','bestanden')} · {size(log.bytes)}</small>{notes[log.id]&&<small>{notes[log.id]}</small>}</span>
    {log.undone?<small className="transfer-undone">Ongedaan gemaakt</small>:working===log.id?<small>Bezig…</small>:confirm===log.id?
     <span className="transfer-confirm"><button className="text-action" onClick={()=>void undo(log.id)}>{log.source===tidySource?'Terugzetten':'Kopieën verwijderen'}</button><button className="text-action" onClick={()=>setConfirm('')}>Annuleren</button></span>:
     <button className="text-action" disabled={!!working} onClick={()=>setConfirm(log.id)}>Ongedaan maken</button>}
   </li>)}
  </ul>
 </section>;
}

