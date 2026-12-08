/** Turns raw errors from Windows, Rust or the WebView into a short Dutch sentence for the interface.
 *  The raw text stays available as the technical message, for when the short sentence is not enough. */
export type FriendlyError={
 /** One short sentence, such as "De map Materialen bestaat niet." */
 title:string;
 /** What it means or what to try, or the full path. Empty when the title says enough. */
 detail:string;
 /** The original text, shown folded under "Technische melding". Empty when it adds nothing to the title. */
 technical:string;
 /** The full path the error is about, when the error names one. */
 path:string;
 /** The folder or file does not exist (any more). */
 missing:boolean;
};

const windowsPath=/^((?:[a-z]:|\\\\\?\\[a-z]:|\\\\)[\\/][^\n]*?|\/[^\n:]*?): (.+)$/is;
const nameOf=(path:string)=>path.replace(/[\\/]+$/,'').split(/[\\/]/).filter(Boolean).pop()||path;
const cleanPath=(path:string)=>path.replace(/^\\\\\?\\UNC\\/i,'\\\\').replace(/^\\\\\?\\/,'');

/** Windows error codes (os error N) and the English texts Rust and the app use for them. */
const known:{test:RegExp;codes?:number[];text:(name:string,isPath:boolean)=>[string,string];missing?:boolean}[]=[
 {codes:[2,3],test:/cannot find the (file|path) specified|no such file or directory|not found|unavailable/i,missing:true,
  text:(name,isPath)=>isPath?[`De map of het bestand ${name} bestaat niet.`,'Het is mogelijk verplaatst, hernoemd of verwijderd.']:['Het bestand of de map bestaat niet.','Het is mogelijk verplaatst, hernoemd of verwijderd.']},
 {codes:[5],test:/access is denied|permission denied/i,
  text:name=>[name?`Geen toegang tot ${name}.`:'Geen toegang tot deze map of dit bestand.','Windows staat lezen of schrijven hier niet toe. Het is verstandig om de rechten van de map te controleren.']},
 {codes:[32,33],test:/being used by another process|locked a portion/i,
  text:name=>[`${name||'Het bestand'} is in gebruik door een ander programma.`,'Sluit dat programma en probeer het opnieuw.']},
 {codes:[39,112],test:/not enough space|disk is full|no space left/i,
  text:()=>['De schijf is vol.','Maak ruimte vrij en probeer het opnieuw.']},
 {codes:[21],test:/device is not ready/i,
  text:()=>['De schijf is niet beschikbaar.','Sluit de schijf aan of kies een andere map.']},
 {codes:[53,59,64,67,1231,1222],test:/network (path|name)|network location/i,
  text:()=>['De netwerklocatie is niet bereikbaar.','Controleer de verbinding met de netwerkschijf.']},
 {codes:[362,389,390,391,392,393,394,395,396,397,398,399,400],test:/cloud (file|operation)/i,
  text:()=>['OneDrive kon het bestand niet leveren.','Controleer of OneDrive draait en gesynchroniseerd is.']},
 {codes:[123],test:/syntax is incorrect|invalid filename/i,
  text:()=>['De naam bevat tekens die Windows niet toestaat.','Gebruik geen \\ / : * ? " < > |.']},
 {codes:[206],test:/name too long|filename.*too long/i,
  text:()=>['Het pad is te lang voor Windows.','Kies een kortere map- of bestandsnaam.']},
 {codes:[80,183],test:/already exists/i,
  text:name=>[`${name||'Dit bestand'} bestaat al.`,'']},
 {test:/select an absolute|kies een volledige/i,
  text:()=>['Het pad is niet volledig.','Kies de map opnieuw.']},
 {test:/invalid (texture|file) path/i,
  text:()=>['Dit bestand ligt buiten de map of bestaat niet meer.','Vernieuw de pagina en probeer het opnieuw.']},
 {test:/exceeds 40 mb/i,
  text:()=>['Het bestand is groter dan 40 MB.','Een voorbeeld is daarom niet beschikbaar.']},
 {test:/failed to fetch|networkerror|error sending request|dns error|timed out/i,
  text:()=>['Er is geen verbinding met de server.','Controleer de internetverbinding en probeer het later opnieuw.']},
];

/** A short Dutch description of an error. A Dutch message from the app itself is kept as it is. */
export function describeError(error:unknown):FriendlyError {
 const raw=(error instanceof Error?error.message:String(error??'')).trim().replace(/^Error:\s*/,'');
 const split=windowsPath.exec(raw);
 const path=split?cleanPath(split[1]):'';
 const message=split?split[2]:raw;
 const code=Number(/\(os error (\d+)\)/i.exec(message)?.[1]??NaN);
 const name=path?nameOf(path):'';
 const match=known.find(entry=>entry.codes?.includes(code))||known.find(entry=>entry.test.test(message));
 if(match){
  const [title,hint]=match.text(name,!!path);
  // "De map Materialen bestaat niet." reads better than "De map of het bestand": a scan path is always a folder.
  return {title,detail:hint,technical:raw,path,missing:!!match.missing};
 }
 if(/\(os error \d+\)/i.test(message))
  return {title:path?`Er ging iets mis bij ${name}.`:'Er ging iets mis.',detail:'',technical:raw,path,missing:false};
 return {title:message,detail:'',technical:path?raw:'',path,missing:false};
}

/** The error as one line of text, for places without room for a notice, such as a status line or a toast. */
export function errorLine(error:unknown,lead=''){
 const friendly=describeError(error);
 return (lead?lead+' ':'')+friendly.title+(friendly.detail?' '+friendly.detail:'');
}

/** For a scan of a folder: "De map Materialen bestaat niet." instead of the generic wording. */
export function describeFolderError(folder:string,error:unknown):FriendlyError {
 const friendly=describeError(error);
 const name=nameOf(cleanPath(folder));
 if(friendly.missing&&(!friendly.path||friendly.path.replace(/[\\/]+$/,'').toLowerCase()===cleanPath(folder).replace(/[\\/]+$/,'').toLowerCase()))
  return {...friendly,title:`De map ${name} bestaat niet.`,detail:cleanPath(folder),path:cleanPath(folder)};
 if(!friendly.path)return {...friendly,title:friendly.title.replace(/^Er ging iets mis\.$/,`De map ${name} kon niet worden gelezen.`),path:cleanPath(folder)};
 return friendly;
}
