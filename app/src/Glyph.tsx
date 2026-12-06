import sprite from './interface-icons.png';

const icons=['search','gear','refresh','sliders','plus','folder','unlink','remove','restore','source-folder'] as const;

const outlines={
 "source-folder":["0 0 38 38","M4.5 31h29V11H19l-4.5-5h-10z"],
 close:["0 0 24 24","M6 6l12 12M18 6 6 18"],
 menu:["0 0 24 24","M4 8h16M4 16h16"],
 link:["0 0 24 24","M10 14a4 4 0 0 0 5.66 0l3-3a4 4 0 0 0-5.66-5.66l-1 1M14 10a4 4 0 0 0-5.66 0l-3 3a4 4 0 0 0 5.66 5.66l1-1"],
 check:["0 0 24 24","M5 12.5l4.5 4.5L19 7.5"],
 list:["0 0 24 24","M4 6h16M4 12h16M4 18h16"],
 library:["0 0 24 24","M4 4h6.5v6.5H4zM13.5 4H20v6.5h-6.5zM4 13.5h6.5V20H4zM13.5 13.5H20V20h-6.5z"],
} as const;

export function Glyph({kind}:{kind:typeof icons[number]|Exclude<keyof typeof outlines,"source-folder">}) {
 if(kind in outlines){
  const [viewBox,d]=outlines[kind as keyof typeof outlines];
  return <svg className="glyph glyph-outline" aria-hidden="true" viewBox={viewBox}>
   <path vectorEffect="non-scaling-stroke" d={d}/>
  </svg>;
 }
 const index=icons.indexOf(kind as typeof icons[number]);
 return <span className="glyph" aria-hidden="true" style={{
  maskImage:'url('+sprite+')',
  maskSize:(icons.length*100)+'% 100%',
  maskPosition:(index*100/(icons.length-1))+'% 0',
 }}/>;
}
