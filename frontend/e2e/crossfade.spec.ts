import {test,expect} from '@playwright/test';
// @ts-expect-error shared fixture
import {gaplessFixture} from './gapless-fixture.mjs';
test.use({baseURL:'http://127.0.0.1:5173'});
test('crossfade hands the same queue session to the warmed next track',async({page})=>{
 test.skip(true,'BLOCKED: the second HTML audio element can remain playing after cancellation; crossfade stays disabled until the handoff race is fixed.');
 const f=await gaplessFixture(page);
 await page.route('**/api/preferences',route=>route.fulfill({json:{version:1,hiddenShelves:[],hideVideos:false,musicOnly:false,theme:'system',font:'system',reduceMotion:false,playerMode:'full',language:'id',crossfadeSeconds:1,audioCacheBytes:536870912,imageCacheBytes:134217728}}));
 try{await page.goto('/');await page.getByRole('button',{name:'Putar',exact:true}).click();await expect.poll(()=>f.starts.length).toBe(1);await expect.poll(()=>f.requests.some(x=>x?.includes('gapless___B'))).toBe(true);await expect.poll(()=>page.locator('audio[data-active="true"]').evaluate(a=>a.readyState),{timeout:10000}).toBeGreaterThanOrEqual(3);await page.locator('audio[data-active="true"]').evaluate(a=>{a.currentTime=2.25;a.dispatchEvent(new Event('timeupdate'))});await expect(page.locator('.player-track strong')).toHaveText('Gapless B',{timeout:5000});await expect.poll(()=>f.starts.length).toBe(2);expect(f.starts.map(x=>x.id)).toEqual(['gapless___A','gapless___B']);expect(await page.locator('audio[data-active="false"]').evaluate(a=>a.paused)).toBe(true)}finally{await f.close()}
});
