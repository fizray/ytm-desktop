import {test,expect} from '@playwright/test';
// @ts-expect-error shared JavaScript fixture
import {gaplessFixture} from './gapless-fixture.mjs';
test.use({baseURL:'http://127.0.0.1:5173'});
test('lyric blur persists and app/system reduced motion removes blur and scale',async({page})=>{
 const fixture=await gaplessFixture(page);
 let blur=true,reduceMotion=false;
 await page.emulateMedia({reducedMotion:'no-preference'});
 await page.route('**/api/preferences',route=>route.fulfill({json:{version:1,reduceMotion}}));
 await page.route('**/api/lyrics/preferences',route=>{if(route.request().method()==='PUT')blur=route.request().postDataJSON().blurInactive;return route.fulfill({json:{providers:['lrclib'],disabled:{},preferWords:false,offsetSeconds:0,blurInactive:blur,romanizeEnabled:false,translationEnabled:false}})});
 await page.route('**/api/lyrics?**',route=>route.fulfill({json:{document:{provider:'fixture',plain:'',lines:[{start:0,text:'Active line'},{start:5000000000,text:'Inactive line'}]},statuses:[]}}));
 const open=async()=>{await page.goto('/');await page.getByRole('button',{name:'Buka pemutar penuh',exact:true}).click();await page.getByRole('tab',{name:'Lirik',exact:true}).click();await expect(page.getByRole('button',{name:'Inactive line',exact:true})).toBeVisible()};
 const filter=()=>page.getByRole('button',{name:'Inactive line',exact:true}).evaluate(element=>getComputedStyle(element).filter);
 const scale=()=>page.getByRole('button',{name:'Active line',exact:true}).evaluate(element=>getComputedStyle(element).transform);
 try{
  await open();await expect.poll(filter).toBe('blur(0.25px)');
  await page.getByRole('button',{name:'Pengaturan'}).last().click();
  await page.getByRole('dialog').getByRole('tab',{name:'Lirik',exact:true}).click();
  await page.getByRole('switch',{name:'Blur baris lirik tidak aktif',exact:true}).uncheck();
  await page.keyboard.press('Escape');
  await expect.poll(filter).toBe('none');await expect.poll(()=>blur).toBe(false);
  await open();await expect.poll(filter).toBe('none');
  await page.getByRole('button',{name:'Pengaturan'}).last().click();
  await page.getByRole('dialog').getByRole('tab',{name:'Lirik',exact:true}).click();
  await expect(page.getByRole('switch',{name:'Blur baris lirik tidak aktif',exact:true})).not.toBeChecked();
  await page.keyboard.press('Escape');
  blur=true;reduceMotion=true;await open();await expect.poll(filter).toBe('none');await expect.poll(scale).toBe('none');
  reduceMotion=false;await page.emulateMedia({reducedMotion:'reduce'});await open();await expect.poll(filter).toBe('none');await expect.poll(scale).toBe('none');
  expect(fixture.starts).toHaveLength(0);
 }finally{await fixture.close()}
});
