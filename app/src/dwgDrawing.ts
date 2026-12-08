/**
 * Draws the model space of a DWG or DXF, read by LibreDWG, as an SVG: thin black lines on white, hatches with their pattern,
 * text in a plain sans-serif. Curves are turned into short straight pieces, so blocks with any scale or rotation draw right.
 * The view is cut to where most of the drawing is, so a stray point far away does not shrink the detail to a dot.
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
type Point={x:number;y:number};
type Matrix=[number,number,number,number,number,number];
type Ink={kind:'line'|'hatch'|'fill';weight:number;grey:number;points:Point[];closed:boolean;clip?:Point[][]};
type Label={text:string;at:Point;height:number;angle:number;anchor:'start'|'middle'|'end';baseline:'top'|'middle'|'bottom'};
type Shape={inks:Ink[];labels:Label[]};

const identity:Matrix=[1,0,0,1,0,0];
const multiply=(m:Matrix,n:Matrix):Matrix=>[m[0]*n[0]+m[2]*n[1],m[1]*n[0]+m[3]*n[1],m[0]*n[2]+m[2]*n[3],m[1]*n[2]+m[3]*n[3],m[0]*n[4]+m[2]*n[5]+m[4],m[1]*n[4]+m[3]*n[5]+m[5]];
const apply=(m:Matrix,p:Point):Point=>({x:m[0]*p.x+m[2]*p.y+m[4],y:m[1]*p.x+m[3]*p.y+m[5]});
const translate=(x:number,y:number):Matrix=>[1,0,0,1,x,y];
const rotate=(a:number):Matrix=>[Math.cos(a),Math.sin(a),-Math.sin(a),Math.cos(a),0,0];
const scale=(x:number,y:number):Matrix=>[x,0,0,y,0,0];
const scaleOf=(m:Matrix)=>Math.sqrt(Math.abs(m[0]*m[3]-m[1]*m[2]))||1;
const finite=(p:Point|undefined):p is Point=>!!p&&Number.isFinite(p.x)&&Number.isFinite(p.y);

/** Points along an arc around a centre, from one angle to the next, counter-clockwise. */
const TAU=Math.PI*2;
/** The end angle brought within one turn after the start angle, so a stored angle of many turns draws one circle. */
function sweep(from:number,to:number) {
 if(!Number.isFinite(from)||!Number.isFinite(to))return [0,0];
 let d=(to-from)%TAU;if(d<=1e-12)d+=TAU;
 return [from,from+d];
}
function arc(c:Point,r:number,start:number,end:number) {
 const [from,to]=sweep(start,end);
 const steps=Math.max(4,Math.ceil((to-from)/(Math.PI/36)));
 return Array.from({length:steps+1},(_,i)=>{const a=from+(to-from)*i/steps;return {x:c.x+r*Math.cos(a),y:c.y+r*Math.sin(a)}});
}
function ellipse(c:Point,major:Point,ratio:number,start:number,end:number) {
 const [from,to]=sweep(start,end);
 const steps=Math.max(8,Math.ceil((to-from)/(Math.PI/36))),minor={x:-major.y*ratio,y:major.x*ratio};
 return Array.from({length:steps+1},(_,i)=>{const t=from+(to-from)*i/steps;return {x:c.x+major.x*Math.cos(t)+minor.x*Math.sin(t),y:c.y+major.y*Math.cos(t)+minor.y*Math.sin(t)}});
}
/** A polyline with bulges: each bulge is the tangent of a quarter of the arc angle to the next vertex. */
function bulged(vertices:(Point&{bulge?:number})[],closed:boolean) {
 const out:Point[]=[];
 const n=vertices.length;
 for(let i=0;i<n;i++){
  const a=vertices[i],b=vertices[(i+1)%n];
  out.push({x:a.x,y:a.y});
  if(i===n-1&&!closed)break;
  const bulge=a.bulge||0;
  if(Math.abs(bulge)<1e-9)continue;
  const angle=4*Math.atan(bulge),chord=Math.hypot(b.x-a.x,b.y-a.y);
  if(chord<1e-12)continue;
  const r=chord/(2*Math.sin(Math.abs(angle)/2)),mid={x:(a.x+b.x)/2,y:(a.y+b.y)/2};
  const d=Math.sqrt(Math.max(0,r*r-chord*chord/4))*Math.sign(bulge)*(Math.abs(angle)>Math.PI?-1:1);
  const c={x:mid.x-d*(b.y-a.y)/chord,y:mid.y+d*(b.x-a.x)/chord};
  const from=Math.atan2(a.y-c.y,a.x-c.x),to=Math.atan2(b.y-c.y,b.x-c.x);
  const pts=bulge>0?arc(c,r,from,to):arc(c,r,to,from).reverse();
  out.push(...pts.slice(1,-1));
 }
 if(closed&&n)out.push({x:vertices[0].x,y:vertices[0].y});
 return out;
}
/** A B-spline through de Boor's algorithm, with weights when given; without control points, a smooth line through the fit points. */
function spline(degree:number,knots:number[],control:(Point&{weight?:number})[],fit:Point[]) {
 if(control.length>degree&&knots.length===control.length+degree+1){
  const lo=knots[degree],hi=knots[control.length],steps=Math.min(400,control.length*8),out:Point[]=[];
  for(let s=0;s<=steps;s++){
   const t=Math.min(hi-1e-9,lo+(hi-lo)*s/steps);
   let k=degree;while(k<control.length-1&&knots[k+1]<=t)k++;
   const d=Array.from({length:degree+1},(_,j)=>{const p=control[j+k-degree],w=p.weight||1;return {x:p.x*w,y:p.y*w,w}});
   for(let r=1;r<=degree;r++)for(let j=degree;j>=r;j--){
    const i=j+k-degree,den=knots[i+degree-r+1]-knots[i],a=den?(t-knots[i])/den:0;
    d[j]={x:(1-a)*d[j-1].x+a*d[j].x,y:(1-a)*d[j-1].y+a*d[j].y,w:(1-a)*d[j-1].w+a*d[j].w};
   }
   out.push({x:d[degree].x/d[degree].w,y:d[degree].y/d[degree].w});
  }
  return out;
 }
 const p=fit.length?fit:control;
 if(p.length<3)return p.map(q=>({x:q.x,y:q.y}));
 const out:Point[]=[];
 for(let i=0;i<p.length-1;i++){
  const p0=p[Math.max(0,i-1)],p1=p[i],p2=p[i+1],p3=p[Math.min(p.length-1,i+2)];
  for(let s=0;s<8;s++){const t=s/8,t2=t*t,t3=t2*t;out.push({x:.5*(2*p1.x+(-p0.x+p2.x)*t+(2*p0.x-5*p1.x+4*p2.x-p3.x)*t2+(-p0.x+3*p1.x-3*p2.x+p3.x)*t3),y:.5*(2*p1.y+(-p0.y+p2.y)*t+(2*p0.y-5*p1.y+4*p2.y-p3.y)*t2+(-p0.y+3*p1.y-3*p2.y+p3.y)*t3)})}
 }
 out.push(p[p.length-1]);
 return out;
}

/** The colour of an AutoCAD colour index as RGB. */
function aci(i:number):[number,number,number] {
 const base:Record<number,[number,number,number]>={1:[255,0,0],2:[255,255,0],3:[0,255,0],4:[0,255,255],5:[0,0,255],6:[255,0,255],7:[0,0,0],8:[128,128,128],9:[192,192,192]};
 if(base[i])return base[i];
 if(i>=250&&i<=255){const g=[51,91,132,173,214,255][i-250];return [g,g,g]}
 if(i<10||i>249)return [0,0,0];
 const hue=Math.floor((i-10)/10)*15,step=i%10,value=[1,1,.8,.8,.6,.6,.5,.5,.3,.3][step],sat=step%2?.5:1;
 const c=value*sat,x=c*(1-Math.abs((hue/60)%2-1)),m=value-c;
 const [r,g,b]=hue<60?[c,x,0]:hue<120?[x,c,0]:hue<180?[0,c,x]:hue<240?[0,x,c]:hue<300?[x,0,c]:[c,0,x];
 return [(r+m)*255,(g+m)*255,(b+m)*255];
}
/** A fill colour as a grey from 0 (black) to 1 (white), so coloured hatches keep their lightness but the drawing stays black and white. */
function greyOf(entity:any,layer:any,parent:number) {
 let index=entity.colorIndex;
 if(index===0)return parent;
 if(index===256||index==null)index=layer?.colorIndex;
 let rgb:[number,number,number];
 if(typeof entity.color==='number'&&entity.color>=0&&entity.colorIndex!==256&&!(entity.colorIndex>0&&entity.colorIndex<256)){rgb=[entity.color>>16&255,entity.color>>8&255,entity.color&255]}
 else rgb=aci(Math.abs(index||7));
 return Math.min(1,(.299*rgb[0]+.587*rgb[1]+.114*rgb[2])/255);
}
/** Line weight in hundredths of a millimetre, following layer and block. */
function weightOf(entity:any,layer:any,parent:number) {
 let w=entity.lineweight;
 if(w===-1||w==null)w=layer?.lineweight;
 if(w===-2)return parent;
 if(w==null||w<0)return 25;
 return w;
}

/** Text without MTEXT formatting codes, with the %% codes for diameter, degree and plus-minus filled in. */
export function plainText(text:string) {
 return String(text||'')
  .replace(/\\P/g,'\n').replace(/\\~/g,' ')
  .replace(/\\S([^;^#/]*)[\^#/]([^;]*);/g,'$1/$2')
  .replace(/\\[ACcFfHhQTWp][^;\\{}]*;/g,'')
  .replace(/\\[LlOoKkNX]/g,'')
  .replace(/\\U\+([0-9a-fA-F]{4})/g,(_,h)=>String.fromCharCode(parseInt(h,16)))
  .replace(/\\([\\{}])/g,'$1').replace(/[{}]/g,'')
  .replace(/%%[cC]/g,'Ø').replace(/%%[dD]/g,'°').replace(/%%[pP]/g,'±').replace(/%%[uUoO]/g,'').replace(/%%%/g,'%')
  .trim();
}

/** Parallel lines of a hatch pattern inside the outline's bounds; null when there would be too many to draw. */
function patternLines(hatch:any,bounds:{minX:number;minY:number;maxX:number;maxY:number},budget:number) {
 const out:Point[][]=[];
 const corners=[{x:bounds.minX,y:bounds.minY},{x:bounds.maxX,y:bounds.minY},{x:bounds.minX,y:bounds.maxY},{x:bounds.maxX,y:bounds.maxY}];
 for(const line of hatch.definitionLines||[]){
  const angle=line.angle||0,dir={x:Math.cos(angle),y:Math.sin(angle)},normal={x:-dir.y,y:dir.x};
  const base=line.base||{x:0,y:0},offset=line.offset||{x:0,y:0};
  const step=offset.x*normal.x+offset.y*normal.y,shift=offset.x*dir.x+offset.y*dir.y;
  if(Math.abs(step)<1e-9)continue;
  const across=corners.map(c=>(c.x-base.x)*normal.x+(c.y-base.y)*normal.y),along=corners.map(c=>(c.x-base.x)*dir.x+(c.y-base.y)*dir.y);
  const first=Math.ceil(Math.min(...across)/step),last=Math.floor(Math.max(...across)/step);
  const lo=Math.min(first,last),hi=Math.max(first,last);
  if(hi-lo>600)return null;
  const dashes=(line.dashLengths||[]) as number[],period=dashes.reduce((s,d)=>s+Math.abs(d),0);
  for(let k=lo;k<=hi;k++){
   const origin={x:base.x+normal.x*step*k+dir.x*shift*k,y:base.y+normal.y*step*k+dir.y*shift*k};
   const startAlong=Math.min(...along)-((origin.x-base.x)*dir.x+(origin.y-base.y)*dir.y),endAlong=Math.max(...along)-((origin.x-base.x)*dir.x+(origin.y-base.y)*dir.y);
   const at=(t:number)=>({x:origin.x+dir.x*t,y:origin.y+dir.y*t});
   if(!dashes.length||period<1e-9){out.push([at(startAlong),at(endAlong)]);continue}
   let t=Math.floor(startAlong/period)*period;
   while(t<endAlong){
    for(const d of dashes){
     const len=Math.abs(d);
     if(d>=0){if(len<1e-9)out.push([at(t),at(t+period*.002)]);else out.push([at(t),at(t+len)])}
     t+=len||0;
     if(out.length>budget)return null;
    }
   }
   if(out.length>budget)return null;
  }
 }
 return out;
}

/** The outline loops of a hatch, in its own coordinates. */
function hatchLoops(hatch:any) {
 const loops:Point[][]=[];
 for(const path of hatch.boundaryPaths||[]){
  if(path.vertices){loops.push(bulged(path.vertices,true));continue}
  const loop:Point[]=[];
  for(const e of path.edges||[]){
   let pts:Point[]=[];
   if(e.type===1)pts=[e.start,e.end];
   else if(e.type===2){const ccw=e.isCCW!==false;pts=ccw?arc(e.center,e.radius,e.startAngle,e.endAngle):arc(e.center,e.radius,-e.endAngle,-e.startAngle).reverse()}
   else if(e.type===3){const ratio=e.lengthOfMinorAxis,ccw=e.isCCW!==false;pts=ccw?ellipse(e.center,e.end,ratio,e.startAngle,e.endAngle):ellipse(e.center,e.end,ratio,-e.endAngle,-e.startAngle).reverse()}
   else if(e.type===4)pts=spline(e.degree,e.knots||[],e.controlPoints||[],e.fitDatum||[]);
   loop.push(...pts.filter(finite));
  }
  if(loop.length>2)loops.push(loop);
 }
 return loops;
}

const hidden=(layer:any)=>layer&&(layer.off||layer.frozen||/^defpoints$/i.test(layer.name||''));

/** Every line, fill and text of the model space, in drawing units, with one bounding box per top-level entity. */
function collect(db:any) {
 const blocks=new Map<string,any>();
 for(const b of db.tables?.BLOCK_RECORD?.entries||[])blocks.set(String(b.name).toUpperCase(),b);
 const layers=new Map<string,any>();
 for(const l of db.tables?.LAYER?.entries||[])layers.set(l.name,l);
 const modelHandle=blocks.get('*MODEL_SPACE')?.handle;
 const top=(db.entities||[]).filter((e:any)=>!modelHandle||!e.ownerBlockRecordSoftId||e.ownerBlockRecordSoftId===modelHandle);
 let budget=400000;
 const shapes:Shape[]=[];

 function draw(entity:any,m:Matrix,shape:Shape,depth:number,parentGrey:number,parentWeight:number,parentLayer:any) {
  if(budget<=0||entity.isVisible===false)return;
  const ownLayer=layers.get(entity.layer);
  const layer=entity.layer==='0'&&parentLayer?parentLayer:ownLayer;
  if(hidden(ownLayer))return;
  const grey=greyOf(entity,layer,parentGrey),weight=weightOf(entity,layer,parentWeight);
  // Entities drawn in a mirrored coordinate system (extrusion pointing down) flip around the y axis.
  const ocs=(entity.extrusionDirection?.z??1)<0?multiply(m,scale(-1,1)):m;
  const line=(points:Point[],closed=false,mat=ocs)=>{
   const pts=points.filter(finite).map(p=>apply(mat,p));
   if(pts.length<2)return;
   budget-=pts.length;
   shape.inks.push({kind:'line',weight,grey,points:pts,closed});
  };
  const fill=(points:Point[],mat=ocs)=>{const pts=points.filter(finite).map(p=>apply(mat,p));if(pts.length>2)shape.inks.push({kind:'fill',weight,grey,points:pts,closed:true})};
  const text=(value:string,at:Point,height:number,angle:number,anchor:Label['anchor'],baseline:Label['baseline'],mat=ocs)=>{
   const clean=plainText(value);if(!clean||!finite(at)||!(height>0))return;
   const s=scaleOf(mat),dir=apply(mat,{x:Math.cos(angle),y:Math.sin(angle)}),o=apply(mat,{x:0,y:0});
   const lines=clean.split('\n');
   const a=Math.atan2(dir.y-o.y,dir.x-o.x);
   lines.forEach((t,i)=>{
    const shift=baseline==='top'?i:baseline==='bottom'?i-(lines.length-1):i-(lines.length-1)/2;
    const p={x:at.x+Math.sin(angle)*height*1.6*shift,y:at.y-Math.cos(angle)*height*1.6*shift};
    shape.labels.push({text:t,at:apply(mat,p),height:height*s,angle:a,anchor,baseline});
   });
  };
  switch(entity.type){
   case 'LINE':line([entity.startPoint,entity.endPoint],false,m);break;
   case 'LWPOLYLINE':line(bulged(entity.vertices||[],!!(entity.flag&1)),!!(entity.flag&1));break;
   case 'POLYLINE2D':case 'POLYLINE3D':{
    const vs=(entity.vertices||[]).filter((v:any)=>!(v.flag&128));
    const closed=!!(entity.flag&1);
    line(entity.type==='POLYLINE2D'?bulged(vs,closed):vs.concat(closed&&vs.length?[vs[0]]:[]),closed,entity.type==='POLYLINE2D'?ocs:m);break;
   }
   case 'CIRCLE':line(arc(entity.center,entity.radius,0,Math.PI*2),true);break;
   case 'ARC':line(arc(entity.center,entity.radius,entity.startAngle,entity.endAngle));break;
   case 'ELLIPSE':line(ellipse(entity.center,entity.majorAxisEndPoint,entity.axisRatio,entity.startAngle??0,entity.endAngle??Math.PI*2),false,m);break;
   case 'SPLINE':line(spline(entity.degree||3,entity.knots||[],entity.controlPoints||[],entity.fitPoints||[]),!!(entity.flag&1),m);break;
   case 'LEADER':line(entity.vertices||[],false,m);break;
   case 'SOLID':case 'TRACE':{const c=[entity.corner1,entity.corner2,entity.corner4||entity.corner3,entity.corner3];fill(c);break}
   case '3DFACE':line([entity.corner1,entity.corner2,entity.corner3,entity.corner4||entity.corner3],true,m);break;
   case 'HATCH':{
    const loops=hatchLoops(entity).map(l=>l.map(p=>apply(ocs,p)));
    if(!loops.length)break;
    if(entity.solidFill===1){shape.inks.push({kind:'fill',weight,grey,points:loops[0],closed:true,clip:loops});break}
    let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity;
    // Pattern lines are worked out in the hatch's own coordinates, so take the bounds there.
    for(const l of hatchLoops(entity))for(const p of l){minX=Math.min(minX,p.x);minY=Math.min(minY,p.y);maxX=Math.max(maxX,p.x);maxY=Math.max(maxY,p.y)}
    const lines=patternLines(entity,{minX,minY,maxX,maxY},Math.min(6000,budget));
    if(!lines){shape.inks.push({kind:'fill',weight,grey:Math.max(.85,grey),points:loops[0],closed:true,clip:loops});break}
    for(const l of lines){budget-=2;shape.inks.push({kind:'hatch',weight,grey,points:l.map(p=>apply(ocs,p)),closed:false,clip:loops})}
    break;
   }
   case 'TEXT':case 'ATTRIB':{
    const t=entity.type==='ATTRIB'?{...entity,...entity.text}:entity;
    if(entity.type==='ATTRIB'&&(entity.flags&1))break;
    const h=t.halign||0,v=t.valign||0,aligned=(h||v)&&t.endPoint&&(t.endPoint.x||t.endPoint.y);
    const at=aligned?t.endPoint:t.startPoint;
    const anchor=h===1||h===4?'middle':h===2?'end':'start';
    const baseline=v===3?'top':v===2||h===4?'middle':'bottom';
    text(t.text,at,t.textHeight,t.rotation||0,anchor,baseline);
    break;
   }
   case 'MTEXT':{
    const p=entity.attachmentPoint||1,col=(p-1)%3,row=Math.floor((p-1)/3);
    const angle=entity.direction&&(entity.direction.x||entity.direction.y)?Math.atan2(entity.direction.y,entity.direction.x):entity.rotation||0;
    text(entity.text,entity.insertionPoint,entity.textHeight,angle,col===0?'start':col===1?'middle':'end',row===0?'top':row===1?'middle':'bottom');
    break;
   }
   case 'INSERT':case 'DIMENSION':{
    if(depth>8)break;
    const block=blocks.get(String(entity.name||'').toUpperCase());
    if(!block?.entities)break;
    if(entity.type==='DIMENSION'){for(const child of block.entities)draw(child,m,shape,depth+1,grey,weight,layer);break}
    const base=block.basePoint||{x:0,y:0};
    const cols=Math.max(1,entity.columnCount||1),rows=Math.max(1,entity.rowCount||1);
    for(let r=0;r<rows;r++)for(let c=0;c<cols;c++){
     const ins=entity.insertionPoint;
     let mat=multiply(ocs,translate(ins.x,ins.y));
     mat=multiply(mat,rotate(entity.rotation||0));
     mat=multiply(mat,translate(c*(entity.columnSpacing||0),r*(entity.rowSpacing||0)));
     mat=multiply(mat,scale(entity.xScale||1,entity.yScale||1));
     mat=multiply(mat,translate(-base.x,-base.y));
     for(const child of block.entities)draw(child,mat,shape,depth+1,grey,weight,layer);
    }
    for(const attrib of entity.attribs||[])draw(attrib,m,shape,depth+1,grey,weight,layer);
    break;
   }
  }
 }
 for(const entity of top){
  const shape:Shape={inks:[],labels:[]};
  try{draw(entity,identity,shape,0,0,25,null)}catch{/* one broken entity does not stop the drawing */}
  if(shape.inks.length||shape.labels.length)shapes.push(shape);
 }
 return shapes;
}

type Box={minX:number;minY:number;maxX:number;maxY:number};
function boxOf(shape:Shape):Box {
 const b={minX:Infinity,minY:Infinity,maxX:-Infinity,maxY:-Infinity};
 const add=(p:Point)=>{if(p.x<b.minX)b.minX=p.x;if(p.x>b.maxX)b.maxX=p.x;if(p.y<b.minY)b.minY=p.y;if(p.y>b.maxY)b.maxY=p.y};
 for(const ink of shape.inks)if(ink.kind!=='hatch')ink.points.forEach(add);else ink.clip?.forEach(l=>l.forEach(add));
 // Text takes about 0.6 of its height per character, in the direction it is written.
 for(const label of shape.labels){
  const width=label.text.length*label.height*.6,dx=Math.cos(label.angle)*width,dy=Math.sin(label.angle)*width;
  const from=label.anchor==='start'?0:label.anchor==='middle'?-.5:-1;
  add(label.at);add({x:label.at.x+dx*from,y:label.at.y+dy*from});add({x:label.at.x+dx*(from+1),y:label.at.y+dy*(from+1)});
 }
 return b;
}
/** The part of the drawing to show: everything, unless a few entities lie far away from the rest. */
function viewOf(boxes:Box[]):Box|null {
 const ok=boxes.filter(b=>Number.isFinite(b.minX)&&Number.isFinite(b.maxY));
 if(!ok.length)return null;
 const union=(list:Box[])=>list.reduce((u,b)=>({minX:Math.min(u.minX,b.minX),minY:Math.min(u.minY,b.minY),maxX:Math.max(u.maxX,b.maxX),maxY:Math.max(u.maxY,b.maxY)}),{minX:Infinity,minY:Infinity,maxX:-Infinity,maxY:-Infinity});
 if(ok.length<12)return union(ok);
 const cx=ok.map(b=>(b.minX+b.maxX)/2).sort((a,b)=>a-b),cy=ok.map(b=>(b.minY+b.maxY)/2).sort((a,b)=>a-b);
 const q=(list:number[],f:number)=>list[Math.min(list.length-1,Math.max(0,Math.round(f*(list.length-1))))];
 const x0=q(cx,.03),x1=q(cx,.97),y0=q(cy,.03),y1=q(cy,.97),span=Math.max(x1-x0,y1-y0,1e-9);
 const near=ok.filter(b=>{const x=(b.minX+b.maxX)/2,y=(b.minY+b.maxY)/2;return x>=x0-span*.6&&x<=x1+span*.6&&y>=y0-span*.6&&y<=y1+span*.6});
 // Keep entities that are huge on their own (a frame around a detail) only when they are not absurdly larger than the rest.
 const core=union(near),coreSpan=Math.max(core.maxX-core.minX,core.maxY-core.minY,1e-9);
 return union(near.filter(b=>Math.max(b.maxX-b.minX,b.maxY-b.minY)<coreSpan*4||near.length<3));
}

const esc=(s:string)=>s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
const hex=(grey:number)=>{const v=Math.round(Math.max(0,Math.min(1,grey))*255).toString(16).padStart(2,'0');return '#'+v+v+v};

/** The SVG of a drawing read by LibreDWG, or null when the model space is empty. Size is the longest side in SVG units. */
export function drawingSvg(db:any,size=1000):string|null {
 const shapes=collect(db);
 const view=viewOf(shapes.map(boxOf));
 if(!view)return null;
 const w=view.maxX-view.minX,h=view.maxY-view.minY,longest=Math.max(w,h);
 if(!(longest>0))return null;
 const k=size*.94/longest,margin=size*.03,W=Math.max(1,Math.round(w*k+margin*2)),H=Math.max(1,Math.round(h*k+margin*2));
 const X=(p:Point)=>((p.x-view.minX)*k+margin).toFixed(1),Y=(p:Point)=>((view.maxY-p.y)*k+margin).toFixed(1);
 // Points that round to the same spot are left out, which keeps fine arcs in a large drawing small.
 const path=(pts:Point[],closed:boolean)=>{
  const out:string[]=[];let last='';
  for(const p of pts){const xy=X(p)+' '+Y(p);if(xy!==last)out.push(xy);last=xy}
  if(out.length<2)out.push(out[0]);
  return 'M'+out.join('L')+(closed?'Z':'');
 };
 const clips:string[]=[],body:string[]=[];
 const clipIds=new Map<Point[][],string>();
 const clipOf=(loops:Point[][])=>{let id=clipIds.get(loops);if(!id){id='c'+clipIds.size;clipIds.set(loops,id);clips.push(`<clipPath id="${id}"><path clip-rule="evenodd" d="${loops.map(l=>path(l,true)).join('')}"/></clipPath>`)}return id};
 // Lines are grouped by look, so the file stays small: one path per stroke width.
 const strokes=new Map<string,string[]>();
 const strokeWidth=(w:number)=>w>=50?1.1:w>=35?.85:.6;
 const flush=()=>{for(const [key,ds] of strokes){const [width,colour]=key.split('|');body.push(`<path d="${ds.join('')}" stroke="${colour}" stroke-width="${width}"/>`)}strokes.clear()};
 for(const shape of shapes){
  for(const ink of shape.inks){
   if(ink.kind==='line'){
    const colour=ink.grey>.9?'#bbbbbb':'#111111',key=strokeWidth(ink.weight)+'|'+colour;
    if(!strokes.has(key))strokes.set(key,[]);
    strokes.get(key)!.push(path(ink.points,ink.closed));
   }else{
    flush();
    if(ink.kind==='fill'){
     const d=ink.clip?ink.clip.map(l=>path(l,true)).join(''):path(ink.points,true);
     body.push(`<path d="${d}" fill="${hex(Math.max(ink.grey,.15))}" fill-rule="evenodd" stroke="none"/>`);
    }else{
     const id=clipOf(ink.clip!);
     const last=body[body.length-1];
     const d=path(ink.points,false);
     if(last?.startsWith(`<path data-clip="${id}"`))body[body.length-1]=last.replace(/ d="/,` d="${d}`);
     else body.push(`<path data-clip="${id}" clip-path="url(#${id})" d="${d}" stroke="#555555" stroke-width=".4"/>`);
    }
   }
  }
  for(const label of shape.labels){
   const fs=label.height*k;
   if(fs<1.2)continue;
   flush();
   const deg=-label.angle*180/Math.PI,x=X(label.at),y=Y(label.at);
   const dy=label.baseline==='top'?'0.8em':label.baseline==='middle'?'0.35em':'0';
   body.push(`<text x="${x}" y="${y}" dy="${dy}" font-size="${fs.toFixed(1)}" text-anchor="${label.anchor}"${Math.abs(deg)>.01?` transform="rotate(${deg.toFixed(2)} ${x} ${y})"`:''}>${esc(label.text)}</text>`);
  }
 }
 flush();
 return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><rect width="100%" height="100%" fill="#ffffff"/>${clips.length?`<defs>${clips.join('')}</defs>`:''}<g fill="none" stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke">${body.join('').replace(/<path /g,'<path vector-effect="non-scaling-stroke" ').replace(/<text /g,'<text fill="#333333" stroke="none" font-family="Arial, Helvetica, sans-serif" ')}</g></svg>`;
}
