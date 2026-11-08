// Isolated real-service playback controlled through Windows multimedia keys.
import { chromium } from 'playwright';
import { spawn,execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { resolve } from 'node:path';
import { writeFile } from 'node:fs/promises';
const root=resolve('..');
const binary=resolve(root,process.env.YTM_TEST_BINARY||'build/bin/ytmusic-desktop-recovery.exe');
const child=spawn(binary,['--data-dir',resolve(root,'artifacts/media-live-profile'),'--debug-port','9267'],{windowsHide:true,stdio:'ignore'});
let browser,page;const results=[],network=[];
async function snapshot(){return page.evaluate(async()=>({nativeMedia:(await fetch("/api/status",{headers:{"X-YTM-Client":"desktop"}}).then(r=>r.json())).nativeMedia,title:document.querySelector('.player-track strong')?.textContent,metadata:navigator.mediaSession.metadata?.title,state:navigator.mediaSession.playbackState,audio:[...document.querySelectorAll('audio')].map(a=>({active:a.dataset.active,paused:a.paused,time:a.currentTime,ready:a.readyState,error:a.error?.code})),messages:[...document.querySelectorAll('[role="alert"],.mantine-Notification-description')].map(e=>e.textContent),events:window.__mediaCommands}));}
async function control(action){
 const title=await page.evaluate(()=>navigator.mediaSession.metadata.title);
 const invoke=command=>promisify(execFile)('uv',['run','--no-project','--python','3.13','--with','winrt-Windows.Media.Control','--with','winrt-Windows.Foundation','--with','winrt-Windows.Foundation.Collections','python',resolve(root,'scripts/qa-media-control.py'),title,command],{windowsHide:true,timeout:20000});
 let out;
 try{out=await invoke(action)}catch(error){
  // Windows may select another app after Stop. Keep the global-key guard;
  // optionally exercise the uniquely identified QA session via its direct API.
  if(process.env.YTM_TEST_SMTC_FALLBACK!=='1'||!String(error.stderr).includes('Current media session is not the requested QA session')||action==='key-stop')throw error;
  const direct=action==='key-toggle'?(await page.locator('audio[data-active="true"]').evaluate(a=>a.paused)?'play':'pause'):action==='key-next'?'next':'previous';
  results.push({hardwareRouteBlocked:true,action,fallback:direct,reason:'Windows current session differs; no global key sent'});
  out=await invoke(direct);
 }
 results.push({command:JSON.parse(out.stdout),at:await snapshot()});
}
async function advancing(){
 await page.waitForFunction(()=>{const a=document.querySelector('audio[data-active="true"]');return a&&!a.paused&&a.currentTime>.5&&!a.error},undefined,{timeout:45000});
 const before=await page.locator('audio[data-active="true"]').evaluate(a=>a.currentTime);
 await page.waitForFunction(t=>{const a=document.querySelector('audio[data-active="true"]');return a&&!a.paused&&a.currentTime>t+.8},before,{timeout:5000});
}
try {
 for(let i=0;i<60;i++){try{browser=await chromium.connectOverCDP('http://127.0.0.1:9267');break}catch{await new Promise(r=>setTimeout(r,250))}}
 if(!browser)throw new Error('QA WebView did not start');
 page=browser.contexts()[0].pages()[0];
 await page.route('**/api/native-media',async route=>{
  const state=route.request().postDataJSON();
  network.push({nativeState:state}); if(state.hasTrack){state.title=`YTM QA ${process.pid} ${state.title}`;state.artist='Local silence fixture';}
  await route.continue({postData:JSON.stringify(state)});
 });
 await page.addInitScript(tag=>{
  const Metadata=window.MediaMetadata;
  window.MediaMetadata=class extends Metadata{constructor(init){super({...init,title:`${tag} ${init.title}`,artist:'Local silence fixture'});}};
  window.__mediaCommands=[];
  window.addEventListener('ytm-media-command',e=>window.__mediaCommands.push({action:e.detail,route:'native',at:performance.now()}));
  const original=navigator.mediaSession.setActionHandler.bind(navigator.mediaSession);
  navigator.mediaSession.setActionHandler=(action,callback)=>original(action,callback?d=>{window.__mediaCommands.push({action,at:performance.now()});callback(d)}:null);
  new MutationObserver(()=>document.querySelectorAll('audio').forEach(a=>{if(a.dataset.qaObserved)return;a.dataset.qaObserved='true';a.volume=.001;a.addEventListener('volumechange',()=>{if(a.volume>.001)a.volume=.001});for(const event of ['playing','pause','waiting','error','emptied'])a.addEventListener(event,()=>window.__mediaCommands.push({event,at:performance.now(),active:a.dataset.active,time:a.currentTime,paused:a.paused}));})).observe(document,{subtree:true,childList:true});
 },`YTM QA ${process.pid}`);
 page.on('response',async r=>{if(r.url().includes('/api/resolve'))network.push({status:r.status(),...(r.status()>=400?{error:(await r.json().catch(()=>({}))).error}:{})});});
 await page.reload();
 await page.waitForFunction(async()=>{
  const s=await fetch('/api/status',{headers:{'X-YTM-Client':'desktop'}}).then(r=>r.json());
  if(s.nativeMedia?.error)throw new Error(s.nativeMedia.error);
  return s.nativeMedia?.ready;
 },undefined,{timeout:10000});
 await page.getByRole('textbox',{name:'Cari musik'}).fill(process.env.YTM_MEDIA_QUERY||'Daft Punk Get Lucky');
 await page.getByRole('textbox',{name:'Cari musik'}).press('Enter');
 await page.locator('.search-filters label').filter({hasText:/^Lagu$/}).click();
 await page.locator('.track-row').first().getByRole('button',{name:/^Putar /}).click();
 // Real streams remain silent while retaining the SMTC session (muting disables it).
 await page.locator('audio[data-active="true"]').evaluate(a=>a.volume=.001);
 await advancing();results.push({initial:await snapshot()});
 const first=await page.locator('.player-track strong').textContent();
 await control('key-next');
 await page.waitForFunction(first=>document.querySelector('.player-track strong')?.textContent!==first,first,{timeout:10000});
 await advancing();results.push({afterNext:await snapshot()});
 if(process.env.YTM_TEST_STOP==='1') {
   await control('key-stop');
   await page.waitForFunction(()=>document.querySelector('audio[data-active="true"]')?.paused,undefined,{timeout:5000});
   await control('key-toggle');
   await advancing();results.push({afterStopResume:await snapshot()});
 }
 await control('key-toggle');
 await page.waitForFunction(()=>document.querySelector('audio[data-active="true"]')?.paused,undefined,{timeout:5000});
 await control('key-toggle');await advancing();results.push({afterResume:await snapshot()});
 await page.locator('audio[data-active="true"]').evaluate(a=>a.currentTime=0);
 await control('key-previous');
 await page.waitForFunction(first=>document.querySelector('.player-track strong')?.textContent===first,first,{timeout:10000});
 await advancing();results.push({afterPrevious:await snapshot()});
 console.log(JSON.stringify({passed:true,stages:results.length}));
} catch(error){
 results.push({error:error.message,state:page?await snapshot().catch(()=>null):null});
 throw error;
} finally {
 await writeFile(resolve(root,'artifacts/media-live.json'),JSON.stringify({binary,network,results},null,2));
 if(page)await page.evaluate(()=>fetch('/api/quit',{method:'POST',headers:{'X-YTM-Client':'desktop'}})).catch(()=>{});
 if(browser)await browser.close().catch(()=>{});
 if(child.exitCode===null)child.kill();
}

