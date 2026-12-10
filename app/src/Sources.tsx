import {Glyph} from './Glyph';
import {Volumes} from './Volumes';
import {TransferLogs} from './Transfer';
import {folderName,isStandardLibrary} from './sourceFolders';

const missingNote='Map niet gevonden. De map is mogelijk verplaatst, hernoemd of nog niet gesynchroniseerd.';

/**
 * Mappen: the one library folder whose folders make up the menu, nothing to link. Folders used before stay listed,
 * so they can be chosen again; their files are never moved or removed.
 */
export function Sources({desktop,library,missing,previous,onChoose,onUse,onForget,revision,unpackFolder,onChooseUnpackFolder,onUnpacked}:{
 desktop:boolean;library:string;missing:boolean;previous:string[];onChoose:()=>void;onUse:(path:string)=>void;onForget:(path:string)=>void;
 revision:number;unpackFolder:string;onChooseUnpackFolder:()=>void;onUnpacked:()=>void;
}) {
 return <main className="source-library">
  <div className="catalogue-toolbar">
   <div className="catalogue-heading"><h1>Mappen</h1></div>
  </div>
  {!desktop?<p>Lokale mappen werken alleen in Asset Library Desktop.</p>:<>
   <p className="source-intro">Het menu toont de mappen in de bibliotheekmap, in dezelfde opbouw als op de schijf. Elk bestand krijgt de weergave van zijn bestandstype.</p>
   <ul className="source-folders" aria-label="Bibliotheekmap">
    <li className={'source-row'+(missing?' missing':'')}>
     <span className="source-main">
      <span><strong><span className="tree-space" aria-hidden="true"/><Glyph kind="folder"/>{library?folderName(library):'Nog geen bibliotheekmap gekozen'}</strong>{library&&<small>{library}</small>}{missing&&<small className="source-missing-note">{missingNote} Kies de map opnieuw.</small>}</span>
     </span>
     <span className="source-status">{missing&&<span className="source-missing-label">Niet gevonden</span>}<button className="source-locate" onClick={onChoose}>{library?'Andere map kiezen…':'Map kiezen…'}</button></span>
    </li>
   </ul>
   {previous.length>0&&<section className="source-previous" aria-labelledby="source-previous-title">
    <h2 id="source-previous-title">Eerder gebruikte mappen</h2>
    <p className="source-intro">De bestanden in deze mappen staan nog op de schijf. Kies een map om die als bibliotheekmap te gebruiken.</p>
    <ul className="source-folders">
     {previous.map(path=><li key={path} className="source-row">
      <span className="source-main"><span><strong><span className="tree-space" aria-hidden="true"/><Glyph kind="folder"/>{isStandardLibrary(path)?'Oude standaard bibliotheek':folderName(path)}</strong><small>{path}</small></span></span>
      <span className="source-status"><button className="source-locate" onClick={()=>onUse(path)}>Gebruiken</button><button className="icon-action source-unlink" title="Uit deze lijst halen" aria-label={'Uit de lijst halen: '+path} onClick={()=>onForget(path)}><Glyph kind="close"/></button></span>
     </li>)}
    </ul>
   </section>}
   {library&&!missing&&<TransferLogs library={library} revision={revision} onUndone={onUnpacked}/>}
   <Volumes folders={library&&!missing?[library]:[]} destination={unpackFolder} onChooseDestination={onChooseUnpackFolder} onUnpacked={onUnpacked}/>
  </>}
 </main>;
}
