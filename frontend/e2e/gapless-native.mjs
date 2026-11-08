import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { resolve } from 'node:path';
import { writeFile } from 'node:fs/promises';
import { gaplessFixture, captureDecodedOutput, pcmResult } from './gapless-fixture.mjs';

const root=resolve('..');
const binary=resolve(root,process.env.YTM_TEST_BINARY||'build/bin/ytmusic-desktop-gapless.exe');
const child=spawn(binary,['--data-dir',resolve(root,'artifacts/gapless-profile'),'--debug-port','9287'],{windowsHide:true,stdio:'ignore'});
let browser,page,fixture;const errors=[],events=[];
try{
  for(let i=0;i<60;i++){try{browser=await chromium.connectOverCDP('http://127.0.0.1:9287');break}catch{await new Promise(r=>setTimeout(r,250))}}
  if(!browser)throw new Error('QA WebView unavailable');
  page=browser.contexts()[0].pages()[0];
  fixture=await gaplessFixture(page,{capture:true});
  page.on('pageerror',e=>errors.push(e.message));
  await page.reload();await page.locator('.app-shell').waitFor();
  await captureDecodedOutput(page);
  await page.locator('audio[data-active="true"]').evaluate(media=>{
    window.__events=[];
    for(const event of ['ended','playing','waiting','emptied','error'])media.addEventListener(event,()=>window.__events.push({event,time:media.currentTime}));
  });
  await page.getByRole('button',{name:'Putar',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('.player-track strong')?.textContent==='Gapless B',undefined,{timeout:10000});
  await page.waitForFunction(()=>document.querySelector('.player-track strong')?.textContent==='Gapless C',undefined,{timeout:10000});
  await page.getByRole('button',{name:'Putar',exact:true}).waitFor({timeout:10000});
  const pcm=await pcmResult(page);
  events.push(...await page.evaluate(()=>window.__events));
  const result={binary,pcm,events,starts:fixture.starts,ticks:fixture.ticks,errors,limitation:'Synthetic 48kHz Opus tone decoder-output capture, silent sink. Not a WASAPI/speaker recording or proof for all codecs/providers.'};
  await writeFile(resolve(root,'artifacts/gapless-native.json'),JSON.stringify(result,null,2));
  if(errors.length || pcm.audioSeconds<8.8 || pcm.maxSilentMs>=3 || fixture.starts.length!==3 || events.filter(e=>e.event==='ended').length!==1)throw new Error('Native continuous decode failed');
  await page.screenshot({path:resolve(root,'artifacts/gapless-clock-native.png')});
  await page.setViewportSize({width:900,height:760});
  await page.screenshot({path:resolve(root,'artifacts/gapless-clock-native-narrow.png')});
  console.log(JSON.stringify({passed:true,pcm,events}));
}finally{
  if(page)await page.evaluate(()=>fetch('/api/quit',{method:'POST',headers:{'X-YTM-Client':'desktop'}})).catch(()=>{});
  if(browser)await browser.close().catch(()=>{});
  if(child.exitCode===null)child.kill();
  if(fixture)await fixture.close();
}
