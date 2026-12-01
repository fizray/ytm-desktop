import {test,expect} from '@playwright/test';
// @ts-expect-error shared JavaScript fixture
import {gaplessFixture} from './gapless-fixture.mjs';
test.use({baseURL:'http://127.0.0.1:5173'});

test('playlist moves preserve duplicate occurrences and require a known successor',async({page})=>{
 const fixture=await gaplessFixture(page);
 let items=[{...fixture.tracks[0],title:'First occurrence',setVideoId:'set-one'},{...fixture.tracks[0],title:'Second occurrence',setVideoId:'set-two'},{...fixture.tracks[1],title:'Third song',setVideoId:'set-three'}];
 let more=true;
 const moves:unknown[]=[];
 const playlist={id:'PLfixture',browseId:'VLPLfixture',title:'Fixture playlist',artist:'Fixture',kind:'playlist',duration:0};
 await page.route('**/api/state',route=>route.request().method()==='GET'?route.fulfill({json:{...fixture.state,queue:[items[0]]}}):route.fulfill({json:{ok:true}}));
 await page.route('**/api/status',route=>route.fulfill({json:{google:{connected:true,name:'Fixture'},lastfm:{},history:{},version:'fixture'}}));
 await page.route('**/api/listen-again/pins**',route=>route.fulfill({json:{known:true,items:[]}}));
 await page.route('**/api/search?**',route=>route.fulfill({json:{title:'Search',items:[playlist],shelves:[],personal:false}}));
 await page.route('**/api/browse?id=VLPLfixture',route=>route.fulfill({json:{title:'Playlist',items,shelves:[],personal:true,...(more?{continuation:'more'}:{})}}));
 await page.route('**/api/continue?**',route=>{const overlap=items[items.length-1];const next={...fixture.tracks[2],title:'Fourth song',setVideoId:'set-four'};items=[...items,next];more=false;return route.fulfill({json:{items:[overlap,next],shelves:[],personal:true}})});
 await page.route('**/api/playlist/reorder',route=>{
  const body=route.request().postDataJSON();moves.push(body);
  const moving=items.find(item=>item.setVideoId===body.setVideoId)!;items=items.filter(item=>item!==moving);
  const before=body.beforeSetVideoId?items.findIndex(item=>item.setVideoId===body.beforeSetVideoId):items.length;items.splice(before,0,moving);
  return route.fulfill({json:{ok:true}});
 });
 const menu=(title:string)=>page.getByRole('button',{name:`Menu ${title}`,exact:true}).click();
 try{
  await page.goto('/');await page.getByRole('textbox',{name:'Cari musik',exact:true}).fill('fixture');await page.getByRole('textbox',{name:'Cari musik',exact:true}).press('Enter');
  await page.locator('.track-identity').filter({hasText:'Fixture playlist'}).click();
  await expect(page.locator('.track-row')).toHaveCount(3);
  await menu('Second occurrence');await expect(page.getByRole('menuitem',{name:'Pindah ke bawah di playlist',exact:true})).toBeDisabled();await page.keyboard.press('Escape');
  await page.getByRole('button',{name:'Muat lebih banyak',exact:true}).click();await expect(page.locator('.track-row')).toHaveCount(4);
  await menu('Second occurrence');await page.getByRole('menuitem',{name:'Pindah ke bawah di playlist',exact:true}).click();
  await expect(page.locator('.track-identity strong')).toHaveText(['First occurrence','Third song','Second occurrence','Fourth song']);
  expect(moves[0]).toEqual({playlistId:'VLPLfixture',setVideoId:'set-two',beforeSetVideoId:'set-four'});
  await menu('Second occurrence');await page.getByRole('menuitem',{name:'Pindah ke atas di playlist',exact:true}).click();
  await expect(page.locator('.track-identity strong')).toHaveText(['First occurrence','Second occurrence','Third song','Fourth song']);
  await menu('Third song');await page.getByRole('menuitem',{name:'Pindah ke bawah di playlist',exact:true}).click();
  await expect(page.locator('.track-identity strong')).toHaveText(['First occurrence','Second occurrence','Fourth song','Third song']);
  expect(moves[1]).toEqual({playlistId:'VLPLfixture',setVideoId:'set-two',beforeSetVideoId:'set-three'});
  expect(moves[2]).toEqual({playlistId:'VLPLfixture',setVideoId:'set-three',beforeSetVideoId:''});
  await page.getByRole('button',{name:'Buka antrean',exact:true}).click();
  await page.getByRole('complementary',{name:'Antrean pemutaran',exact:true}).getByRole('button',{name:'Menu First occurrence',exact:true}).click();
  await expect(page.getByRole('menuitem',{name:'Pindah ke atas di playlist',exact:true})).toHaveCount(0);
  await expect(page.getByRole('menuitem',{name:'Pindah ke atas',exact:true})).toBeVisible();
  expect(fixture.starts).toHaveLength(0);
 }finally{await fixture.close()}
});
