import {useRef} from 'react';
import {Glyph} from './Glyph';

export type LinkOption={value:string;label:string};

/** A link icon that opens a small menu in the style of the main menu; the chosen library is marked. */
export function LinkMenu({label,value,options,onChange,linked}:{label:string;value:string;options:LinkOption[];onChange:(value:string)=>void;linked:boolean}) {
 const menu=useRef<HTMLDetailsElement>(null);
 const current=options.find(option=>option.value===value)?.label||'';
 return <details className={'link-menu'+(linked?' linked':'')} ref={menu} onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget))e.currentTarget.open=false}} onKeyDown={e=>{if(e.key==='Escape'&&e.currentTarget.open){e.preventDefault();e.currentTarget.open=false;e.currentTarget.querySelector('summary')?.focus()}}}>
  <summary title={label+': '+current} aria-label={label+': '+current}><Glyph kind="link"/></summary>
  <div className="settings-dropdown link-options" role="menu">
   {options.map(option=><button type="button" role="menuitemradio" aria-checked={option.value===value} key={option.value} onClick={()=>{onChange(option.value);if(menu.current)menu.current.open=false}}>
    <span className="link-check">{option.value===value&&<Glyph kind="check"/>}</span>{option.label}
   </button>)}
  </div>
 </details>;
}
