import {test,expect} from '@playwright/test';
// @ts-expect-error shared JavaScript fixture
import {gaplessFixture} from './gapless-fixture.mjs';
test.use({baseURL:'http://127.0.0.1:5173'});

for(const failed of [false,true])test(`navigation discards stale continuation ${failed?'errors':'items'} with a reused token`,async({page})=>{
 const fixture=await gaplessFixture(page);
 const track=(id:string,title:string)=>({id,title,artist:'Fixture',kind:'song',duration:3});
 let release=()=>{};
 const held=new Promise<void>(resolve=>{release=resolve});
 let calls=0;
 await page.route('**/api/search?**',route=>{
  const title=new URL(route.request().url()).searchParams.get('q')==='first'?'First page':'Second page';
  return route.fulfill({json:{title,items:[track('abcdefghijk',title)],shelves:[],personal:false,continuation:'shared-token'}});
 });
 await page.route('**/api/continue?**',async route=>{
  const request=++calls;
  if(request===1)await held;
  await route.fulfill(request===1&&failed?{status:503,json:{error:'Old continuation failed'}}:{json:{title:'More',items:[track('lmnopqrstuv',request===1?'Obsolete item':'Current continuation')],shelves:[],personal:false}}).catch(()=>{});
 });
 try{
  await page.goto('/');
  const search=page.getByRole('textbox',{name:'Cari musik',exact:true});
  await search.fill('first');await search.press('Enter');
  await expect(page.locator('.track-identity strong')).toHaveText(['First page']);
  await page.getByRole('button',{name:'Muat lebih banyak',exact:true}).click();
  await expect.poll(()=>calls).toBe(1);
  await search.fill('second');await search.press('Enter');
  await expect(page.locator('.track-identity strong')).toHaveText(['Second page']);
  release();
  await expect(page.getByRole('button',{name:'Muat lebih banyak',exact:true})).toBeEnabled();
  await page.waitForTimeout(150);
  await expect(page.getByText('Old continuation failed',{exact:true})).toHaveCount(0);
  await expect(page.locator('.track-identity strong')).toHaveText(['Second page']);
  await page.getByRole('button',{name:'Muat lebih banyak',exact:true}).click();
  await expect(page.locator('.track-identity strong')).toHaveText(['Second page','Current continuation']);
  expect(fixture.starts).toHaveLength(0);
 }finally{release();await fixture.close()}
});
