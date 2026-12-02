import {chromium} from 'playwright';
import fs from 'node:fs/promises';
import {spawn} from 'node:child_process';
const server=spawn('npm',['run','dev','--','--host','127.0.0.1','--port','4173','--strictPort'],{stdio:'inherit',shell:process.platform==='win32'});
let browser;
try{
 for(let i=0;i<60;i++){try{if((await fetch('http://127.0.0.1:4173')).ok)break}catch{}await new Promise(r=>setTimeout(r,500))}
 browser=await chromium.launch({args:['--enable-webgl','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 const page=await browser.newPage();await page.goto('http://127.0.0.1:4173');
 const manifest=JSON.parse(await fs.readFile('../assets/index.json','utf8'));
 for(const item of manifest){
 const source=await fs.readFile('../'+item.obj,'utf8');
 const bytes=await page.evaluate(async source=>{const {renderPreview}=await import('/src/renderPreview.ts');return Array.from(new Uint8Array(await (await renderPreview(source)).arrayBuffer()))},source);
 await fs.writeFile('../assets/'+item.id+'/preview.png',Buffer.from(bytes));item.preview='assets/'+item.id+'/preview.png';
 }
 await fs.writeFile('../assets/index.json',JSON.stringify(manifest,null,2));
 await page.reload();await page.locator('.object').first().waitFor();if(await page.locator('.object').count()!==13)throw Error('Catalogue count mismatch (10 bundled + 3 parametric)');
 await page.locator('.object').first().click();await page.locator('dialog[open]').waitFor();await page.locator('dialog canvas').waitFor();
}finally{await browser?.close();server.kill()}
