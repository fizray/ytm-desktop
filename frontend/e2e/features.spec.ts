import {test,expect} from '@playwright/test';
// @ts-expect-error shared JavaScript test fixture
import {gaplessFixture} from './gapless-fixture.mjs';
test.use({baseURL:'http://127.0.0.1:5173'});

test('full and compact player layouts keep one audio session active',async({page})=>{
 const f=await gaplessFixture(page);
 try{await page.goto('/');await page.getByRole('button',{name:'Putar',exact:true}).click();await expect.poll(()=>f.starts.length).toBe(1);
  const audio=page.locator('audio[data-active="true"]');
  await audio.evaluate(media=>{media.playbackRate=0.1});
  await expect(page.locator('.player-track strong')).toHaveText('Gapless A');
  await expect(page.locator('.full-player-stage')).toBeVisible();await page.screenshot({path:'../artifacts/full-player.png'});const settings=page.getByRole('button',{name:'Pengaturan'}).last();await settings.click();await page.getByRole('tab',{name:'Pemutaran'}).click();await page.getByRole('combobox',{name:'Mode player'}).click();await page.getByRole('option',{name:'Ringkas'}).click();await page.keyboard.press('Escape');
  await expect(page.locator('.app-shell')).toHaveClass(/player-compact/);await expect(page.locator('.queue-panel')).toHaveCount(0);await page.getByRole('button',{name:'Buka pemutar penuh'}).click();await expect(page.locator('.full-player-stage')).toBeVisible();await expect(page.locator('.queue-item').first()).toBeVisible();await page.screenshot({path:'../artifacts/compact-player.png'});expect(f.starts).toHaveLength(1);await expect(page.locator('.player-track strong')).toHaveText('Gapless A');expect(await audio.evaluate(media=>media===document.querySelector('audio[data-active="true"]'))).toBe(true);
 }finally{await f.close()}
});

test('fullscreen control enters and exits document fullscreen without replacing audio',async({page})=>{
 const f=await gaplessFixture(page);
 try{await page.goto('/');await page.getByRole('button',{name:'Putar',exact:true}).click();await expect.poll(()=>f.starts.length).toBe(1);await page.getByRole('button',{name:'Opsi pemutar lainnya'}).click();await page.getByRole('menuitem',{name:'Layar penuh'}).click();await expect.poll(()=>page.evaluate(()=>!!document.fullscreenElement)).toBe(true);await page.getByRole('button',{name:'Opsi pemutar lainnya'}).click();await page.getByRole('menuitem',{name:'Layar penuh'}).click();await expect.poll(()=>page.evaluate(()=>!!document.fullscreenElement)).toBe(false);expect(f.starts).toHaveLength(1)}finally{await f.close()}
});
