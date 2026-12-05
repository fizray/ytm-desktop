import {test, expect} from '@playwright/test';
// @ts-expect-error shared JavaScript fixture
import {gaplessFixture} from './gapless-fixture.mjs';

test.use({baseURL:'http://127.0.0.1:5173'});

test('translation can follow app language without resubmitting a key via Settings -> Lyrics',async({page})=>{
  const fixture=await gaplessFixture(page,{long:true});
  let target='fr';
  let saved:Record<string,unknown>={};
  await page.route('**/api/lyrics/preferences',route=>route.fulfill({json:{providers:['lrclib'],disabled:{},preferWords:false,offsetSeconds:0,blurInactive:true,romanizeEnabled:false,translationEnabled:false,translation:{configured:true,baseUrl:'https://translation.invalid',target}}}));
  await page.route('**/api/lyrics?**',route=>route.fulfill({json:{document:{provider:'lrclib',plain:'Fixture lyrics',lines:[]},statuses:[]}}));
  await page.route('**/api/lyrics/translation',route=>{saved=route.request().postDataJSON();target=String(saved.target);return route.fulfill({json:{configured:true,target}})});
  try{
    const open=async()=>{
      await page.goto('/');
      await page.getByRole('button',{name:'Pengaturan'}).last().click();
      await page.getByRole('dialog').getByRole('tab',{name:'Lirik',exact:true}).click();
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

test('plain lyric translation toggles cleanly via Settings -> Lyrics', async ({page}) => {
  const fixture=await gaplessFixture(page,{long:true});
  let translationEnabled=false;
  await page.route('**/api/lyrics/preferences',route=>{
    if(route.request().method()==='PUT'){
      translationEnabled=Boolean(route.request().postDataJSON().translationEnabled);
    }
    return route.fulfill({json:{providers:['lrclib'],disabled:{},preferWords:false,offsetSeconds:0,blurInactive:true,romanizeEnabled:false,translationEnabled,translation:{configured:true,baseUrl:'https://translation.invalid',target:'id'}}});
  });
  await page.route('**/api/lyrics?**',route=>route.fulfill({json:{document:{provider:'lrclib',plain:'Original plain lyric',lines:[]},statuses:[]}}));
  await page.route('**/api/lyrics/translate',route=>route.fulfill({json:{translationLines:[{start:0,text:'Terjemahan baris pertama'},{start:0,text:'Terjemahan baris kedua'}]}}));
  try {
    await page.goto('/');
    await page.getByRole('button',{name:'Putar',exact:true}).click();
    await expect.poll(()=>fixture.starts.length).toBe(1);
    await page.getByRole('button',{name:'Pause',exact:true}).click();
    await page.getByRole('tab',{name:'Lirik',exact:true}).click();
    await expect(page.getByText('Original plain lyric',{exact:true})).toBeVisible();
    await page.getByRole('button',{name:'Pengaturan'}).last().click();
    await page.getByRole('dialog').getByRole('tab',{name:'Lirik',exact:true}).click();
    await page.getByRole('switch',{name:'Tampilkan terjemahan',exact:true}).check();
    await page.keyboard.press('Escape');
    await expect(page.getByText('Terjemahan baris pertama',{exact:true})).toBeVisible();
    await expect(page.getByText('Terjemahan baris kedua',{exact:true})).toBeVisible();
    await page.getByRole('button',{name:'Pengaturan'}).last().click();
    await page.getByRole('dialog').getByRole('tab',{name:'Lirik',exact:true}).click();
    await page.getByRole('switch',{name:'Tampilkan terjemahan',exact:true}).uncheck();
    await page.keyboard.press('Escape');
    await expect(page.getByText('Terjemahan baris pertama',{exact:true})).toHaveCount(0);
    await expect(page.getByText('Original plain lyric',{exact:true})).toBeVisible();
    expect(fixture.starts).toHaveLength(1);
  } finally {await fixture.close()}
});
