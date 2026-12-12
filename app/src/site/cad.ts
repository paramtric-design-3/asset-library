// Ported from the earlier Asset Library tools (cadExport.ts).
import {isTauri,invoke} from '@tauri-apps/api/core';
import {open,save} from '@tauri-apps/plugin-dialog';
import type {Point,Point3} from './geo';

/** A small DXF R12 (AC1009) writer: readable by AutoCAD, Rhino, BricsCAD and most CAD programs.
 * Units are metres ($INSUNITS 6). Colours are AutoCAD colour numbers. */
export class Dxf {
 private out:string[]=[];
 private layers=new Map<string,number>();
 private min:Point3=[Infinity,Infinity,Infinity];private max:Point3=[-Infinity,-Infinity,-Infinity];

 layer(name:string,colour:number){this.layers.set(name,colour);return this}

 private pair(code:number,value:string|number){this.out.push(String(code),typeof value==='number'?num(value):value)}
 private vertex(code:number,[x,y,z]:Point3){
  this.pair(code,x);this.pair(code+10,y);this.pair(code+20,z);
  for(let i=0;i<3;i++){const v=[x,y,z][i];if(v<this.min[i])this.min[i]=v;if(v>this.max[i])this.max[i]=v}
 }
 private start(type:string,layer:string){if(!this.layers.has(layer))this.layers.set(layer,7);this.pair(0,type);this.pair(8,layer)}

 /** A 2D polyline at height z, or a 3D polyline when the points carry their own z. */
 polyline(layer:string,points:(Point|Point3)[],closed=false,z=0){
  if(points.length<2)return this;
  const is3d=points[0].length===3;
  this.start('POLYLINE',layer);this.pair(66,1);this.vertex(10,[0,0,is3d?0:z]);this.pair(70,(closed?1:0)|(is3d?8:0));
  for(const p of points){this.start('VERTEX',layer);this.vertex(10,[p[0],p[1],is3d?(p as Point3)[2]:z]);if(is3d)this.pair(70,32)}
  this.start('SEQEND',layer);return this;
 }
 line(layer:string,a:Point3,b:Point3){this.start('LINE',layer);this.vertex(10,a);this.vertex(11,b);return this}
 point(layer:string,p:Point3){this.start('POINT',layer);this.vertex(10,p);return this}
 circle(layer:string,center:Point3,radius:number){this.start('CIRCLE',layer);this.vertex(10,center);this.pair(40,radius);return this}
 text(layer:string,at:Point3,height:number,value:string,rotation=0){
  this.start('TEXT',layer);this.vertex(10,at);this.pair(40,height);this.pair(1,dxfText(value));if(rotation)this.pair(50,rotation);return this;
 }
 /** A flat 3D face with three or four corners. */
 face(layer:string,corners:Point3[]){
  const [a,b,c,d=corners[2]]=corners;this.start('3DFACE',layer);this.vertex(10,a);this.vertex(11,b);this.vertex(12,c);this.vertex(13,d);return this;
 }
 /** A filled triangle or quadrilateral. DXF draws SOLID corners in the order 1-2-4-3, so 3 and 4 swap here. */
 solid(layer:string,corners:Point[]){
  const [a,b,c,d=corners[2]]=corners;this.start('SOLID',layer);
  this.vertex(10,[a[0],a[1],0]);this.vertex(11,[b[0],b[1],0]);this.vertex(12,[d[0],d[1],0]);this.vertex(13,[c[0],c[1],0]);return this;
 }

 toString(){
  const head:string[]=[],pair=(code:number,value:string|number)=>head.push(String(code),typeof value==='number'?num(value):value);
  const min=this.min.map(v=>isFinite(v)?v:0),max=this.max.map(v=>isFinite(v)?v:0);
  pair(0,'SECTION');pair(2,'HEADER');pair(9,'$ACADVER');pair(1,'AC1009');pair(9,'$INSUNITS');pair(70,6);
  pair(9,'$EXTMIN');pair(10,min[0]);pair(20,min[1]);pair(30,min[2]);pair(9,'$EXTMAX');pair(10,max[0]);pair(20,max[1]);pair(30,max[2]);
  pair(0,'ENDSEC');pair(0,'SECTION');pair(2,'TABLES');pair(0,'TABLE');pair(2,'LAYER');pair(70,this.layers.size);
  for(const [name,colour] of this.layers){pair(0,'LAYER');pair(2,name);pair(70,0);pair(62,colour);pair(6,'CONTINUOUS')}
  pair(0,'ENDTAB');pair(0,'ENDSEC');pair(0,'SECTION');pair(2,'ENTITIES');
  return [...head,...this.out,'0','ENDSEC','0','EOF'].join('\r\n')+'\r\n';
 }
}

/** DXF R12 has no UTF-8: characters outside ASCII are written as \\U+XXXX, which AutoCAD and Rhino read. */
const dxfText=(value:string)=>value.replace(/[\r\n]+/g,' ').replace(/[^\x20-\x7e]/g,c=>'\\U+'+c.charCodeAt(0).toString(16).toUpperCase().padStart(4,'0'));
const num=(v:number)=>(Math.round(v*10000)/10000).toString();

/** Wavefront OBJ with one group per object, in metres, z upwards (Rhino reads it as is). */
export class Obj {
 private lines:string[]=['# Asset Manager, site-analyse','# Eenheid: meter, z omhoog'];
 private count=0;
 group(name:string){this.lines.push('g '+name.replace(/\s+/g,'_'));return this}
 /** Adds the corners and the faces that use them (indices into the corners, from 0). */
 mesh(corners:Point3[],faces:number[][]){
  const base=this.count+1;
  for(const [x,y,z] of corners)this.lines.push('v '+num(x)+' '+num(y)+' '+num(z));
  for(const face of faces)this.lines.push('f '+face.map(i=>i+base).join(' '));
  this.count+=corners.length;return this;
 }
 toString(){return this.lines.join('\n')+'\n'}
}

/** Text in CSV for Excel in Dutch: semicolon between columns, decimal comma. */
export function toCsv(rows:(string|number)[][]) {
 const cell=(v:string|number)=>typeof v==='number'?String(v).replace('.',','):/[;"\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v;
 return '﻿'+rows.map(row=>row.map(cell).join(';')).join('\r\n')+'\r\n';
}

const types:Record<string,{name:string;mime:string}>={
 svg:{name:'SVG',mime:'image/svg+xml'},dxf:{name:'DXF',mime:'application/dxf'},obj:{name:'OBJ',mime:'model/obj'},csv:{name:'CSV',mime:'text/csv'},
};

/** Asks where to save and writes the file. Returns false when the person cancelled. */
export async function saveText(name:string,contents:string):Promise<boolean> {
 const ext=name.split('.').pop()!.toLowerCase(),type=types[ext];
 if(isTauri()){
  const target=await save({defaultPath:name,filters:[{name:type.name,extensions:[ext]}]});
  if(!target)return false;
  await invoke('save_drawing',{target,contents});
  return true;
 }
 const url=URL.createObjectURL(new Blob([contents],{type:type.mime}));
 const link=document.createElement('a');link.href=url;link.download=name;link.click();
 window.setTimeout(()=>URL.revokeObjectURL(url),1000);
 return true;
}

/** A file name without characters Windows does not allow. */
export const fileName=(text:string)=>text.replace(/[<>:"/\\|?*\u0000-\u001f]/g,'').replace(/\s+/g,' ').trim().slice(0,80)||'Export';

const binaryTypes:Record<string,{name:string;mime:string}>={
 png:{name:'PNG',mime:'image/png'},jpg:{name:'JPEG',mime:'image/jpeg'},tif:{name:'TIFF',mime:'image/tiff'},pdf:{name:'PDF',mime:'application/pdf'},'3dm':{name:'Rhino 3DM',mime:'application/octet-stream'},
};

function download(name:string,bytes:Uint8Array){
 const ext=name.split('.').pop()!.toLowerCase();
 const url=URL.createObjectURL(new Blob([bytes as BlobPart],{type:binaryTypes[ext]?.mime||'application/octet-stream'}));
 const link=document.createElement('a');link.href=url;link.download=name;link.click();
 window.setTimeout(()=>URL.revokeObjectURL(url),1000);
}

async function writeBinary(target:string,bytes:Uint8Array,unique:boolean):Promise<string> {
 return invoke<string>('save_file',bytes,{headers:{'x-target':encodeURIComponent(target),'x-unique':unique?'1':'0'}});
}

/** Asks where to save one binary file and writes it. Returns false when the person cancelled. */
export async function saveBinary(name:string,bytes:Uint8Array):Promise<boolean> {
 const ext=name.split('.').pop()!.toLowerCase(),type=binaryTypes[ext];
 if(!isTauri()){download(name,bytes);return true}
 const target=await save({defaultPath:name,filters:[{name:type?.name||ext.toUpperCase(),extensions:[ext]}]});
 if(!target)return false;
 await writeBinary(target,bytes,false);
 return true;
}

/** Asks for a folder once; the returned function writes files into it without overwriting existing ones.
 * In a browser every file is a download. null when the person cancelled. */
export async function chooseOutputFolder():Promise<((name:string,bytes:Uint8Array)=>Promise<string>)|null> {
 if(!isTauri())return async(name,bytes)=>{download(name,bytes);return name};
 const folder=await open({directory:true,multiple:false,title:'Map voor de omgezette bestanden'});
 if(!folder||Array.isArray(folder))return null;
 const sep=folder.includes('\\')?'\\':'/';
 return (name,bytes)=>writeBinary(folder.replace(/[\\/]+$/,'')+sep+name,bytes,true);
}

/** Saves a JPEG with its world file (.jgw, same name) next to it, so AutoCAD, Rhino plug-ins and GIS place the
 * image at the right coordinates. Returns false when the person cancelled. */
export async function saveImageWithWorld(name:string,bytes:Uint8Array,world:string):Promise<boolean> {
 const worldName=name.replace(/\.jpe?g$/i,'')+'.jgw';
 if(!isTauri()){
  download(name,bytes);
  const url=URL.createObjectURL(new Blob([world],{type:'text/plain'}));
  const link=document.createElement('a');link.href=url;link.download=worldName;link.click();
  window.setTimeout(()=>URL.revokeObjectURL(url),1000);
  return true;
 }
 const target=await save({defaultPath:name,filters:[{name:'JPEG',extensions:['jpg']}]});
 if(!target)return false;
 const written=await writeBinary(target,bytes,false);
 await invoke('save_drawing',{target:written.replace(/\.jpe?g$/i,'')+'.jgw',contents:world});
 return true;
}
