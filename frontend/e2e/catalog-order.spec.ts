import {test,expect} from '@playwright/test';
// @ts-expect-error shared JavaScript fixture
import {gaplessFixture} from './gapless-fixture.mjs';
test.use({baseURL:'http://127.0.0.1:5173'});

test('search relevance and collection track order follow the provider',async({page})=>{
 const fixture=await gaplessFixture(page,{long:true});
 const tracks=[{id:'zzzzzzzzzzz',title:'Z first',artist:'Artist',kind:'song',duration:20},{id:'aaaaaaaaaaa',title:'A second',artist:'Artist',kind:'song',duration:20}];
 const collection={id:'collection',browseId:'VLfixture',title:'Collection',artist:'Artist',kind:'playlist',duration:0};
 await page.route('**/api/search?**',route=>route.fulfill({json:{title:'Search',items:[tracks[0],collection,tracks[1]],shelves:[],personal:false}}));
 await page.route('**/api/browse?id=VLfixture',route=>route.fulfill({json:{title:'Collection',items:tracks,shelves:[],personal:false}}));
 try{
  await page.goto('/');
  await page.getByRole('textbox',{name:'Cari musik',exact:true}).fill('fixture');
  await page.getByRole('textbox',{name:'Cari musik',exact:true}).press('Enter');
  await expect(page.locator('.track-identity strong')).toHaveText(['Z first','Collection','A second']);
  await page.locator('.track-identity').filter({hasText:'Collection'}).click();
  await expect(page.locator('.track-identity strong')).toHaveText(['Z first','A second']);
  expect(fixture.starts).toHaveLength(0);
 }finally{await fixture.close()}
});

test('library sorting covers every loaded card instead of truncating the shelf',async({page})=>{
 const fixture=await gaplessFixture(page);
 await page.route('**/api/listen-again/pins**',route=>route.fulfill({json:{known:true,items:[]}}));
 await page.route('**/api/preferences',route=>route.fulfill({json:{version:1,hiddenShelves:['Collection']}}));
 const items=Array.from({length:15},(_,index)=>({id:`playlist-${index}`,browseId:`VL${index}`,title:`Playlist ${String(15-index).padStart(2,'0')}`,artist:'Artist',kind:'playlist',duration:0}));
 await page.route('**/api/status',route=>route.fulfill({json:{google:{connected:true,name:'Fixture'},lastfm:{configured:false,connected:false,paused:false,pending:0},history:{},version:'fixture'}}));
 await page.route('**/api/browse?id=FEmusic_liked_playlists',route=>route.fulfill({json:{title:'Library',items,shelves:[{title:'Collection',items}],personal:true}}));
 try{
  await page.goto('/');
  await page.getByRole('navigation').getByRole('button',{name:'Koleksi',exact:true}).click();
  await expect(page.locator('.music-card')).toHaveCount(15);
  await expect(page.locator('.music-card .card-copy > button:first-child')).toHaveText([...items.map(item=>item.title)].sort());
  await page.getByRole('combobox',{name:'Tata letak koleksi'}).click();
  await page.getByRole('option',{name:'Grid',exact:true}).click();
  await expect(page.locator('.music-card')).toHaveCount(15);
  expect(fixture.starts).toHaveLength(0);
 }finally{await fixture.close()}
});
