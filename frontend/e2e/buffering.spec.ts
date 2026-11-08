import { test, expect } from "@playwright/test";
import { createServer, type ServerResponse } from "node:http";
import { readFileSync } from 'node:fs';

test.use({ baseURL: "http://127.0.0.1:5173" });
const A = {
  id: "testaudio_A",
  title: "Buffering regression A",
  artist: "Test fixture",
  duration: 60,
  kind: "song",
};
const B = { ...A, id: "testaudio_B", title: "Buffering regression B" };
const initial = {
  version: 1,
  queue: [A, B],
  index: 0,
  position: 0,
  volume: 0,
  autoplay: false,
  queueOpen: true,
  quality: "highest",
};

async function fixture(page: import("@playwright/test").Page, hold = false, rejectResolve = false) {
  const bytes = readFileSync(new URL('./fixtures/silence.mp3',import.meta.url));
  const requests: string[] = [];
  const resolves: string[] = [];
  const waiting: Array<() => void> = [];
  const server = createServer((req, res: ServerResponse) => {
    requests.push(req.url || "");
    const match = req.headers.range?.match(/bytes=(\d+)-(\d*)/);
    const start = match ? Number(match[1]) : 0;
    const end =
      match && match[2]
        ? Math.min(Number(match[2]), bytes.length - 1)
        : bytes.length - 1;
    res.writeHead(match ? 206 : 200, {
      "Content-Type": "audio/mpeg",
      "Content-Length": end - start + 1,
      "Accept-Ranges": "bytes",
      ...(match
        ? { "Content-Range": `bytes ${start}-${end}/${bytes.length}` }
        : {}),
    });
    const cut = Math.min(start + 4096, end + 1);
    res.write(bytes.subarray(start, cut));
    const finish = () => {
      if (!res.destroyed) res.end(bytes.subarray(cut, end + 1));
    };
    if (hold) waiting.push(finish);
    else finish();
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const address = server.address() as { port: number };
  let state = structuredClone(initial);
  await page.route("**/api/**", async (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname;
    let data: unknown = { ok: true };
    if (path === "/api/state") {
      if (route.request().method() === "PUT")
        state = route.request().postDataJSON();
      data = state;
    } else if (path === "/api/status")
      data = {
        google: { connected: false, name: "" },
        lastfm: {
          configured: false,
          connected: false,
          user: "",
          paused: false,
          pending: 0,
        },
        history: { status: "unverified", message: "Test fixture" },
        version: "test",
      };
    else if (path === "/api/browse" || path === "/api/search")
      data = {
        title: "Test music",
        shelves: [{ title: "Test fixture", items: [A, B] }],
        items: [A, B],
        personal: false,
      };
    else if (path === "/api/resolve") {
      const body = route.request().postDataJSON();
      resolves.push(body.id);
      if(rejectResolve){await route.fulfill({status:502,json:{error:"YouTube menolak stream audio yang tersedia"}});return}
      data = {
        url: `http://127.0.0.1:${address.port}/${body.id}.mp3`,
        mime: "audio/mpeg",
        bitrate: 128000,
        sampleRate: "8000",
        channels: 1,
        duration: 60,
      };
    } else if (path === "/api/playback/start") data = { id: "test-play" };
    await route.fulfill({ json: data });
  });
  return {
    requests,
    resolves,
    reject: (value: boolean) => { rejectResolve = value; },
    release: () => {
      hold = false;
      waiting.splice(0).forEach((f) => f());
    },
    close: async () => {
      server.closeAllConnections();
      await new Promise<void>((r) => server.close(() => r()));
    },
  };
}

async function captureMediaActions(page: import('@playwright/test').Page) {
  await page.addInitScript(()=>{
    (window as any).__mediaActions={};
    const set=navigator.mediaSession.setActionHandler.bind(navigator.mediaSession);
    navigator.mediaSession.setActionHandler=(action,handler)=>{
      (window as any).__mediaActions[action]=handler;
      set(action,handler);
    };
  });
}

test('media Play resumes externally paused audio after Next even when intent is already play',async({page})=>{
  const f=await fixture(page);
  try {
    await captureMediaActions(page);await page.goto('/');
    await page.getByRole('button',{name:'Putar',exact:true}).click();
    await expect.poll(()=>page.locator('audio[data-active="true"]').evaluate((a:HTMLAudioElement)=>a.currentTime)).toBeGreaterThan(.2);
    await page.evaluate(()=>(window as any).__mediaActions.nexttrack({action:'nexttrack'}));
    await expect(page.locator('.player-track strong')).toHaveText(B.title);
    await expect.poll(()=>page.locator('audio[data-active="true"]').evaluate((a:HTMLAudioElement)=>a.currentTime)).toBeGreaterThan(.2);
    const before=await page.locator('audio[data-active="true"]').evaluate((a:HTMLAudioElement)=>{a.pause();return a.currentTime});
    await page.evaluate(()=>(window as any).__mediaActions.play({action:'play'}));
    await expect.poll(()=>page.locator('audio[data-active="true"]').evaluate((a:HTMLAudioElement)=>a.currentTime),{timeout:3000}).toBeGreaterThan(before+.3);
  }finally{await f.close()}
});

test('media Stop keeps the loaded track and supports Play without mouse intervention',async({page})=>{
  const f=await fixture(page);
  try {
    await captureMediaActions(page);await page.goto('/');
    await page.getByRole('button',{name:'Putar',exact:true}).click();
    await expect.poll(()=>page.locator('audio[data-active="true"]').evaluate((a:HTMLAudioElement)=>a.currentTime)).toBeGreaterThan(.2);
    expect(await page.evaluate(()=>typeof (window as any).__mediaActions.stop)).toBe('function');
    await page.evaluate(()=>(window as any).__mediaActions.stop({action:'stop'}));
    await expect.poll(()=>page.locator('audio[data-active="true"]').evaluate((a:HTMLAudioElement)=>a.paused)).toBe(true);
    await expect(page.getByRole('button',{name:'Putar',exact:true})).toBeVisible();
    await page.evaluate(()=>(window as any).__mediaActions.play({action:'play'}));
    await expect.poll(()=>page.locator('audio[data-active="true"]').evaluate((a:HTMLAudioElement)=>a.currentTime)).toBeGreaterThan(.5);
  }finally{await f.close()}
});

test("one scrub commits one seek instead of seeking on every drag movement", async ({
  page,
}) => {
  const f = await fixture(page);
  try {
    await page.addInitScript(() => {
      const d = Object.getOwnPropertyDescriptor(
        HTMLMediaElement.prototype,
        "currentTime",
      )!;
      (window as any).__seeks = 0;
      Object.defineProperty(HTMLMediaElement.prototype, "currentTime", {
        ...d,
        set(value) {
          (window as any).__seeks++;
          d.set!.call(this, value);
        },
      });
    });
    await page.goto("/");
    await page.getByRole("button", { name: "Putar", exact: true }).click();
    await expect
      .poll(() =>
        page
          .locator("audio")
          .first()
          .evaluate((a: HTMLAudioElement) => a.currentTime),
      )
      .toBeGreaterThan(0.1);
    const box = await page
      .locator(".seek-row .mantine-Slider-root")
      .boundingBox();
    if (!box) throw new Error("Seek slider missing");
    await page.evaluate(() => {
      (window as any).__seeks = 0;
    });
    await page.mouse.move(box.x + box.width * 0.2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.7, box.y + box.height / 2, {
      steps: 16,
    });
    expect(await page.evaluate(() => (window as any).__seeks)).toBe(0);
    await page.mouse.up();
    await expect
      .poll(() => page.evaluate(() => (window as any).__seeks))
      .toBe(1);
  } finally {
    await f.close();
  }
});

for (const pauseBeforeRecovery of [false, true]) {
  test(`network recovery ${pauseBeforeRecovery ? "respects pause" : "resumes the selected track at its position"}`, async ({page}) => {
    const f = await fixture(page);
    try {
      await page.goto('/');
      await page.getByRole('button',{name:'Putar',exact:true}).click();
      await expect.poll(()=>page.locator('audio[data-active="true"]').evaluate((a:HTMLAudioElement)=>a.currentTime)).toBeGreaterThan(.2);
      await page.locator('audio[data-active="true"]').evaluate((a:HTMLAudioElement)=>{a.currentTime=20;});
      await expect.poll(()=>page.locator('audio[data-active="true"]').evaluate((a:HTMLAudioElement)=>a.currentTime)).toBeGreaterThan(20.2);
      f.reject(true);
      await page.evaluate(()=>{
        Object.defineProperty(navigator,'onLine',{configurable:true,get:()=>false});
        window.dispatchEvent(new Event('offline'));
        const a=document.querySelector('audio[data-active="true"]') as HTMLAudioElement;
        a.pause();
        a.dispatchEvent(new Event('error'));
      });
      if(pauseBeforeRecovery) {
        await page.getByRole('button',{name:'Pause',exact:true}).click();
        await expect(page.getByRole('button',{name:'Putar',exact:true})).toBeVisible();
      }
      const before=f.resolves.filter(id=>id===A.id).length;
      f.reject(false);
      await page.evaluate(()=>{
        Object.defineProperty(navigator,'onLine',{configurable:true,get:()=>true});
        window.dispatchEvent(new Event('online'));
      });
      if(pauseBeforeRecovery) {
        await page.waitForTimeout(1600);
        expect(f.resolves.filter(id=>id===A.id)).toHaveLength(before);
        expect(await page.locator('audio[data-active="true"]').evaluate((a:HTMLAudioElement)=>a.paused)).toBe(true);
      } else {
        await expect.poll(()=>f.resolves.filter(id=>id===A.id).length).toBeGreaterThan(before);
        await expect.poll(()=>page.locator('audio[data-active="true"]').evaluate((a:HTMLAudioElement)=>a.currentTime)).toBeGreaterThan(20.5);
      }
      await expect(page.locator('.player-track strong')).toHaveText(A.title);
    } finally {await f.close();}
  });
}

test('provider rejection retries with backoff, keeps the track and recovers online',async({page})=>{
 const f=await fixture(page,false,true);
 try{
  await page.goto('/');await page.getByRole('button',{name:'Putar',exact:true}).click();
  await expect.poll(()=>f.resolves.filter(id=>id===A.id).length,{timeout:12000}).toBe(4);
  await expect(page.getByText(/Lagu yang dipilih belum dapat dimuat/)).toBeVisible();
  await expect(page.locator('.player-track strong')).toHaveText(A.title);
  expect(f.resolves.filter(id=>id===A.id)).toHaveLength(4);
  expect(f.resolves.filter(id=>id===B.id)).toHaveLength(0);
  await expect(page.getByText('Lagu dilewati',{exact:true})).toHaveCount(0);
  f.reject(false);
  await page.evaluate(()=>window.dispatchEvent(new Event('online')));
  await expect.poll(()=>page.locator('audio[data-active="true"]').evaluate((a:HTMLAudioElement)=>a.currentTime),{timeout:6000}).toBeGreaterThan(.2);
 }finally{await f.close()}
});

test('media Stop cancels a pending resolve retry',async({page})=>{
 const f=await fixture(page,false,true);
 try{
  await captureMediaActions(page); await page.goto('/');
  await page.getByRole('button',{name:'Putar',exact:true}).click();
  await expect.poll(()=>f.resolves.length).toBe(1);
  await page.evaluate(()=>(window as any).__mediaActions.stop({action:'stop'}));
  await page.waitForTimeout(1800);
  expect(f.resolves).toEqual([A.id]);
  await expect(page.locator('.player-track strong')).toHaveText(A.title);
 }finally{await f.close()}
});

test("cancelled play promises do not consume retries or skip the current track", async ({
  page,
}) => {
  const f = await fixture(page);
  try {
    await page.addInitScript(() => {
      let attempts = 0;
      const play = HTMLMediaElement.prototype.play;
      HTMLMediaElement.prototype.play = function () {
        if (attempts++ < 2)
          return Promise.reject(
            new DOMException(
              "The play request was interrupted by a new load request.",
              "AbortError",
            ),
          );
        return play.call(this);
      };
    });
    await page.goto("/");
    await page.getByRole("button", { name: "Putar", exact: true }).click();
    await page.waitForTimeout(2200);
    await expect(page.locator(".player-track strong")).toHaveText(A.title);
    expect(f.resolves.filter((id) => id === A.id)).toHaveLength(1);
    await expect(page.getByText("Lagu dilewati", { exact: true })).toHaveCount(
      0,
    );
  } finally {
    await f.close();
  }
});

test("buffering remains on the track and the next track is actually preloaded", async ({
  page,
}) => {
  const f = await fixture(page, true);
  try {
    await page.goto("/");
    await page.getByRole("button", { name: "Putar", exact: true }).click();
    await expect(page.locator(".buffer-status")).toContainText("Buffering", {
      timeout: 10000,
    });
    await expect(page.locator(".player-track strong")).toHaveText(A.title);
    await expect
      .poll(() => f.requests.some((path) => path.includes(B.id)), {
        timeout: 10000,
      })
      .toBe(true);
    await page.screenshot({ path: "../artifacts/buffering-state.png" });
    const warmed = await page
      .locator('audio[data-active="false"]')
      .elementHandle();
    f.release();
    await expect
      .poll(() =>
        page
          .locator('audio[data-active="true"]')
          .evaluate((a: HTMLAudioElement) => a.currentTime),
      )
      .toBeGreaterThan(1);
    await page
      .getByRole("button", { name: "Lagu berikutnya", exact: true })
      .click();
    await expect(page.locator(".player-track strong")).toHaveText(B.title);
    expect(f.resolves.filter((id) => id === B.id)).toHaveLength(1);
    expect(
      await warmed!.evaluate(
        (a) => a === document.querySelector('audio[data-active="true"]'),
      ),
    ).toBe(true);
    await expect
      .poll(() =>
        page
          .locator('audio[data-active="true"]')
          .evaluate((a: HTMLAudioElement) => a.currentTime),
      )
      .toBeGreaterThan(0.2);
    await expect(page.getByText("Lagu dilewati", { exact: true })).toHaveCount(
      0,
    );
  } finally {
    await f.close();
  }
});

test('scrubbing while metadata is pending waits and resumes at the requested position',async({page})=>{
 const f=await fixture(page,true);
 try{
  await page.goto('/');await page.getByRole('button',{name:'Putar',exact:true}).click();
  await expect(page.locator('audio[data-active="true"]')).toHaveAttribute('src',new RegExp(A.id));
  const box=await page.locator('.seek-row .mantine-Slider-root').boundingBox();if(!box)throw new Error('Seek slider missing');
  await page.mouse.click(box.x+box.width*.6,box.y+box.height/2);
  await expect(page.locator('.buffer-status')).toContainText('Buffering');
  await page.waitForTimeout(1400);
  await expect(page.locator('.player-track strong')).toHaveText(A.title);
  expect(f.resolves.filter(id=>id===A.id)).toHaveLength(1);
  f.release();
  await expect.poll(()=>page.locator('audio[data-active="true"]').evaluate((a:HTMLAudioElement)=>a.currentTime),{timeout:10000}).toBeGreaterThan(36.3);
  await expect(page.getByText('Lagu dilewati',{exact:true})).toHaveCount(0);
 }finally{await f.close();}
});

