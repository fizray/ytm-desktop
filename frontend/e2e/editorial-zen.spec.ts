import { expect, test } from "@playwright/test";
import path from "node:path";

test.use({ baseURL: "http://127.0.0.1:5173", viewport: { width: 1440, height: 940 } });

const ARTIFACT_DIR =
  process.env.YTMD_SCREENSHOT_DIR ||
  "/home/fizray/.gemini/antigravity/brain/60d4d33d-7a72-497b-8ca7-4532ba7b7ce1";

function svgCover(bg: string, accent: string, label: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400" viewBox="0 0 400 400">
    <rect width="400" height="400" fill="${bg}"/>
    <rect x="28" y="28" width="344" height="344" fill="none" stroke="${accent}" stroke-width="2" opacity="0.5"/>
    <circle cx="200" cy="180" r="92" fill="${accent}" opacity="0.9"/>
    <circle cx="200" cy="180" r="34" fill="${bg}"/>
    <line x1="48" y1="322" x2="352" y2="322" stroke="#f4f5f7" stroke-width="2" opacity="0.7"/>
    <text x="48" y="356" fill="#f4f5f7" font-family="sans-serif" font-size="22" font-weight="700" letter-spacing="3">${label}</text>
  </svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

const tracks = [
  {
    id: "ed-track-1",
    title: "Klangfarbenstudie IV",
    artist: "Nils Frahm",
    album: "All Melody",
    duration: 248,
    kind: "song" as const,
    thumbnail: svgCover("#1c1d22", "#e07a5f", "EDITION 01"),
    year: 2024,
  },
  {
    id: "ed-track-2",
    title: "Aqueous Transmission",
    artist: "Ryuichi Sakamoto",
    album: "12",
    duration: 312,
    kind: "song" as const,
    thumbnail: svgCover("#172026", "#3d8b7d", "EDITION 02"),
    year: 2023,
  },
  {
    id: "ed-track-3",
    title: "Nocturne in Graphite",
    artist: "Hania Rani",
    album: "Ghosts",
    duration: 274,
    kind: "song" as const,
    thumbnail: svgCover("#231c1a", "#c98a4b", "EDITION 03"),
    year: 2025,
  },
  {
    id: "ed-track-4",
    title: "Static Meridian",
    artist: "Floating Points",
    album: "Crush",
    duration: 219,
    kind: "song" as const,
    thumbnail: svgCover("#181c24", "#5c7fa3", "EDITION 04"),
    year: 2022,
  },
];

async function installEditorialFixture(
  page: import("@playwright/test").Page,
  opts?: { theme?: "dark" | "oled" | "light"; queueOpen?: boolean; language?: "en" | "id" },
) {
  let theme = opts?.theme ?? "dark";
  let spotifyConnected = false;
  let meteredMode = "auto";
  const spotifyPayloads: unknown[] = [];

  await page.route("**/api/**", async (route) => {
    const url = new URL(route.request().url());
    const pathname = url.pathname.replace(/^\/api\//, "");
    const method = route.request().method();

    if (pathname === "state") {
      return route.fulfill({
        json: {
          version: 1,
          queue: [
            tracks[0],
            { ...tracks[1], queueSource: "manual" },
            tracks[2],
            { ...tracks[3], recommended: true },
          ],
          index: 0,
          position: 18,
          volume: 0.78,
          autoplay: true,
          queueOpen: opts?.queueOpen ?? false,
          quality: "highest",
        },
      });
    }
    if (pathname === "status") {
      return route.fulfill({
        json: {
          google: { connected: true, name: "Studio Listener" },
          lastfm: {
            configured: true,
            connected: true,
            user: "audiophile",
            paused: false,
            pending: 0,
          },
          integrations: {
            listenbrainz: { configured: false, paused: false, pending: 0 },
            discord: { configured: false, connected: false },
          },
          history: { status: "ok", message: "Local listening log active." },
          version: "0.2.0",
        },
      });
    }
    if (pathname === "preferences") {
      if (method === "PUT") {
        const body = route.request().postDataJSON();
        if (body.theme) theme = body.theme;
      }
      return route.fulfill({
        json: {
          version: 1,
          theme,
          coverTint: true,
          language: opts?.language ?? "en",
          playerMode: "compact",
          reduceMotion: false,
          crossfadeSeconds: 0,
          audioCacheBytes: 512 * 1024 * 1024,
          imageCacheBytes: 128 * 1024 * 1024,
          artworkProviders: ["tidal", "apple", "community", "spotify"],
          artworkDisabled: { spotify: !spotifyConnected },
          artworkDisableOnMetered: true,
          artworkMetered: meteredMode === "metered",
          artworkMeteredMode: meteredMode,
          appleMusicStorefront: "us",
          genreEnabled: false,
        },
      });
    }
    if (pathname === "listen-again/pins") {
      return route.fulfill({
        json: { known: true, items: [tracks[0], tracks[1], tracks[2]] },
      });
    }
    if (pathname === "browse") {
      const id = url.searchParams.get("id") || "FEmusic_home";
      if (id === "FEmusic_liked_playlists") {
        const playlists = [
          {
            id: "VLPLowned",
            browseId: "VLPLowned",
            playlistId: "PLowned",
            title: "Owned Studio Mix",
            artist: "Studio Listener",
            duration: 0,
            kind: "playlist",
            editable: true,
            canDelete: true,
            canReorder: true,
          },
          {
            id: "VLPLreadonly",
            browseId: "VLPLreadonly",
            playlistId: "PLreadonly",
            title: "Editorial Curated Mix",
            artist: "YouTube Music",
            duration: 0,
            kind: "playlist",
            editable: false,
            canDelete: false,
            canReorder: false,
          },
        ];
        return route.fulfill({
          json: {
            title: "Library",
            items: playlists,
            shelves: [{ title: "Playlists", items: playlists }],
            personal: true,
          },
        });
      }
      if (id === "VLPLreadonly") {
        return route.fulfill({
          json: {
            title: "Editorial Curated Mix",
            items: tracks.map((t, i) => ({ ...t, setVideoId: `ro-${i}` })),
            shelves: [],
            personal: false,
            editable: false,
            canReorder: false,
            canDelete: false,
          },
        });
      }
      return route.fulfill({
        json: {
          title: "Home",
          items: tracks,
          shelves: [
            { title: "Heavy Rotation", items: tracks },
            { title: "Acoustic Architecture", items: [...tracks].reverse() },
            { title: "Late Night Resonances", items: [tracks[2], tracks[0], tracks[3], tracks[1]] },
          ],
          personal: true,
        },
      });
    }
    if (pathname === "artwork/spotify") {
      if (method === "PUT") {
        spotifyPayloads.push(route.request().postDataJSON());
        spotifyConnected = true;
      } else if (method === "DELETE") {
        spotifyConnected = false;
      }
      return route.fulfill({ json: { connected: spotifyConnected, lastError: "" } });
    }
    if (pathname === "artwork/preferences") {
      if (method === "PUT") {
        const body = route.request().postDataJSON();
        if (body.meteredMode) meteredMode = body.meteredMode;
      }
      return route.fulfill({
        json: {
          providers: ["tidal", "apple", "community", "spotify"],
          disabled: { spotify: !spotifyConnected },
          disableOnMetered: true,
          metered: meteredMode === "metered",
          meteredMode,
          autoMetered: true,
          effectiveMetered: meteredMode !== "unmetered",
          appleMusic: { configured: false, storefront: "us" },
          spotify: { connected: spotifyConnected, lastError: "" },
          signature: { configured: false, baseUrl: "" },
          genreEnabled: false,
        },
      });
    }
    if (pathname === "artwork") {
      return route.fulfill({
        json: {
          result: {
            albumArtworkUrl: tracks[0].thumbnail,
            year: 2024,
            genres: ["Modern Classical", "Ambient"],
          },
          statuses: [
            { provider: "tidal", state: "matched" },
            { provider: "apple", state: "cached" },
            { provider: "community", state: "skipped" },
            { provider: "spotify", state: spotifyConnected ? "ok" : "disabled" },
          ],
          autoMetered: true,
          meteredMode,
          effectiveMetered: meteredMode !== "unmetered",
        },
      });
    }
    if (pathname === "lyrics/preferences") {
      return route.fulfill({
        json: {
          providers: ["lrclib", "youtube-music"],
          disabled: {},
          preferWords: true,
          offsetSeconds: 0,
          blurInactive: true,
          translation: { configured: true, baseUrl: "https://libretranslate.com", target: "en" },
        },
      });
    }
    if (pathname === "lyrics") {
      return route.fulfill({
        json: {
          document: {
            provider: "lrclib",
            plain: "",
            lines: [
              { start: 0, text: "Felt hammers strike against cedar resonance" },
              {
                start: 14_000_000_000,
                text: "Silence holds the room between each chord",
                words: [
                  { start: 14_000_000_000, text: "Silence" },
                  { start: 15_000_000_000, text: "holds" },
                  { start: 16_000_000_000, text: "the" },
                  { start: 17_000_000_000, text: "room" },
                  { start: 19_000_000_000, text: "between" },
                  { start: 21_000_000_000, text: "each" },
                  { start: 22_000_000_000, text: "chord" },
                ],
              },
              { start: 26_000_000_000, text: "Warm tape hiss traces the outer edge of winter" },
              { start: 38_000_000_000, text: "Every harmonic settles into pure stillness" },
            ],
          },
          statuses: [{ provider: "lrclib", state: "ok" }],
        },
      });
    }
    if (pathname === "search-history") return route.fulfill({ json: ["Nils Frahm", "Sakamoto"] });
    if (pathname === "like") return route.fulfill({ json: { known: true, liked: true } });
    if (pathname === "cache") {
      return route.fulfill({
        json: {
          audio: { usedBytes: 64 * 1048576, maxBytes: 512 * 1048576 },
          images: { usedBytes: 12 * 1048576, maxBytes: 128 * 1048576 },
        },
      });
    }
    if (pathname === "cache/items") return route.fulfill({ json: { items: [] } });
    if (pathname === "integrations") {
      return route.fulfill({
        json: {
          lastfm: { configured: true, connected: true, user: "audiophile", paused: false, pending: 0 },
          listenbrainz: { configured: false, paused: false, pending: 0 },
          discord: { configured: false, connected: false },
        },
      });
    }
    if (pathname === "native-audio/status") {
      return route.fulfill({
        json: {
          state: "playing",
          outputMode: "exclusive",
          fallback: "shared-webview-available",
          input: "relay; decoded by FFmpeg",
          output: "PCM16 stereo 48000 Hz",
          resampled: true,
          position: 18,
          duration: 248,
          volume: 0.78,
          volumeMode: "software PCM gain",
          seekMode: "decode from relay start; discard to target",
          mime: 'audio/webm; codecs="opus"',
          bitrate: 160000,
          sampleRate: "48000",
          channels: 2,
        },
      });
    }

    return route.fulfill({ json: { ok: true } });
  });

  return {
    get spotifyConnected() {
      return spotifyConnected;
    },
    get spotifyPayloads() {
      return spotifyPayloads;
    },
  };
}

test("captures Editorial Swiss Zen screenshots and verifies Zen Mode, Glass Dose Cap, and themes", async ({ page }) => {
  await installEditorialFixture(page, { theme: "dark", queueOpen: false, language: "en" });
  await page.goto("/");

  await expect(page.locator(".editorial-hero-title")).toHaveText("Klangfarbenstudie IV");
  await expect(page.locator(".brand-name")).toHaveText("ytmd");

  // Verify Glass Dose Cap: ONLY the floating dock has backdrop-filter blur
  const blurAudit = await page.evaluate(() => {
    const dockBlur = getComputedStyle(document.querySelector(".player-bar.editorial-dock")!).backdropFilter;
    const sidebarBlur = getComputedStyle(document.querySelector(".sidebar")!).backdropFilter;
    const topbarBlur = getComputedStyle(document.querySelector(".topbar")!).backdropFilter;
    return { dockBlur, sidebarBlur, topbarBlur };
  });
  expect(blurAudit.dockBlur).toContain("blur(16px)");
  expect(blurAudit.sidebarBlur).toBe("none");
  expect(blurAudit.topbarBlur).toBe("none");

  // 1) Editorial Swiss Zen Home (Dark Graphite)
  await page.screenshot({ path: path.join(ARTIFACT_DIR, "editorial-zen-home-dark.png") });

  // 2) Zen Focus Mode with synced lyrics via 'Z' key
  await page.keyboard.press("KeyZ");
  await expect(page.locator(".zen-overlay")).toBeVisible();
  await expect(page.getByText("Silence")).toBeVisible();
  await page.screenshot({ path: path.join(ARTIFACT_DIR, "editorial-zen-focus-lyrics.png") });

  // Exit Zen Focus Mode with Escape
  await page.keyboard.press("Escape");
  await expect(page.locator(".zen-overlay")).toHaveCount(0);

  // 3) Queue + WASAPI Telemetry panel open
  await page.getByRole("button", { name: "Buka antrean" }).click();
  await expect(page.locator(".queue-panel")).toBeVisible();
  await page.locator(".queue-panel").getByRole("tab", { name: "Telemetry" }).click();
  await expect(page.locator(".telemetry-list")).toBeVisible();
  await page.screenshot({ path: path.join(ARTIFACT_DIR, "editorial-zen-queue-telemetry.png") });

  // 4) Warm Light & OLED Pitch Black themes + 5) Settings (Canvas Tidal/Spotify + Audio)
  await page.getByRole("button", { name: "Settings" }).last().click();
  await expect(page.getByRole("dialog", { name: "Settings" })).toBeVisible();

  // Artwork / Canvas tab screenshot
  await page.getByRole("tab", { name: "Artwork" }).click();
  await expect(page.getByText("tidal (Primary Canvas)")).toBeVisible();
  await expect(page.getByText("Spotify Canvas (optional)")).toBeVisible();
  await expect(page.getByText("Windows reports a metered connection")).toBeVisible();
  await page.screenshot({ path: path.join(ARTIFACT_DIR, "editorial-zen-settings-canvas.png") });

  // Switch to Warm Light theme and capture full window
  await page.getByRole("tab", { name: "Playback" }).click();
  await page.getByRole("combobox", { name: "Theme" }).click();
  await page.getByRole("option", { name: "Light" }).click();
  await page.keyboard.press("Escape");
  await expect(page.locator(".app-shell")).toHaveClass(/theme-light/);
  await page.screenshot({ path: path.join(ARTIFACT_DIR, "editorial-zen-theme-light.png") });

  // Switch to OLED Pitch Black theme and capture full window
  await page.getByRole("button", { name: "Settings" }).last().click();
  await page.getByRole("tab", { name: "Playback" }).click();
  await page.getByRole("combobox", { name: "Theme" }).click();
  await page.getByRole("option", { name: "OLED Pitch Black" }).click();
  await page.keyboard.press("Escape");
  await expect(page.locator(".app-shell")).toHaveClass(/theme-oled/);
  await page.screenshot({ path: path.join(ARTIFACT_DIR, "editorial-zen-theme-oled.png") });
});

test("wires Spotify Canvas connect/disconnect and gates read-only playlists", async ({ page }) => {
  const fixture = await installEditorialFixture(page, { theme: "dark", queueOpen: false, language: "en" });
  await page.goto("/");

  // Test Spotify Canvas connect & disconnect
  await page.getByRole("button", { name: "Settings" }).last().click();
  await page.getByRole("tab", { name: "Artwork" }).click();
  await page.getByLabel("Spotify sp_dc cookie or session token").fill("sp_dc_fixture_value");
  await page.getByRole("button", { name: "Connect Spotify Canvas", exact: true }).click();
  await expect.poll(() => fixture.spotifyConnected).toBe(true);
  expect(fixture.spotifyPayloads[0]).toEqual({ spDc: "sp_dc_fixture_value" });
  await expect(page.getByLabel("Spotify sp_dc cookie or session token")).toHaveValue("");
  await page.getByRole("button", { name: "Disconnect Spotify Canvas", exact: true }).click();
  await expect.poll(() => fixture.spotifyConnected).toBe(false);
  await page.keyboard.press("Escape");

  // Test playlist ownership/capability gating
  await page.getByRole("navigation").getByRole("button", { name: "Library", exact: true }).click();
  await expect(page.getByText("Owned Studio Mix")).toBeVisible();
  await expect(page.getByText("Editorial Curated Mix")).toBeVisible();

  // Owned playlist exposes Edit & Delete
  await page.getByRole("button", { name: "Menu Owned Studio Mix", exact: true }).click();
  await expect(page.getByRole("menuitem", { name: "Edit playlist" })).toBeVisible();
  await expect(page.getByRole("menuitem", { name: "Delete playlist" })).toBeVisible();
  await page.keyboard.press("Escape");

  // Read-only playlist hides Edit & Delete
  await page.getByRole("button", { name: "Menu Editorial Curated Mix", exact: true }).click();
  await expect(page.getByRole("menuitem", { name: "Edit playlist" })).toHaveCount(0);
  await expect(page.getByRole("menuitem", { name: "Delete playlist" })).toHaveCount(0);
  await page.keyboard.press("Escape");

  // Opening read-only playlist hides reorder & remove controls
  await page.getByRole("button", { name: "Buka Editorial Curated Mix" }).click();
  await expect(page.locator(".track-row").first()).toBeVisible();
  await page.getByRole("button", { name: "Menu Klangfarbenstudie IV", exact: true }).click();
  await expect(page.getByRole("menuitem", { name: "Move up in playlist" })).toHaveCount(0);
  await expect(page.getByRole("menuitem", { name: "Move down in playlist" })).toHaveCount(0);
  await expect(page.getByRole("menuitem", { name: "Hapus dari playlist" })).toHaveCount(0);
});
