import { test, expect } from '@playwright/test';
// @ts-expect-error Shared native/browser fixture is plain JavaScript.
import { gaplessFixture, captureDecodedOutput, pcmResult } from './gapless-fixture.mjs';

test.use({baseURL:'http://127.0.0.1:5173'});

test('three Opus tracks use one continuous decoder with no inserted silent gap',async({page})=>{
  const f=await gaplessFixture(page,{capture:true});
  const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
  try{
    await page.goto('/');
    await captureDecodedOutput(page);
    await page.getByRole('button',{name:'Putar',exact:true}).click();
    await expect.poll(()=>page.locator('audio[data-active="true"]').evaluate(a=>a.src.startsWith('blob:'))).toBe(true);
    const media=await page.locator('audio[data-active="true"]').elementHandle();
    await expect(page.locator('.player-track strong')).toHaveText('Gapless B',{timeout:10000});
    await expect(page.locator('.player-track strong')).toHaveText('Gapless C',{timeout:10000});
    await expect(page.getByRole('button',{name:'Putar',exact:true})).toBeVisible({timeout:10000});
    expect(await media!.evaluate(a=>a===document.querySelector('audio[data-active="true"]'))).toBe(true);
    const result=await pcmResult(page);
    await test.info().attach('decoded-pcm.json',{body:JSON.stringify(result,null,2),contentType:'application/json'});
    expect(result.audioSeconds).toBeGreaterThan(8.8);
    expect(result.maxSilentMs).toBeLessThan(3);
    expect(f.starts.map((x:{id:string})=>x.id)).toEqual(f.tracks.map((x:{id:string})=>x.id));
    expect(f.starts.every((x:{duration:number})=>x.duration===3)).toBe(true);
    // Opus packet boundaries can extend a 3s fixture by one 20ms packet.
    expect(f.ticks.every((x:{position:number})=>x.position<=3.05)).toBe(true);
    expect(errors).toEqual([]);
  }finally{await f.close();}
});

test('unsupported container retains streaming and switches to the preloaded element',async({page})=>{
  const f=await gaplessFixture(page,{unsupported:true});
  try{
    await page.goto('/');await page.getByRole('button',{name:'Putar',exact:true}).click();
    const first=await page.locator('audio[data-active="true"]').elementHandle();
    await expect(page.locator('.player-track strong')).toHaveText('Gapless B',{timeout:10000});
    expect(await first!.evaluate(a=>a===document.querySelector('audio[data-active="true"]'))).toBe(false);
    expect(await page.locator('audio[data-active="true"]').evaluate(a=>a.src.startsWith('blob:'))).toBe(false);
  }finally{await f.close();}
});

test('manual Next reuses the resolved ticket before its continuous buffer is ready',async({page})=>{
  const f=await gaplessFixture(page,{holdNext:true});
  try{
    await page.goto('/');await page.getByRole('button',{name:'Putar',exact:true}).click();
    await expect.poll(()=>f.resolves.filter((id:string)=>id==='gapless___B').length).toBe(1);
    await page.getByRole('button',{name:'Lagu berikutnya',exact:true}).click();
    await expect(page.locator('.player-track strong')).toHaveText('Gapless B');
    await expect.poll(()=>page.locator('audio[data-active="true"]').evaluate((a:HTMLAudioElement)=>a.currentTime)).toBeGreaterThan(.2);
    expect(f.resolves.filter((id:string)=>id==='gapless___B')).toHaveLength(1);
  }finally{await f.close();}
});

test('replacing upcoming music discards stale appended audio',async({page})=>{
  const f=await gaplessFixture(page);
  try{
    await page.goto('/');await page.getByRole('button',{name:'Putar',exact:true}).click();
    await page.getByRole('button',{name:'Buka antrean',exact:true}).click();
    await expect(page.getByText(/Siap diputar/)).toBeVisible();
    await page.getByRole('button',{name:'Menu Gapless B'}).last().click();
    await page.getByRole('menuitem',{name:'Hapus dari antrean',exact:true}).click();
    await expect(page.locator('.player-track strong')).toHaveText('Gapless C',{timeout:10000});
    expect(f.starts.map((x:{id:string})=>x.id)).not.toContain('gapless___B');
  }finally{await f.close();}
});

test('pause at a join stays paused, seek is relative to the active track, manual next stays responsive',async({page})=>{
  const f=await gaplessFixture(page);
  try{
    await page.goto('/');await page.getByRole('button',{name:'Putar',exact:true}).click();
    await expect(page.locator('.player-track strong')).toHaveText('Gapless B',{timeout:10000});
    await page.getByRole('button',{name:'Pause',exact:true}).click();
    const before=await page.locator('audio[data-active="true"]').evaluate((a:HTMLAudioElement)=>a.currentTime);
    await page.waitForTimeout(600);
    expect(await page.locator('audio[data-active="true"]').evaluate((a:HTMLAudioElement)=>a.currentTime)).toBeCloseTo(before,1);
    await page.locator('[role="slider"]').first().focus();
    await page.keyboard.press('Home');await page.keyboard.press('ArrowRight');
    await expect(page.locator('.player-track strong')).toHaveText('Gapless B');
    const position=await page.locator('audio[data-active="true"]').evaluate((a:HTMLAudioElement)=>a.currentTime);
    expect(position).toBeGreaterThanOrEqual(3);
    await page.getByRole('button',{name:'Lagu berikutnya',exact:true}).click();
    await expect(page.locator('.player-track strong')).toHaveText('Gapless C');
  }finally{await f.close();}
});

test('autoplay fetches its recommendation early enough for the same decoder',async({page})=>{
  const f=await gaplessFixture(page,{autoplay:true});
  try{
    await page.goto('/');await page.getByRole('button',{name:'Putar',exact:true}).click();
    const media=await page.locator('audio[data-active="true"]').elementHandle();
    await expect(page.locator('.player-track strong')).toHaveText('Gapless B',{timeout:10000});
    expect(await media!.evaluate(a=>a===document.querySelector('audio[data-active="true"]')&&a.src.startsWith('blob:'))).toBe(true);
    expect(f.starts.map((x:{id:string})=>x.id)).toEqual(['gapless___A','gapless___B']);
  }finally{await f.close();}
});

test('clock stays visible while content scrolls and updates local HH:mm:ss',async({page})=>{
  const f=await gaplessFixture(page);
  try{
    await page.goto('/');const clock=page.getByLabel('Waktu lokal');
    await expect(clock).toHaveText(/^\d{2}:\d{2}:\d{2}$/);
    const before=await clock.textContent();const top=(await clock.boundingBox())!.y;
    await page.locator('.main-content').evaluate(el=>{el.style.height='100px';el.scrollTop=500;});
    expect((await clock.boundingBox())!.y).toBe(top);
    await expect(clock).not.toHaveText(before!,{timeout:2500});
    await page.setViewportSize({width:900,height:760});
    await expect(clock).toBeVisible();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    await page.screenshot({path:'../artifacts/header-clock-narrow.png'});
  }finally{await f.close();}
});
