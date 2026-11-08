import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { resolve } from 'node:path';
import { mkdir,writeFile } from 'node:fs/promises';

const root=resolve('..');await mkdir(resolve(root,'artifacts'),{recursive:true});
const binary=resolve(root,process.env.YTM_TEST_BINARY||'build/bin/ytmusic-desktop-recovery.exe');
const child=spawn(binary,['--data-dir',resolve(root,'artifacts/soak-profile'),'--debug-port','9247'],{windowsHide:true,stdio:['ignore','pipe','pipe']});
let output='';child.stdout.on('data',d=>output+=d);child.stderr.on('data',d=>output+=d);
let browser,page;const network=[];const samples=[];let seek;
try{
 for(let i=0;i<60;i++){try{browser=await chromium.connectOverCDP('http://127.0.0.1:9247');break}catch{await new Promise(r=>setTimeout(r,250))}}
 if(!browser)throw new Error('Native WebView did not start');page=browser.contexts()[0].pages()[0];
 await page.addInitScript(()=>{window.__mediaTrace=[];const observe=()=>{document.querySelectorAll('audio').forEach((a,index)=>{if(a.dataset.observed)return;a.dataset.observed='true';for(const event of ['loadstart','loadedmetadata','playing','waiting','stalled','suspend','pause','error','seeking','seeked','emptied','abort','ended'])a.addEventListener(event,()=>{window.__mediaTrace.push({at:performance.now(),slot:index,active:a.dataset.active,event,time:a.currentTime,ready:a.readyState,network:a.networkState,error:a.error?.code,buffered:Array.from({length:a.buffered.length},(_,i)=>[a.buffered.start(i),a.buffered.end(i)])})});a.muted=true})};new MutationObserver(observe).observe(document,{subtree:true,childList:true});document.addEventListener('DOMContentLoaded',observe)});
 await page.reload();
 page.on('requestfailed',r=>{if(/\/api\/(audio|resolve)/.test(r.url()))network.push({event:'failed',path:r.url().includes('/audio/')?'audio':'resolve',error:r.failure()?.errorText})});
 page.on('response',async r=>{if(/\/api\/(audio|resolve)/.test(r.url()))network.push({event:'response',path:r.url().includes('/audio/')?'audio':'resolve',status:r.status(),...(r.url().includes('/resolve')&&r.status()>=400?{error:(await r.json().catch(()=>({}))).error}:{}),length:r.headers()['content-length'],range:r.headers()['content-range']})});
 await page.getByRole('textbox',{name:'Cari musik'}).fill(process.env.YTM_SOAK_QUERY||'Radiohead Let Down');await page.getByRole('textbox',{name:'Cari musik'}).press('Enter');await page.locator('.search-filters label').filter({hasText:/^Lagu$/}).click();await page.locator('.track-row').first().waitFor({timeout:20000});await page.locator('.track-row').first().getByRole('button',{name:/^Putar /}).click();
 await page.waitForFunction(()=>document.querySelector('audio[data-active="true"]')?.currentTime>.2,undefined,{timeout:45000});
 for(let i=0;i<Number(process.env.YTM_SOAK_SECONDS||45);i++){
  await new Promise(r=>setTimeout(r,1000));const sample=await page.evaluate(()=>{const a=document.querySelector('audio[data-active="true"]');return {at:performance.now(),time:a.currentTime,ready:a.readyState,network:a.networkState,paused:a.paused,error:a.error?.code,buffered:Array.from({length:a.buffered.length},(_,i)=>[a.buffered.start(i),a.buffered.end(i)]),title:document.querySelector('.player-track strong')?.textContent}});samples.push(sample);if((i+1)%10===0)console.log(JSON.stringify({second:i+1,...sample}));
 }
 if(samples.at(-1)?.time<30 || samples.at(-1).time-samples[0].time<samples.length-6)throw new Error('Playback did not advance continuously during soak');
 if(samples.some(s=>s.title!==samples[0].title))throw new Error('Selected track changed during soak');
 const before=await page.evaluate(()=>{const a=document.querySelector('audio[data-active="true"]');const target=Math.floor(a.duration*.8);a.currentTime=target;return {target,title:document.querySelector('.player-track strong')?.textContent}});
 await page.waitForFunction(target=>{const a=document.querySelector('audio[data-active="true"]');return a&&!a.paused&&!a.seeking&&!a.error&&a.currentTime>target+8},before.target,{timeout:25000});
 seek=await page.evaluate(before=>{const a=document.querySelector('audio[data-active="true"]');return {...before,after:a.currentTime,titleAfter:document.querySelector('.player-track strong')?.textContent,error:a.error?.code}},before);
 if(seek.title!==seek.titleAfter)throw new Error('Track changed during seek');
 const events=await page.evaluate(()=>window.__mediaTrace);const result={binary,samples,seek,events,network};await writeFile(resolve(root,'artifacts/playback-soak.json'),JSON.stringify(result,null,2));
 console.log(JSON.stringify({finalTime:samples.at(-1)?.time,events:events.length,resolves:network.filter(x=>x.path==='resolve').length,errors:events.filter(x=>x.event==='error')}));
 if(events.some(x=>x.event==='error'))throw new Error('Media error during soak');
 console.log(JSON.stringify({seek}));
}finally{
 if(page){const events=await page.evaluate(()=>window.__mediaTrace).catch(()=>[]);await writeFile(resolve(root,'artifacts/playback-soak.json'),JSON.stringify({binary,samples,seek,events,network},null,2));await page.evaluate(()=>fetch('/api/quit',{method:'POST',headers:{'X-YTM-Client':'desktop','Content-Type':'application/json'},body:'{}'})).catch(()=>{})}
 if(browser)await browser.close().catch(()=>{});if(child.exitCode===null)child.kill();await writeFile(resolve(root,'artifacts/playback-soak-output.log'),output);
}

