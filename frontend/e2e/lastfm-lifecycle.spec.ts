import {test,expect} from '@playwright/test';
// @ts-expect-error shared JavaScript fixture
import {gaplessFixture} from './gapless-fixture.mjs';
test.use({baseURL:'http://127.0.0.1:5173'});

for(const initiallyConnected of [true,false])test(`Last.fm held queue survives partial disconnect and remains clearable, connected=${initiallyConnected}`,async({page})=>{
 const fixture=await gaplessFixture(page);
 let connected=initiallyConnected,pending=2,held=1,calls=0,error='';
 await page.route('**/api/status',route=>route.fulfill({json:{google:{connected:false,name:''},lastfm:{configured:true,connected,user:'Fixture',paused:false,pending,held,error},history:{},version:'fixture'}}));
 await page.route('**/api/lastfm/disconnect',route=>{
  calls++;connected=false;
  if(calls===1){held=2;error='Queue persistence failed';return route.fulfill({status:500,json:{error}})}
  pending=0;held=0;error='';return route.fulfill({json:{ok:true}});
 });
 try{
  await page.goto('/');await page.getByRole('button',{name:'Pengaturan',exact:true}).last().click();await page.getByRole('tab',{name:'Last.fm',exact:true}).click();
  await expect(page.getByText('1 kiriman ditahan',{exact:true})).toBeVisible();
  const clear=page.getByRole('button',{name:'Putuskan akun dan hapus pengiriman tertunda',exact:true});
  await clear.click();await expect(page.getByText('2 kiriman ditahan',{exact:true})).toBeVisible();
  await expect(clear).toBeEnabled();
  await clear.click();await expect(clear).toHaveCount(0);await expect.poll(()=>calls).toBe(2);
  await expect(page.getByText('2 kiriman ditahan',{exact:true})).toHaveCount(0);
  expect(fixture.starts).toHaveLength(0);
 }finally{await fixture.close()}
});
