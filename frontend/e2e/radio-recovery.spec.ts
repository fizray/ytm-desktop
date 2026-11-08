import { test, expect } from '@playwright/test';
// @ts-expect-error Shared fixture is plain JavaScript.
import { gaplessFixture } from './gapless-fixture.mjs';
test.use({baseURL:'http://127.0.0.1:5173'});

test('service failure at track end retries and resumes the next song', async ({page}) => {
  const f = await gaplessFixture(page,{autoplay:true,radioFailure:(n:number)=>n<=2});
  try {
    await page.goto('/');
    await page.getByRole('button',{name:'Putar',exact:true}).click();
    await expect(page.getByText(/Layanan musik belum dapat diakses/)).toBeVisible();
    await expect(page.locator('.player-track strong')).toHaveText('Gapless B',{timeout:12000});
    expect(f.radioCalls).toBeGreaterThanOrEqual(3);
  } finally { await f.close(); }
});

test('pause cancels pending radio retry', async ({page}) => {
  const f = await gaplessFixture(page,{autoplay:true,radioFailure:()=>true});
  try {
    await page.goto('/');
    await page.getByRole('button',{name:'Putar',exact:true}).click();
    await expect.poll(()=>f.radioCalls).toBeGreaterThanOrEqual(2);
    await page.getByRole('button',{name:'Pause',exact:true}).click();
    const count=f.radioCalls;
    await page.waitForTimeout(2500);
    expect(f.radioCalls).toBe(count);
    await expect(page.locator('.player-track strong')).toHaveText('Gapless A');
  } finally { await f.close(); }
});

test('Stop cancels radio retry and online cannot resume it', async ({page}) => {
  const f=await gaplessFixture(page,{autoplay:true,radioFailure:()=>true});
  try {
    await page.addInitScript(()=>{
      const original=navigator.mediaSession.setActionHandler.bind(navigator.mediaSession);
      navigator.mediaSession.setActionHandler=(action,handler)=>{
        if(action==='stop') window.addEventListener('fixture-stop',()=>handler?.({action:'stop'}));
        original(action,handler);
      };
    });
    await page.goto('/');
    await page.getByRole('button',{name:'Putar',exact:true}).click();
    await expect.poll(()=>f.radioCalls).toBeGreaterThanOrEqual(2);
    await page.evaluate(()=>window.dispatchEvent(new Event('fixture-stop')));
    const count=f.radioCalls;
    await page.evaluate(()=>window.dispatchEvent(new Event('online')));
    await page.waitForTimeout(2500);
    expect(f.radioCalls).toBe(count);
    expect(await page.locator('audio[data-active="true"]').evaluate((a:HTMLAudioElement)=>a.paused)).toBe(true);
  } finally {await f.close();}
});

test('exhausted radio retry recovers on online without replaying the ended song', async ({page}) => {
  let failing=true;
  const f=await gaplessFixture(page,{autoplay:true,radioFailure:()=>failing});
  try {
    await page.goto('/');
    await page.getByRole('button',{name:'Putar',exact:true}).click();
    await expect.poll(()=>f.radioCalls,{timeout:15000}).toBe(5);
    await page.waitForTimeout(1500);
    expect(f.radioCalls).toBe(5);
    failing=false;
    await page.evaluate(()=>window.dispatchEvent(new Event('online')));
    await expect(page.locator('.player-track strong')).toHaveText('Gapless B');
    expect(f.starts.filter((x:{id:string})=>x.id==='gapless___A')).toHaveLength(1);
  } finally {await f.close();}
});

test('HTTP stream failure keeps the selected song and recovers online', async ({page}) => {
  let failing=true;
  const f=await gaplessFixture(page,{streamFailure:()=>failing});
  try {
    await page.goto('/');
    await page.getByRole('button',{name:'Putar',exact:true}).click();
    await expect(page.getByText(/Lagu yang dipilih belum dapat dimuat/)).toBeVisible({timeout:15000});
    await expect(page.locator('.player-track strong')).toHaveText('Gapless A');
    expect(f.starts).toHaveLength(0);
    failing=false;
    await page.evaluate(()=>window.dispatchEvent(new Event('online')));
    await expect.poll(()=>f.starts.length).toBe(1);
    expect(f.starts[0].id).toBe('gapless___A');
  } finally {await f.close();}
});
