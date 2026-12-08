import {Glyph} from './Glyph';
import {describeError,describeFolderError,type FriendlyError} from './errorText';

export type NoticeAction={label:string;onClick:()=>void};
type Tone='error'|'warning'|'info';

/** A message in the page: an outline icon, one short sentence, an optional explanation and buttons.
 *  Errors carry the original text folded under "Technische melding", so nothing is lost. */
export function Notice({tone='error',title,detail,technical,actions=[],onClose}:{tone?:Tone;title:string;detail?:string;technical?:string;actions?:NoticeAction[];onClose?:()=>void}) {
 return <div className={'notice notice-'+tone} role={tone==='error'?'alert':'status'}>
  <span className="notice-icon"><Glyph kind={tone==='info'?'info':'alert'}/></span>
  <div className="notice-body">
   <p className="notice-title">{title}</p>
   {detail&&<p className="notice-detail">{detail}</p>}
   {technical&&technical!==title&&<details className="notice-technical"><summary>Technische melding</summary><code>{technical}</code></details>}
  </div>
  {actions.length>0&&<div className="notice-actions">{actions.map(action=><button type="button" key={action.label} onClick={action.onClick}>{action.label}</button>)}</div>}
  {onClose&&<button type="button" className="notice-close" title="Sluiten" aria-label="Melding sluiten" onClick={onClose}><Glyph kind="close"/></button>}
 </div>;
}

/** A raw error (from Windows, Rust or the WebView) as a notice in Dutch. */
export function ErrorNotice({error,friendly,actions,onClose}:{error?:unknown;friendly?:FriendlyError;actions?:NoticeAction[];onClose?:()=>void}) {
 const text=friendly||describeError(error);
 return <Notice title={text.title} detail={text.detail} technical={text.technical} actions={actions} onClose={onClose}/>;
}

export type ScanProblem={folder:string;error:string};
/** The folders a library page could not read, each with what can be done about it. */
export function ScanProblems({problems,onCreate,onRetry}:{problems:ScanProblem[];onCreate:(folder:string)=>void;onRetry:()=>void}) {
 if(!problems.length)return null;
 return <div className="notice-stack">{problems.map(problem=>{
  const friendly=describeFolderError(problem.folder,problem.error);
  const actions:NoticeAction[]=friendly.missing?[{label:'Map aanmaken',onClick:()=>onCreate(problem.folder)},{label:'Opnieuw',onClick:onRetry}]:[{label:'Opnieuw',onClick:onRetry}];
  return <ErrorNotice key={problem.folder} friendly={friendly} actions={actions}/>;
 })}</div>;
}

/** The app's general message (import results, a failed action): one line or a summary with a line per problem.
 *  Raw errors in it are put into Dutch; the original lines stay under "Technische melding". */
export function AppNotice({text,onClose}:{text:string;onClose:()=>void}) {
 const lines=text.split('\n').map(line=>line.trim()).filter(Boolean);
 const read=lines.map(line=>({line,friendly:describeError(line)}));
 const failed=read.filter(({friendly})=>friendly.technical);
 if(read.length===1){
  const {line,friendly}=read[0];
  const error=!!friendly.technical||/mislukt|niet gelukt|kon niet|kan niet/i.test(line);
  return <Notice tone={error?'error':'info'} title={friendly.title} detail={friendly.detail} technical={friendly.technical} onClose={onClose}/>;
 }
 const [head,...rest]=failed.length&&read[0].friendly.technical?[{line:'Niet alles is gelukt.',friendly:null},...read]:read;
 return <Notice tone={failed.length?'error':'info'} title={head.line}
  detail={rest.map(({line,friendly})=>friendly?.technical?friendly.title:line).join('\n')}
  technical={failed.map(({line})=>line).join('\n')} onClose={onClose}/>;
}
