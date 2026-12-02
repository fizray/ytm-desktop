import { expect, test } from "@playwright/test";
import path from "node:path";

test.use({ baseURL: "http://127.0.0.1:5173", viewport: { width: 1440, height: 940 } });

const ARTIFACT_DIR =
  process.env.YTMD_SCREENSHOT_DIR ||
  "/home/fizray/.gemini/antigravity/brain/05cfae14-3b41-46b4-9ea6-7968154dde0c";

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

test("captures Full-Bleed Player, Home, and Zen screenshots and verifies layout, Glass Dose Cap, and themes", async ({ page }) => {
  await installEditorialFixture(page, { theme: "dark", queueOpen: false, language: "en" });
  await page.goto("/");

  await expect(page.locator(".editorial-hero-title")).toHaveText("Klangfarbenstudie IV");
  await expect(page.locator(".brand-name")).toHaveText("ytmd");
  await expect(page.locator(".queue-panel")).toHaveCount(0);

  // Verify Glass Dose Cap & full-width flush bottom bar (NO floating island, NO right sidebar)
  const layoutAudit = await page.evaluate(() => {
    const bar = document.querySelector(".player-bar")!;
    const barRect = bar.getBoundingClientRect();
    const barStyle = getComputedStyle(bar);
    const sidebarBlur = getComputedStyle(document.querySelector(".sidebar")!).backdropFilter;
    const topbarBlur = getComputedStyle(document.querySelector(".topbar")!).backdropFilter;
    return {
      dockBlur: barStyle.backdropFilter,
      borderRadius: barStyle.borderRadius,
      left: Math.round(barRect.left),
      width: Math.round(barRect.width),
      bottom: Math.round(barRect.bottom),
      innerWidth: window.innerWidth,
      innerHeight: window.innerHeight,
      sidebarBlur,
      topbarBlur,
    };
  });
  expect(layoutAudit.dockBlur).toContain("blur(16px)");
  expect(layoutAudit.borderRadius).toBe("0px");
  expect(layoutAudit.left).toBe(0);
  expect(layoutAudit.width).toBe(layoutAudit.innerWidth);
  expect(layoutAudit.bottom).toBe(layoutAudit.innerHeight);
  expect(layoutAudit.sidebarBlur).toBe("none");
  expect(layoutAudit.topbarBlur).toBe("none");

  // 1) Home browse view with full-width flush bottom bar and zero right sidebar
  await page.screenshot({ path: path.join(ARTIFACT_DIR, "fullbleed-home-browse.png"), animations: "disabled" });

  // 2) Full-bleed Player View (Up next queue tab) filling entire main viewport
  await page.getByRole("button", { name: "Buka antrean" }).click();
  await expect(page.locator(".full-player-screen")).toBeVisible();
  await expect(page.locator(".queue-panel")).toHaveCount(0);
  await expect(page.locator(".queue-item")).toHaveCount(4);

  const playerRectAudit = await page.evaluate(() => {
    const main = document.querySelector(".main-content")!.getBoundingClientRect();
    const screen = document.querySelector(".full-player-screen")!.getBoundingClientRect();
    const art = document.querySelector(".full-art")!.getBoundingClientRect();
    return {
      mainWidth: Math.round(main.width),
      screenWidth: Math.round(screen.width),
      screenTop: Math.round(screen.top),
      mainTop: Math.round(main.top),
      artWidth: Math.round(art.width),
      artHeight: Math.round(art.height),
    };
  });
  expect(playerRectAudit.screenWidth).toBe(playerRectAudit.mainWidth);
  expect(playerRectAudit.screenTop).toBe(playerRectAudit.mainTop);
  expect(playerRectAudit.artWidth).toBeGreaterThanOrEqual(300);
  expect(playerRectAudit.artHeight).toBe(playerRectAudit.artWidth);
  await page.screenshot({ path: path.join(ARTIFACT_DIR, "fullbleed-player-queue.png"), animations: "disabled" });

  // 3) Full-bleed Player View -> Lyrics tab open
  const lyricsTab = page.locator(".full-player-screen").getByRole("tab", { name: "Lyrics" });
  await lyricsTab.click();
  await expect(lyricsTab).toHaveAttribute("aria-selected", "true");
  await expect(page.getByText("Silence")).toBeVisible();
  await page.screenshot({ path: path.join(ARTIFACT_DIR, "fullbleed-player-lyrics.png"), animations: "disabled" });

  // 4) Full-bleed Player View -> Telemetry tab open
  const telemetryTab = page.locator(".full-player-screen").getByRole("tab", { name: "Telemetry" });
  await telemetryTab.click();
  await expect(telemetryTab).toHaveAttribute("aria-selected", "true");
  await expect(page.locator(".telemetry-list")).toBeVisible();
  await page.screenshot({ path: path.join(ARTIFACT_DIR, "fullbleed-player-telemetry.png"), animations: "disabled" });

  // 5) Zen Focus Mode with synced lyrics via 'Z' key
  await page.keyboard.press("KeyZ");
  await expect(page.locator(".zen-overlay")).toBeVisible();
  await expect(page.locator(".zen-overlay").getByText("Silence")).toBeVisible();
  await page.screenshot({ path: path.join(ARTIFACT_DIR, "fullbleed-zen-focus.png"), animations: "disabled" });

  // Exit Zen Focus Mode with Escape
  await page.keyboard.press("Escape");
  await expect(page.locator(".zen-overlay")).toHaveCount(0);

  // Return to Home browse
  await page.getByRole("button", { name: "Back to browsing" }).click();
  await expect(page.locator(".editorial-hero-title")).toBeVisible();

  // Verify Settings Canvas + Warm Light & OLED Pitch Black themes
  await page.getByRole("button", { name: "Settings" }).last().click();
  await expect(page.getByRole("dialog", { name: "Settings" })).toBeVisible();

  await page.getByRole("tab", { name: "Artwork" }).click();
  await expect(page.getByText("tidal (Primary Canvas)")).toBeVisible();
  await expect(page.getByText("Spotify Canvas (optional)")).toBeVisible();
  await expect(page.getByText("Windows reports a metered connection")).toBeVisible();

  await page.getByRole("tab", { name: "Playback" }).click();
  await page.getByRole("combobox", { name: "Theme" }).click();
  await page.getByRole("option", { name: "Light" }).click();
  await page.keyboard.press("Escape");
  await expect(page.locator(".app-shell")).toHaveClass(/theme-light/);

  await page.getByRole("button", { name: "Settings" }).last().click();
  await page.getByRole("tab", { name: "Playback" }).click();
  await page.getByRole("combobox", { name: "Theme" }).click();
  await page.getByRole("option", { name: "OLED Pitch Black" }).click();
  await page.keyboard.press("Escape");
  await expect(page.locator(".app-shell")).toHaveClass(/theme-oled/);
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
