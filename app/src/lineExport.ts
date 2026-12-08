import type {Line,Point,TraceResult} from './lineTrace';

/** Layer names in SVG and DXF. */
export const layerNames={lines:'Lijnen',outline:'Omtrek'};

/** Catmull-Rom through the points, as cubic Bezier control points per segment. */
function bezierSegments(points:Point[],closed:boolean) {
 const n=points.length,at=(i:number)=>closed?points[(i+n)%n]:points[Math.min(n-1,Math.max(0,i))];
 const count=closed?n:n-1,out:[Point,Point,Point][]=[];
 for(let i=0;i<count;i++){
  const p0=at(i-1),p1=at(i),p2=at(i+1),p3=at(i+2);
  out.push([[p1[0]+(p2[0]-p0[0])/6,p1[1]+(p2[1]-p0[1])/6],[p2[0]-(p3[0]-p1[0])/6,p2[1]-(p3[1]-p1[1])/6],p2]);
 }
 return out;
}

/** Closed lines repeat their first point at the end; drop it for the smooth curve maths. */
const open=(line:Line)=>line.closed&&line.points.length>1&&line.points[0][0]===line.points[line.points.length-1][0]&&line.points[0][1]===line.points[line.points.length-1][1]?line.points.slice(0,-1):line.points;
const r=(v:number)=>Math.round(v*100)/100;

export function svgPath(line:Line,smooth:boolean) {
 const pts=open(line);if(!pts.length)return '';
 let d='M'+r(pts[0][0])+' '+r(pts[0][1]);
 if(smooth&&pts.length>2)for(const [c1,c2,p] of bezierSegments(pts,line.closed))d+='C'+[c1,c2,p].map(q=>r(q[0])+' '+r(q[1])).join(' ');
 else for(const p of pts.slice(1))d+='L'+r(p[0])+' '+r(p[1]);
 return d+(line.closed?'Z':'');
}

/** Points along the smooth curve, for formats without Bezier curves (DXF). */
export function sampled(line:Line,smooth:boolean,perSegment=4):Point[] {
 const pts=open(line);if(!smooth||pts.length<3)return pts;
 const out:Point[]=[pts[0]];
 let start=pts[0];
 for(const [c1,c2,p] of bezierSegments(pts,line.closed)){
  for(let k=1;k<=perSegment;k++){const t=k/perSegment,u=1-t;
   out.push([u*u*u*start[0]+3*u*u*t*c1[0]+3*u*t*t*c2[0]+t*t*t*p[0],u*u*u*start[1]+3*u*u*t*c1[1]+3*u*t*t*c2[1]+t*t*t*p[1]])}
  start=p;
 }
 if(line.closed)out.pop();
 return out;
}

/** SVG with one group per layer, width and height in millimetres so programs import it at the chosen size. */
export function toSvg(result:TraceResult,{smooth,widthMm}:{smooth:boolean;widthMm:number}) {
 const heightMm=widthMm*result.height/result.width,stroke=r(Math.max(0.5,result.width/800));
 const group=(name:string,lines:Line[],style:string)=>lines.length?`<g id="${name}" inkscape:groupmode="layer" inkscape:label="${name}" ${style}>\n${lines.map(line=>`<path d="${svgPath(line,smooth)}"/>`).join('\n')}\n</g>\n`:'';
 return `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape" width="${r(widthMm)}mm" height="${r(heightMm)}mm" viewBox="0 0 ${result.width} ${result.height}">\n`
  +group(layerNames.outline,result.outline,'fill="#000000" fill-opacity="0.12" stroke="#000000" stroke-width="'+stroke+'" stroke-linejoin="round"')
  +group(layerNames.lines,result.lines,'fill="none" stroke="#000000" stroke-width="'+stroke+'" stroke-linecap="round" stroke-linejoin="round"')
  +'</svg>\n';
}

/** DXF R12 (AC1009), readable by AutoCAD, Rhino and most CAD programs. Millimetres, y upwards, origin bottom left.
 * Each line is a 2D POLYLINE on the layer Lijnen or Omtrek. */
export function toDxf(result:TraceResult,{smooth,widthMm}:{smooth:boolean;widthMm:number}) {
 const scale=widthMm/result.width,out:string[]=[];
 const pair=(code:number,value:string|number)=>out.push(String(code),String(value));
 const num=(v:number)=>(Math.round(v*10000)/10000).toString();
 pair(0,'SECTION');pair(2,'HEADER');
 pair(9,'$ACADVER');pair(1,'AC1009');
 pair(9,'$INSUNITS');pair(70,4);
 pair(9,'$EXTMIN');pair(10,0);pair(20,0);pair(30,0);
 pair(9,'$EXTMAX');pair(10,num(widthMm));pair(20,num(result.height*scale));pair(30,0);
 pair(0,'ENDSEC');
 pair(0,'SECTION');pair(2,'TABLES');
 pair(0,'TABLE');pair(2,'LAYER');pair(70,2);
 for(const [name,colour] of [[layerNames.lines,7],[layerNames.outline,8]] as const){pair(0,'LAYER');pair(2,name);pair(70,0);pair(62,colour);pair(6,'CONTINUOUS')}
 pair(0,'ENDTAB');pair(0,'ENDSEC');
 pair(0,'SECTION');pair(2,'ENTITIES');
 const write=(line:Line,layer:string)=>{
  const pts=sampled(line,smooth);if(pts.length<2)return;
  pair(0,'POLYLINE');pair(8,layer);pair(66,1);pair(10,0);pair(20,0);pair(30,0);pair(70,line.closed?1:0);
  for(const [x,y] of pts){pair(0,'VERTEX');pair(8,layer);pair(10,num(x*scale));pair(20,num((result.height-y)*scale));pair(30,0)}
  pair(0,'SEQEND');pair(8,layer);
 };
 for(const line of result.outline)write(line,layerNames.outline);
 for(const line of result.lines)write(line,layerNames.lines);
 pair(0,'ENDSEC');pair(0,'EOF');
 return out.join('\r\n')+'\r\n';
}
