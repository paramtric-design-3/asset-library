import {Fragment,useRef} from 'react';

/** An option; options with the same group sit indented under that group's name, as in the library menu. */
export type LinkOption={value:string;label:string;group?:string};

/** The name of the linked library in small grey text, or Koppelen; a click opens a small menu in the style of the main menu; the chosen library is marked. */
export function LinkMenu({label,value,options,onChange,linked,onRelocate,onUnlink,onTransfer,quiet}:{quiet?:boolean;label:string;value:string;options:LinkOption[];onChange:(value:string)=>void;linked:boolean;onRelocate?:()=>void;onUnlink?:()=>void;onTransfer?:()=>void}) {
 const menu=useRef<HTMLDetailsElement>(null);
 const current=value&&options.find(option=>option.value===value)?.label||'';
 return <details className={'link-menu'+(linked?' linked':'')+(quiet?' quiet':'')} ref={menu} onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget))e.currentTarget.open=false}} onKeyDown={e=>{if(e.key==='Escape'&&e.currentTarget.open){e.preventDefault();e.currentTarget.open=false;e.currentTarget.querySelector('summary')?.focus()}}}>
  <summary title={label+': '+(current||'niet gekoppeld')} aria-label={label+': '+(current||'niet gekoppeld')}>{current||'Koppelen'}</summary>
  <div className="settings-dropdown link-options" role="menu">
   {options.map((option,index)=><Fragment key={option.value}>
    {option.group&&option.group!==options[index-1]?.group&&<span className="link-group" role="presentation">{option.group}</span>}
    <button type="button" role="menuitemradio" aria-checked={option.value===value} className={option.group?'link-child':undefined} onClick={()=>{onChange(option.value);if(menu.current)menu.current.open=false}}>
     {option.label}
    </button>
   </Fragment>)}
   {onTransfer&&<button type="button" role="menuitem" className="link-unlink" onClick={()=>{if(menu.current)menu.current.open=false;onTransfer()}}>Overzetten naar standaard bibliotheek…</button>}
   {onRelocate&&<button type="button" role="menuitem" className="link-unlink" onClick={()=>{if(menu.current)menu.current.open=false;onRelocate()}}>Andere map kiezen…</button>}
   {onUnlink&&<button type="button" role="menuitem" className="link-unlink" onClick={()=>{if(menu.current)menu.current.open=false;onUnlink()}}>Map ontkoppelen</button>}
  </div>
 </details>;
}
