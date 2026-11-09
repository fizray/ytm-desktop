import {test,expect} from '@playwright/test';
// @ts-expect-error shared JavaScript test fixture
import {gaplessFixture} from './gapless-fixture.mjs';

test.use({baseURL:'http://127.0.0.1:5173'});

test('English labels cover account, playback, integrations and library and persist after reload',async({page})=>{
 const fixture=await gaplessFixture(page);
 let saved:Record<string,unknown>|null=null;
 page.on('pageerror',error=>console.error('PAGEERROR:',error.message));
 await page.route('**/api/preferences',async route=>{
  if(route.request().method()==='PUT')saved=route.request().postDataJSON();
  await route.fulfill({json:{version:1,language:saved?.language||'id',artworkProviders:['apple-music','itunes','spotify','tidal','community'],artworkDisabled:{},artworkDisableOnMetered:false,artworkMetered:false,appleMusicStorefront:'us',signatureBaseUrl:'',genreEnabled:false,audioCacheBytes:536870912,imageCacheBytes:134217728}});
 });
 await page.route('**/api/integrations',route=>route.fulfill({json:{lastfm:{configured:false,connected:false,user:'',paused:false,pending:0},listenbrainz:{configured:false,paused:false,pending:0},discord:{configured:false,connected:false},preferences:{listenBrainzEnabled:false,discordEnabled:false,discordClientId:'',discordActivity:'track',discordShowButtons:false}}}));
 await page.route('**/api/listen-again/pins**',route=>route.fulfill({json:{known:false,items:[]}}));
 try{
  await page.goto('/');
  await page.getByRole('button',{name:'Pengaturan'}).last().click();
  await page.getByRole('tab',{name:'Pemutaran'}).click();
  await page.getByRole('combobox',{name:'Bahasa UI'}).click();
  await page.getByRole('option',{name:'English'}).click();
  await expect(page.getByRole('tab',{name:'Account'})).toBeVisible();
  await expect(page.getByRole('combobox',{name:'Player mode'})).toBeVisible();
  await expect(page.getByText('Crossfade is temporarily disabled. Output uses one shared player session.')).toBeVisible();
  await page.getByRole('tab',{name:'Integrations'}).click();
  await expect(page.getByText('Submit playing-now and tracks that meet listening thresholds.')).toBeVisible();
  await expect(page.getByText('Scrobble thresholds',{exact:true})).toBeVisible();
  await expect(page.getByText(/^Minimum listening time ·/)).toBeVisible();
  await page.getByRole('tab',{name:'Library & cache'}).click();
  await expect(page.getByText('Cached song renditions')).toBeVisible();
  await expect(page.getByRole('button',{name:'Export JSON backup'})).toBeVisible();
  await expect(page.getByRole('button',{name:'Open Replay'})).toBeVisible();
  expect(saved?.language).toBe('en');
  expect(fixture.starts).toHaveLength(0);
  await page.reload();
  await page.getByRole('button',{name:'Settings'}).last().click();
  await expect(page.getByRole('tab',{name:'Account'})).toBeVisible();
  await expect(page.getByText('Google activity')).toBeVisible();
  await page.getByRole('tab',{name:'Playback'}).click();
  await expect(page.getByRole('combobox',{name:'UI language'})).toHaveValue('English');
  await expect(page.getByText('Crossfade is temporarily disabled. Output uses one shared player session.')).toBeVisible();
  expect(fixture.starts).toHaveLength(0);
 }finally{await fixture.close()}
});
