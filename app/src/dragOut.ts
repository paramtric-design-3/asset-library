import type {DragEvent} from 'react';
import {isTauri,invoke} from '@tauri-apps/api/core';

/**
 * Drags a library file out of the app as a real file, so Explorer, Rhino and other programs take it as if it came
 * from Explorer, with the same picture under the cursor. A 3D object dropped on a Rhino view is placed as a block at the cursor by the Asset Library plug-in.
 * In the browser version the webview's own drag stays.
 */
export function dragFile(event:DragEvent<HTMLElement>,folder:string|undefined,relative:string|undefined,name:string){
 if(!isTauri()||!folder||!relative)return;
 event.preventDefault();
 void invoke('drag_file',{folder,relative,name}).catch(error=>console.warn('Slepen niet gestart',error));
}
