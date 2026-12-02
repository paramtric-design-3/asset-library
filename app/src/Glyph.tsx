import sprite from './interface-icons.png';

const icons=['search','gear','refresh','sliders','plus','folder','unlink','remove','restore','source-folder'] as const;

export function Glyph({kind}:{kind:typeof icons[number]}) {
 const index=icons.indexOf(kind);
 return <span className="glyph" aria-hidden="true" style={{
  maskImage:'url('+sprite+')',
  maskSize:(icons.length*100)+'% 100%',
  maskPosition:(index*100/(icons.length-1))+'% 0',
 }}/>;
}
