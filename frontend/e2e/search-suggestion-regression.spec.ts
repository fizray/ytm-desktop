import {test,expect} from '@playwright/test';
// @ts-expect-error shared fixture is plain JavaScript
import {gaplessFixture} from './gapless-fixture.mjs';
test.use({baseURL:'http://127.0.0.1:5173'});

test('submitting a search closes suggestions and a late response cannot reopen them',async({page})=>{
 const f=await gaplessFixture(page);let release:(()=>void)|undefined,started:(()=>void)|undefined;
 const waiting=new Promise<void>(resolve=>{release=resolve}),requested=new Promise<void>(resolve=>{started=resolve});
 await page.route('**/api/suggest**',async route=>{started?.();await waiting;await route.fulfill({json:['Late suggestion']})});
 await page.route('**/api/search**',route=>route.fulfill({json:{title:'Search results',items:[f.tracks[0]],shelves:[],personal:false}}));
 try{
  await page.goto('/');const input=page.getByRole('textbox',{name:'Cari musik'});await input.fill('gap');await requested;
  await input.press('Enter');await expect(page.getByRole('listbox')).toHaveCount(0);await expect(page.locator('.track-row').first()).toContainText('Gapless A');
  release?.();await expect(page.getByRole('listbox')).toHaveCount(0);
 }finally{release?.();await f.close()}
});
