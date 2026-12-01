import {test,expect} from '@playwright/test';
// @ts-expect-error shared JavaScript fixture
import {gaplessFixture} from './gapless-fixture.mjs';
test.use({baseURL:'http://127.0.0.1:5173'});
test('metered artwork disables active motion and lookups and labels community as supported',async({page})=>{
 const fixture=await gaplessFixture(page);
 let metered=false,lookups=0;
 await page.route('**/api/preferences',route=>{if(route.request().method()==='PUT')metered=route.request().postDataJSON().artworkMetered;return route.fulfill({json:{version:1,artworkMetered:metered,artworkDisableOnMetered:true}})});
 await page.route('**/api/artwork/preferences',route=>route.fulfill({json:{providers:['community'],disabled:{},appleMusic:{configured:false},signature:{configured:false},metered}}));
 await page.route('**/api/artwork?**',route=>{lookups++;return route.fulfill({json:{result:{motionUrl:'https://motion.invalid/motion.mp4'},statuses:[{provider:'community',state:'ok'}]}})});
 await page.route('https://motion.invalid/motion.mp4',route=>route.fulfill({contentType:'video/mp4',body:''}));
 try{
  await page.goto('/');
  await page.getByRole('button',{name:'Pengaturan'}).last().click();
  await page.getByRole('tab',{name:'Artwork',exact:true}).click();
  await expect(page.locator('.artwork-motion')).toHaveCount(1);
  await expect(page.getByRole('switch',{name:'community enabled',exact:true})).toBeVisible();
  await expect(page.getByText('community · Provider ini belum didukung',{exact:true})).toHaveCount(0);
  const before=lookups;
  await page.getByRole('switch',{name:'Koneksi terukur',exact:true}).check();
  await expect(page.locator('.artwork-motion')).toHaveCount(0);
  await expect(page.getByText('artwork: metered-disabled',{exact:true})).toBeVisible();
  await expect.poll(()=>metered).toBe(true);
  expect(lookups).toBe(before);
  await page.getByRole('switch',{name:'Koneksi terukur',exact:true}).uncheck();
  await expect(page.locator('.artwork-motion')).toHaveCount(1);
  expect(lookups).toBeGreaterThan(before);
  expect(fixture.starts).toHaveLength(0);
 }finally{await fixture.close()}
});
