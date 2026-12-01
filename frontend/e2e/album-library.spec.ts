import {test,expect} from '@playwright/test';
// @ts-expect-error shared JavaScript fixture
import {gaplessFixture} from './gapless-fixture.mjs';
test.use({baseURL:'http://127.0.0.1:5173'});

test('album library saves and removes the album using its browse identity',async({page})=>{
 const fixture=await gaplessFixture(page);
 await page.route('**/api/listen-again/pins**',route=>route.fulfill({json:{known:true,items:[]}}));
 let saved=false;
 const requests:unknown[]=[];
 await page.route('**/api/status',route=>route.fulfill({json:{google:{connected:true,name:'Fixture'},lastfm:{},history:{},version:'fixture'}}));
 await page.route('**/api/search?**',route=>route.fulfill({json:{title:'Search',items:[{id:'MPREfixture',browseId:'MPREfixture',title:'Fixture album',artist:'Artist',kind:'album',duration:0,librarySaved:saved}],shelves:[],personal:false}}));
 await page.route('**/api/album/library',route=>{const data=route.request().postDataJSON();requests.push(data);saved=data.saved;return route.fulfill({json:{accepted:true,confirmed:true,saved}})});
 try{
  await page.goto('/');await page.getByRole('textbox',{name:'Cari musik',exact:true}).fill('fixture');await page.getByRole('textbox',{name:'Cari musik',exact:true}).press('Enter');
  await page.getByRole('button',{name:'Menu Fixture album',exact:true}).click();await page.getByRole('menuitem',{name:'Simpan album',exact:true}).click();
  await expect(page.getByText('Album tersimpan di koleksi',{exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Menu Fixture album',exact:true}).click();await page.getByRole('menuitem',{name:'Hapus album dari koleksi',exact:true}).click();
  await expect(page.getByText('Album dihapus dari koleksi',{exact:true})).toBeVisible();
  expect(requests).toEqual([{browseId:'MPREfixture',saved:true},{browseId:'MPREfixture',saved:false}]);
  expect(fixture.starts).toHaveLength(0);
 }finally{await fixture.close()}
});

test('unknown album status allows either operation without claiming confirmation',async({page})=>{
 const fixture=await gaplessFixture(page);
 await page.route('**/api/listen-again/pins**',route=>route.fulfill({json:{known:true,items:[]}}));
 await page.route('**/api/status',route=>route.fulfill({json:{google:{connected:true,name:'Fixture'},lastfm:{},history:{},version:'fixture'}}));
 await page.route('**/api/search?**',route=>route.fulfill({json:{title:'Search',items:[{id:'MPREfixture',title:'Fixture album',artist:'Artist',kind:'album',duration:0}],shelves:[],personal:false}}));
 await page.route('**/api/album/library',route=>route.fulfill({json:{accepted:true,confirmed:false}}));
 try{
  await page.goto('/');await page.getByRole('textbox',{name:'Cari musik',exact:true}).fill('fixture');await page.getByRole('textbox',{name:'Cari musik',exact:true}).press('Enter');
  await page.getByRole('button',{name:'Menu Fixture album',exact:true}).click();
  await expect(page.getByRole('menuitem',{name:'Simpan album',exact:true})).toBeVisible();
  await page.getByRole('menuitem',{name:'Hapus album dari koleksi',exact:true}).click();
  await expect(page.getByText('Permintaan album diterima, tetapi status koleksi belum terkonfirmasi.',{exact:true})).toBeVisible();
  await expect(page.getByText('Album dihapus dari koleksi',{exact:true})).toHaveCount(0);
 }finally{await fixture.close()}
});
