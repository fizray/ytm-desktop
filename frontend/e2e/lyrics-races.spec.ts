import {test, expect} from '@playwright/test';
// @ts-expect-error shared JavaScript fixture
import {gaplessFixture} from './gapless-fixture.mjs';

test.use({baseURL:'http://127.0.0.1:5173'});

test('translation sends the imported lyric document rather than provider text',async({page})=>{
 const fixture=await gaplessFixture(page,{long:true});
 let source:unknown;
 await page.route('**/api/lyrics/preferences',route=>route.fulfill({json:{providers:['lrclib'],disabled:{},preferWords:true,offsetSeconds:0,translation:{configured:true,target:'id'}}}));
 await page.route('**/api/lyrics?**',route=>route.fulfill({json:{document:{provider:'lrclib',plain:'',lines:[{start:0,text:'Wrong provider text'}]},statuses:[]}}));
 await page.route('**/api/lyrics/import?**',route=>route.fulfill({json:{provider:'embedded',plain:'',lines:[{start:5000000000,text:'Imported text',words:[{start:5000000000,text:'Imported'}]}]}}));
 await page.route('**/api/lyrics/translate',route=>{source=route.request().postDataJSON().source;return route.fulfill({json:{translationLines:[{start:5000000000,text:'Teks impor'}]}})});
 try{
  await page.goto('/');
  await page.getByRole('button',{name:'Buka pemutar penuh',exact:true}).click();
  await page.getByRole('tab',{name:'Lirik',exact:true}).click();
  await expect(page.getByRole('button',{name:'Wrong provider text',exact:true})).toBeVisible();
  await page.getByLabel('Impor lirik lokal').setInputFiles({name:'lyrics.lrc',mimeType:'text/plain',buffer:Buffer.from('[00:05.00]Imported text')});
  await expect(page.getByRole('button',{name:'Imported',exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Terjemahkan',exact:true}).click();
  await expect(page.getByText('Teks impor',{exact:true})).toBeVisible();
  expect(source).toEqual({plain:'',lines:[{start:5000000000,text:'Imported text'}]});
  expect(fixture.starts).toHaveLength(0);
 }finally{await fixture.close()}
});

test('translation can follow app language without resubmitting a key',async({page})=>{
  const fixture=await gaplessFixture(page,{long:true});
  let target='fr';
  let saved:Record<string,unknown>={};
  await page.route('**/api/lyrics/preferences',route=>route.fulfill({json:{providers:['lrclib'],disabled:{},preferWords:false,offsetSeconds:0,translation:{configured:true,baseUrl:'https://translation.invalid',target}}}));
  await page.route('**/api/lyrics?**',route=>route.fulfill({json:{document:{provider:'lrclib',plain:'Fixture lyrics',lines:[]},statuses:[]}}));
  await page.route('**/api/lyrics/translation',route=>{saved=route.request().postDataJSON();target=String(saved.target);return route.fulfill({json:{configured:true,target}})});
  try{
    const open=async()=>{
      await page.goto('/');
      await page.getByRole('button',{name:'Buka pemutar penuh',exact:true}).click();
      await page.getByRole('tab',{name:'Lirik',exact:true}).click();
      await expect(page.getByText('Fixture lyrics',{exact:true})).toBeVisible();
      await page.getByRole('button',{name:'Pengaturan terjemahan',exact:true}).click();
    };
    await open();
    await expect(page.getByLabel('Kode bahasa target')).toHaveValue('fr');
    await page.getByRole('switch',{name:'Ikuti bahasa aplikasi',exact:true}).check();
    await expect(page.getByLabel('Kode bahasa target')).toHaveValue('id');
    await expect(page.getByLabel('Kode bahasa target')).toBeDisabled();
    await page.getByRole('button',{name:'Simpan endpoint',exact:true}).click();
    await expect.poll(()=>saved.target).toBe('ui');
    expect(saved).not.toHaveProperty('apiKey');
    await open();
    await expect(page.getByRole('switch',{name:'Ikuti bahasa aplikasi',exact:true})).toBeChecked();
    await page.getByRole('switch',{name:'Ikuti bahasa aplikasi',exact:true}).uncheck();
    await page.getByLabel('Kode bahasa target').fill('de');
    await page.getByRole('button',{name:'Simpan endpoint',exact:true}).click();
    await expect.poll(()=>saved.target).toBe('de');
    expect(fixture.starts).toHaveLength(0);
  }finally{await fixture.close()}
});

test('changing provider discards a pending lyric import', async ({page}) => {
  const fixture=await gaplessFixture(page,{long:true});
  let release=()=>{};
  let requested=false;
  const held=new Promise<void>(resolve=>{release=resolve});
  await page.route('**/api/lyrics/preferences',route=>route.fulfill({json:{providers:['lrclib','youtube-music'],disabled:{},preferWords:true,offsetSeconds:0}}));
  await page.route('**/api/lyrics?**',route=>route.fulfill({json:{document:{provider:'fixture',plain:'',lines:[{start:0,text:'Current provider lyrics'}]},statuses:[]}}));
  await page.route('**/api/lyrics/import?**',async route=>{requested=true;await held;await route.fulfill({json:{provider:'embedded',plain:'',lines:[{start:0,text:'Obsolete imported lyrics'}]}}).catch(()=>{})});
  try {
    await page.goto('/');
    await page.getByRole('button',{name:'Putar',exact:true}).click();
    await expect.poll(()=>fixture.starts.length).toBe(1);
    await page.getByRole('button',{name:'Pause',exact:true}).click();
    await page.getByRole('tab',{name:'Lirik',exact:true}).click();
    await expect(page.getByRole('button',{name:'Current provider lyrics',exact:true})).toBeVisible();
    await page.getByLabel('Impor lirik lokal').setInputFiles({name:'held.lrc',mimeType:'text/plain',buffer:Buffer.from('[00:00.00]Obsolete imported lyrics')});
    await expect.poll(()=>requested).toBe(true);
    await page.getByRole('combobox',{name:'Pilih provider lirik'}).click();
    await page.getByRole('option',{name:/LRCLIB/}).click();
    await expect(page.getByRole('button',{name:'Current provider lyrics',exact:true})).toBeVisible();
    release();
    await expect(page.getByLabel('Impor lirik lokal')).toBeEnabled();
    await page.waitForTimeout(250);
    await expect(page.getByRole('button',{name:'Obsolete imported lyrics',exact:true})).toHaveCount(0);
  } finally {release();await fixture.close()}
});

test('plain lyric translation can be hidden and shown without another request', async ({page}) => {
  const fixture=await gaplessFixture(page,{long:true});
  let requests=0;
  await page.route('**/api/lyrics/preferences',route=>route.fulfill({json:{providers:['lrclib'],disabled:{},preferWords:false,offsetSeconds:0,translation:{configured:true,target:'id'}}}));
  await page.route('**/api/lyrics?**',route=>route.fulfill({json:{document:{provider:'lrclib',plain:'Original plain lyric',lines:[]},statuses:[]}}));
  await page.route('**/api/lyrics/translate',route=>{requests++;return route.fulfill({json:{translationLines:[{start:0,text:'Terjemahan baris pertama'},{start:0,text:'Terjemahan baris kedua'}]}})});
  try {
    await page.goto('/');
    await page.getByRole('button',{name:'Putar',exact:true}).click();
    await expect.poll(()=>fixture.starts.length).toBe(1);
    await page.getByRole('button',{name:'Pause',exact:true}).click();
    await page.getByRole('tab',{name:'Lirik',exact:true}).click();
    await expect(page.getByText('Original plain lyric',{exact:true})).toBeVisible();
    await page.getByRole('button',{name:'Terjemahkan',exact:true}).click();
    await expect(page.getByText('Terjemahan baris pertama',{exact:true})).toBeVisible();
    await expect(page.getByText('Terjemahan baris kedua',{exact:true})).toBeVisible();
    await page.getByRole('switch',{name:'Tampilkan terjemahan',exact:true}).uncheck();
    await expect(page.getByText('Terjemahan baris pertama',{exact:true})).toHaveCount(0);
    await expect(page.getByText('Original plain lyric',{exact:true})).toBeVisible();
    await page.getByRole('switch',{name:'Tampilkan terjemahan',exact:true}).check();
    await expect(page.getByText('Terjemahan baris kedua',{exact:true})).toBeVisible();
    expect(requests).toBe(1);
    expect(fixture.starts).toHaveLength(1);
  } finally {await fixture.close()}
});

for (const action of ['provider','import']) test(`changing lyrics by ${action} discards a pending translation`, async ({page}) => {
  const fixture = await gaplessFixture(page, {long:true});
  let release = () => {};
  let requested = false;
  const held = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/api/lyrics/preferences', route => route.fulfill({json:{providers:['lrclib','youtube-music'],disabled:{},preferWords:true,offsetSeconds:0,translation:{configured:true,target:'id'}}}));
  await page.route('**/api/lyrics?**', route => route.fulfill({json:{document:{provider:'fixture',plain:'',lines:[{start:0,text:new URL(route.request().url()).searchParams.get('provider') === 'lrclib' ? 'New provider lyrics' : 'Initial lyrics'}]},statuses:[]}}));
  await page.route('**/api/lyrics/translate', async route => {
    requested = true;
    await held;
    await route.fulfill({json:{translationLines:[{start:0,text:'Stale translation'}]}}).catch(() => {});
  });
  await page.route('**/api/lyrics/import?**',route=>route.fulfill({json:{provider:'embedded',plain:'',lines:[{start:0,text:'Imported lyrics'}]}}));
  try {
    await page.goto('/');
    await page.getByRole('button',{name:'Putar',exact:true}).click();
    await expect.poll(() => fixture.starts.length).toBe(1);
    await page.getByRole('button',{name:'Pause',exact:true}).click();
    await page.getByRole('tab',{name:'Lirik',exact:true}).click();
    await expect(page.getByRole('button',{name:'Initial lyrics',exact:true})).toBeVisible();
    await page.getByRole('button',{name:'Terjemahkan',exact:true}).click();
    await expect.poll(() => requested).toBe(true);
    if(action==='provider'){
      await page.getByRole('combobox',{name:'Pilih provider lirik'}).click();
      await page.getByRole('option',{name:/LRCLIB/}).click();
      await expect(page.getByRole('button',{name:'New provider lyrics',exact:true})).toBeVisible();
    }else{
      await page.getByLabel('Impor lirik lokal').setInputFiles({name:'lyrics.lrc',mimeType:'text/plain',buffer:Buffer.from('[00:00.00]Imported lyrics')});
      await expect(page.getByRole('button',{name:'Imported lyrics',exact:true})).toBeVisible();
    }
    release();
    await expect(page.getByRole('button',{name:'Terjemahkan',exact:true})).toBeEnabled();
    await page.waitForTimeout(250);
    await expect(page.getByText('Stale translation',{exact:true})).toHaveCount(0);
  } finally {
    release();
    await fixture.close();
  }
});
