import {test,expect} from '@playwright/test';
// @ts-expect-error shared JavaScript fixture
import {gaplessFixture} from './gapless-fixture.mjs';
test.use({baseURL:'http://127.0.0.1:5173'});

for(const configured of [true,false])test(`retained listens remain visible and clearable, configured=${configured}`,async({page})=>{
 const fixture=await gaplessFixture(page);
 let pending=2,held=1,deletes=0;
 await page.route('**/api/integrations',route=>route.fulfill({json:{lastfm:{},listenbrainz:{configured,paused:false,pending,held},discord:{configured:false,connected:false}}}));
 await page.route('**/api/integrations/listenbrainz',route=>{if(route.request().method()==='DELETE'){deletes++;pending=0;held=0}return route.fulfill({json:{configured:false,paused:false,pending,held}})});
 try{
  await page.goto('/');await page.getByRole('button',{name:'Pengaturan',exact:true}).last().click();await page.getByRole('tab',{name:'Integrasi',exact:true}).click();
  await expect(page.getByText('1 kiriman ditahan',{exact:true})).toBeVisible();
  await expect(page.getByText('Kiriman dari token lama tetap disimpan.',{exact:false})).toBeVisible();
  if(!configured)await expect(page.getByRole('switch',{name:'Jeda kiriman',exact:true})).toBeDisabled();
  await page.getByRole('button',{name:'Putuskan & hapus antrean',exact:true}).click();
  await expect.poll(()=>deletes).toBe(1);await expect(page.getByText('1 kiriman ditahan',{exact:true})).toHaveCount(0);
  expect(fixture.starts).toHaveLength(0);
 }finally{await fixture.close()}
});

test('partial disconnect refreshes credential state and keeps cleanup available',async({page})=>{
 const fixture=await gaplessFixture(page);
 let configured=true;
 await page.route('**/api/integrations',route=>route.fulfill({json:{lastfm:{},listenbrainz:{configured,paused:false,pending:1,held:configured?0:1},discord:{configured:false,connected:false}}}));
 await page.route('**/api/integrations/listenbrainz',route=>{configured=false;return route.fulfill({status:500,json:{error:'Queue persistence failed'}})});
 try{
  await page.goto('/');await page.getByRole('button',{name:'Pengaturan',exact:true}).last().click();await page.getByRole('tab',{name:'Integrasi',exact:true}).click();
  await page.getByRole('button',{name:'Putuskan & hapus antrean',exact:true}).click();
  await expect(page.getByRole('alert')).toContainText(['Kiriman dari token lama tetap disimpan.','Queue persistence failed']);
  await expect(page.getByRole('switch',{name:'Jeda kiriman',exact:true})).toBeDisabled();
  await expect(page.getByRole('button',{name:'Putuskan & hapus antrean',exact:true})).toBeEnabled();
 }finally{await fixture.close()}
});
