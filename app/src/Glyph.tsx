import sprite from './interface-icons.png';

const icons=['search','gear','refresh','sliders','plus','folder','unlink','remove','restore','source-folder'] as const;

export function Glyph({kind}:{kind:typeof icons[number]|"close"}) {
 if(kind==="source-folder"||kind==="close"){
  return <svg className="glyph glyph-outline" aria-hidden="true" viewBox={kind==="source-folder"?"0 0 38 38":"0 0 24 24"}>
   <path vectorEffect="non-scaling-stroke" d={kind==="source-folder"?"M4.5 31h29V11H19l-4.5-5h-10z":"M6 6l12 12M18 6 6 18"}/>
  </svg>;
 }
 const index=icons.indexOf(kind);
 return <span className="glyph" aria-hidden="true" style={{
  maskImage:'url('+sprite+')',
  maskSize:(icons.length*100)+'% 100%',
  maskPosition:(index*100/(icons.length-1))+'% 0',
 }}/>;
}
