import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { createServer as createHttpServer } from 'node:http';
import { createServer as createTcpServer } from 'node:net';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, isAbsolute, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const binaryArg = process.env.YTM_TEST_BINARY || 'build/bin/ytmusic-desktop-roadmap.exe';
const binary = isAbsolute(binaryArg) ? binaryArg : resolve(repo, binaryArg);
const crossfade = process.env.YTM_TEST_CROSSFADE === '1';
const realReporting = process.env.YTM_TEST_REAL_REPORTING === '1';
const longAudio = crossfade || realReporting;
const debugPort = 9297;
const runId = `${new Date().toISOString().replaceAll(':', '').replaceAll('.', '-')}-${process.pid}`;
const profile = resolve(repo, 'artifacts', 'roadmap-native-profile', runId);
const outputDir = resolve(repo, 'artifacts');
const screenshot = resolve(outputDir, `roadmap-native-${runId}.png`);
const resultPath = resolve(outputDir, `roadmap-native-${runId}.json`);

async function assertPortUnused(port) {
  const probe = createTcpServer();
  await new Promise((ok, fail) => {
    probe.once('error', fail);
    probe.listen(port, '127.0.0.1', ok);
  });
  await new Promise((ok, fail) => probe.close(error => error ? fail(error) : ok()));
}

const nativeTracks = ['A', 'B', 'C'].map((name, index) => ({
  id: `gapless___${name}`,
  title: `Gapless ${name}`,
  artist: 'Synthetic tone fixture',
  kind: 'song',
  duration: longAudio ? 20 : 3,
}));
const initialState = { version: 1, queue: nativeTracks, index: 0, position: 0, volume: 0, autoplay: false, queueOpen: false, quality: 'highest' };
const opusFiles = new Map(await Promise.all(['A', 'B'].map(async name => [
  `gapless___${name}.webm`,
  await readFile(new URL(`./fixtures/${longAudio ? 'crossfade' : 'gapless'}-${name.toLowerCase()}.webm`, import.meta.url)),
])));
const mediaServer = createHttpServer((request, response) => {
  const file = decodeURIComponent(new URL(request.url || '/', 'http://127.0.0.1').pathname.slice(1));
  const bytes = opusFiles.get(file);
  if (!bytes) {
    response.writeHead(404).end();
    return;
  }
  const range = /^bytes=(\d+)-(\d*)$/.exec(request.headers.range || '');
  const start = range ? Number(range[1]) : 0;
  const end = range?.[2] ? Math.min(Number(range[2]), bytes.length - 1) : bytes.length - 1;
  if (start > end || start >= bytes.length) {
    response.writeHead(416, {'Content-Range': `bytes */${bytes.length}`}).end();
    return;
  }
  response.writeHead(range ? 206 : 200, {
    'Access-Control-Allow-Origin': '*',
    'Accept-Ranges': 'bytes',
    ...(range ? {'Content-Range': `bytes ${start}-${end}/${bytes.length}`} : {}),
    'Content-Length': end - start + 1,
    'Content-Type': 'audio/webm; codecs="opus"',
  });
  response.end(request.method === 'HEAD' ? undefined : bytes.subarray(start, end + 1));
});
await new Promise((ok, fail) => {
  mediaServer.once('error', fail);
  mediaServer.listen(0, '127.0.0.1', ok);
});
const mediaBase = `http://127.0.0.1:${mediaServer.address().port}`;

await mkdir(profile, { recursive: true });
await mkdir(outputDir, { recursive: true });
await assertPortUnused(debugPort);

const child = spawn(binary, ['--data-dir', profile, '--debug-port', String(debugPort)], {
  windowsHide: true,
  stdio: ['ignore', 'pipe', 'pipe'],
});
let childOutput = '';
let spawnError;
child.on('error', error => { spawnError = error; });
child.stdout?.on('data', chunk => { childOutput += chunk.toString(); });
child.stderr?.on('data', chunk => { childOutput += chunk.toString(); });

let browser;
let page;
const pageErrors = [];
const networkEvents = [];
let initialPageURL = '';
let reloadedPageURL = '';
let mockedApiPaths = [];
let fixtureStarts = 0;
let listeningEvidence;
const checks = { embeddedUI: false, syntheticOpusPlayback: false, stopPausesAllAudio: false, settingsOpened: false };
let failure;
try {
  for (let attempt = 0; attempt < 60; attempt++) {
    if (spawnError) throw spawnError;
    if (child.exitCode !== null) throw new Error(`Application exited before CDP connected (${child.exitCode}): ${childOutput}`);
    try {
      browser = await chromium.connectOverCDP(`http://127.0.0.1:${debugPort}`);
      break;
    } catch {
      await new Promise(resolve => setTimeout(resolve, 250));
    }
  }
  if (!browser) throw new Error('Native WebView2 CDP did not become available on port 9297');
  const context = browser.contexts()[0];
  page = context.pages()[0];
  if (!page) throw new Error('Native WebView2 opened without an application page');
  initialPageURL = page.url();
  page.on('pageerror', error => pageErrors.push(error.message));
  page.on('request', request => {
    if (networkEvents.length < 200) networkEvents.push({ type: 'request', url: request.url(), method: request.method() });
  });
  page.on('response', response => {
    if (networkEvents.length < 200) {
      const event = { type: 'response', url: response.url(), status: response.status() };
      networkEvents.push(event);
      if (new URL(response.url()).pathname.startsWith('/api/')) {
        void response.json().then(body => {
          event.bodySummary = response.url().includes('/api/state')
            ? { queue: body?.queue?.map(track => track.id), index: body?.index }
            : response.url().includes('/api/browse')
              ? { title: body?.title, items: body?.items?.map(track => track.id) }
              : Object.keys(body || {});
        }).catch(() => {});
      }
    }
  });
  page.on('requestfailed', request => {
    if (networkEvents.length < 200) networkEvents.push({ type: 'requestfailed', url: request.url(), error: request.failure()?.errorText || '' });
  });

  await context.addInitScript(({ tracks, seededState, streamBase, fadeSeconds, reporting }) => {
    const realFetch = window.fetch.bind(window);
    let state = seededState;
    window.__nativeFixtureStarts = [];
    window.__nativeFixtureApiPaths = [];
    const json = body => new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } });
    window.fetch = async (input, init = {}) => {
      const requestURL = new URL(typeof input === 'string' ? input : input.url, location.href);
      if (requestURL.origin !== location.origin || !requestURL.pathname.startsWith('/api/')) return realFetch(input, init);
      const path = requestURL.pathname;
      if (path === '/api/quit' || path === '/api/native-media') return realFetch(input, init);
      if(reporting && ['/api/playback/start','/api/playback/tick','/api/listening'].includes(path)){
        if(path==='/api/playback/start')window.__nativeFixtureStarts.push(init.body?JSON.parse(init.body):{});
        return realFetch(input, {...init,signal:AbortSignal.timeout(5000)});
      }
      window.__nativeFixtureApiPaths.push(path);
      if (path === '/api/state') {
        if (init.method === 'PUT' && init.body) state = JSON.parse(init.body);
        return json(state);
      }
      if (path === '/api/status') return json({ google: { connected: false, name: '' }, lastfm: { connected: false, configured: false, paused: false, pending: 0 }, history: { status: 'unverified', message: 'Native synthetic fixture' }, version: 'native-fixture' });
      if (path === '/api/preferences') return json({ version: 1, crossfadeSeconds: fadeSeconds });
      if (path === '/api/search-history') return json([]);
      if (path === '/api/browse') return json({ title: 'Native gapless fixture', items: tracks, shelves: [{ title: 'Fixture', items: tracks }], personal: false });
      if (path === '/api/resolve') {
        const body = init.body ? JSON.parse(init.body) : {};
        return json({ url: `${streamBase}/${encodeURIComponent(body.id || tracks[0].id)}.webm`, mime: 'audio/webm; codecs="opus"', channels: 2, sampleRate: '48000', bitrate: 128000, duration: tracks[0].duration });
      }
      if (path === '/api/playback/start') {
        window.__nativeFixtureStarts.push(init.body ? JSON.parse(init.body) : {});
        return json({ id: `native-fixture-${window.__nativeFixtureStarts.length}` });
      }
      if (path === '/api/playback/tick') return json({ ok: true });
      return new Response(JSON.stringify({ error: `Unmocked native fixture API path: ${path}` }), { status: 501, headers: { 'Content-Type': 'application/json' } });
    };
    const mute = () => document.querySelectorAll('audio').forEach(audio => { audio.muted = true; });
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function (...args) { this.muted = true; return play.apply(this, args); };
    new MutationObserver(mute).observe(document, { childList: true, subtree: true });
    document.addEventListener('DOMContentLoaded', mute);
  }, { tracks: nativeTracks, seededState: initialState, streamBase: mediaBase, fadeSeconds: crossfade ? 8 : 0, reporting:realReporting });

  await page.waitForURL(url => url.hostname === 'wails.localhost', { timeout: 15000 });
  await page.reload();
  await page.locator('#root').waitFor({ state: 'attached', timeout: 15000 });
  await page.getByRole('button', { name: 'Putar', exact: true }).waitFor({ state: 'visible', timeout: 15000 });
  await page.waitForFunction(() => {
    const button = [...document.querySelectorAll('button')].find(item => item.getAttribute('aria-label') === 'Putar');
    return button && !button.disabled;
  }, undefined, { timeout: 15000 });
  reloadedPageURL = page.url();
  checks.embeddedUI = true;

  await page.getByRole('button', { name: 'Putar', exact: true }).click();
  await page.waitForFunction(() => {
    const active = document.querySelector('audio[data-active="true"]');
    return active && !active.paused && active.currentTime > 0.15;
  }, undefined, { timeout: 10000 });
  const fixtureCounts = await page.evaluate(() => ({ starts: window.__nativeFixtureStarts?.length || 0, apiPaths: window.__nativeFixtureApiPaths || [] }));
  fixtureStarts = fixtureCounts.starts;
  mockedApiPaths = [...new Set(fixtureCounts.apiPaths)];
  checks.syntheticOpusPlayback = fixtureStarts > 0 && await page.locator('audio[data-active="true"]').evaluate((audio, fading) => audio.muted && (fading || audio.currentSrc.startsWith('blob:')) && audio.currentTime > 0.15, crossfade);
  if (!checks.syntheticOpusPlayback) throw new Error('Muted synthetic Opus did not start in the active media element');

  const audioElementCount = await page.locator('audio').count();
  if (audioElementCount < 2) throw new Error(`Expected active and standby audio elements, found ${audioElementCount}`);
  if(realReporting){
    const history=()=>page.evaluate(async()=>{
      const r=await fetch('/api/listening',{headers:{'X-YTM-Client':'desktop'}});
      if(!r.ok)throw new Error(`Listening route failed: ${r.status}`);
      return r.json();
    });
    await page.waitForFunction(()=>document.querySelector('audio[data-active="true"]').currentTime>=2);
    await page.getByRole('button',{name:'Pause',exact:true}).click();
    let first;
    for(let attempt=0;attempt<20;attempt++){
      first=await history();
      if(first.events?.length===1 && first.events[0].durationSeconds>=1)break;
      await page.waitForTimeout(100);
    }
    if(first.events?.length!==1||first.events[0].durationSeconds<1)throw new Error(`Real playback tick did not persist: ${JSON.stringify(first)}`);
    const pausedPosition=await page.locator('audio[data-active="true"]').evaluate(a=>a.currentTime);
    await page.waitForTimeout(1200);
    const paused=await history();
    if(paused.events[0].durationSeconds!==first.events[0].durationSeconds)throw new Error('Paused playback increased listening time');
    await page.getByRole('button',{name:'Putar',exact:true}).click();
    await page.waitForFunction(position=>document.querySelector('audio[data-active="true"]').currentTime>=position+2,pausedPosition);
    await page.getByRole('button',{name:'Pause',exact:true}).click();
    let resumed;
    for(let attempt=0;attempt<20;attempt++){
      resumed=await history();
      if(resumed.events?.[0]?.durationSeconds>first.events[0].durationSeconds)break;
      await page.waitForTimeout(100);
    }
    if(resumed.events?.length!==1||resumed.events[0].sessionId!==first.events[0].sessionId||resumed.events[0].durationSeconds<=first.events[0].durationSeconds)throw new Error(`Resume did not update the same listening session: ${JSON.stringify(resumed)}`);
    listeningEvidence={first,paused,resumed};
    checks.realPlaybackReporting=true;
    checks.pauseResumeListening=true;
  }
  if (crossfade) {
    await page.waitForFunction(() => [...document.querySelectorAll('audio')].every(a => a.readyState >= 3));
    await page.locator('audio[data-active="true"]').evaluate(a => { a.currentTime = 12.25; });
    await page.waitForFunction(() => [...document.querySelectorAll('audio')].every(a => !a.paused), undefined, {timeout: 5000});
    checks.crossfadeOverlap = true;
    await page.waitForFunction(() => document.querySelector('.player-track strong')?.textContent === 'Gapless B', undefined, {timeout: 12000});
    await page.waitForFunction(() => window.__nativeFixtureStarts.length === 2);
    const handoff = await page.locator('audio[data-active="true"]').evaluate(a => ({position:a.currentTime, paused:a.paused}));
    if (handoff.position < 7 || handoff.paused) throw new Error(`Crossfade restarted or paused B: ${JSON.stringify(handoff)}`);
    checks.crossfadeContinuity = true;
    fixtureStarts = await page.evaluate(() => window.__nativeFixtureStarts.length);
  }
  await page.getByRole('button', { name: 'Opsi pemutar lainnya' }).click();
  await page.getByRole('menuitem', { name: 'Stop', exact: true }).click();
  await page.waitForFunction(() => [...document.querySelectorAll('audio')].length > 0 && [...document.querySelectorAll('audio')].every(audio => audio.paused), undefined, { timeout: 5000 });
  checks.stopPausesAllAudio = true;
  if(realReporting){
    const persisted=JSON.parse(await readFile(resolve(profile,'listening-history.json'),'utf8'));
    if(persisted.events?.length!==1||persisted.events[0].sessionId!==listeningEvidence.resumed.events[0].sessionId||persisted.events[0].durationSeconds<listeningEvidence.resumed.events[0].durationSeconds)throw new Error('Native listening history did not persist the resumed session');
    listeningEvidence.persisted=persisted;
    checks.persistedListening=true;
  }

  const settingsButton = page.getByRole('button', { name: /Pengaturan|Settings/ }).last();
  await settingsButton.click();
  await page.getByRole('tab', { name: /Pemutaran|Playback/ }).waitFor({ state: 'visible', timeout: 5000 });
  checks.settingsOpened = true;
  await page.screenshot({ path: screenshot, fullPage: false });

  if (pageErrors.length) throw new Error(`UI page errors: ${pageErrors.join(' | ')}`);
  const result = {
    status: 'passed',
    binary,
    crossfade,
    realReporting,
    listeningEvidence,
    profile,
    debugPort,
    fixture: 'local muted synthetic Opus; no account, provider credentials, or remote playback source',
    mockedApiPaths,
    externalRequests: networkEvents.filter(event => event.type === 'request' && !event.url.startsWith('http://wails.localhost/') && !event.url.startsWith(`${mediaBase}/`)),
    checks,
    navigation: { initialPageURL, reloadedPageURL },
    networkEvents,
    counts: { checks: Object.values(checks).filter(Boolean).length, pageErrors: pageErrors.length, fixtureStarts, audioElements: audioElementCount },
    pageErrors,
    screenshot,
    limitations: [realReporting ? 'Native UI and real backend local listening reporting; no physical output, exclusive WASAPI or account-backed playback proof.' : 'Native UI smoke only; does not verify physical output, exclusive WASAPI, or account-backed playback.'],
  };
  await writeFile(resultPath, JSON.stringify(result, null, 2));
  console.log(JSON.stringify({ ...result, resultPath }));
} catch (error) {
  failure = error;
  const result = {
    status: 'failed',
    binary,
    realReporting,
    listeningEvidence,
    profile,
    debugPort,
    checks,
    mockedApiPaths,
    externalRequests: networkEvents.filter(event => event.type === 'request' && !event.url.startsWith('http://wails.localhost/') && !event.url.startsWith(`${mediaBase}/`)),
    navigation: { initialPageURL, reloadedPageURL, currentPageURL: page?.url() || '' },
    networkEvents,
    counts: { checks: Object.values(checks).filter(Boolean).length, pageErrors: pageErrors.length, fixtureStarts },
    pageErrors,
    error: error instanceof Error ? error.message : String(error),
    childOutput: childOutput.slice(-8000),
    screenshot,
    limitations: [realReporting ? 'Native UI and real backend local listening reporting; no physical output, exclusive WASAPI or account-backed playback proof.' : 'Native UI smoke only; does not verify physical output, exclusive WASAPI, or account-backed playback.'],
  };
  if (page) await page.screenshot({ path: screenshot, fullPage: false }).catch(() => {});
  await writeFile(resultPath, JSON.stringify(result, null, 2));
  console.error(JSON.stringify({ ...result, resultPath }));
} finally {
  if (page) await page.evaluate(() => fetch('/api/quit', { method: 'POST', headers: { 'X-YTM-Client': 'desktop' } })).catch(() => {});
  if (browser) await browser.close().catch(() => {});
  if (child.exitCode === null) child.kill();
  await new Promise(resolve => mediaServer.close(resolve));
}

if (failure) process.exitCode = 1;
