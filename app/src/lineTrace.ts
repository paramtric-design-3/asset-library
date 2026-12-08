/** Foto naar lijnen: turns a photo into line drawings, written for Asset Library without outside libraries.
 * Steps: grey values, Gaussian blur, Canny edges with thresholds from the photo itself, thinning to one pixel,
 * tracing pixel chains into polylines, Douglas-Peucker simplification. The outline ("Omtrek") separates the
 * subject from a background that touches the photo's border. Coordinates are in pixels, y downwards. */

export type Point=[number,number];
export type Line={points:Point[];closed:boolean};
export type TraceOptions={detail:number;lines:boolean;outline:boolean};
export type TraceResult={width:number;height:number;lines:Line[];outline:Line[]};
export type Pixels={width:number;height:number;data:Uint8ClampedArray|Uint8Array};

/** The settings behind the detail slider, 1 (main lines) to 5 (fine texture). */
export function presets(detail:number) {
 const d=Math.min(5,Math.max(1,Math.round(detail)))-1;
 return {
  blur:[2.6,2.1,1.7,1.35,1.05][d],
  highPercentile:[0.93,0.9,0.87,0.84,0.8][d],
  minLength:[0.035,0.022,0.013,0.008,0.004][d],
  tolerance:[1.4,1.2,1,0.85,0.7][d],
  gap:[0.012,0.01,0.008,0.006,0.004][d],
 };
}

/** One colour channel as numbers; a transparent pixel counts as white paper. */
function channel({width,height,data}:Pixels,c:number) {
 const out=new Float32Array(width*height);
 for(let i=0,p=0;i<out.length;i++,p+=4){const a=data[p+3]/255;out[i]=data[p+c]*a+255*(1-a)}
 return out;
}

function blur(src:Float32Array,width:number,height:number,sigma:number) {
 const radius=Math.max(1,Math.ceil(sigma*3)),kernel=new Float32Array(radius*2+1);
 let sum=0;for(let i=-radius;i<=radius;i++){kernel[i+radius]=Math.exp(-(i*i)/(2*sigma*sigma));sum+=kernel[i+radius]}
 for(let i=0;i<kernel.length;i++)kernel[i]/=sum;
 const tmp=new Float32Array(src.length),out=new Float32Array(src.length);
 for(let y=0;y<height;y++)for(let x=0;x<width;x++){
  let v=0;for(let k=-radius;k<=radius;k++){const xx=Math.min(width-1,Math.max(0,x+k));v+=src[y*width+xx]*kernel[k+radius]}
  tmp[y*width+x]=v;
 }
 for(let y=0;y<height;y++)for(let x=0;x<width;x++){
  let v=0;for(let k=-radius;k<=radius;k++){const yy=Math.min(height-1,Math.max(0,y+k));v+=tmp[yy*width+x]*kernel[k+radius]}
  out[y*width+x]=v;
 }
 return out;
}

/** Canny edges on the red, green and blue channel together: per pixel the strongest channel counts, so an edge
 * between two colours of equal brightness is found too. The high threshold is a percentile of the gradient
 * strengths, so dark and light photos behave alike. */
function canny(channels:Float32Array[],width:number,height:number,highPercentile:number) {
 const n=width*height,mag=new Float32Array(n),dir=new Uint8Array(n);
 for(let y=1;y<height-1;y++)for(let x=1;x<width-1;x++){
  const i=y*width+x;let best=-1,bx=0,by=0;
  for(const img of channels){
   const gx=-img[i-width-1]-2*img[i-1]-img[i+width-1]+img[i-width+1]+2*img[i+1]+img[i+width+1];
   const gy=-img[i-width-1]-2*img[i-width]-img[i-width+1]+img[i+width-1]+2*img[i+width]+img[i+width+1];
   const m=gx*gx+gy*gy;if(m>best){best=m;bx=gx;by=gy}
  }
  mag[i]=Math.sqrt(best);
  const angle=(Math.atan2(by,bx)*180/Math.PI+180)%180;
  dir[i]=angle<22.5||angle>=157.5?0:angle<67.5?1:angle<112.5?2:3;
 }
 const thin=new Float32Array(n);
 for(let y=1;y<height-1;y++)for(let x=1;x<width-1;x++){
  const i=y*width+x,m=mag[i];if(!m)continue;
  const [a,b]=dir[i]===0?[i-1,i+1]:dir[i]===1?[i-width-1,i+width+1]:dir[i]===2?[i-width,i+width]:[i-width+1,i+width-1];
  if(m>=mag[a]&&m>=mag[b])thin[i]=m;
 }
 const strengths:number[]=[];for(let i=0;i<n;i++)if(thin[i]>0)strengths.push(thin[i]);
 strengths.sort((a,b)=>a-b);
 const high=Math.max(8,strengths[Math.floor(strengths.length*highPercentile)]||0),low=high*0.45;
 const edge=new Uint8Array(n),stack:number[]=[];
 for(let i=0;i<n;i++)if(thin[i]>=high){edge[i]=1;stack.push(i)}
 while(stack.length){
  const i=stack.pop()!,x=i%width,y=(i-x)/width;
  for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){
   const xx=x+dx,yy=y+dy;if(xx<1||yy<1||xx>=width-1||yy>=height-1)continue;
   const j=yy*width+xx;if(!edge[j]&&thin[j]>=low){edge[j]=1;stack.push(j)}
  }
 }
 return edge;
}

/** Zhang-Suen thinning: leaves lines one pixel wide, so tracing follows one path per line. */
function thinning(img:Uint8Array,width:number,height:number) {
 let changed=true;const remove:number[]=[];
 while(changed){
  changed=false;
  for(let pass=0;pass<2;pass++){
   remove.length=0;
   for(let y=1;y<height-1;y++)for(let x=1;x<width-1;x++){
    const i=y*width+x;if(!img[i])continue;
    const p2=img[i-width],p3=img[i-width+1],p4=img[i+1],p5=img[i+width+1],p6=img[i+width],p7=img[i+width-1],p8=img[i-1],p9=img[i-width-1];
    const b=p2+p3+p4+p5+p6+p7+p8+p9;if(b<2||b>6)continue;
    const a=(+(!p2&&!!p3))+(+(!p3&&!!p4))+(+(!p4&&!!p5))+(+(!p5&&!!p6))+(+(!p6&&!!p7))+(+(!p7&&!!p8))+(+(!p8&&!!p9))+(+(!p9&&!!p2));
    if(a!==1)continue;
    if(pass===0?(p2*p4*p6||p4*p6*p8):(p2*p4*p8||p2*p6*p8))continue;
    remove.push(i);
   }
   for(const i of remove)img[i]=0;
   if(remove.length)changed=true;
  }
 }
 return img;
}

const steps:Point[]=[[1,0],[0,1],[-1,0],[0,-1],[1,1],[-1,1],[-1,-1],[1,-1]];

/** Follows connected edge pixels into chains: first from line ends, then the closed loops that remain.
 * A chain that runs into a line traced earlier takes that pixel as its last point, so lines stay connected. */
function chains(edge:Uint8Array,width:number,height:number) {
 const visited=new Uint8Array(edge.length),out:Line[]=[];
 const neighbours=(i:number)=>{
  const x=i%width,y=(i-x)/width,list:number[]=[];
  for(const [dx,dy] of steps){const xx=x+dx,yy=y+dy;if(xx>=0&&yy>=0&&xx<width&&yy<height&&edge[yy*width+xx])list.push(yy*width+xx)}
  return list;
 };
 const walk=(start:number)=>{
  const path=[start];visited[start]=1;let current=start;
  for(;;){
   const next=neighbours(current);
   const open=next.find(j=>!visited[j]);
   if(open===undefined){
    const joined=next.find(j=>j!==path[path.length-2]&&!path.includes(j));
    if(joined!==undefined)path.push(joined);
    else if(path.length>3&&next.includes(start))path.push(start);
    break;
   }
   visited[open]=1;path.push(open);current=open;
  }
  return path;
 };
 const toLine=(path:number[]):Line=>({points:path.map(i=>[i%width,Math.floor(i/width)] as Point),closed:path.length>3&&path[0]===path[path.length-1]});
 for(let i=0;i<edge.length;i++)if(edge[i]&&!visited[i]&&neighbours(i).length===1)out.push(toLine(walk(i)));
 for(let i=0;i<edge.length;i++)if(edge[i]&&!visited[i])out.push(toLine(walk(i)));
 return out;
}

/** Joins line ends that lie close together and point towards each other, so a line broken by a reflection or
 * a soft spot in the photo becomes one line again. Each end joins at most one other end, closest pairs first. */
function join(lines:Line[],gap:number):Line[] {
 const m=lines.length,link=new Int32Array(m*2).fill(-1);
 const point=(e:number)=>{const pts=lines[e>>1].points;return e&1?pts[pts.length-1]:pts[0]};
 const outward=(e:number):Point=>{
  const pts=lines[e>>1].points,k=Math.min(pts.length-1,6),a=e&1?pts[pts.length-1]:pts[0],b=e&1?pts[pts.length-1-k]:pts[k];
  const dx=a[0]-b[0],dy=a[1]-b[1],len=Math.hypot(dx,dy)||1;return [dx/len,dy/len];
 };
 const cell=Math.max(1,gap),grid=new Map<string,number[]>();
 const key=(x:number,y:number)=>Math.floor(x/cell)+','+Math.floor(y/cell);
 for(let e=0;e<m*2;e++){if(lines[e>>1].closed)continue;const [x,y]=point(e),k=key(x,y);(grid.get(k)||grid.set(k,[]).get(k)!).push(e)}
 const pairs:[number,number,number][]=[];
 for(let e=0;e<m*2;e++){
  if(lines[e>>1].closed)continue;
  const [x,y]=point(e),de=outward(e),cx=Math.floor(x/cell),cy=Math.floor(y/cell);
  for(let gx=cx-1;gx<=cx+1;gx++)for(let gy=cy-1;gy<=cy+1;gy++)for(const f of grid.get(gx+','+gy)||[]){
   if(f<=e||(f>>1)===(e>>1))continue;
   const [fx,fy]=point(f),vx=fx-x,vy=fy-y,dist=Math.hypot(vx,vy);
   if(dist>gap)continue;
   const df=outward(f);
   if(dist>2&&(de[0]*vx+de[1]*vy)/dist<0.6)continue;
   if(dist>2&&-(df[0]*vx+df[1]*vy)/dist<0.6)continue;
   pairs.push([dist,e,f]);
  }
 }
 pairs.sort((a,b)=>a[0]-b[0]);
 for(const [,e,f] of pairs)if(link[e]<0&&link[f]<0){link[e]=f;link[f]=e}
 const used=new Uint8Array(m),out:Line[]=[];
 const oriented=(c:number,entry:number)=>(entry&1)?lines[c].points.slice().reverse():lines[c].points;
 const walk=(c:number,entry:number)=>{
  const pts:Point[]=[];
  for(;;){
   used[c]=1;pts.push(...oriented(c,entry));
   const next=link[entry^1];
   if(next<0||used[next>>1])break;
   c=next>>1;entry=next;
  }
  return pts;
 };
 for(let c=0;c<m;c++)if(!used[c]){
  if(lines[c].closed){used[c]=1;out.push(lines[c]);continue}
  // Start at an end without a link, so the whole joined line is walked from one side.
  const free=link[c*2]<0?c*2:link[c*2+1]<0?c*2+1:-1;
  if(free>=0)out.push({points:walk(c,free),closed:false});
 }
 // What remains are rings of joined lines.
 for(let c=0;c<m;c++)if(!used[c]){const pts=walk(c,c*2);pts.push(pts[0]);out.push({points:pts,closed:true})}
 return out;
}

/** Douglas-Peucker: keeps the points that matter for the shape within the tolerance in pixels. */
export function simplify(points:Point[],tolerance:number):Point[] {
 if(points.length<3)return points.slice();
 const keep=new Uint8Array(points.length);keep[0]=keep[points.length-1]=1;
 const stack:[number,number][]=[[0,points.length-1]];
 while(stack.length){
  const [a,b]=stack.pop()!;const [ax,ay]=points[a],[bx,by]=points[b];
  const dx=bx-ax,dy=by-ay,len=Math.hypot(dx,dy);
  let worst=-1,far=0;
  for(let i=a+1;i<b;i++){
   const [px,py]=points[i];
   const d=len?Math.abs(dy*px-dx*py+bx*ay-by*ax)/len:Math.hypot(px-ax,py-ay);
   if(d>far){far=d;worst=i}
  }
  if(worst>=0&&far>tolerance){keep[worst]=1;stack.push([a,worst],[worst,b])}
 }
 return points.filter((_,i)=>keep[i]);
}

export const lineLength=(points:Point[])=>points.reduce((sum,p,i)=>i?sum+Math.hypot(p[0]-points[i-1][0],p[1]-points[i-1][1]):0,0);

/** The subject as one closed outline: background is what can be reached from the photo's border without
 * crossing a (thickened) edge and without a large step in colour. The largest remaining area is the subject. */
function outline(pixels:Pixels,edge:Uint8Array,tolerance:number):Line[] {
 const {width,height,data}=pixels,n=width*height;
 // Thicken the edges so small gaps in an outline do not let the background leak into the subject.
 const wall=new Uint8Array(n),r=Math.max(2,Math.round(Math.min(width,height)/250));
 for(let y=0;y<height;y++)for(let x=0;x<width;x++)if(edge[y*width+x])
  for(let dy=-r;dy<=r;dy++)for(let dx=-r;dx<=r;dx++){const xx=x+dx,yy=y+dy;if(xx>=0&&yy>=0&&xx<width&&yy<height)wall[yy*width+xx]=1}
 const background=new Uint8Array(n),stack:number[]=[];
 const colour=(i:number)=>[data[i*4],data[i*4+1],data[i*4+2],data[i*4+3]];
 const push=(i:number)=>{if(!background[i]&&!wall[i]){background[i]=1;stack.push(i)}};
 for(let x=0;x<width;x++){push(x);push((height-1)*width+x)}
 for(let y=0;y<height;y++){push(y*width);push(y*width+width-1)}
 while(stack.length){
  const i=stack.pop()!,x=i%width,y=(i-x)/width,[r0,g0,b0,a0]=colour(i);
  for(const [dx,dy] of steps.slice(0,4)){
   const xx=x+dx,yy=y+dy;if(xx<0||yy<0||xx>=width||yy>=height)continue;
   const j=yy*width+xx;if(background[j]||wall[j])continue;
   const [r1,g1,b1,a1]=colour(j);
   if(Math.abs(r1-r0)+Math.abs(g1-g0)+Math.abs(b1-b0)+Math.abs(a1-a0)<40)push(j);
  }
 }
 // Grow the background back over the thickened edges it touches, as far as the thickening went. This also
 // removes loose lines in the background, which are thinner than the thickening.
 for(let pass=0;pass<=r;pass++){
  const grow:number[]=[];
  for(let i=0;i<n;i++)if(!background[i]){const x=i%width,y=(i-x)/width;
   if((x>0&&background[i-1])||(x<width-1&&background[i+1])||(y>0&&background[i-width])||(y<height-1&&background[i+width]))if(wall[i])grow.push(i)}
  for(const i of grow)background[i]=1;
 }
 // Largest connected subject area.
 const label=new Int32Array(n);let best=0,bestSize=0,next=0;
 for(let i=0;i<n;i++)if(!background[i]&&!label[i]){
  next++;let size=0;stack.push(i);label[i]=next;
  while(stack.length){const k=stack.pop()!;size++;const x=k%width,y=(k-x)/width;
   for(const [dx,dy] of steps.slice(0,4)){const xx=x+dx,yy=y+dy;if(xx<0||yy<0||xx>=width||yy>=height)continue;const j=yy*width+xx;if(!background[j]&&!label[j]){label[j]=next;stack.push(j)}}}
  if(size>bestSize){bestSize=size;best=next}
 }
 if(!best||bestSize<n*0.01||bestSize>n*0.97)return [];
 const mask=new Uint8Array(n);for(let i=0;i<n;i++)if(label[i]===best)mask[i]=1;
 const ring=boundary(mask,width,height);
 return ring.length>3?[{points:simplify(ring,tolerance*1.5),closed:true}]:[];
}

/** Outer boundary of a filled area, traced along pixel corners (square tracing), so the ring is closed. */
function boundary(mask:Uint8Array,width:number,height:number):Point[] {
 const at=(x:number,y:number)=>x>=0&&y>=0&&x<width&&y<height&&mask[y*width+x]===1;
 let sx=-1,sy=-1;
 search:for(let y=0;y<height;y++)for(let x=0;x<width;x++)if(at(x,y)){sx=x;sy=y;break search}
 if(sx<0)return [];
 // Walk the corner grid with the area on the right-hand side, starting at the top-left corner of the first pixel.
 const ring:Point[]=[[sx,sy]];let x=sx,y=sy,dx=1,dy=0;
 const limit=2*width*height+4;
 for(let step=0;step<limit;step++){
  x+=dx;y+=dy;
  if(x===sx&&y===sy)break;
  ring.push([x,y]);
  // Pixels ahead-left and ahead-right of the corner, seen in the walking direction.
  const left=at(x+(dx+dy-1)/2,y+(dy-dx-1)/2),right=at(x+(dx-dy-1)/2,y+(dy+dx-1)/2);
  if(!right)[dx,dy]=[-dy,dx];
  else if(left)[dx,dy]=[dy,-dx];
 }
 ring.push([sx,sy]);
 return ring;
}

/** The full trace for one photo. */
export function trace(pixels:Pixels,options:TraceOptions):TraceResult {
 const {width,height}=pixels,p=presets(options.detail),diagonal=Math.hypot(width,height);
 const smooth=[0,1,2].map(c=>blur(channel(pixels,c),width,height,p.blur));
 const edge=thinning(canny(smooth,width,height,p.highPercentile),width,height);
 const lines=options.lines?join(chains(edge,width,height),diagonal*p.gap)
  .filter(line=>lineLength(line.points)>=diagonal*p.minLength)
  .map(line=>({points:simplify(line.points,p.tolerance),closed:line.closed})):[];
 const shape=options.outline?outline(pixels,edge,p.tolerance):[];
 return {width,height,lines,outline:shape};
}
