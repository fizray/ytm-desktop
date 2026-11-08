// Measures application event handoff, not sample-accurate audible gaplessness.
import { chromium } from 'playwright';
import { spawn, execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { readFile, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { resolve } from 'node:path';

const root = resolve('..');
const binary = resolve(root, process.env.YTM_TEST_BINARY || 'build/bin/ytmusic-desktop-metadata.exe');
const bytes = await readFile(new URL('./fixtures/silence.mp3', import.meta.url));
const media = createServer((req,res) => {
  const match = req.headers.range?.match(/bytes=(\d+)-(\d*)/);
  const start = match ? Number(match[1]) : 0;
  const end = match?.[2] ? Math.min(Number(match[2]),bytes.length-1) : bytes.length-1;
  res.writeHead(match?206:200, {'Content-Type':'audio/mpeg','Content-Length':end-start+1,'Accept-Ranges':'bytes',...(match?{'Content-Range':`bytes ${start}-${end}/${bytes.length}`}:{})});
  res.end(bytes.subarray(start,end+1));
});
await new Promise(r=>media.listen(0,'127.0.0.1',r));
const mediaURL = `http://127.0.0.1:${media.address().port}`;
const tracks = ['A','B'].map(letter=>({id:`fixture___${letter}`,title:`YTM QA ${process.pid} ${letter}`,artist:'Local silence fixture',kind:'song',duration:60}));
const windowsActions=[];
async function control(title,action) {
  const result=await promisify(execFile)('uv',['run','--no-project','--python','3.13','--with','winrt-Windows.Media.Control','--with','winrt-Windows.Foundation','--with','winrt-Windows.Foundation.Collections','python',resolve(root,'scripts/qa-media-control.py'),title,action],{windowsHide:true,timeout:20000});
  windowsActions.push(JSON.parse(result.stdout.trim()));
}
const initial = {version:1,queue:tracks,index:0,position:0,volume:process.env.YTM_TEST_WINDOWS_MEDIA==='1'?.7:0,autoplay:false,queueOpen:true,quality:'highest'};
const child = spawn(binary,['--data-dir',resolve(root,'artifacts/transition-profile'),'--debug-port','9257'],{windowsHide:true,stdio:'ignore'});
let browser,page;
try {
  for(let i=0;i<60;i++) {try {browser=await chromium.connectOverCDP('http://127.0.0.1:9257');break;} catch {await new Promise(r=>setTimeout(r,250));}}
  if(!browser) throw new Error('Native WebView2 unavailable');
  const context=browser.contexts()[0];
  await context.route('**/api/**',async route=>{
    const path=new URL(route.request().url()).pathname;
    if(path==='/api/quit') {await route.continue();return;}
    if(path==='/api/native-media'){await route.continue();return;}
    let data={ok:true};
    if(path==='/api/state') data=initial;
    if(path==='/api/status') data={google:{connected:false,name:''},lastfm:{connected:false,configured:false,paused:false,pending:0},history:{status:'unverified',message:'Local fixture'},version:'test'};
    if(path==='/api/browse') data={title:'Local fixture',items:tracks,shelves:[],personal:false};
    if(path==='/api/resolve') {
      if(process.env.YTM_TEST_COLD_NEXT==='1' && route.request().postDataJSON().id===tracks[1].id) await new Promise(r=>setTimeout(r,5000));
      data={url:`${mediaURL}/${route.request().postDataJSON().id}.mp3`,duration:60,mime:'audio/mpeg'};
    }
    if(path==='/api/playback/start') data={id:'fixture-play'};
    await route.fulfill({json:data});
  });
  page=context.pages()[0];
  await page.addInitScript((enableSMTC)=>{
    window.__transition=[];
    window.addEventListener('ytm-media-command',e=>window.__transition.push({event:`native:${e.detail}`,at:performance.now()}));
    const setAction=navigator.mediaSession.setActionHandler.bind(navigator.mediaSession);
    navigator.mediaSession.setActionHandler=(action,callback)=>setAction(action,callback?details=>{
      window.__transition.push({event:`command:${action}`,at:performance.now()});
      callback(details);
    }:null);
    new MutationObserver(()=>document.querySelectorAll('audio').forEach((a,slot)=>{
      if(a.dataset.measured) return; a.dataset.measured='true'; a.muted=!enableSMTC;
      for(const event of ['playing','ended','waiting','error']) a.addEventListener(event,()=>window.__transition.push({event,slot,at:performance.now(),position:a.currentTime}));
    })).observe(document,{subtree:true,childList:true});
  },process.env.YTM_TEST_WINDOWS_MEDIA==='1');
  await page.reload();
  await page.getByRole('button',{name:'Putar',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('audio[data-active="true"]')?.currentTime>.2);
  if(process.env.YTM_TEST_WINDOWS_MEDIA==='1') {
    await control(tracks[0].title,'pause');
    await page.waitForFunction(()=>document.querySelector('audio[data-active="true"]')?.paused);
    await control(tracks[0].title,'play');
    await page.waitForFunction(()=>!document.querySelector('audio[data-active="true"]')?.paused);
    await control(tracks[0].title,process.env.YTM_TEST_HARDWARE==='1'?'key-next':'next');
    await page.waitForFunction(title=>document.querySelector('.player-track strong')?.textContent===title,tracks[1].title);
    await page.waitForFunction(()=>{
      const a=document.querySelector('audio[data-active="true"]');
      return a && !a.paused && a.currentTime>.5;
    },undefined,{timeout:7000});
    await control(tracks[1].title,'previous');
    await page.waitForFunction(title=>document.querySelector('.player-track strong')?.textContent===title,tracks[0].title);
  }
  await page.waitForFunction(()=>document.querySelector('audio[data-active="false"]')?.readyState>=3);
  const warmed=await page.locator('audio[data-active="false"]').elementHandle();
  await page.locator('audio[data-active="true"]').evaluate(a=>a.currentTime=a.duration-1);
  await page.waitForFunction(title=>document.querySelector('.player-track strong')?.textContent===title && document.querySelector('audio[data-active="true"]')?.currentTime>.2,tracks[1].title);
  await page.waitForFunction(()=>{
    const ended=window.__transition.find(e=>e.event==='ended');
    return ended && window.__transition.some(e=>e.event==='playing' && e.at>=ended.at && e.slot!==ended.slot);
  });
  const events=await page.evaluate(()=>window.__transition);
  const ended=events.find(e=>e.event==='ended');
  const next=events.find(e=>e.event==='playing' && ended && e.at>=ended.at && e.slot!==ended.slot);
  if(!ended || !next) throw new Error(`Transition events missing: ${JSON.stringify(events)}`);
  const reused=await warmed.evaluate(a=>a===document.querySelector('audio[data-active="true"]'));
  if(!reused || events.some(e=>e.event==='error')) throw new Error('Preloaded handoff failed');
  const result={binary,windowsActions,fixture:'local MP3 silence; seek to one second before end',muted:process.env.YTM_TEST_WINDOWS_MEDIA!=='1',handoffMs:next.at-ended.at,reusedPreloadedElement:reused,events,limitation:'Event timings only. Does not measure audible gap or YouTube network transitions. SMTC API actions do not test physical hardware keys.'};
  await writeFile(resolve(root,'artifacts/native-transition.json'),JSON.stringify(result,null,2));
  console.log(JSON.stringify(result));
} catch(error) {
  if(page) {
    const state=await page.evaluate(()=>({events:window.__transition,audio:[...document.querySelectorAll('audio')].map(a=>({active:a.dataset.active,paused:a.paused,time:a.currentTime,ready:a.readyState,error:a.error?.code})),messages:[...document.querySelectorAll('[role="alert"],.mantine-Notification-description')].map(e=>e.textContent),title:document.querySelector('.player-track strong')?.textContent,playbackState:navigator.mediaSession?.playbackState}));
    await writeFile(resolve(root,'artifacts/media-controls-failure.json'),JSON.stringify({windowsActions,state,error:error.message},null,2));
  }
  throw error;
} finally {
  if(page) await page.evaluate(()=>fetch('/api/quit',{method:'POST',headers:{'X-YTM-Client':'desktop'}})).catch(()=>{});
  if(browser) await browser.close().catch(()=>{});
  if(child.exitCode===null) child.kill();
  media.closeAllConnections(); await new Promise(r=>media.close(r));
}



