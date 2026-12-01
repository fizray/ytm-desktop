import {test,expect} from '@playwright/test';
// @ts-expect-error shared JavaScript fixture
import {gaplessFixture} from './gapless-fixture.mjs';
test.use({baseURL:'http://127.0.0.1:5173'});
test('artist shelves keep categories and navigate full discography with params',async({page})=>{
 const fixture=await gaplessFixture(page);
 const artist={id:'UCfixture',browseId:'UCfixture',title:'Fixture artist',artist:'',kind:'artist',duration:0};
 const song={id:'abcdefghijk',title:'Top song',artist:'Fixture artist',kind:'song',duration:20};
 const albums=Array.from({length:15},(_,i)=>({id:`MPRE${i}`,browseId:`MPRE${i}`,title:`Album ${i}`,artist:'Fixture artist',kind:'album',duration:0}));
 const single={...albums[0],id:'MPREsingle',browseId:'MPREsingle',title:'Single EP'};
 let forwarded='';
 await page.route('**/api/browse?**',route=>{
  const query=new URL(route.request().url()).searchParams;
  const id=query.get('id');
  const shelves=id==='UCfixture'?[{title:'Top songs',items:[song]},{title:'Albums',items:albums,browseId:'FEmusic_artist_albums',params:'discography+token/='},{title:'Singles and EPs',items:[single]}]:[];
  if(id==='FEmusic_artist_albums')forwarded=query.get('params')||'';
  const items=id==='UCfixture'?[song,...albums,single]:id==='FEmusic_artist_albums'?albums:[artist];
  return route.fulfill({json:{title:'Artist fixture',items,shelves:id==='FEmusic_home'?[{title:'Artists',items:[artist]}]:shelves,personal:false}});
 });
 try{
  await page.goto('/');
  await page.getByRole('button',{name:'Buka Fixture artist',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Top songs',exact:true})).toBeVisible();
  await expect(page.getByRole('heading',{name:'Albums',exact:true})).toBeVisible();
  await expect(page.getByRole('heading',{name:'Singles and EPs',exact:true})).toBeVisible();
  await expect(page.locator('.music-card')).toHaveCount(16);
  await expect(page.locator('.track-identity strong')).toHaveText(['Top song']);await page.screenshot({path:'../artifacts/artist-shelves.png',fullPage:true});
  await page.getByRole('button',{name:'Lihat semua Albums',exact:true}).click();
  await expect.poll(()=>forwarded).toBe('discography+token/=');
  await expect(page.locator('.track-identity strong')).toHaveCount(15);
  await page.getByRole('button',{name:'Kembali',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Singles and EPs',exact:true})).toBeVisible();
  expect(fixture.starts).toHaveLength(0);
 }finally{await fixture.close()}
});
