/** A short message at the bottom of the window that goes away by itself, such as "Afbeelding gekopieerd".
 *  It uses the popover top layer, so it also shows above an open detail window. */
let box:HTMLDivElement|null=null,timer=0;
export function showToast(text:string){
 if(!box){box=document.createElement('div');box.className='toast';box.setAttribute('popover','manual');box.setAttribute('role','status');document.body.append(box)}
 box.textContent=text;
 try{box.hidePopover();box.showPopover()}catch{/* older WebView: shown in the page instead */box.classList.add('toast-inline')}
 window.clearTimeout(timer);
 timer=window.setTimeout(()=>{try{box?.hidePopover()}catch{box?.classList.remove('toast-inline')}},1800);
}
