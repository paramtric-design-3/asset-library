/// <reference lib="webworker" />
/**
 * Reads DWG and DXF drawings with LibreDWG (WebAssembly) off the main thread and returns the model space as an SVG.
 * One drawing at a time; the module is loaded on the first request.
 */
import {Dwg_File_Type,LibreDwg,createModule} from '@mlightcad/libredwg-web';
import wasm from '../node_modules/@mlightcad/libredwg-web/wasm/libredwg-web.wasm?url';
import {drawingSvg} from './dwgDrawing';

let reader:Promise<LibreDwg>|null=null;
function load() {
 if(!reader)reader=(async()=>{
  const lib=LibreDwg.createByWasmInstance(await createModule({locateFile:()=>wasm}));
  // A table with empty cells makes the converter stop; leave those cells out.
  const cells=lib.dwg_ptr_to_table_cell_array.bind(lib);
  lib.dwg_ptr_to_table_cell_array=(pointer:number,size:number)=>(cells(pointer,size)||[]).filter(Boolean);
  return lib;
 })();
 return reader;
}

self.onmessage=async(event:MessageEvent<{id:number;bytes:ArrayBuffer;dxf:boolean}>)=>{
 const {id,bytes,dxf}=event.data;
 try{
  const lib=await load();
  const data=dxf?lib.dwg_read_data(new TextDecoder().decode(bytes),Dwg_File_Type.DXF):lib.dwg_read_data(bytes,Dwg_File_Type.DWG);
  if(!data)throw new Error('Tekening niet leesbaar');
  let svg:string|null;
  try{svg=drawingSvg(lib.convert(data))}finally{lib.dwg_free(data)}
  self.postMessage({id,svg});
 }catch(error){
  self.postMessage({id,error:String(error)});
 }
};
