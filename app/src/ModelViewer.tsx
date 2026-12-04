import {useEffect,useRef,useState} from 'react';
import * as THREE from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {OBJLoader} from 'three/addons/loaders/OBJLoader.js';
import {assetUrl,type Asset} from './assets';
import {modelSurface} from './renderPreview';
type View = "axonometric" | "front" | "side" | "top";
const directions:Record<View,[number,number,number]>={axonometric:[1,-1,1],front:[0,-1,0],side:[1,0,0],top:[0,-0.000001,1]};
export function ModelViewer({asset}:{asset:Asset}){
 const host=useRef<HTMLDivElement>(null), setView=useRef<(view:View)=>void>(()=>{}), mode=useRef<(wire:boolean)=>void>(()=>{});
 const [status,setStatus]=useState('Loading model…'),[wire,setWire]=useState(false);
 useEffect(()=>{const el=host.current;if(!el||!asset.obj)return;setStatus('Loading model…');setWire(false);let renderer:THREE.WebGLRenderer;
 try{renderer=new THREE.WebGLRenderer({antialias:true})}catch{setStatus('WebGL unavailable');return}
 let alive=true,model:THREE.Group|undefined,ground:THREE.Mesh|undefined;const scene=new THREE.Scene();scene.background=new THREE.Color(0xffffff);
 const camera=new THREE.OrthographicCamera(-1,1,1,-1,.1,100000);camera.up.set(0,0,1);
 const controls=new OrbitControls(camera,renderer.domElement);controls.enableDamping=true;
 scene.add(new THREE.HemisphereLight(0xffffff,0xa0a0a0,1.55));const light=new THREE.DirectionalLight(0xffffff,2);light.castShadow=true;light.shadow.mapSize.set(1024,1024);scene.add(light,light.target);
 renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;
 renderer.setPixelRatio(Math.min(window.devicePixelRatio,2));el.append(renderer.domElement);
 let span=1000;function resize(){const w=Math.max(el!.clientWidth,1),h=Math.max(el!.clientHeight,1),a=w/h;camera.left=-span*a;camera.right=span*a;camera.top=span;camera.bottom=-span;camera.updateProjectionMatrix();renderer.setSize(w,h)}
 const observer=new ResizeObserver(resize);observer.observe(el);resize();
 function dispose(obj:THREE.Object3D){obj.traverse(o=>{if(o instanceof THREE.Mesh){o.geometry.dispose();for(const m of Array.isArray(o.material)?o.material:[o.material])m.dispose()}})}
 new OBJLoader().load(assetUrl(asset.obj),obj=>{if(!alive){dispose(obj);return}model=obj;if(asset.upAxis==='Y')obj.rotation.x=Math.PI/2;const bounds=new THREE.Box3().setFromObject(obj),size=bounds.getSize(new THREE.Vector3()),center=bounds.getCenter(new THREE.Vector3());if(bounds.isEmpty()){dispose(obj);setStatus('Empty model');return}
 obj.traverse(o=>{if(o instanceof THREE.Mesh){const old=Array.isArray(o.material)?o.material:[o.material];old.forEach(m=>m.dispose());o.material=new THREE.MeshStandardMaterial(modelSurface);o.castShadow=true;o.receiveShadow=true}});scene.add(obj);
 const shadowSpan=Math.max(size.length(),1);
 light.target.position.copy(center);light.position.copy(center).add(new THREE.Vector3(-2,-3,5).multiplyScalar(shadowSpan));
 Object.assign(light.shadow.camera,{left:-shadowSpan,right:shadowSpan,top:shadowSpan,bottom:-shadowSpan,near:.01,far:shadowSpan*12});
 light.shadow.normalBias=shadowSpan*.001;light.shadow.camera.updateProjectionMatrix();
 ground=new THREE.Mesh(new THREE.PlaneGeometry(shadowSpan*5,shadowSpan*5),new THREE.ShadowMaterial({opacity:.18}));
 ground.position.set(center.x,center.y,bounds.min.z-shadowSpan*.001);ground.receiveShadow=true;scene.add(ground);
 setView.current=(view)=>{span=Math.max(size.length()*.65,1);camera.position.copy(center).add(new THREE.Vector3(...directions[view]).normalize().multiplyScalar(span*4));camera.zoom=1;controls.target.copy(center);resize();controls.update()};setView.current("axonometric");
 mode.current=value=>{if(ground)ground.visible=!value;obj.traverse(o=>{if(o instanceof THREE.Mesh&&o.material instanceof THREE.MeshStandardMaterial)o.material.wireframe=value})};
 setStatus([size.x,size.y,size.z].map(n=>Math.round(n)).join(' × ')+' mm (X × Y × Z)');
 },undefined,()=>{if(alive)setStatus('Model could not be loaded')});
 renderer.setAnimationLoop(()=>{controls.update();renderer.render(scene,camera)});
 return()=>{alive=false;observer.disconnect();renderer.setAnimationLoop(null);controls.dispose();if(model)dispose(model);if(ground)dispose(ground);light.shadow.dispose();renderer.dispose();renderer.forceContextLoss();renderer.domElement.remove();setView.current=()=>{};mode.current=()=>{}};
 },[asset.obj,asset.upAxis]);
 return <section className="viewer-shell" aria-label="Interactive model"><div className="model-viewer" ref={host}/><div className="viewer-toolbar"><p role="status">{status}</p><div className="viewer-views" role="group" aria-label="Model views"><button onClick={()=>setView.current("axonometric")}>3D view</button><button onClick={()=>setView.current("front")}>Front</button><button onClick={()=>setView.current("side")}>Side</button><button onClick={()=>setView.current("top")}>Top</button></div><button onClick={()=>{mode.current(!wire);setWire(!wire)}}>{wire?'Solid':'Wireframe'}</button></div></section>
}
