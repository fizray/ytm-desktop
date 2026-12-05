import {test,expect} from '@playwright/test';
// @ts-expect-error shared JavaScript fixture
import {gaplessFixture} from './gapless-fixture.mjs';
test.use({baseURL:'http://127.0.0.1:5173'});

test('romanization settings in Settings modal sync with LyricsPanel timing and visibility',async({page})=>{
 const fixture=await gaplessFixture(page,{long:true});
 let configured=false,romanizeEnabled=false,requests=0;
 let saved:Record<string,unknown>={};
 await page.route('**/api/lyrics/preferences',route=>{
  if(route.request().method()==='PUT'){
   const body=route.request().postDataJSON();
   romanizeEnabled=Boolean(body.romanizeEnabled);
  }
  return route.fulfill({json:{providers:['lrclib','youtube-music'],disabled:{},preferWords:true,offsetSeconds:0,blurInactive:true,romanizeEnabled,translationEnabled:false,romanization:{configured,baseUrl:'https://romanization.invalid',language:'ko'}}});
 });
 await page.route('**/api/lyrics?**',route=>route.fulfill({json:{document:{provider:'fixture',plain:'',lines:[{start:5000000000,text:'안녕하세요',words:[{start:5000000000,text:'안녕하세요'}]}]},statuses:[]}}));
 await page.route('**/api/lyrics/romanization',route=>{saved=route.request().postDataJSON();configured=true;return route.fulfill({json:{configured:true,language:'ko'}})});
 await page.route('**/api/lyrics/romanize',async route=>{requests++;expect(route.request().postDataJSON()).toEqual({text:'안녕하세요',language:'ko'});await route.fulfill({json:{status:'ok',romanized:'annyeonghaseyo'}})});
 try{
  await page.goto('/');
  await page.getByRole('button',{name:'Putar',exact:true}).click();
  await expect.poll(()=>fixture.starts.length).toBe(1);
  await page.getByRole('button',{name:'Pause',exact:true}).click();
  await page.getByRole('tab',{name:'Lirik',exact:true}).click();
  await expect(page.getByRole('button',{name:'안녕하세요',exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Pengaturan'}).last().click();
  await page.getByRole('dialog').getByRole('tab',{name:'Lirik',exact:true}).click();
  await page.getByLabel('API key romanisasi',{exact:true}).fill('fixture-private-key');
  await page.getByRole('button',{name:'Simpan romanisasi',exact:true}).click();
  await expect.poll(()=>saved.apiKey).toBe('fixture-private-key');
  await expect(page.getByLabel('API key romanisasi',{exact:true})).toHaveValue('');
  await page.getByRole('button',{name:'Simpan romanisasi',exact:true}).click();
  await expect.poll(()=>saved).not.toHaveProperty('apiKey');
  await page.getByRole('switch',{name:'Romajikan kana Jepang',exact:true}).check();
  await page.keyboard.press('Escape');
  await expect.poll(()=>requests).toBeGreaterThanOrEqual(1);
  await expect(page.getByText('annyeonghaseyo',{exact:true})).toBeVisible();
  await page.getByRole('button',{name:'annyeonghaseyo',exact:true}).click();
  await expect.poll(()=>page.locator('audio[data-active="true"]').evaluate((a:HTMLAudioElement)=>a.currentTime)).toBeGreaterThanOrEqual(5);
  await page.getByRole('button',{name:'Pengaturan'}).last().click();
  await page.getByRole('dialog').getByRole('tab',{name:'Lirik',exact:true}).click();
  await page.getByRole('switch',{name:'Romajikan kana Jepang',exact:true}).uncheck();
  await page.keyboard.press('Escape');
  await expect(page.getByText('annyeonghaseyo',{exact:true})).toHaveCount(0);
 }finally{await fixture.close()}
});
