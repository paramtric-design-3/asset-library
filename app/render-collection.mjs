import {chromium} from 'playwright';
import fs from 'node:fs/promises';
import {spawn} from 'node:child_process';
const server=spawn('npm',['run','dev','--','--host','127.0.0.1','--port','4173','--strictPort'],{stdio:'inherit',shell:process.platform==='win32'});
let browser;
try{
 for(let i=0;i<60;i++){try{if((await fetch('http://127.0.0.1:4173')).ok)break}catch{}await new Promise(r=>setTimeout(r,500))}
 browser=await chromium.launch({args:['--enable-webgl','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 const page=await browser.newPage({viewport:{width:1440,height:1000}});const errors=[];page.on('pageerror',e=>errors.push(e.message));await page.goto('http://127.0.0.1:4173');
 const manifest=JSON.parse(await fs.readFile('../assets/index.json','utf8'));
 for(const item of manifest){
 const source=await fs.readFile('../'+item.obj,'utf8');
 const bytes=await page.evaluate(async source=>{const {renderPreview}=await import('/src/renderPreview.ts');return Array.from(new Uint8Array(await (await renderPreview(source)).arrayBuffer()))},source);
 await fs.writeFile('../assets/'+item.id+'/preview.png',Buffer.from(bytes));item.preview='assets/'+item.id+'/preview.png';
 }
 await fs.writeFile('../assets/index.json',JSON.stringify(manifest,null,2));
 await page.reload();await page.locator('.object').first().waitFor();if(await page.locator('.object').count()!==12)throw Error('First catalogue page must contain 12 objects');
 await page.getByRole('button',{name:'Next',exact:true}).click();if(await page.locator('.object').count()!==1)throw Error('Pagination regression');await page.getByRole('button',{name:'Previous',exact:true}).click();await page.getByRole('searchbox').fill('eettafel');if(await page.locator('.object').count()!==1)throw Error('Dutch search regression');await page.getByRole('searchbox').fill('');await page.screenshot({path:'../catalogue-desktop.png',fullPage:true});await page.setViewportSize({width:390,height:844});await page.screenshot({path:'../catalogue-mobile.png',fullPage:true});if(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth))throw Error('Mobile horizontal overflow');await page.setViewportSize({width:1440,height:1000});await page.locator('.object').first().click();await page.locator('dialog[open]').waitFor();await page.locator('dialog canvas').waitFor();await page.screenshot({path:'../catalogue-detail.png'});if(errors.length)throw Error(errors.join('\n'));
}finally{await browser?.close();server.kill()}
