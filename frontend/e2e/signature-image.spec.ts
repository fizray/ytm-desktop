import {test,expect} from '@playwright/test';
// @ts-expect-error shared JavaScript fixture
import {gaplessFixture} from './gapless-fixture.mjs';
test.use({baseURL:'http://127.0.0.1:5173'});
test('saving signature settings clears input, preserves omitted key and refreshes artwork',async({page})=>{
 const fixture=await gaplessFixture(page);
 let saved:Record<string,unknown>={};
 let lookups=0;
 await page.route('**/api/artwork/preferences',route=>route.fulfill({json:{providers:['community'],disabled:{},appleMusic:{configured:false},signature:{configured:true,baseUrl:'https://signature.example'}}}));
 await page.route('**/api/artwork?**',route=>{lookups++;return route.fulfill({json:{result:{},statuses:[{provider:'signature',state:'ok'}]}})});
 await page.route('**/api/artwork/signature',route=>{saved=route.request().postDataJSON();return route.fulfill({json:{configured:true}})});
 try{
  await page.goto('/');
  await page.getByRole('button',{name:'Pengaturan'}).last().click();
  await page.getByRole('tab',{name:'Artwork',exact:true}).click();
  await expect.poll(()=>lookups).toBeGreaterThan(0);
  const before=lookups;
  const key=page.getByLabel('API key (disimpan terenkripsi backend)',{exact:true});
  await key.fill('fixture-private-key');
  await page.getByRole('button',{name:'Simpan',exact:true}).last().click();
  await expect.poll(()=>saved.apiKey).toBe('fixture-private-key');
  await expect(key).toHaveValue('');
  await expect.poll(()=>lookups).toBeGreaterThan(before);
  await page.getByRole('button',{name:'Simpan',exact:true}).last().click();
  await expect.poll(()=>saved).not.toHaveProperty('apiKey');
  expect(fixture.starts).toHaveLength(0);
 }finally{await fixture.close()}
});
for(const format of ['png','svg'])test(`configured signature ${format} decodes through its authenticated proxy`,async({page})=>{
 const fixture=await gaplessFixture(page);
 const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=','base64');
 const imageBody=format==='svg'?Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10"/></svg>'):png;
 let imageRequests=0;
 const external:string[]=[];
 page.on('request',request=>{if(request.url().startsWith('https://signature.example'))external.push(request.url())});
 await page.route('**/api/artwork/preferences',route=>route.fulfill({json:{providers:['community'],disabled:{},appleMusic:{configured:false},signature:{configured:true,baseUrl:'https://signature.example'}}}));
 await page.route('**/api/artwork?**',route=>route.fulfill({json:{result:{signatureUrl:`https://signature.example/logo.${format}`},statuses:[{provider:'signature',state:'ok'}]}}));
 await page.route('**/api/artwork/signature/image?**',route=>{imageRequests++;expect(new URL(route.request().url()).searchParams.get('url')).toBe(`https://signature.example/logo.${format}`);expect(route.request().headers()['x-ytm-client']).toBe('desktop');return route.fulfill({contentType:format==='svg'?'image/svg+xml':'image/png',body:imageBody})});
 try{
  await page.goto('/');
  await page.getByRole('button',{name:'Pengaturan'}).last().click();
  await page.getByRole('tab',{name:'Artwork',exact:true}).click();
  const image=page.getByRole('img',{name:'Signature service',exact:true});
  await expect(image).toBeVisible();
  await expect.poll(()=>image.evaluate((element:HTMLImageElement)=>element.complete&&element.naturalWidth>0)).toBe(true);
  expect(imageRequests).toBeGreaterThanOrEqual(1);
  expect(external).toEqual([]);
  expect(fixture.starts).toHaveLength(0);
 }finally{await fixture.close()}
});
