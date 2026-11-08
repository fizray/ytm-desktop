// Anonymous live Home artwork check; never loads the user's account profile.
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { resolve } from 'node:path';
import { writeFile } from 'node:fs/promises';
const root=resolve('..');
const binary=resolve(root,process.env.YTM_TEST_BINARY||'build/bin/ytmusic-desktop-home-art.exe');
const child=spawn(binary,['--data-dir',resolve(root,'artifacts/home-art-profile'),'--debug-port','9277'],{windowsHide:true,stdio:'ignore'});
let browser,page;const errors=[];
try {
 for(let i=0;i<60;i++){try{browser=await chromium.connectOverCDP('http://127.0.0.1:9277');break}catch{await new Promise(r=>setTimeout(r,250))}}
 if(!browser)throw new Error('Native QA did not start');
 page=browser.contexts()[0].pages()[0];page.on('pageerror',e=>errors.push(e.message));
 await page.locator('.app-shell').waitFor({timeout:15000});
 const result=await page.evaluate(async()=>{
  const headers={'X-YTM-Client':'desktop'};
  const status=await fetch('/api/status',{headers}).then(r=>r.json());
  if(status.google.connected || status.lastfm.configured)throw new Error('QA must have no connected accounts');
  const response=await fetch('/api/browse?id=FEmusic_home',{headers});
  if(!response.ok)throw new Error(`Home API ${response.status}`);
  const home=await response.json();
  return {items:home.items.length,itemsWithArt:home.items.filter(i=>i.thumbnail).length,shelfItemsWithArt:home.shelves.flatMap(s=>s.items).filter(i=>i.thumbnail).length};
 });
 if(!result.items || result.itemsWithArt!==result.items)throw new Error(`Missing Home covers: ${JSON.stringify(result)}`);
 await page.locator('.music-card img.cover').first().waitFor({timeout:20000});
 await page.waitForFunction(()=>{
  const row=[...document.querySelectorAll('.music-card img.cover')].slice(0,5);
  return row.length>0 && row.every(img=>img.complete && img.naturalWidth>0);
 },undefined,{timeout:20000});
 result.rendered=await page.locator('.music-card img.cover').evaluateAll(imgs=>imgs.map(i=>({loaded:i.complete&&i.naturalWidth>0,width:i.naturalWidth,visible:getComputedStyle(i).visibility!=='hidden'})));
 result.errors=errors;
 if(errors.length || !result.rendered.some(i=>i.loaded&&i.visible))throw new Error('Artwork rendering failed');
 if(process.env.YTM_TEST_CAROUSEL==='1') {
  result.carousel=await page.locator('.shelf-carousel').evaluateAll(shelves=>shelves.map(s=>({cards:s.querySelectorAll('.music-card').length,rows:new Set([...s.querySelectorAll('.music-card')].map(c=>Math.round(c.getBoundingClientRect().top))).size})));
  if(!result.carousel.length || result.carousel.some(s=>s.rows!==1))throw new Error('Home shelf is not a single carousel row');
  await page.screenshot({path:resolve(root,'artifacts/home-carousel-native.png')});
  const shelf=page.locator('.shelf-carousel').first();
  const row=shelf.locator('.shelf-track');
  if(process.env.YTM_TEST_FREE_SCROLL==='1') {
   await row.evaluate(el=>{el.scrollLeft=137;});
   await page.waitForTimeout(200);
   result.freeScroll=await row.evaluate(el=>({position:el.scrollLeft,snap:getComputedStyle(el).scrollSnapType,behavior:getComputedStyle(el).scrollBehavior}));
   if(result.freeScroll.position!==137 || result.freeScroll.snap!=='none' || result.freeScroll.behavior!=='auto')throw new Error('Carousel still constrains scrolling');
   await row.evaluate(el=>{el.scrollLeft=0;});
  }
  await shelf.getByRole('button',{name:/ke kanan$/}).click();
  await page.waitForFunction(()=>document.querySelector('.shelf-track').scrollLeft>10);
  await row.focus();await page.keyboard.press('Home');
  await page.setViewportSize({width:900,height:760});
  await shelf.getByRole('button',{name:/ke kiri$/}).waitFor();
  await page.screenshot({path:resolve(root,'artifacts/home-carousel-narrow.png')});
 }
 await page.screenshot({path:resolve(root,'artifacts/home-art-native.png')});
 await writeFile(resolve(root,'artifacts/home-art-native.json'),JSON.stringify({binary,...result},null,2));
 if(process.env.YTM_TEST_CAROUSEL==='1') await writeFile(resolve(root,'artifacts/home-carousel-native.json'),JSON.stringify({binary,...result},null,2));
 console.log(JSON.stringify({items:result.items,itemsWithArt:result.itemsWithArt,loaded:result.rendered.filter(i=>i.loaded).length,errors}));
}finally{
 if(page)await page.evaluate(()=>fetch('/api/quit',{method:'POST',headers:{'X-YTM-Client':'desktop'}})).catch(()=>{});
 if(browser)await browser.close().catch(()=>{});
 if(child.exitCode===null)child.kill();
}
