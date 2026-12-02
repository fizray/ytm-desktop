import { expect, test } from "@playwright/test";
import { defaultFeatures } from "../src/types";

test.use({ baseURL: "http://127.0.0.1:5173" });

const fixtureState = {
  version: 1,
  queue: [{ id: "native123", title: "Native fixture", artist: "Test", kind: "song", duration: 12 }],
  index: 0,
  position: 0,
  volume: 0.7,
  autoplay: false,
  queueOpen: true,
  quality: "highest",
};
const nativeStatus = (state: string, position = 2) => ({
  state,
  outputMode: "exclusive",
  fallback: "shared-webview-available",
  input: "relay; decoded by FFmpeg",
  output: "PCM16 stereo 48000 Hz",
  resampled: true,
  position,
  duration: 12,
  volume: 0.7,
  volumeMode: "software PCM gain",
  seekMode: "decode from relay start; discard to target",
});

async function openTelemetryTab(page: import("@playwright/test").Page) {
  await page.getByRole("button", { name: "Open full player" }).click();
  await page.locator(".full-player-screen").getByRole("tab", { name: "Telemetry" }).click();
}

test("exclusive playback keeps one output and drives native controls and reporting", async ({ page }) => {
  const calls: string[] = [];
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  let state = "stopped";
  await page.route("**/api/**", async (route) => {
    const path = new URL(route.request().url()).pathname.replace(/^\/api\//, "");
    let result: unknown = {};
    if (path === "state") result = fixtureState;
    else if (path === "status") result = { google: { connected: false, name: "" }, lastfm: { configured: false, connected: false, user: "", paused: false, pending: 0 }, integrations: { listenbrainz: { configured: false, enabled: false, paused: false, pending: 0 }, discord: { configured: false, connected: false } }, history: { status: "ok", message: "" }, version: "test" };
    else if (path === "listen-again/pins") result = { known: false, items: [] };
    else if (path === "integrations") result = { lastfm: { configured: false, connected: false, user: "", paused: false, pending: 0 }, listenbrainz: { configured: false, enabled: false, paused: false, pending: 0 }, discord: { configured: false, connected: false } };
    else if (path === "preferences") result = { ...defaultFeatures, language: "en", crossfadeSeconds: 3 };
    else if (path.startsWith("browse")) result = { title: "Fixture", items: fixtureState.queue, shelves: [] };
    else if (path.startsWith("search-history")) result = [];
    else if (path.startsWith("artwork")) result = { result: null };
    else if (path === "native-audio/start") { calls.push("start"); state = "playing"; result = nativeStatus(state, 0); }
    else if (path === "native-audio/status") result = nativeStatus(state, 2);
    else if (path.startsWith("native-audio/")) {
      const action = path.split("/").at(-1)!;
      calls.push(action);
      if (action === "pause") state = "paused";
      if (action === "resume") state = "playing";
      if (action === "seek") state = "starting";
      if (action === "stop") state = "stopped";
      result = nativeStatus(state, Number(route.request().postDataJSON()?.position ?? 2));
    } else if (path === "playback/start") { calls.push("playback-start"); result = { id: "report-1" }; }
    else if (path === "playback/tick") calls.push("playback-tick");
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(result) });
  });
  await page.addInitScript(() => localStorage.removeItem("ytmusic.native-exclusive"));
  await page.goto("/");
  await expect.poll(() => errors).toEqual([]);
  await expect(page.locator(".player-track strong")).toHaveText("Native fixture");
  await openTelemetryTab(page);
  await page.getByRole("switch", { name: "Exclusive output" }).check({ force: true });
  await page.getByRole("button", { name: "Putar", exact: true }).click();
  await expect.poll(() => calls.includes("start")).toBe(true);
  await expect.poll(() => calls.includes("playback-start")).toBe(true);
  await expect.poll(() => page.locator("audio").evaluateAll((items) => items.every((audio) => !audio.getAttribute("src")))).toBe(true);
  await page.getByRole("button", { name: "Pause", exact: true }).click();
  await expect.poll(() => calls.includes("pause")).toBe(true);
  await page.getByRole("button", { name: "Putar", exact: true }).click();
  await expect.poll(() => calls.includes("resume")).toBe(true);
  await page.locator('.seek-row [role="slider"]').focus();
  await page.keyboard.press("ArrowRight");
  await expect.poll(() => calls.includes("seek")).toBe(true);
  await page.locator('.volume-slider [role="slider"]').focus();
  await page.keyboard.press("Home");
  await expect.poll(() => calls.includes("volume")).toBe(true);
  await expect(page.getByText(/Crossfade dinonaktifkan/)).toBeVisible();
  await expect(page.getByText("Active (WASAPI Exclusive)")).toBeVisible();
  await expect(page.getByText("PCM16 stereo 48000 Hz")).toBeVisible();
  await expect(page.getByText(/FFmpeg resample/).first()).toBeVisible();
  expect(calls.filter((call) => call === "playback-start")).toHaveLength(1);
  await page.getByRole("button", { name: "More player actions" }).click();
  await page.getByRole("menuitem", { name: "Stop" }).click();
  await expect.poll(() => calls.includes("stop")).toBe(true);
});

test("native failure offers explicit position-preserving shared fallback without auto-resume", async ({ page }) => {
  const calls: string[] = [];
  let nativeState = "stopped";
  let failNative = false;
  await page.route("**/api/**", async (route) => {
    const path = new URL(route.request().url()).pathname.replace(/^\/api\//, "");
    let result: unknown = {};
    if (path === "state") result = fixtureState;
    else if (path === "status") result = { google: { connected: false, name: "" }, lastfm: { configured: false, connected: false, user: "", paused: false, pending: 0 }, integrations: { listenbrainz: { configured: false, enabled: false, paused: false, pending: 0 }, discord: { configured: false, connected: false } }, history: { status: "ok", message: "" }, version: "test" };
    else if (path === "listen-again/pins") result = { known: false, items: [] };
    else if (path === "integrations") result = { lastfm: { configured: false, connected: false, user: "", paused: false, pending: 0 }, listenbrainz: { configured: false, enabled: false, paused: false, pending: 0 }, discord: { configured: false, connected: false } };
    else if (path === "preferences") result = { ...defaultFeatures, language: "en" };
    else if (path.startsWith("browse")) result = { title: "Fixture", items: fixtureState.queue, shelves: [] };
    else if (path.startsWith("search-history")) result = [];
    else if (path.startsWith("artwork")) result = { result: null };
    else if (path === "native-audio/start") { calls.push("start"); nativeState = "playing"; result = nativeStatus(nativeState, 0); }
    else if (path === "native-audio/status") result = failNative ? { ...nativeStatus("error", 2), error: "exclusive device busy" } : nativeStatus(nativeState, 2);
    else if (path === "native-audio/pause") { calls.push("pause"); nativeState = "paused"; failNative = true; result = nativeStatus(nativeState, 2); }
    else if (path === "native-audio/stop") { calls.push("stop"); nativeState = "stopped"; result = nativeStatus(nativeState, 2); }
    else if (path === "resolve") { calls.push("resolve"); result = { url: "/api/audio/fixture", mime: "audio/webm", bitrate: 128000, sampleRate: "48000", channels: 2, duration: 12 }; }
    else if (path === "playback/start") { calls.push("playback-start"); result = { id: "report-1" }; }
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(result) });
  });
  await page.addInitScript(() => localStorage.removeItem("ytmusic.native-exclusive"));
  await page.goto("/");
  await openTelemetryTab(page);
  await page.getByRole("switch", { name: "Exclusive output" }).check({ force: true });
  await page.getByRole("button", { name: "Putar", exact: true }).click();
  await expect.poll(() => calls.includes("playback-start")).toBe(true);
  await page.getByRole("button", { name: "Pause", exact: true }).click();
  await expect(page.getByRole("button", { name: /Lanjutkan di shared output pada/ }).first()).toBeVisible();
  await page.getByRole("button", { name: /Lanjutkan di shared output pada/ }).first().click();
  await expect.poll(() => calls.includes("stop")).toBe(true);
  await expect.poll(() => calls.includes("resolve")).toBe(false);
  await page.getByRole("button", { name: "Putar", exact: true }).click();
  await expect.poll(() => calls.includes("resolve")).toBe(true);
  expect(calls.filter((call) => call === "playback-start")).toHaveLength(1);
});

test("switching from shared to exclusive mode preserves playback position", async ({ page }) => {
  let startPositionReceived = -1;
  const calls: string[] = [];
  let nativeState = "stopped";
  await page.route("**/api/**", async (route) => {
    const path = new URL(route.request().url()).pathname.replace(/^\/api\//, "");
    let result: unknown = {};
    if (path === "state") result = { ...fixtureState, position: 4.5 };
    else if (path === "status") result = { google: { connected: false, name: "" }, lastfm: { configured: false, connected: false, user: "", paused: false, pending: 0 }, integrations: { listenbrainz: { configured: false, enabled: false, paused: false, pending: 0 }, discord: { configured: false, connected: false } }, history: { status: "ok", message: "" }, version: "test" };
    else if (path === "listen-again/pins") result = { known: false, items: [] };
    else if (path === "integrations") result = { lastfm: { configured: false, connected: false, user: "", paused: false, pending: 0 }, listenbrainz: { configured: false, enabled: false, paused: false, pending: 0 }, discord: { configured: false, connected: false } };
    else if (path === "preferences") result = { ...defaultFeatures, language: "en" };
    else if (path.startsWith("browse")) result = { title: "Fixture", items: fixtureState.queue, shelves: [] };
    else if (path.startsWith("search-history")) result = [];
    else if (path.startsWith("artwork")) result = { result: null };
    else if (path === "native-audio/start") {
      calls.push("start");
      const post = route.request().postDataJSON();
      startPositionReceived = Number(post?.position ?? 0);
      nativeState = "playing";
      result = nativeStatus(nativeState, startPositionReceived);
    } else if (path === "native-audio/status") result = nativeStatus(nativeState, startPositionReceived >= 0 ? startPositionReceived : 4.5);
    else if (path === "playback/start") result = { id: "report-1" };
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(result) });
  });
  await page.addInitScript(() => localStorage.removeItem("ytmusic.native-exclusive"));
  await page.goto("/");
  await openTelemetryTab(page);
  await page.getByRole("switch", { name: "Exclusive output" }).check({ force: true });
  await page.getByRole("button", { name: "Putar", exact: true }).click();
  await expect.poll(() => calls.includes("start")).toBe(true);
  expect(startPositionReceived).toBeCloseTo(4.5, 1);
});

test("repeat-one in native mode cleanly loops track without hanging or skipping", async ({ page }) => {
  let playCount = 0;
  let nativeState = "stopped";
  let statusPolls = 0;
  await page.route("**/api/**", async (route) => {
    const path = new URL(route.request().url()).pathname.replace(/^\/api\//, "");
    let result: unknown = {};
    if (path === "state") result = { ...fixtureState, repeat: "one" };
    else if (path === "status") result = { google: { connected: false, name: "" }, lastfm: { configured: false, connected: false, user: "", paused: false, pending: 0 }, integrations: { listenbrainz: { configured: false, enabled: false, paused: false, pending: 0 }, discord: { configured: false, connected: false } }, history: { status: "ok", message: "" }, version: "test" };
    else if (path === "listen-again/pins") result = { known: false, items: [] };
    else if (path === "integrations") result = { lastfm: { configured: false, connected: false, user: "", paused: false, pending: 0 }, listenbrainz: { configured: false, enabled: false, paused: false, pending: 0 }, discord: { configured: false, connected: false } };
    else if (path === "preferences") result = { ...defaultFeatures, language: "en" };
    else if (path.startsWith("browse")) result = { title: "Fixture", items: fixtureState.queue, shelves: [] };
    else if (path.startsWith("search-history")) result = [];
    else if (path.startsWith("artwork")) result = { result: null };
    else if (path === "native-audio/start") {
      playCount++;
      nativeState = "playing";
      result = nativeStatus(nativeState, 0);
    } else if (path === "native-audio/status") {
      statusPolls++;
      // Simulate ending after 3 polls
      if (statusPolls === 3 || statusPolls === 8) {
        nativeState = "ended";
      }
      result = nativeStatus(nativeState, nativeState === "ended" ? 12 : 1);
    } else if (path === "playback/start") result = { id: `report-${playCount}` };
    else if (path === "playback/tick") result = { ok: true };
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(result) });
  });
  await page.addInitScript(() => localStorage.removeItem("ytmusic.native-exclusive"));
  await page.goto("/");
  await openTelemetryTab(page);
  await page.getByRole("switch", { name: "Exclusive output" }).check({ force: true });
  await page.getByRole("button", { name: "Putar", exact: true }).click();
  await expect.poll(() => playCount).toBeGreaterThanOrEqual(2);
});
