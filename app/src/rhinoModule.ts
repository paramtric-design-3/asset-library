import type {RhinoModule} from 'rhino3dm';
import wasmUrl from 'rhino3dm/rhino3dm.wasm?url';

let module:Promise<RhinoModule>|null=null;
/** rhino3dm (OpenNURBS in WebAssembly, MIT licence) is loaded the first time it is needed. */
export function rhino() {
 module??=import('rhino3dm/rhino3dm.module.js').then(m=>(m.default as (o:object)=>Promise<RhinoModule>)({locateFile:()=>wasmUrl}));
 return module;
}
