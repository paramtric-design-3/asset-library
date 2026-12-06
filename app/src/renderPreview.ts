import * as T from 'three';
import {OBJLoader} from 'three/addons/loaders/OBJLoader.js';
export const modelSurface={color:0xe9e9e9,roughness:.85};
let queue:Promise<unknown>=Promise.resolve();
export function renderPreview(source:string,upAxis:'Y'|'Z'='Z'):Promise<Blob>{const task=queue.then(()=>render(source,upAxis));queue=task.catch(()=>{});return task}
async function render(source:string,upAxis:'Y'|'Z'):Promise<Blob>{
 const model=new OBJLoader().parse(source);if(upAxis==='Y')model.rotation.x=Math.PI/2;const bounds=new T.Box3().setFromObject(model);
 const size=bounds.getSize(new T.Vector3()),center=bounds.getCenter(new T.Vector3());
 const scene=new T.Scene(), span=Math.max(size.length()*.7,1);
 let renderer:T.WebGLRenderer|undefined;
 try{
 if(bounds.isEmpty()||!Number.isFinite(span))throw Error('Ongeldige modelafmetingen');
 renderer=new T.WebGLRenderer({alpha:true,antialias:true,preserveDrawingBuffer:true});renderer.setSize(1600,1600);renderer.setClearColor(0xffffff,0);
 const camera=new T.OrthographicCamera(-span,span,span,-span,.01,span*20);camera.up.set(0,0,1);camera.position.copy(center).add(new T.Vector3(1,-1,1).normalize().multiplyScalar(span*4));camera.lookAt(center);
 model.traverse(o=>{if(o instanceof T.Mesh){for(const m of Array.isArray(o.material)?o.material:[o.material])m.dispose();o.material=new T.MeshStandardMaterial(modelSurface);o.castShadow=true;o.receiveShadow=true}});
 scene.add(model,new T.HemisphereLight(0xffffff,0xa0a0a0,1.55));
 const light=new T.DirectionalLight(0xffffff,2);light.position.copy(center).add(new T.Vector3(-2,-3,5).multiplyScalar(span));light.target.position.copy(center);light.castShadow=true;light.shadow.mapSize.set(2048,2048);Object.assign(light.shadow.camera,{left:-span*2,right:span*2,top:span*2,bottom:-span*2,near:.01,far:span*15});light.shadow.normalBias=span*.001;scene.add(light,light.target);
 const ground=new T.Mesh(new T.PlaneGeometry(span*4,span*4),new T.ShadowMaterial({opacity:.18}));ground.position.set(center.x,center.y,bounds.min.z-span*.001);ground.receiveShadow=true;scene.add(ground);
 renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFSoftShadowMap;renderer.render(scene,camera);
 return await new Promise<Blob>((resolve,reject)=>renderer!.domElement.toBlob(b=>b?resolve(b):reject(Error('PNG-codering mislukt')),'image/png'));
 }finally{scene.traverse(o=>{if(o instanceof T.Mesh){o.geometry.dispose();for(const m of Array.isArray(o.material)?o.material:[o.material])m.dispose()}if(o instanceof T.DirectionalLight)o.shadow.dispose()});renderer?.dispose();renderer?.forceContextLoss()}
}
