import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, isAbsolute, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gaplessFixture } from './gapless-fixture.mjs';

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
  const probe = createServer();
  await new Promise((ok, fail) => {
    probe.once('error', fail);
    probe.listen(port, '127.0.0.1', ok);
  });
  await new Promise((ok, fail) => probe.close(error => error ? fail(error) : ok()));
}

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
let fixture;
const pageErrors = [];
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
  page.on('pageerror', error => pageErrors.push(error.message));

  fixture = await gaplessFixture(page);
  await page.addInitScript(() => {
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function (...args) { this.muted = true; return play.apply(this, args); };
    const mute = () => document.querySelectorAll('audio').forEach(audio => { audio.muted = true; });
    new MutationObserver(mute).observe(document, { childList: true, subtree: true });
    document.addEventListener('DOMContentLoaded', mute);
  });
  await context.route('**/api/native-media', route => route.fulfill({ json: { ok: true } }));
  await page.reload();
  await page.locator('#root').waitFor({ state: 'attached', timeout: 15000 });
  await page.getByRole('button', { name: 'Putar', exact: true }).waitFor({ state: 'visible', timeout: 15000 });
  checks.embeddedUI = true;

  await page.getByRole('button', { name: 'Putar', exact: true }).click();
  await page.waitForFunction(() => {
    const active = document.querySelector('audio[data-active="true"]');
    return active && !active.paused && active.currentTime > 0.15;
  }, undefined, { timeout: 10000 });
  checks.syntheticOpusPlayback = fixture.starts.length > 0 && await page.locator('audio[data-active="true"]').evaluate(audio => audio.muted && audio.currentSrc.startsWith('blob:'));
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
    checks,
    counts: { checks: Object.values(checks).filter(Boolean).length, pageErrors: pageErrors.length, fixtureStarts: fixture.starts.length, audioElements: audioElementCount },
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
    counts: { checks: Object.values(checks).filter(Boolean).length, pageErrors: pageErrors.length, fixtureStarts: fixture?.starts.length ?? 0 },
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
  if (fixture) await fixture.close();
}

if (failure) process.exitCode = 1;
