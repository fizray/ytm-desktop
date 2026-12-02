import {test,expect} from '@playwright/test';
// @ts-expect-error shared JavaScript fixture
import {gaplessFixture} from './gapless-fixture.mjs';
test.use({baseURL:'http://127.0.0.1:5173'});

for(const match of [true,false])test(`music-only prepares actual playback and preloading, match=${match}`,async({page})=>{
 const fixture=await gaplessFixture(page,{long:true});
 const video={...fixture.tracks[0],musicVideoType:'MUSIC_VIDEO_TYPE_OMV'};
 const audio={...video,id:'audio_____A',musicVideoType:'MUSIC_VIDEO_TYPE_ATV',audioCounterpartId:'audio_____A'};
 const next={...fixture.tracks[1],musicVideoType:'MUSIC_VIDEO_TYPE_OMV',queueSource:'manual'};
 const nextAudio={...next,id:'audio_____B',musicVideoType:'MUSIC_VIDEO_TYPE_ATV',audioCounterpartId:'audio_____B'};
 const prepared:string[]=[];
 await page.route('**/api/preferences',route=>route.fulfill({json:{version:1,musicOnly:true}}));
 await page.route('**/api/state',route=>route.request().method()==='GET'?route.fulfill({json:{...fixture.state,queue:[video,next]}}):route.fulfill({json:{ok:true}}));
 await page.route('**/api/playback/prepare',route=>{const item=route.request().postDataJSON();prepared.push(item.id);return route.fulfill({json:{item:match?(item.id===video.id?audio:nextAudio):item,matched:match}})});
 try{
  await page.goto('/');await page.getByRole('button',{name:'Putar',exact:true}).click();
  await expect.poll(()=>fixture.starts.length).toBe(1);
  expect(fixture.starts[0].id).toBe(match?audio.id:video.id);
  await expect.poll(()=>fixture.resolves.includes(match?nextAudio.id:next.id)).toBe(true);
  expect(prepared).toEqual(expect.arrayContaining([video.id,next.id]));
  if(match){expect(fixture.resolves).not.toContain(video.id);expect(fixture.resolves).not.toContain(next.id)}
  await page.getByRole('button',{name:'Lagu berikutnya',exact:true}).click();
  await expect.poll(()=>fixture.starts.length).toBe(2);
  expect(fixture.starts[1].id).toBe(match?nextAudio.id:next.id);
  if(match)expect(fixture.starts[1].queueSource).toBe('manual');
 }finally{await fixture.close()}
});

test('pending music-only lookup is cancelled by pause and cannot replace a new selection',async({page})=>{
 const fixture=await gaplessFixture(page,{long:true});
 const video={...fixture.tracks[0],musicVideoType:'MUSIC_VIDEO_TYPE_OMV'};
 let release!:()=>void;
 const held=new Promise<void>(resolve=>release=resolve);
 let requested=false;
 await page.route('**/api/preferences',route=>route.fulfill({json:{version:1,musicOnly:true}}));
 await page.route('**/api/state',route=>route.request().method()==='GET'?route.fulfill({json:{...fixture.state,queue:[video]}}):route.fulfill({json:{ok:true}}));
 await page.route('**/api/playback/prepare',async route=>{requested=true;await held;await route.fulfill({json:{item:{...video,id:'audio_____A',musicVideoType:'MUSIC_VIDEO_TYPE_ATV'},matched:true}}).catch(()=>{})});
 try{
  await page.goto('/');await page.getByRole('button',{name:'Putar',exact:true}).click();
  await expect.poll(()=>requested).toBe(true);
  await page.getByRole('button',{name:'Pause',exact:true}).click();
  await page.getByRole('button',{name:'Tutup pemutar penuh',exact:true}).click();
  await page.getByRole('button',{name:'Putar Gapless C',exact:true}).click();
  await expect.poll(()=>fixture.starts.length).toBe(1);release();
  await expect(page.locator('footer')).toContainText('Gapless C');
  expect(fixture.starts[0].id).toBe(fixture.tracks[2].id);
  expect(fixture.resolves).not.toContain('audio_____A');
 }finally{release();await fixture.close()}
});

test('exclusive output starts the prepared audio recording',async({page})=>{
 const fixture=await gaplessFixture(page,{long:true});
 const video={...fixture.tracks[0],musicVideoType:'MUSIC_VIDEO_TYPE_UGC'};
 const audio={...video,id:'audio_____A',musicVideoType:'MUSIC_VIDEO_TYPE_ATV'};
 const starts:string[]=[];
 let state='stopped';
 const status=()=>({state,outputMode:'exclusive',position:0,duration:20,volume:0.7});
 await page.addInitScript(()=>localStorage.setItem('ytmusic.native-exclusive','true'));
 await page.route('**/api/preferences',route=>route.fulfill({json:{version:1,musicOnly:true}}));
 await page.route('**/api/state',route=>route.request().method()==='GET'?route.fulfill({json:{...fixture.state,queue:[video]}}):route.fulfill({json:{ok:true}}));
 await page.route('**/api/playback/prepare',route=>route.fulfill({json:{item:audio,matched:true}}));
 await page.route('**/api/native-audio/**',route=>{if(route.request().url().endsWith('/start')){starts.push(route.request().postDataJSON().id);state='playing'}return route.fulfill({json:status()})});
 try{
  await page.goto('/');await page.getByRole('button',{name:'Putar',exact:true}).click();
  await expect.poll(()=>starts).toEqual([audio.id]);
  await expect.poll(()=>fixture.starts.map((item:{id:string})=>item.id)).toEqual([audio.id]);
  expect(fixture.resolves).toHaveLength(0);
 }finally{await fixture.close()}
});

test('changing music-only during exclusive playback waits for the old pause',async({page})=>{
 const fixture=await gaplessFixture(page,{long:true});
 const video={...fixture.tracks[0],musicVideoType:'MUSIC_VIDEO_TYPE_OMV'};
 const audio={...video,id:'audio_____A',title:'Prepared audio',musicVideoType:'MUSIC_VIDEO_TYPE_ATV'};
 const starts:string[]=[];
 let state='stopped',pauseRequested=false;
 let release!:()=>void;
 const held=new Promise<void>(resolve=>release=resolve);
 const status=()=>({state,outputMode:'exclusive',position:0,duration:20,volume:0.7});
 await page.addInitScript(()=>localStorage.setItem('ytmusic.native-exclusive','true'));
 await page.route('**/api/preferences',route=>route.fulfill({json:{version:1,musicOnly:false}}));
 await page.route('**/api/state',route=>route.request().method()==='GET'?route.fulfill({json:{...fixture.state,queue:[video]}}):route.fulfill({json:{ok:true}}));
 await page.route('**/api/playback/prepare',route=>route.fulfill({json:{item:audio,matched:true}}));
 await page.route('**/api/native-audio/**',async route=>{
  if(route.request().url().endsWith('/pause')){pauseRequested=true;await held;state='paused'}
  if(route.request().url().endsWith('/start')){starts.push(route.request().postDataJSON().id);state='playing'}
  await route.fulfill({json:status()}).catch(()=>{});
 });
 try{
  await page.goto('/');await page.getByRole('button',{name:'Putar',exact:true}).click();
  await expect.poll(()=>fixture.starts.length).toBe(1);
  await page.getByRole('button',{name:'Pengaturan',exact:true}).last().click();
  await page.getByRole('tab',{name:'Pemutaran',exact:true}).click();
  await page.getByRole('switch',{name:'Utamakan versi audio',exact:true}).check();
  await expect.poll(()=>pauseRequested).toBe(true);
  await expect(page.locator('.player-track strong')).toHaveText('Prepared audio');
  expect(starts).toEqual([video.id]);release();
  await expect.poll(()=>starts).toEqual([video.id,audio.id]);
  await expect.poll(()=>fixture.starts.map((item:{id:string})=>item.id)).toEqual([video.id,audio.id]);
 }finally{release();await fixture.close()}
});
