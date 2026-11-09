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
  duration: 3,
  tone: index % 2,
}));
const initialState = { version: 1, queue: nativeTracks, index: 0, position: 0, volume: 0, autoplay: false, queueOpen: false, quality: 'highest' };
const opusFiles = new Map(await Promise.all(['A', 'B'].map(async name => [
  `gapless___${name}.webm`,
  await readFile(new URL(`./fixtures/gapless-${name.toLowerCase()}.webm`, import.meta.url)),
])));
const mediaServer = createHttpServer((request, response) => {
  const file = decodeURIComponent(new URL(request.url || '/', 'http://127.0.0.1').pathname.slice(1));
  const bytes = opusFiles.get(file);
  if (!bytes) {
    response.writeHead(404).end();
    return;
  }
  response.writeHead(200, {
    'Access-Control-Allow-Origin': '*',
    'Content-Length': bytes.length,
    'Content-Type': 'audio/webm; codecs="opus"',
  });
  response.end(request.method === 'HEAD' ? undefined : bytes);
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

  if (initialPageURL !== 'about:blank')
    throw new Error(`WebView2 navigated before the native fixture was installed (${initialPageURL})`);
  await context.addInitScript(({ tracks, seededState, streamBase }) => {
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
      window.__nativeFixtureApiPaths.push(path);
      if (path === '/api/state') {
        if (init.method === 'PUT' && init.body) state = JSON.parse(init.body);
        return json(state);
      }
      if (path === '/api/status') return json({ google: { connected: false, name: '' }, lastfm: { connected: false, configured: false, paused: false, pending: 0 }, history: { status: 'unverified', message: 'Native synthetic fixture' }, version: 'native-fixture' });
      if (path === '/api/preferences') return json({ ok: true });
      if (path === '/api/search-history') return json([]);
      if (path === '/api/browse') return json({ title: 'Native gapless fixture', items: tracks, shelves: [{ title: 'Fixture', items: tracks }], personal: false });
      if (path === '/api/resolve') {
        const body = init.body ? JSON.parse(init.body) : {};
        return json({ url: `${streamBase}/${encodeURIComponent(body.id || tracks[0].id)}.webm`, mime: 'audio/webm; codecs="opus"', channels: 2, sampleRate: '48000', bitrate: 128000, duration: 3 });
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
  }, { tracks: nativeTracks, seededState: initialState, streamBase: mediaBase });

  await page.waitForURL(url => url.hostname === 'wails.localhost', { timeout: 15000 });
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
  checks.syntheticOpusPlayback = fixtureStarts > 0 && await page.locator('audio[data-active="true"]').evaluate(audio => audio.muted && audio.currentSrc.startsWith('blob:') && audio.currentTime > 0.15);
  if (!checks.syntheticOpusPlayback) throw new Error('Muted synthetic Opus did not start in the active media element');

  const audioElementCount = await page.locator('audio').count();
  if (audioElementCount < 2) throw new Error(`Expected active and standby audio elements, found ${audioElementCount}`);
  await page.getByRole('button', { name: 'Stop', exact: true }).click();
  await page.waitForFunction(() => [...document.querySelectorAll('audio')].length > 0 && [...document.querySelectorAll('audio')].every(audio => audio.paused), undefined, { timeout: 5000 });
  checks.stopPausesAllAudio = true;

  const settingsButton = page.getByRole('button', { name: /Pengaturan|Settings/ }).last();
  await settingsButton.click();
  await page.getByRole('tab', { name: /Pemutaran|Playback/ }).waitFor({ state: 'visible', timeout: 5000 });
  checks.settingsOpened = true;
  await page.screenshot({ path: screenshot, fullPage: false });

  if (pageErrors.length) throw new Error(`UI page errors: ${pageErrors.join(' | ')}`);
  const result = {
    status: 'passed',
    binary,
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
    limitations: ['Native UI smoke only; does not verify physical output, exclusive WASAPI, or account-backed playback.'],
  };
  await writeFile(resultPath, JSON.stringify(result, null, 2));
  console.log(JSON.stringify({ ...result, resultPath }));
} catch (error) {
  failure = error;
  const result = {
    status: 'failed',
    binary,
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
    limitations: ['Native UI smoke only; does not verify physical output, exclusive WASAPI, or account-backed playback.'],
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
