import {Glyph} from './Glyph';
import {columnChoices,setLibraryView,useLibraryView} from './libraryView';

/** The view icon in the library toolbar: gallery or list, and for the gallery the number of tiles per row. */
export function ViewMenu() {
 const view=useLibraryView();
 return <details className="link-menu view-menu" onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget))e.currentTarget.open=false}} onKeyDown={e=>{if(e.key==='Escape'&&e.currentTarget.open){e.preventDefault();e.currentTarget.open=false;e.currentTarget.querySelector('summary')?.focus()}}}>
  <summary className="icon-action" title="Weergave" aria-label="Weergave"><Glyph kind={view.layout==='list'?'list':'library'}/></summary>
  <div className="settings-dropdown view-options" role="menu">
   <div className="view-choice" role="group" aria-label="Weergave">
    <button type="button" aria-pressed={view.layout==='gallery'} onClick={()=>setLibraryView({layout:'gallery'})}><Glyph kind="library"/>Galerij</button>
    <button type="button" aria-pressed={view.layout==='list'} onClick={()=>setLibraryView({layout:'list'})}><Glyph kind="list"/>Lijst</button>
   </div>
   {view.layout==='gallery'&&<>
    <span className="view-label" id="view-columns">Tegels per rij</span>
    <div className="view-columns" role="group" aria-labelledby="view-columns">
     {columnChoices.map(count=><button type="button" key={count} aria-pressed={view.columns===count} onClick={()=>setLibraryView({columns:count})}>{count}</button>)}
    </div>
   </>}
  </div>
 </details>;
}
