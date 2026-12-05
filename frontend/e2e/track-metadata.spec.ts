import {test,expect} from '@playwright/test';
// @ts-expect-error shared JavaScript fixture
import {gaplessFixture} from './gapless-fixture.mjs';
test.use({baseURL:'http://127.0.0.1:5173'});

test('catalogue and full player preserve full release date and known zero counts',async({page})=>{
 const fixture=await gaplessFixture(page,{long:true});
 const item={...fixture.tracks[0],album:'Fixture album',releaseDate:'2024-03-15',year:2024,viewCount:0,likeCount:0};
 await page.route('**/api/state',route=>route.request().method()==='GET'?route.fulfill({json:{...fixture.state,queue:[item]}}):route.fulfill({json:{ok:true}}));
 await page.route('**/api/search?**',route=>route.fulfill({json:{title:'Fixture',items:[item],shelves:[],personal:false}}));
 try{
  await page.goto('/');
  await page.getByRole('textbox',{name:'Cari musik',exact:true}).fill('fixture');
  await page.getByRole('textbox',{name:'Cari musik',exact:true}).press('Enter');
  await expect(page.locator('.track-identity')).toContainText('2024-03-15');
  await page.getByRole('button',{name:'Putar',exact:true}).click();
  await expect(page.locator('.player-track')).toContainText('Fixture album');
  await expect(page.locator('.player-track')).toContainText('2024-03-15');
  await page.locator('.full-player-screen').getByRole('tab',{name:'Info Audio',exact:true}).click();
  await expect(page.locator('.telemetry-head')).toContainText('Fixture album');
  await expect(page.locator('.telemetry-head')).toContainText('2024-03-15');
  await expect(page.locator('.telemetry-head')).toContainText('Tayangan: 0');
  await expect(page.locator('.telemetry-head')).toContainText('Suka: 0');
  await expect(page.locator('.telemetry-head')).not.toContainText('Komentar:');
 }finally{await fixture.close()}
});
