import {test, expect} from '@playwright/test';
// @ts-expect-error Shared fixture is plain JavaScript.
import {gaplessFixture} from './gapless-fixture.mjs';
test.use({baseURL:'http://127.0.0.1:5173'});

test('manual addition survives a context switch and reload stays paused', async ({page})=>{
  const f=await gaplessFixture(page);
  try {
    await page.goto('/');
    await page.getByRole('button',{name:'Menu Gapless B'}).first().click();
    await page.getByRole('menuitem',{name:'Tambahkan ke antrean',exact:true}).click();
    await page.getByRole('button',{name:'Putar Gapless C',exact:true}).first().click();
    await expect.poll(()=>f.state.queue.filter((x:{queueSource?:string})=>x.queueSource==='manual').length).toBe(1);
    await expect.poll(()=>f.state.queue[f.state.index]?.id).toBe('gapless___C');
    expect(f.state.queue[f.state.index+1].id).toBe('gapless___B');
    await page.reload();
    await expect(page.locator('.player-track strong')).toHaveText('Gapless C');
    expect(await page.locator('audio[data-active="true"]').evaluate((a:HTMLAudioElement)=>a.paused)).toBe(true);
    await page.getByRole('button',{name:'Buka pemutar penuh',exact:true}).click();
    await expect(page.locator('.queue-item').last()).toContainText('Gapless B');
  } finally {await f.close();}
});

test('manual queue reorder survives reload and keeps active song paused', async ({page})=>{
  const f=await gaplessFixture(page);
  try {
    await page.goto('/');
    await page.getByRole('button',{name:'Menu Gapless C'}).first().click();
    await page.getByRole('menuitem',{name:'Putar berikutnya',exact:true}).click();
    await expect(page.getByRole('menuitem',{name:'Putar berikutnya',exact:true})).toHaveCount(0);
    await page.getByRole('button',{name:'Menu Gapless B'}).first().click();
    await page.getByRole('menuitem',{name:'Putar berikutnya',exact:true}).click();
    await expect.poll(()=>f.state.queue.slice(1,3).map((x:{id:string})=>x.id)).toEqual(['gapless___B','gapless___C']);
    await page.getByRole('button',{name:'Buka pemutar penuh',exact:true}).click();
    const queue=page.locator('.full-player-screen');
    await queue.getByRole('button',{name:'Menu Gapless C'}).first().click();
    await page.getByRole('menuitem',{name:'Pindah ke atas',exact:true}).click();
    await expect.poll(()=>f.state.queue.slice(1,3).map((x:{id:string})=>x.id)).toEqual(['gapless___C','gapless___B']);
    await page.reload();
    await page.getByRole('button',{name:'Buka pemutar penuh',exact:true}).click();
    await expect(queue.locator('.queue-item').nth(1)).toContainText('Gapless C');
    await expect(queue.locator('.queue-item').nth(2)).toContainText('Gapless B');
    expect(await page.locator('audio[data-active="true"]').evaluate((a:HTMLAudioElement)=>a.paused)).toBe(true);
  } finally {await f.close();}
});

test('radio does not replay songs already heard or suggested in this session', async ({page})=>{
  const f=await gaplessFixture(page,{autoplay:true,radioItems:(n:number,tracks:any[])=>n===1?[tracks[1],tracks[1]]:[tracks[0],tracks[1],tracks[2],tracks[2]]});
  try {
    await page.goto('/');
    await page.getByRole('button',{name:'Putar',exact:true}).click();
    await expect.poll(()=>f.starts.length,{timeout:13000}).toBeGreaterThanOrEqual(3);
    expect(f.starts.slice(0,3).map((x:{id:string})=>x.id)).toEqual(['gapless___A','gapless___B','gapless___C']);
  } finally {await f.close();}
});

test('a delayed radio response cannot alter a newly selected context', async ({page})=>{
  let release = () => {};
  const held = new Promise<void>(resolve => { release = resolve; });
  const f=await gaplessFixture(page,{
    autoplay:true,
    radioWait:(n:number)=>n===1?held:Promise.resolve(),
    radioItems:(n:number,tracks:Array<{id:string}>)=>n===1?[{...tracks[1],id:'stale-radio',title:'Stale radio'}]:[],
  });
  try {
    await page.goto('/');
    await page.getByRole('button',{name:'Putar',exact:true}).click();
    await expect.poll(()=>f.radioCalls).toBeGreaterThanOrEqual(1);
    await page.getByRole('button',{name:'Tutup pemutar penuh'}).click();
    await page.getByRole('button',{name:'Putar Gapless C',exact:true}).first().click();
    await expect(page.locator('.player-track strong')).toHaveText('Gapless C');
    release();
    await page.waitForTimeout(1000);
    expect(f.state.queue.map((x:{id:string})=>x.id)).not.toContain('stale-radio');
  } finally {release();await f.close();}
});

test('a delayed Next radio response cannot replace a newly selected song', async ({page})=>{
  let release = () => {};
  const held = new Promise<void>(resolve => { release = resolve; });
  const f=await gaplessFixture(page,{
    autoplay:true,
    radioFailure:(n:number)=>n===1,
    radioWait:(n:number)=>n===2?held:Promise.resolve(),
    radioItems:(n:number,tracks:Array<{id:string}>)=>n===2?[{...tracks[1],id:'stale-next',title:'Stale Next'}]:[],
  });
  try {
    await page.goto('/');
    await page.getByRole('button',{name:'Putar',exact:true}).click();
    await expect.poll(()=>f.radioCalls).toBe(1);
    await page.getByRole('button',{name:'Lagu berikutnya',exact:true}).click();
    await expect.poll(()=>f.radioCalls).toBe(2);
    await page.getByRole('button',{name:'Tutup pemutar penuh'}).click();
    await page.getByRole('button',{name:'Putar Gapless C',exact:true}).first().click();
    await expect(page.locator('.player-track strong')).toHaveText('Gapless C');
    release();
    await page.waitForTimeout(1000);
    await expect(page.locator('.player-track strong')).toHaveText('Gapless C');
    expect(f.state.queue.map((x:{id:string})=>x.id)).not.toContain('stale-next');
  } finally {release();await f.close();}
});

test('radio remembers prior suggestions when the collection changes', async ({page})=>{
  const f=await gaplessFixture(page,{
    autoplay:true,splitShelves:true,
    radioItems:(n:number,tracks:Array<{id:string}>)=>n===1?[tracks[1]]:[tracks[1],{...tracks[0],id:'fresh-radio',title:'Fresh radio'}],
  });
  try {
    await page.goto('/');
    await page.getByRole('button',{name:'Putar',exact:true}).click();
    await expect.poll(()=>f.state.queue.some((x:{id:string})=>x.id==='gapless___B')).toBe(true);
    await page.getByRole('button',{name:'Tutup pemutar penuh'}).click();
    await page.getByRole('button',{name:'Putar Gapless C',exact:true}).click();
    await expect(page.locator('.player-track strong')).toHaveText('Gapless C');
    await expect.poll(()=>f.starts.some((x:{id:string})=>x.id==='fresh-radio'),{timeout:10000}).toBe(true);
    expect(f.starts.some((x:{id:string})=>x.id==='gapless___B')).toBe(false);
  } finally {await f.close();}
});
