import assert from 'node:assert/strict';
import {families,obj,validate} from './src/parametric.ts';
import {OBJLoader} from 'three/addons/loaders/OBJLoader.js';
import {Box3,Vector3} from 'three';
let count=0;
for(const [id,f] of Object.entries(families)){
 for(const [name,v] of Object.entries(f.presets)){
 const p={...f.defaults,length:v[0],width:v[1],height:v[2],thickness:v[3],modules:v[4]};
 assert(validate(p),id+' '+name);
 const model=new OBJLoader().parse(obj(id,p));
 const bounds=new Box3().setFromObject(model),size=bounds.getSize(new Vector3());
 assert(!bounds.isEmpty());assert(size.toArray().every(x=>Number.isFinite(x)&&x>0));assert(Math.abs(bounds.min.z)<.001);
 if(id==='013'||['003','004','012'].includes(id)){assert(Math.abs(size.x-p.length)<.01);assert(Math.abs(size.y-p.width)<.01);assert(Math.abs(size.z-p.height)<.01)}
 count++;
 }
 assert.throws(()=>obj(id,{...f.defaults,length:-1}));
}
assert.throws(()=>obj('unknown',families['003'].defaults));
console.log('Validated '+count+' presets');
