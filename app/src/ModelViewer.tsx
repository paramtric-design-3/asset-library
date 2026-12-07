import {useEffect,useRef,useState} from 'react';
import * as THREE from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {OBJLoader} from 'three/addons/loaders/OBJLoader.js';
import {MTLLoader} from 'three/addons/loaders/MTLLoader.js';
import {invoke} from '@tauri-apps/api/core';
import {assetUrl,type Asset} from './assets';
import {modelSurface} from './renderPreview';
type View = "axonometric" | "front" | "side" | "top";
const directions:Record<View,[number,number,number]>={axonometric:[1,-1,1],front:[0,-1,0],side:[1,0,0],top:[0,-0.000001,1]};
/** Where an OBJ lies in a local folder, so its MTL and textures can be read next to it. */
export type ModelSource={folder:string;relative:string};
const joinRelative=(dir:string,reference:string)=>{const parts=dir?dir.split('/'):[];for(const piece of reference.replace(/\\/g,'/').split('/')){if(piece===''||piece==='.')continue;if(piece==='..')parts.pop();else parts.push(piece)}return parts.join('/')};
/** The file a map statement names, after options such as -bm 0.5 or -s 1 1 1. */
function mapReference(value:string){const tokens=value.trim().split(/\s+/);let k=0;while(k<tokens.length-1&&/^-[a-z]/i.test(tokens[k])){k++;let taken=0;while(taken<3&&k<tokens.length-1&&/^(-?[\d.]+|on|off|[rgbmlz])$/i.test(tokens[k])){k++;taken++}}return tokens.slice(k).join(' ')}
const mimeOf=(name:string)=>/\.jpe?g$/i.test(name)?'image/jpeg':/\.png$/i.test(name)?'image/png':/\.webp$/i.test(name)?'image/webp':/\.bmp$/i.test(name)?'image/bmp':'application/octet-stream';
async function readLocal(source:ModelSource,relative:string){return new Uint8Array(await invoke<ArrayBuffer>('read_model',{folder:source.folder,relative}))}
/** Reads the OBJ's MTL and the textures it names from the local folder. Returns undefined when there is no MTL. */
async function loadMaterials(objText:string,source:ModelSource,urls:string[]){
 const dir=source.relative.replace(/\\/g,'/').replace(/\/?[^/]*$/,'');
 const names=[...objText.slice(0,2_000_000).matchAll(/^\s*mtllib\s+(.+?)\s*$/gm)].map(m=>m[1]);
 const stem=source.relative.replace(/\\/g,'/').replace(/^.*\//,'').replace(/\.[^.]+$/,'');
 let text='',mtlDir=dir;
 for(const name of [...names,stem+'.mtl']){const relative=joinRelative(dir,name);try{text=new TextDecoder().decode(await readLocal(source,relative));mtlDir=relative.replace(/\/?[^/]*$/,'');break}catch{}}
 if(!text)return undefined;
 const textures=new Map<string,string>();
 for(const line of text.split(/\r?\n/)){
  const match=/^\s*(map_\w+|bump|disp|norm|decal|refl)\s+(.+)$/i.exec(line);if(!match)continue;
  const reference=mapReference(match[2]);if(!reference||textures.has(reference))continue;
  for(const relative of [joinRelative(mtlDir,reference),joinRelative(mtlDir,reference.replace(/\\/g,'/').replace(/^.*\//,''))]){
   try{const url=URL.createObjectURL(new Blob([await readLocal(source,relative)],{type:mimeOf(relative)}));urls.push(url);textures.set(reference,url);break}catch{}
  }
 }
 const manager=new THREE.LoadingManager();
 manager.setURLModifier(url=>textures.get(url)||textures.get(url.trim())||url);
 const materials=new MTLLoader(manager).parse(text,'');
 materials.preload();
 return materials;
}
export function ModelViewer({asset,source}:{asset:Asset;source?:ModelSource}){
 const host=useRef<HTMLDivElement>(null), setView=useRef<(view:View)=>void>(()=>{}), mode=useRef<(wire:boolean)=>void>(()=>{});
 const [status,setStatus]=useState('Model laden…'),[wire,setWire]=useState(false);
 useEffect(()=>{const el=host.current;if(!el||!asset.obj)return;setStatus('Model laden…');setWire(false);let renderer:THREE.WebGLRenderer;
 try{renderer=new THREE.WebGLRenderer({antialias:true,alpha:true});renderer.setClearColor(0xffffff,0)}catch{setStatus('WebGL niet beschikbaar');return}
 let alive=true,model:THREE.Group|undefined,ground:THREE.Mesh|undefined;const scene=new THREE.Scene();
 const camera=new THREE.OrthographicCamera(-1,1,1,-1,.1,100000);camera.up.set(0,0,1);
 const controls=new OrbitControls(camera,renderer.domElement);controls.enableDamping=true;
 scene.add(new THREE.HemisphereLight(0xffffff,0xa0a0a0,1.55));const light=new THREE.DirectionalLight(0xffffff,2);light.castShadow=true;light.shadow.mapSize.set(1024,1024);scene.add(light,light.target);
 renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;
 renderer.setPixelRatio(Math.min(window.devicePixelRatio,2));el.append(renderer.domElement);
 let span=1000;function resize(){const w=Math.max(el!.clientWidth,1),h=Math.max(el!.clientHeight,1),a=w/h;camera.left=-span*a;camera.right=span*a;camera.top=span;camera.bottom=-span;camera.updateProjectionMatrix();renderer.setSize(w,h)}
 const observer=new ResizeObserver(resize);observer.observe(el);resize();
 function dispose(obj:THREE.Object3D){obj.traverse(o=>{if(o instanceof THREE.Mesh){o.geometry.dispose();for(const m of Array.isArray(o.material)?o.material:[o.material]){for(const value of Object.values(m))if(value instanceof THREE.Texture)value.dispose();m.dispose()}}})}
 const urls:string[]=[];
 (async()=>{
  const text=await fetch(assetUrl(asset.obj!)).then(r=>{if(!r.ok)throw Error('Model niet beschikbaar');return r.text()});
  const materials=source?await loadMaterials(text,source,urls).catch(()=>undefined):undefined;
  if(!alive)return;
  const loader=new OBJLoader();if(materials)loader.setMaterials(materials);
  const obj=loader.parse(text);
  if(!alive){dispose(obj);return}model=obj;if(asset.upAxis==='Y')obj.rotation.x=Math.PI/2;const bounds=new THREE.Box3().setFromObject(obj),size=bounds.getSize(new THREE.Vector3()),center=bounds.getCenter(new THREE.Vector3());if(bounds.isEmpty()){dispose(obj);setStatus('Leeg model');return}
 // With an MTL the model keeps its own materials and textures; otherwise it gets the neutral surface.
 obj.traverse(o=>{if(o instanceof THREE.Mesh){if(!materials){const old=Array.isArray(o.material)?o.material:[o.material];old.forEach(m=>m.dispose());o.material=new THREE.MeshStandardMaterial(modelSurface)}o.castShadow=true;o.receiveShadow=true}});scene.add(obj);
 const shadowSpan=Math.max(size.length(),1);
 light.target.position.copy(center);light.position.copy(center).add(new THREE.Vector3(-2,-3,5).multiplyScalar(shadowSpan));
 Object.assign(light.shadow.camera,{left:-shadowSpan,right:shadowSpan,top:shadowSpan,bottom:-shadowSpan,near:.01,far:shadowSpan*12});
 light.shadow.normalBias=shadowSpan*.001;light.shadow.camera.updateProjectionMatrix();
 ground=new THREE.Mesh(new THREE.PlaneGeometry(shadowSpan*5,shadowSpan*5),new THREE.ShadowMaterial({opacity:.18}));
 ground.position.set(center.x,center.y,bounds.min.z-shadowSpan*.001);ground.receiveShadow=true;scene.add(ground);
 setView.current=(view)=>{span=Math.max(size.length()*.65,1);camera.position.copy(center).add(new THREE.Vector3(...directions[view]).normalize().multiplyScalar(span*4));camera.zoom=1;controls.target.copy(center);resize();controls.update()};setView.current("axonometric");
 mode.current=value=>{if(ground)ground.visible=!value;obj.traverse(o=>{if(o instanceof THREE.Mesh)for(const m of Array.isArray(o.material)?o.material:[o.material])if('wireframe' in m)(m as THREE.MeshStandardMaterial).wireframe=value})};
 setStatus([size.x,size.y,size.z].map(n=>Math.round(n)).join(' × ')+' mm (X × Y × Z)'+(materials?' · materialen uit MTL':''));
 })().catch(()=>{if(alive)setStatus('Model kan niet worden geladen')});
 renderer.setAnimationLoop(()=>{controls.update();renderer.render(scene,camera)});
 return()=>{alive=false;observer.disconnect();renderer.setAnimationLoop(null);controls.dispose();if(model)dispose(model);if(ground)dispose(ground);light.shadow.dispose();renderer.dispose();renderer.forceContextLoss();urls.forEach(url=>URL.revokeObjectURL(url));renderer.domElement.remove();setView.current=()=>{};mode.current=()=>{}};
 },[asset.obj,asset.upAxis,source?.folder,source?.relative]);
 return <section className="viewer-shell" aria-label="Interactief model"><div className="model-viewer" ref={host}/><div className="viewer-toolbar"><p role="status">{status}</p><div className="viewer-views" role="group" aria-label="Modelweergaven"><button onClick={()=>setView.current("axonometric")}>3D-weergave</button><button onClick={()=>setView.current("front")}>Voor</button><button onClick={()=>setView.current("side")}>Zij</button><button onClick={()=>setView.current("top")}>Boven</button></div><button onClick={()=>{mode.current(!wire);setWire(!wire)}}>{wire?'Massief':'Draadmodel'}</button></div></section>
}
