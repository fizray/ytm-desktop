import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
test.use({baseURL:'http://127.0.0.1:5173'});

const songs=Array.from({length:20},(_,i)=>({id:`carousel_${String(i).padStart(2,'0')}`,title:`Lagu ${i+1}`,artist:'Artist fixture',kind:'song',duration:60}));
async function fixture(page:import('@playwright/test').Page){
  const audio=`data:audio/mpeg;base64,${readFileSync(new URL('./fixtures/silence.mp3',import.meta.url)).toString('base64')}`;
  const shelves=[{title:'Listen again',items:songs},{title:'Rekomendasi untukmu',items:songs.slice(0,2)}];
  let state={version:1,queue:[],index:-1,position:0,volume:0,autoplay:false,queueOpen:true,quality:'highest'};
  await page.route('**/api/**',async route=>{
    const path=new URL(route.request().url()).pathname;
    let data:unknown={ok:true};
    if(path==='/api/status')data={google:{connected:true,name:'QA'},lastfm:{configured:false,connected:false,paused:false,pending:0},history:{status:'fixture',message:'Fixture'},version:'test'};
    if(path==='/api/state'){if(route.request().method()==='PUT')state=route.request().postDataJSON();data=state;}
    if(path==='/api/browse')data={title:'Home',items:songs,shelves,personal:true};
    if(path==='/api/listen-again/pins')data={known:false,items:[]};
    if(path==='/api/resolve')data={url:audio,duration:60,mime:'audio/mpeg'};
    if(path==='/api/playback/start')data={id:'fixture-play'};
    if(path==='/api/like')data={known:true,liked:false};
    await route.fulfill({json:data});
  });
}

for(const width of [1440,900]){
  test(`Home carousel navigation, last item and playback context at ${width}px`,async({page})=>{
    const pageErrors:string[]=[];
    page.on('pageerror',error=>pageErrors.push(error.stack||error.message));
    await page.setViewportSize({width,height:940});
    await fixture(page);await page.goto('/');
    expect(pageErrors).toEqual([]);
    const shelf=page.getByRole('region',{name:'Listen again',exact:true});
    const row=shelf.locator('.shelf-track');
    await expect(shelf.locator('.music-card')).toHaveCount(20);
    const left=shelf.getByRole('button',{name:'Geser Listen again ke kiri'});
    const right=shelf.getByRole('button',{name:'Geser Listen again ke kanan'});
    await expect(left).toBeDisabled();await expect(right).toBeEnabled();
    const tops=await shelf.locator('.music-card').evaluateAll(cards=>cards.map(c=>c.getBoundingClientRect().top));
    expect(new Set(tops.map(Math.round)).size).toBe(1);
    await right.click();
    await expect.poll(()=>row.evaluate(el=>el.scrollLeft)).toBeGreaterThan(50);
    await expect(left).toBeEnabled();
    // A separate short shelf stays at its own start and has no enabled arrows.
    const short=page.getByRole('region',{name:'Rekomendasi untukmu',exact:true});
    await expect(short.locator('.shelf-arrow:enabled')).toHaveCount(0);
    await row.focus();await page.keyboard.press('End');await expect(right).toBeDisabled();
    await row.focus();await page.keyboard.press('Home');await expect(left).toBeDisabled();
    await row.focus();await page.keyboard.press('ArrowRight');
    await expect.poll(()=>row.evaluate(el=>el.scrollLeft)).toBeGreaterThan(50);
    await row.focus();await page.keyboard.press('End');await expect(right).toBeDisabled();
    const last=shelf.locator('.music-card').last();
    await last.getByRole('button',{name:'Menu Lagu 20',exact:true}).click();
    await page.getByRole('menuitem',{name:'Tambahkan ke antrean',exact:true}).click();
    await page.getByRole('button',{name:'Buka pemutar penuh',exact:true}).click();
    await expect(page.locator('.queue-item')).toHaveCount(1);
    await page.getByRole('button',{name:'Tutup pemutar penuh',exact:true}).click();
    await last.getByRole('button',{name:'Putar Lagu 20',exact:true}).click();
    await expect(page.locator('.player-track strong')).toHaveText('Lagu 20');
    await expect(page.locator('.full-player-stage')).toBeVisible();
    // Clicking a Listen again song plays ONLY that song + starts Mix/Radio rather than queueing all 20 shelf items.
    await expect(page.locator('.queue-item')).toHaveCount(1);
    await expect.poll(()=>page.locator('audio[data-active="true"]').evaluate((a:HTMLAudioElement)=>a.currentTime)).toBeGreaterThan(.1);
    await page.getByRole('button',{name:'Tutup pemutar penuh',exact:true}).click();
    await expect(shelf).toBeVisible();
    await expect(page.locator('.queue-panel')).toHaveCount(0);
    await row.focus();await page.keyboard.press('Home');await expect(left).toBeDisabled();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  });
}

test('carousel allows arbitrary scroll positions and arrows move without animation',async({page})=>{
  await fixture(page);await page.goto('/');
  const row=page.getByRole('region',{name:'Listen again',exact:true}).locator('.shelf-track');
  await row.evaluate(el=>{el.scrollLeft=137;});
  await page.waitForTimeout(250);
  expect(await row.evaluate(el=>el.scrollLeft)).toBe(137);
  expect(await row.evaluate(el=>getComputedStyle(el).scrollSnapType)).toBe('none');
  await page.getByRole('button',{name:'Geser Listen again ke kanan'}).click();
  const after=await row.evaluate(el=>el.scrollLeft);
  expect(after).toBeGreaterThan(337);
  await page.waitForTimeout(150);
  expect(await row.evaluate(el=>el.scrollLeft)).toBe(after);
  await row.focus();await page.keyboard.press('Home');
  await row.focus();await page.keyboard.press('ArrowRight');
  await expect.poll(()=>row.evaluate(el=>el.scrollLeft)).toBeGreaterThan(50);
  await page.getByRole('button',{name:'Geser Listen again ke kiri'}).click();
  await expect.poll(()=>row.evaluate(el=>el.scrollLeft)).toBeLessThan(2);
});
