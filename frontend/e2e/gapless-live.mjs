// Short native transition check against public streams; not a long-session soak.
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { resolve } from 'node:path';
import { writeFile } from 'node:fs/promises';
const root=resolve('..');
const binary=resolve(root,process.env.YTM_TEST_BINARY||'build/bin/ytmusic-desktop-gapless.exe');
const child=spawn(binary,['--data-dir',resolve(root,'artifacts/gapless-live-profile'),'--debug-port','9297'],{windowsHide:true,stdio:'ignore'});
let browser,page,result={binary};const errors=[],formats=[],failures=[];
try{
  for(let i=0;i<60;i++){try{browser=await chromium.connectOverCDP('http://127.0.0.1:9297');break}catch{await new Promise(r=>setTimeout(r,250))}}
  if(!browser)throw new Error('QA WebView unavailable');
  page=browser.contexts()[0].pages()[0];page.on('pageerror',e=>errors.push(e.message));
  page.on('response',async r=>{
    if(r.url().includes('/api/resolve')&&r.ok()){
      const {mime,sampleRate,channels}=await r.json();formats.push({mime,sampleRate,channels});
    }
  });
  page.on('requestfailed',r=>{if(r.url().includes('/api/audio/'))failures.push(r.failure()?.errorText);});
  await page.addInitScript(()=>{
    window.__gapEvents=[];
    new MutationObserver(()=>document.querySelectorAll('audio').forEach(a=>{
      a.muted=true;if(a.dataset.qaObserved)return;a.dataset.qaObserved='true';
      for(const event of ['playing','waiting','ended','emptied','error'])a.addEventListener(event,()=>window.__gapEvents.push({event,time:a.currentTime,active:a.dataset.active,at:performance.now()}));
    })).observe(document,{subtree:true,childList:true});
  });
  await page.reload();await page.locator('.app-shell').waitFor();
  const status=await page.evaluate(()=>fetch('/api/status',{headers:{'X-YTM-Client':'desktop'}}).then(r=>r.json()));
  if(status.google.connected||status.lastfm.configured)throw new Error('QA profile must have no accounts');
  await page.getByRole('textbox',{name:'Cari musik'}).fill('Daft Punk Get Lucky');
  await page.getByRole('textbox',{name:'Cari musik'}).press('Enter');
  await page.locator('.search-filters label').filter({hasText:/^Lagu$/}).click();
  await page.locator('.track-row').first().getByRole('button',{name:/^Putar /}).click();
  await page.waitForFunction(()=>document.querySelector('audio[data-active="true"]')?.currentTime>.5,undefined,{timeout:45000});
  // Accelerate only the prefill phase to exercise bounded buffering without
  // asking for a minutes-long soak. Restore normal speed before the join.
  await page.locator('audio[data-active="true"]').evaluate(a=>a.playbackRate=16);
  await page.getByText(/Siap diputar/).first().waitFor({timeout:60000});
  await page.locator('audio[data-active="true"]').evaluate(a=>a.playbackRate=1);
  const media=await page.locator('audio[data-active="true"]').elementHandle();
  const first=await page.locator('.player-track strong').textContent();
  const initial=await media.evaluate(a=>({mse:a.src.startsWith('blob:'),fallback:a.dataset.gaplessFallback,duration:a.duration,buffered:Array.from({length:a.buffered.length},(_,i)=>[a.buffered.start(i),a.buffered.end(i)])}));
  result.initial=initial;
  if(!initial.mse)throw new Error('Public stream did not select compatible MSE path');
  const seek=page.locator('.seek-row [role="slider"]');
  const max=Number(await seek.getAttribute('aria-valuemax'));
  // This is the first segment (offset zero). Seek precisely two seconds before
  // its end; slider thumb geometry rounds a near-end click to the endpoint.
  await media.evaluate((a,max)=>a.currentTime=max-2,max);
  await page.waitForFunction(title=>document.querySelector('.player-track strong')?.textContent!==title,first,{timeout:15000});
  const atJoin=await page.evaluate(()=>performance.now());
  const next=await page.locator('.player-track strong').textContent();
  await page.waitForTimeout(1200);
  const sameElement=await media.evaluate(a=>a===document.querySelector('audio[data-active="true"]'));
  const final=await media.evaluate(a=>({mse:a.src.startsWith('blob:'),time:a.currentTime,paused:a.paused,error:a.error?.code}));
  const events=await page.evaluate(()=>window.__gapEvents);
  const joinEvents=events.filter(e=>e.at>=atJoin-700 && e.active==='true');
  result={binary,passed:true,first,next,initial,final,sameElement,joinEvents,errors,limitation:'Two public compatible streams, accelerated by a near-end seek. No acoustic/sample-perfect claim for every track.'};
  if(!sameElement||!final.mse||final.paused||final.error||errors.length||joinEvents.some(e=>['ended','emptied','waiting','error'].includes(e.event)))throw new Error('Public continuous decoder transition failed');
  console.log(JSON.stringify(result));
}catch(e){result={...result,passed:false,error:e.message,errors,formats,failures};throw e;}
finally{
  await writeFile(resolve(root,'artifacts/gapless-live.json'),JSON.stringify(result,null,2));
  if(page)await page.evaluate(()=>fetch('/api/quit',{method:'POST',headers:{'X-YTM-Client':'desktop'}})).catch(()=>{});
  if(browser)await browser.close().catch(()=>{});if(child.exitCode===null)child.kill();
}
