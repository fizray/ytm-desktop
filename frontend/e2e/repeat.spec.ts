import { test, expect } from '@playwright/test';
// @ts-expect-error Shared fixture is plain JavaScript.
import { gaplessFixture } from './gapless-fixture.mjs';

test.use({ baseURL: 'http://127.0.0.1:5173' });

test('repeat one survives multiple natural endings and manual Next escapes it', async ({page}) => {
  const f = await gaplessFixture(page);
  try {
    await page.goto('/');
    await page.getByRole('button', {name:'Repeat: off',exact:true}).click();
    await page.getByRole('button', {name:'Repeat: all',exact:true}).click();
    await page.getByRole('button', {name:'Putar',exact:true}).click();
    await expect.poll(() => f.starts.length, {timeout:16000}).toBeGreaterThanOrEqual(3);
    expect(f.starts.slice(0,3).map((x:{id:string}) => x.id)).toEqual(['gapless___A','gapless___A','gapless___A']);
    await page.getByRole('button', {name:'Lagu berikutnya',exact:true}).click();
    await expect(page.locator('.player-track strong')).toHaveText('Gapless B');
  } finally { await f.close(); }
});

test('shuffle toggles preserve active position and do not create another playback session', async ({page}) => {
  const f = await gaplessFixture(page);
  try {
    await page.goto('/');
    await page.getByRole('button', {name:'Putar',exact:true}).click();
    await expect.poll(() => f.starts.length).toBe(1);
    await page.getByRole('button', {name:'Acak',exact:true}).click();
    await expect(page.getByRole('button', {name:'Acak',exact:true})).toHaveAttribute('aria-pressed','true');
    await page.getByRole('button', {name:'Acak',exact:true}).click();
    await expect(page.getByRole('button', {name:'Acak',exact:true})).toHaveAttribute('aria-pressed','false');
    expect(f.starts).toHaveLength(1);
    await expect(page.locator('.player-track strong')).toHaveText('Gapless A');
  } finally { await f.close(); }
});

test('repeat all wraps the queue after the last song', async ({page}) => {
  const f = await gaplessFixture(page);
  try {
    await page.goto('/');
    await page.getByRole('button', {name:'Repeat: off',exact:true}).click();
    await page.getByRole('button', {name:'Putar',exact:true}).click();
    await expect.poll(() => f.starts.length, {timeout:18000}).toBeGreaterThanOrEqual(4);
    expect(f.starts.slice(0,4).map((x:{id:string}) => x.id)).toEqual(['gapless___A','gapless___B','gapless___C','gapless___A']);
  } finally { await f.close(); }
});
