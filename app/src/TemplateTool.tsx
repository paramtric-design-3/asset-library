import {useState} from 'react';
import type {RhinoModule} from 'rhino3dm';
import wasmUrl from 'rhino3dm/rhino3dm.wasm?url';
import {Actions,CheckSpec,Hint,Spec,Specs,ToolPage,SaveMenu} from './GeoTool';
import {saveBinary} from './cadExport';
import {errorLine} from './errorText';
import {showToast} from './toast';

/** FJBC tokens (fjbc.css): ink, ink 15 % on paper, accent, and the hatch grey. */
const INK={r:19,g:19,b:19,a:255},INK_15={r:201,g:201,b:201,a:255},ACCENT={r:213,g:89,b:62,a:255},HATCH={r:147,g:149,b:152,a:255};
type Colour=typeof INK;
/** Three line weights, no more: 0.30 mm main structure, 0.13 mm other elements, 0.09 mm hatches. -1 does not print. */
type LayerSpec={name:string;colour:Colour;weight:number;linetype?:'Hidden'|'Center'};
const LAYERS:LayerSpec[]=[
 {name:'Hoofdconstructie',colour:INK,weight:0.30},
 {name:'Overige elementen',colour:INK,weight:0.13},
 {name:'Verborgen',colour:INK,weight:0.13,linetype:'Hidden'},
 {name:'Hartlijnen',colour:INK,weight:0.13,linetype:'Center'},
 {name:'Maatvoering',colour:INK,weight:0.13},
 {name:'Tekst',colour:INK,weight:0.13},
 {name:'Accent',colour:ACCENT,weight:0.13},
 {name:'Arcering',colour:HATCH,weight:0.09},
 {name:'Hulplijnen',colour:INK_15,weight:-1},
];
type Unit='mm'|'cm'|'m';
const unitNames:Record<Unit,string>={mm:'Millimeters',cm:'Centimeters',m:'Meters'};
const perMm:Record<Unit,number>={mm:1,cm:0.1,m:0.001};

let module:Promise<RhinoModule>|null=null;
/** rhino3dm (OpenNURBS in WebAssembly, MIT licence) is loaded the first time it is needed. */
function rhino() {
 module??=import('rhino3dm/rhino3dm.module.js').then(m=>(m.default as (o:object)=>Promise<RhinoModule>)({locateFile:()=>wasmUrl}));
 return module;
}

/** The FJBC template as a Rhino file: layers under FJBC with colour, print colour, print width and linetype,
 * the dimension style FJBC and the model unit. Rhino 7 and 8 open it, and use it as a template. */
export async function makeTemplate(unit:Unit,dimStyle:boolean) {
 const rh=await rhino();
 const file=new rh.File3dm();
 file.settings().modelUnitSystem=({mm:rh.UnitSystem.Millimeters,cm:rh.UnitSystem.Centimeters,m:rh.UnitSystem.Meters} as const)[unit];
 const linetypes=file.linetypes();
 linetypes.add(rh.Linetype.hidden());linetypes.add(rh.Linetype.center());
 const parent=new rh.Layer();parent.name='FJBC';parent.color=INK;parent.plotColor=INK;
 const parentId=file.layers().findIndex(file.layers().add(parent)).id;
 for(const spec of LAYERS){
  const layer=new rh.Layer();
  layer.name=spec.name;layer.parentLayerId=parentId;layer.color=spec.colour;layer.plotColor=spec.colour;layer.plotWeight=spec.weight;
  if(spec.linetype){const lt=linetypes.findName(spec.linetype);if(lt)layer.linetypeIndex=lt.index}
  file.layers().add(layer);
 }
 if(dimStyle){
  const style=new rh.DimensionStyle(),k=perMm[unit];
  style.name='FJBC';
  const set=(key:string,value:number)=>{try{(style as unknown as Record<string,number>)[key]=value}catch{/* read-only in this rhino3dm version */}};
  set('textHeight',2.5*k);set('arrowLength',1.5*k);set('extensionLineExtension',1*k);set('extensionLineOffset',1*k);set('textGap',0.8*k);
  try{style.setFont('BDO Grotesk')}catch{/* Rhino falls back to its default font */}
  file.dimstyles().add(style);
 }
 return file.toByteArray();
}

const dash=(linetype?:LayerSpec['linetype'])=>linetype==='Hidden'?'6 3':linetype==='Center'?'14 3 3 3':undefined;
const css=(c:Colour)=>`rgb(${c.r},${c.g},${c.b})`;

/** FJBC-sjabloon: replaces the Rhino script FJBC-standaard. The app writes a .3dm with the FJBC layers; the display
 * mode and the tick arrows cannot be stored in a .3dm and stay a step in Rhino. */
export function TemplateTool({onClose}:{onClose:()=>void}) {
 const [unit,setUnit]=useState<Unit>('mm'),[dimStyle,setDimStyle]=useState(true),[busy,setBusy]=useState(false),[status,setStatus]=useState('');
 const save=async()=>{
  setBusy(true);setStatus('Sjabloon maken…');
  try{
   const bytes=await makeTemplate(unit,dimStyle);
   if(await saveBinary(`FJBC ${unit}.3dm`,bytes)){setStatus('Sjabloon opgeslagen.');showToast('Opgeslagen: FJBC '+unit+'.3dm')}else setStatus('');
  }catch(error){setStatus(errorLine(error,'Het sjabloon kon niet worden gemaakt.'))}
  finally{setBusy(false)}
 };
 return <ToolPage reference="Tool · Weergave" title="FJBC-sjabloon" onClose={onClose}
  preview={<div className="template-sheet">
   <table>
    <thead><tr><th>Laag</th><th>Lijn</th><th>Printdikte</th><th>Kleur</th></tr></thead>
    <tbody>{LAYERS.map(l=><tr key={l.name}>
     <td>FJBC::{l.name}</td>
     <td><svg viewBox="0 0 120 10" aria-hidden="true"><line x1="0" x2="120" y1="5" y2="5" stroke={css(l.colour)} strokeWidth={l.weight<0?0.5:l.weight*7} strokeDasharray={l.weight<0?'2 3':dash(l.linetype)}/></svg></td>
     <td>{l.weight<0?'Print niet':l.weight.toLocaleString('nl-NL',{minimumFractionDigits:2})+' mm'}</td>
     <td><span className="template-swatch" style={{background:css(l.colour)}}/>{l.colour.r},{l.colour.g},{l.colour.b}</td>
    </tr>)}</tbody>
   </table>
  </div>}
  caption={<span role="status">{busy?'Bezig… ':''}{status||'Lagen in het sjabloon, met de lijn op schaal van de printdikte.'}</span>}>
  <Specs title="Instellingen">
   <Spec label="Eenheid"><select aria-label="Eenheid" value={unit} onChange={e=>setUnit(e.target.value as Unit)}>{(Object.keys(unitNames) as Unit[]).map(u=><option key={u} value={u}>{unitNames[u]}</option>)}</select></Spec>
   <CheckSpec label="Maatstijl FJBC, tekst 2,5 mm" checked={dimStyle} onChange={setDimStyle}/>
   <Spec label="Lettertype">BDO Grotesk</Spec>
   <Spec label="Lijntypen">Hidden, Center</Spec>
  </Specs>
  <Actions>
   <SaveMenu disabled={busy} items={[{label:'Rhino-sjabloon, 3DM',onClick:()=>void save()}]}/>
  </Actions>
  <Hint>Open het bestand in Rhino 7 of 8, of zet het in de map met Rhino-sjablonen, zodat Nieuw er meteen mee begint. Twee onderdelen passen niet in een .3dm en blijven een stap in Rhino: de weergavemodus FJBC (papierkleur #EAEAEA, zonder raster) en schuine streepjes als maatpijl. Zet bestaande arceringen op de laag FJBC::Arcering met het commando ChangeLayer.</Hint>
 </ToolPage>;
}
