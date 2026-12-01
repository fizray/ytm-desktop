import {test,expect} from '@playwright/test';
// @ts-expect-error shared JavaScript fixture
import {gaplessFixture} from './gapless-fixture.mjs';
test.use({baseURL:'http://127.0.0.1:5173'});

for(const stale of [false,true])test(stale?'romanization discards replies after provider change':'romanization settings, timing and local visibility',async({page})=>{
 const fixture=await gaplessFixture(page,{long:true});
 let configured=false,requests=0;
 let saved:Record<string,unknown>={};
 let release=()=>{};
 const held=new Promise<void>(resolve=>{release=resolve});
 await page.route('**/api/lyrics/preferences',route=>route.fulfill({json:{providers:['lrclib','youtube-music'],disabled:{},preferWords:true,offsetSeconds:0,romanization:{configured,baseUrl:'https://romanization.invalid',language:'ko'}}}));
 await page.route('**/api/lyrics?**',route=>route.fulfill({json:{document:{provider:'fixture',plain:'',lines:[{start:5000000000,text:'안녕하세요',words:[{start:5000000000,text:'안녕하세요'}]}]},statuses:[]}}));
 await page.route('**/api/lyrics/romanization',route=>{saved=route.request().postDataJSON();configured=true;return route.fulfill({json:{configured:true,language:'ko'}})});
 await page.route('**/api/lyrics/romanize',async route=>{requests++;expect(route.request().postDataJSON()).toEqual({text:'안녕하세요',language:'ko'});if(stale)await held;await route.fulfill({json:{status:'ok',romanized:'annyeonghaseyo'}}).catch(()=>{})});
 try{
  await page.goto('/');
  await page.getByRole('button',{name:'Putar',exact:true}).click();
  await expect.poll(()=>fixture.starts.length).toBe(1);
  await page.getByRole('button',{name:'Pause',exact:true}).click();
  await page.getByRole('button',{name:'Lirik',exact:true}).click();
  await expect(page.getByRole('button',{name:'안녕하세요',exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Pengaturan romanisasi',exact:true}).click();
  await page.getByLabel('API key romanisasi',{exact:true}).fill('fixture-private-key');
  await page.getByRole('button',{name:'Simpan romanisasi',exact:true}).click();
  await expect.poll(()=>saved.apiKey).toBe('fixture-private-key');
  await page.getByRole('button',{name:'Pengaturan romanisasi',exact:true}).click();
  await expect(page.getByLabel('API key romanisasi',{exact:true})).toHaveValue('');
  await page.getByRole('button',{name:'Simpan romanisasi',exact:true}).click();
  await expect.poll(()=>saved).not.toHaveProperty('apiKey');
  await page.getByRole('button',{name:'Romanisasi via layanan',exact:true}).click();
  await expect.poll(()=>requests).toBe(1);
  if(stale){
   await page.getByRole('combobox',{name:'Pilih provider lirik'}).click();
   await page.getByRole('option',{name:/LRCLIB/}).click();
   await expect(page.getByRole('button',{name:'안녕하세요',exact:true})).toBeVisible();
   release();
   await page.waitForTimeout(250);
   await expect(page.getByRole('button',{name:'annyeonghaseyo',exact:true})).toHaveCount(0);
   await expect(page.getByRole('status')).toHaveCount(0);
  }else{
   await page.getByRole('button',{name:'annyeonghaseyo',exact:true}).click();
   await expect.poll(()=>page.locator('audio[data-active="true"]').evaluate((a:HTMLAudioElement)=>a.currentTime)).toBeGreaterThanOrEqual(5);
   await page.getByRole('switch',{name:'Tampilkan romanisasi',exact:true}).uncheck();
   await expect(page.getByRole('button',{name:'annyeonghaseyo',exact:true})).toHaveCount(0);
   await page.getByRole('switch',{name:'Tampilkan romanisasi',exact:true}).check();
   await expect(page.getByRole('button',{name:'annyeonghaseyo',exact:true})).toBeVisible();
   expect(requests).toBe(1);
  }
 }finally{release();await fixture.close()}
});
