import {test,expect} from '@playwright/test';
// @ts-expect-error shared synthetic browser fixture
import {gaplessFixture} from './gapless-fixture.mjs';
test.use({baseURL:'http://127.0.0.1:5173'});

test('full player is a focused view and can return to browsing without changing playback',async({page})=>{
 const f=await gaplessFixture(page);
 let sentToken='',savedPrefs='';
 await page.route('**/api/integrations',route=>route.fulfill({json:{lastfm:{configured:false,connected:false,user:'',paused:false,pending:0},listenbrainz:{configured:false,paused:false,pending:0},discord:{configured:false,connected:false},preferences:{listenBrainzEnabled:false,discordEnabled:false,discordClientId:'',discordActivity:'track',discordShowButtons:false}}}));
 await page.route('**/api/integrations/listenbrainz',route=>{if(route.request().method()==='PUT')sentToken=route.request().postDataJSON().token;return route.fulfill({json:{configured:true,paused:false,pending:0}})});
 page.on('request',req=>{if(req.url().endsWith('/api/preferences')&&req.method()==='PUT')savedPrefs=req.postData()||''});
 try{await page.goto('/');await page.getByRole('button',{name:'Putar',exact:true}).click();await expect(page.getByRole('region',{name:'Pemutar penuh'})).toBeVisible();await expect(page.getByRole('button',{name:'Tutup pemutar penuh'})).toBeVisible();await expect(page.locator('.shelf-carousel')).toHaveCount(0);await page.screenshot({path:'../artifacts/full-player-focused.png'});await page.getByRole('button',{name:'Tutup pemutar penuh'}).click();await expect(page.locator('.shelf-carousel').first()).toBeVisible();await page.getByRole('button',{name:/Buka pemutar penuh/}).click();await expect(page.getByRole('region',{name:'Pemutar penuh'})).toBeVisible();await page.getByRole('button',{name:'Tutup pemutar penuh'}).click();await page.getByRole('button',{name:'Pengaturan'}).last().click();await page.getByRole('tab',{name:'Integrasi'}).click();await page.screenshot({path:'../artifacts/integrations-settings.png'});const token=page.getByRole('textbox',{name:'Token pengguna ListenBrainz'});await token.fill('fixture-private-token');await page.getByRole('button',{name:'Simpan token & aktifkan'}).click();await expect(token).toHaveValue('');expect(sentToken).toBe('fixture-private-token');expect(savedPrefs).not.toContain('fixture-private-token');expect(f.starts).toHaveLength(1)}finally{await f.close()}
});

test('pause and Stop during crossfade cancel both ramps and delayed callbacks',async({page})=>{
 const crossfade=async(target:import('@playwright/test').Page,action:'Pause'|'Stop')=>{
  const fixture=await gaplessFixture(target,{long:true});
  await target.addInitScript(()=>{
   const orig=navigator.mediaSession?.setActionHandler?.bind(navigator.mediaSession);
   (window as unknown as Record<string,unknown>).__mediaActions={};
   if(navigator.mediaSession){
    navigator.mediaSession.setActionHandler=(act:MediaSessionAction,handler:MediaSessionActionHandler|null)=>{
     ((window as unknown as Record<string,Record<string,unknown>>).__mediaActions)[act]=handler;
     orig?.(act,handler);
    };
   }
  });
  await target.route('**/api/preferences',route=>route.fulfill({json:{version:1,hiddenShelves:[],hideVideos:false,musicOnly:false,theme:'system',font:'system',reduceMotion:false,playerMode:'full',language:'id',crossfadeSeconds:8,audioCacheBytes:536870912,imageCacheBytes:134217728}}));
  try{await target.goto('/');await target.getByRole('button',{name:'Putar',exact:true}).click();await expect.poll(()=>fixture.starts.length).toBe(1);await expect.poll(()=>target.locator('audio').nth(1).evaluate(a=>a.readyState)).toBeGreaterThanOrEqual(3);await target.locator('audio[data-active="true"]').evaluate(a=>{a.currentTime=12.1;a.dispatchEvent(new Event('timeupdate'))});await expect.poll(()=>target.locator('audio[data-active="false"]').evaluate(a=>!a.paused)).toBe(true);if(action==='Stop'){await target.evaluate(()=>((window as unknown as Record<string,Record<string,(d:unknown)=>void>>).__mediaActions).stop?.({action:'stop'}));}else{await target.getByRole('button',{name:'Pause',exact:true}).click();}await target.locator('audio[data-active="true"]').evaluate(a=>a.dispatchEvent(new Event('timeupdate')));await target.waitForTimeout(8500);expect(await Promise.all([0,1].map(i=>target.locator('audio').nth(i).evaluate(a=>a.paused)))).toEqual([true,true]);expect(fixture.starts).toHaveLength(1);await expect(target.locator('.player-track strong')).toHaveText('Gapless A')}finally{await fixture.close()}
 };
 await crossfade(page,'Pause');
 const second=await page.context().newPage();try{await crossfade(second,'Stop')}finally{await second.close()}
});

test('seek and manual Next cancel an active crossfade without ghost audio',async({page})=>{
 const cancel=async(target:import('@playwright/test').Page,action:'seek'|'next')=>{
  const f=await gaplessFixture(target,{long:true});
  await target.route('**/api/preferences',route=>route.fulfill({json:{version:1,hiddenShelves:[],hideVideos:false,musicOnly:false,theme:'system',font:'system',reduceMotion:false,playerMode:'full',language:'id',crossfadeSeconds:8,audioCacheBytes:536870912,imageCacheBytes:134217728}}));
  try{await target.goto('/');await target.getByRole('button',{name:'Putar',exact:true}).click();await expect.poll(()=>f.starts.length).toBe(1);await expect.poll(()=>target.locator('audio').nth(1).evaluate(a=>a.readyState)).toBeGreaterThanOrEqual(3);await target.locator('audio[data-active="true"]').evaluate(a=>{a.currentTime=12.1;a.dispatchEvent(new Event('timeupdate'))});await expect.poll(()=>target.locator('audio[data-active="false"]').evaluate(a=>!a.paused)).toBe(true);if(action==='seek'){await target.locator('[role="slider"]').first().focus();await target.keyboard.press('Home')}else await target.getByRole('button',{name:'Lagu berikutnya'}).click();await expect.poll(()=>target.locator('audio').evaluateAll(es=>es.every(a=>a.paused||a.dataset.active==='true'))).toBe(true);await target.waitForTimeout(300);expect(await target.locator('audio').evaluateAll(es=>es.map(a=>a.paused))).toEqual(action==='seek'?[false,true]:[true,false]);await expect(target.locator('.player-track strong')).toHaveText(action==='seek'?'Gapless A':'Gapless B');if(action==='seek')await expect.poll(()=>target.locator('audio[data-active="true"]').evaluate(a=>a.currentTime)).toBeLessThan(1)}finally{await f.close()}
 };
 await cancel(page,'seek');const second=await page.context().newPage();try{await cancel(second,'next')}finally{await second.close()}
});

test('lyrics settings live in Settings modal while Lyrics panel stays clean and syncs romanization/translation',async({page})=>{
 const f=await gaplessFixture(page);
 let prefs={providers:['lrclib','youtube-music'],disabled:{} as Record<string,boolean>,preferWords:true,offsetSeconds:0,blurInactive:true,romanizeEnabled:false,translationEnabled:false,translation:{configured:false,baseUrl:'https://translation.invalid',target:'id'},romanization:{configured:false,baseUrl:'',language:''}};
 await page.route('**/api/lyrics/preferences',route=>{
  if(route.request().method()==='PUT'){
   const body=route.request().postDataJSON();
   prefs={...prefs,...body};
  }
  return route.fulfill({json:prefs});
 });
 await page.route('**/api/lyrics?**',async route=>{
  return route.fulfill({json:{document:{provider:prefs.providers[0]||'lrclib',plain:'',lines:[{start:1000000000,text:'かな'}]},statuses:[{provider:'lrclib',state:'ok'},{provider:'youtube-music',state:'ok'}]}});
 });
 let translationKey='';
 await page.route('**/api/lyrics/translation',route=>{
  const body=route.request().postDataJSON();
  translationKey=body.apiKey||'';
  prefs={...prefs,translation:{configured:true,baseUrl:body.baseUrl||'https://translation.invalid',target:body.target||'id'}};
  return route.fulfill({json:{configured:true,target:prefs.translation.target}});
 });
 await page.route('**/api/lyrics/translate',route=>route.fulfill({json:{document:{provider:'lrclib',lines:[{start:1000000000,text:'かな'}]},translationLines:[{start:1000000000,text:'Terjemahan'}],target:'id'}}));
 try{
  await page.goto('/');
  await page.getByRole('button',{name:'Putar',exact:true}).click();
  await expect.poll(()=>f.starts.length).toBe(1);
  await page.getByRole('button',{name:'Pause',exact:true}).click();
  await page.getByRole('tab',{name:'Lirik',exact:true}).click();
  await expect(page.getByRole('button',{name:'かな',exact:true})).toBeVisible();
  // Verify removed controls are no longer cluttered inside LyricsPanel
  await expect(page.getByRole('button',{name:'Kutip baris'})).toHaveCount(0);
  await expect(page.locator('input[type=file][aria-label="Impor lirik lokal"]')).toHaveCount(0);
  // Configure translation + romanization in Settings -> Lirik
  await page.getByRole('button',{name:'Pengaturan'}).last().click();
  await page.getByRole('dialog').getByRole('tab',{name:'Lirik',exact:true}).click();
  const key=page.getByLabel('API key (disimpan terenkripsi backend)');
  await key.fill('fixture-translation-secret');
  await page.getByRole('button',{name:'Simpan endpoint',exact:true}).click();
  await expect.poll(()=>translationKey).toBe('fixture-translation-secret');
  await expect(key).toHaveValue('');
  await page.getByRole('switch',{name:'Tampilkan terjemahan',exact:true}).check();
  await page.getByRole('switch',{name:'Romajikan kana Jepang',exact:true}).check();
  await page.keyboard.press('Escape');
  await expect(page.getByText('Terjemahan',{exact:true})).toBeVisible();
  await expect(page.getByText('kana',{exact:true})).toBeVisible();
 }finally{await f.close()}
});



