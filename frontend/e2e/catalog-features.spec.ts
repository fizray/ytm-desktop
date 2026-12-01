import {test,expect} from '@playwright/test';
// @ts-expect-error shared fixture is plain JavaScript
import {gaplessFixture} from './gapless-fixture.mjs';
test.use({baseURL:'http://127.0.0.1:5173'});

test('Replay separates recordings with matching titles and exports a card',async({page})=>{
 const fixture=await gaplessFixture(page);
 const now=new Date().toISOString();
 const events=['a','b','a'].map((id,index)=>({sessionId:String(index),trackId:id,title:'Same title',artist:id==='a'?'Artist A':'Artist B',album:'Same album',startedAt:now,durationSeconds:60}));
 await page.route('**/api/listening',route=>route.fulfill({json:{version:1,events:[...events,{...events[0],sessionId:'future',trackId:'future',title:'Future song',startedAt:'2099-01-01T00:00:00Z'}]}}));
 try{
  await page.goto('/');
  await page.getByRole('button',{name:'Pengaturan'}).last().click();
  await page.getByRole('tab',{name:'Replay',exact:true}).click();
  const songs=page.locator('.replay-columns > div').nth(0);
  const albums=page.locator('.replay-columns > div').nth(2);
  await expect(songs.locator('p')).toHaveCount(2);
  await expect(albums.locator('p')).toHaveCount(2);
  await expect(songs).toContainText('Artist A');
  await expect(songs).toContainText('Artist B');
  await expect(page.locator('.replay-stats article').first().locator('strong')).toHaveText('3');
  await expect(page.getByText('Future song',{exact:true})).toHaveCount(0);
  const pending=page.waitForEvent('download');
  await page.getByRole('button',{name:'Ekspor kartu',exact:true}).click();
  const download=await pending;
  expect(download.suggestedFilename()).toBe('replay.png');
  await download.saveAs('../artifacts/replay-identity-card.png');
  expect(fixture.starts).toHaveLength(0);
 }finally{await fixture.close()}
});

test('suggestions and timed lyrics use the selected track and seek position',async({page})=>{
 const f=await gaplessFixture(page);
 await page.route('**/api/suggest**',route=>route.fulfill({json:['Moon Song']}));
 await page.route('**/api/lyrics**',route=>route.fulfill({json:{document:{provider:'fixture',plain:'',lines:[{start:1000000000,text:'First line',words:[{start:1000000000,text:'First'}]},{start:2000000000,text:'Second line'}]},statuses:[{provider:'fixture',state:'ok'}]}}));
 try{await page.goto('/');const search=page.getByRole('textbox',{name:'Cari musik'});await search.fill('mo');await expect(page.getByRole('listbox')).toContainText('Moon Song');await page.screenshot({path:'../artifacts/catalog-suggestions.png'});await page.getByRole('button',{name:'Putar',exact:true}).click();await expect.poll(()=>f.starts.length).toBe(1);await page.getByRole('button',{name:'Lirik',exact:true}).click();await expect(page.getByRole('button',{name:'First'})).toBeVisible();await page.screenshot({path:'../artifacts/catalog-lyrics.png'});await page.getByRole('button',{name:'First'}).click();await expect.poll(()=>page.locator('audio[data-active="true"]').evaluate(a=>a.currentTime)).toBeGreaterThanOrEqual(1)}finally{await f.close()}
});

test('cache settings and Replay render fixture usage and listening aggregates',async({page})=>{
 const f=await gaplessFixture(page);
 let imported=false;
 await page.route('**/api/cache',route=>route.fulfill({json:{audio:{usedBytes:1048576,maxBytes:536870912},images:{usedBytes:524288,maxBytes:134217728}}}));
 await page.route('**/api/listening',route=>route.fulfill({json:{events:[{trackId:'a',title:'Fixture Song',artist:'Fixture Artist',album:'Fixture Album',startedAt:new Date().toISOString(),durationSeconds:180}]}}));
 await page.route('**/api/backup',route=>{if(route.request().method()==='POST')imported=true;return route.fulfill({json:{version:1,state:f.state,listeningHistory:[],features:{}}})});
 try{await page.goto('/');await page.getByRole('button',{name:'Pengaturan'}).last().click();await expect(page.getByRole('dialog')).toBeVisible();await page.getByRole('tab',{name:'Koleksi & cache'}).click();await expect(page.getByText(/Batas cache audio \(MiB\): 1.0 \/ 512 MiB/)).toBeVisible();await page.screenshot({path:'../artifacts/catalog-cache.png'});await page.getByRole('tab',{name:'Replay'}).click();await expect(page.getByText('Fixture Song')).toBeVisible();await expect(page.getByText('1', {exact:true}).first()).toBeVisible();await page.screenshot({path:'../artifacts/catalog-replay.png'});await page.getByRole('tab',{name:'Koleksi & cache'}).click();page.once('dialog',d=>d.accept());await page.locator('input[type=file][aria-label="Impor backup JSON"]').setInputFiles({name:'fixture-backup.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify({version:1,state:f.state,listeningHistory:[]}))});await expect.poll(()=>imported).toBe(true);await expect(page.getByRole('button',{name:'Home'})).toBeVisible()}finally{await f.close()}
});
