import {useRef} from 'react';
import {Glyph} from './Glyph';
import {setLibraryView,useLibraryView,type LibraryView} from './libraryView';

const layouts:{value:LibraryView['layout'];label:string}[]=[{value:'gallery',label:'Galerij'},{value:'list',label:'Lijst'}];
const sizes:{value:LibraryView['size'];label:string}[]=[{value:'small',label:'Klein'},{value:'medium',label:'Middel'},{value:'large',label:'Groot'}];

/** The view icon in the library toolbar: gallery or list, and for the gallery the size of the tiles. */
export function ViewMenu() {
 const view=useLibraryView();
 const menu=useRef<HTMLDetailsElement>(null);
 const option=(checked:boolean,label:string,choose:()=>void,child=false)=><button type="button" role="menuitemradio" aria-checked={checked} key={label} className={child?'link-child':undefined} onClick={choose}>
  <span className="link-check">{checked&&<Glyph kind="check"/>}</span>{label}
 </button>;
 return <details className="link-menu view-menu" ref={menu} onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget))e.currentTarget.open=false}} onKeyDown={e=>{if(e.key==='Escape'&&e.currentTarget.open){e.preventDefault();e.currentTarget.open=false;e.currentTarget.querySelector('summary')?.focus()}}}>
  <summary className="icon-action" title="Weergave" aria-label="Weergave"><Glyph kind={view.layout==='list'?'list':'library'}/></summary>
  <div className="settings-dropdown link-options" role="menu">
   {option(view.layout==='gallery',layouts[0].label,()=>setLibraryView({layout:'gallery'}))}
   {view.layout==='gallery'&&sizes.map(size=>option(view.size===size.value,size.label,()=>setLibraryView({size:size.value}),true))}
   {option(view.layout==='list',layouts[1].label,()=>{setLibraryView({layout:'list'});if(menu.current)menu.current.open=false})}
  </div>
 </details>;
}
