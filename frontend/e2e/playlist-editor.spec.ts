import {test,expect} from '@playwright/test';
// @ts-expect-error shared JavaScript fixture
import {gaplessFixture} from './gapless-fixture.mjs';
test.use({baseURL:'http://127.0.0.1:5173'});

test('playlist creation chooses privacy and retains the form on rejection',async({page})=>{
 const fixture=await gaplessFixture(page);
 const sent:unknown[]=[];
 await page.route('**/api/status',route=>route.fulfill({json:{google:{connected:true,name:'Fixture'},lastfm:{},history:{},version:'fixture'}}));
 await page.route('**/api/listen-again/pins**',route=>route.fulfill({json:{known:true,items:[]}}));
 await page.route('**/api/browse?id=FEmusic_liked_playlists',route=>route.fulfill({json:{title:'Library',items:[],shelves:[],personal:true}}));
 await page.route('**/api/playlist/create',route=>{sent.push(route.request().postDataJSON());return sent.length===1?route.fulfill({status:502,json:{error:'Fixture rejected save'}}):route.fulfill({json:{playlistId:'PLfixture'}})});
 try{
  await page.goto('/');await page.getByRole('navigation').getByRole('button',{name:'Koleksi',exact:true}).click();
  await page.getByRole('button',{name:'Buat playlist',exact:true}).click();
  const dialog=page.getByRole('dialog');
  await dialog.getByRole('textbox',{name:'Nama playlist',exact:true}).fill('  Fixture playlist  ');
  await dialog.getByRole('textbox',{name:'Deskripsi',exact:true}).fill('Fixture description');
  await dialog.getByRole('combobox',{name:'Privasi',exact:true}).click();await page.getByRole('option',{name:'Publik',exact:true}).click();
  await dialog.screenshot({path:'../artifacts/playlist-editor-form.png'});
  await dialog.getByRole('button',{name:'Buat',exact:true}).click();
  await expect(dialog.getByRole('alert')).toContainText('Fixture rejected save');
  await expect(dialog.getByRole('textbox',{name:'Nama playlist',exact:true})).toHaveValue('  Fixture playlist  ');
  await dialog.getByRole('button',{name:'Buat',exact:true}).click();await expect(dialog).toHaveCount(0);
  expect(sent).toEqual([{title:'Fixture playlist',description:'Fixture description',privacy:'PUBLIC'},{title:'Fixture playlist',description:'Fixture description',privacy:'PUBLIC'}]);
  expect(fixture.starts).toHaveLength(0);
 }finally{await fixture.close()}
});

test('playlist editor preserves unknown privacy and confirms deletion in-app',async({page})=>{
 const fixture=await gaplessFixture(page);
 let title='Fixture playlist',deleted=false;
 const edits:unknown[]=[];let deletions=0;
 await page.route('**/api/status',route=>route.fulfill({json:{google:{connected:true,name:'Fixture'},lastfm:{},history:{},version:'fixture'}}));
 await page.route('**/api/listen-again/pins**',route=>route.fulfill({json:{known:true,items:[]}}));
 await page.route('**/api/browse?id=FEmusic_liked_playlists',route=>{
  const items=deleted?[]:[{id:'VLPLfixture',browseId:'VLPLfixture',title,artist:'Fixture',kind:'playlist',duration:0}];
  return route.fulfill({json:{title:'Library',items,shelves:[{title:'Playlists',items}],personal:true}});
 });
 await page.route('**/api/playlist',route=>{const body=route.request().postDataJSON();edits.push(body);title=body.title;return route.fulfill({json:{ok:true}})});
 await page.route('**/api/playlist?id=**',route=>{deletions++;deleted=true;return route.fulfill({json:{ok:true}})});
 const menu=()=>page.getByRole('button',{name:`Menu ${title}`,exact:true}).click();
 try{
  await page.goto('/');await page.getByRole('navigation').getByRole('button',{name:'Koleksi',exact:true}).click();
  await menu();await page.getByRole('menuitem',{name:'Edit playlist',exact:true}).click();
  let dialog=page.getByRole('dialog');
  await expect(dialog.getByRole('combobox',{name:'Privasi',exact:true})).toHaveValue('Tidak diubah');
  await dialog.getByRole('textbox',{name:'Nama playlist',exact:true}).fill('New title');
  await dialog.getByRole('button',{name:'Simpan',exact:true}).click();await expect(dialog).toHaveCount(0);
  await expect(page.locator('.music-card')).toContainText('New title');
  expect(edits).toEqual([{playlistId:'VLPLfixture',title:'New title'}]);
  await menu();await page.getByRole('menuitem',{name:'Edit playlist',exact:true}).click();dialog=page.getByRole('dialog');
  await dialog.getByRole('combobox',{name:'Privasi',exact:true}).click();await page.getByRole('option',{name:'Tidak tercantum',exact:true}).click();
  await dialog.getByRole('button',{name:'Simpan',exact:true}).click();await expect(dialog).toHaveCount(0);
  expect(edits[1]).toEqual({playlistId:'VLPLfixture',title:'New title',privacy:'UNLISTED'});
  await menu();await page.getByRole('menuitem',{name:'Hapus playlist',exact:true}).click();dialog=page.getByRole('dialog');
  await dialog.getByRole('button',{name:'Batal',exact:true}).click();expect(deletions).toBe(0);
  await menu();await page.getByRole('menuitem',{name:'Hapus playlist',exact:true}).click();dialog=page.getByRole('dialog');
  await dialog.getByRole('button',{name:'Hapus playlist',exact:true}).click();await expect(dialog).toHaveCount(0);
  await expect(page.locator('.music-card')).toHaveCount(0);expect(deletions).toBe(1);
  expect(fixture.starts).toHaveLength(0);
 }finally{await fixture.close()}
});

test('playlist creation is disabled while logged out',async({page})=>{
 const fixture=await gaplessFixture(page);
 try{
  await page.goto('/');await page.getByRole('navigation').getByRole('button',{name:'Koleksi',exact:true}).click();
  await expect(page.getByRole('button',{name:'Buat playlist',exact:true})).toBeDisabled();
  await expect(page.getByRole('dialog')).toHaveCount(0);
 }finally{await fixture.close()}
});
