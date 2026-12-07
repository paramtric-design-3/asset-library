import {useRef} from 'react';
import {Glyph} from './Glyph';

/** A library to link to. `group` is kept for callers, but the menu shows one flat list. */
export type LinkOption={value:string;label:string;group?:string};

/**
 * The library a folder is linked to, in small grey text, with a small menu in the style of the detail window.
 * A subfolder only links (`dots` off: the text itself opens the menu). A folder (`dots` on) opens from three dots
 * and also holds Omzetten naar standaard bibliotheek (Hernoemen en sorteren for this folder) and Ontkoppelen; with `hideLink`, because its subfolders
 * carry their own library, the link part is left out.
 */
export function LinkMenu({label,value,options,onChange,linked,onRelocate,onUnlink,onTransfer,quiet,dots,hideLink}:{dots?:boolean;hideLink?:boolean;quiet?:boolean;label:string;value:string;options:LinkOption[];onChange:(value:string)=>void;linked:boolean;onRelocate?:()=>void;onUnlink?:()=>void;onTransfer?:()=>void}) {
 const menu=useRef<HTMLDetailsElement>(null);
 const current=value&&options.find(option=>option.value===value)?.label||'';
 const showLink=!dots||!hideLink;
 const actions=dots?[onTransfer&&{label:'Omzetten naar standaard bibliotheek…',run:onTransfer}].filter(Boolean) as {label:string;run:()=>void}[]:[];
 const endings=[!dots&&onRelocate&&{label:'Andere map kiezen…',run:onRelocate},onUnlink&&{label:'Ontkoppelen',run:onUnlink}].filter(Boolean) as {label:string;run:()=>void}[];
 if(!showLink&&!actions.length&&!endings.length)return current?<span className="link-current-only">{current}</span>:null;
 const close=()=>{if(menu.current)menu.current.open=false};
 const item=(entry:{label:string;run:()=>void})=><button key={entry.label} type="button" role="menuitem" onClick={()=>{close();entry.run()}}>{entry.label}</button>;
 return <details className={'link-menu'+(linked?' linked':'')+(quiet&&!dots?' quiet':'')+(dots?' dots':'')} ref={menu} onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget))e.currentTarget.open=false}} onKeyDown={e=>{if(e.key==='Escape'&&e.currentTarget.open){e.preventDefault();e.currentTarget.open=false;e.currentTarget.querySelector('summary')?.focus()}}}>
  {dots?<summary className="link-dots" title={'Opties voor '+label.replace(/^Bibliotheek voor /,'')} aria-label={'Opties. '+label+': '+(current||'niet gekoppeld')}>{current&&<span className="link-current">{current}</span>}<Glyph kind="more"/></summary>:
   <summary title={label+': '+(current||'niet gekoppeld')} aria-label={label+': '+(current||'niet gekoppeld')}>{current||'Koppelen'}</summary>}
  <div className="settings-dropdown link-options" role="menu">
   {actions.length>0&&<div className="link-section">{actions.map(item)}</div>}
   {showLink&&<div className="link-section" role="group" aria-label="Koppelen aan">
    {dots&&<span className="link-heading" role="presentation">Koppelen aan</span>}
    {options.map(option=><button key={option.value} type="button" role="menuitemradio" aria-checked={option.value===value} onClick={()=>{onChange(option.value);close()}}>
     <span>{option.label}</span>{option.value===value&&<span className="link-check"><Glyph kind="check"/></span>}
    </button>)}
   </div>}
   {endings.length>0&&<div className="link-section">{endings.map(item)}</div>}
  </div>
 </details>;
}
