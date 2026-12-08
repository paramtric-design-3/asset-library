/// <reference lib="webworker" />
import {trace,type Pixels,type TraceOptions} from './lineTrace';

/** Runs the trace off the main thread, so the sliders stay responsive on large photos. */
self.onmessage=(event:MessageEvent<{id:number;pixels:Pixels;options:TraceOptions}>)=>{
 const {id,pixels,options}=event.data,start=performance.now();
 try{self.postMessage({id,result:trace(pixels,options),ms:performance.now()-start})}
 catch(error){self.postMessage({id,error:String(error)})}
};
