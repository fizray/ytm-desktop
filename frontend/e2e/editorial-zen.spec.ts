import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import path from "node:path";

test.use({ baseURL: "http://127.0.0.1:5173", viewport: { width: 1440, height: 940 } });

const SILENCE_MP3_DATA_URL = `data:audio/mpeg;base64,${readFileSync(
  new URL("./fixtures/silence.mp3", import.meta.url),
).toString("base64")}`;

const MOTION_WEBM_BYTES = readFileSync(
  new URL("./fixtures/motion-sample.webm", import.meta.url),
);

const ARTIFACT_DIR =
  process.env.YTMD_SCREENSHOT_DIR || path.resolve("../artifacts");

function svgCover(bg: string, accent: string, label: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="560" height="560" viewBox="0 0 560 560">
    <rect width="560" height="560" fill="${bg}"/>
    <rect x="36" y="36" width="488" height="488" fill="none" stroke="${accent}" stroke-width="2.5" opacity="0.55"/>
    <circle cx="280" cy="250" r="128" fill="${accent}" opacity="0.92"/>
    <circle cx="280" cy="250" r="46" fill="${bg}"/>
    <line x1="68" y1="448" x2="492" y2="448" stroke="#f4f5f7" stroke-width="2" opacity="0.7"/>
    <text x="68" y="492" fill="#f4f5f7" font-family="sans-serif" font-size="28" font-weight="700" letter-spacing="4">${label}</text>
  </svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

const tracks = [
  {
    id: "ed-track-1",
    title: "Klangfarbenstudie IV",
    artist: "Nils Frahm",
    album: "All Melody",
    duration: 287,
    kind: "song" as const,
    thumbnail: svgCover("#1c1d22", "#e07a5f", "EDITION 01"),
    year: 2024,
  },
  {
    id: "ed-track-2",
    title: "Aqueous Transmission",
    artist: "Ryuichi Sakamoto",
    album: "12",
    duration: 181,
    kind: "song" as const,
    thumbnail: svgCover("#172026", "#3d8b7d", "EDITION 02"),
    year: 2023,
  },
  {
    id: "ed-track-3",
    title: "Nocturne in Graphite",
    artist: "Hania Rani",
    album: "Ghosts",
    duration: 212,
    kind: "song" as const,
    thumbnail: svgCover("#231c1a", "#c98a4b", "EDITION 03"),
    year: 2025,
  },
  {
    id: "ed-track-4",
    title: "Static Meridian",
    artist: "Floating Points",
    album: "Crush",
    duration: 178,
    kind: "song" as const,
    thumbnail: svgCover("#181c24", "#5c7fa3", "EDITION 04"),
    year: 2022,
  },
];

async function installEditorialFixture(
  page: import("@playwright/test").Page,
  opts?: {
    theme?: "dark" | "oled" | "light";
    language?: "en" | "id";
    motionUrl?: string;
    colors?: Record<string, string>;
  },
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
          queueOpen: false,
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
          playerMode: "full",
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
      return route.fulfill({
        json: {
          providers: ["apple", "tidal", "spotify"],
          disabled: { spotify: !spotifyConnected },
          appleMusic: { storefront: "us" },
          spotify: { connected: spotifyConnected, expired: false, lastError: "" },
          genreEnabled: false,
        },
      });
    }
    if (pathname === "artwork") {
      return route.fulfill({
        json: {
          result: {
            albumArtworkUrl: tracks[0].thumbnail,
            ...(opts?.motionUrl
              ? { motionUrl: opts.motionUrl, motionStatus: "available" }
              : {}),
            ...(opts?.colors ? { colors: opts.colors } : {}),
            year: 2024,
            genres: ["Modern Classical", "Ambient"],
          },
          statuses: [
            { provider: "apple", state: "matched" },
            { provider: "tidal", state: "cached" },
            { provider: "spotify", state: spotifyConnected ? "ok" : "disabled" },
          ],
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
    if (pathname === "window/state") {
      return route.fulfill({ json: { desktop: true, maximized: false } });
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
    if (pathname === "resolve") {
      return route.fulfill({
        json: {
          url: SILENCE_MP3_DATA_URL,
          mime: 'audio/mpeg',
          bitrate: 160000,
          sampleRate: "48000",
          channels: 2,
          duration: 287,
        },
      });
    }
    if (pathname === "playback/start") {
      return route.fulfill({ json: { id: "ed-play-1" } });
    }
    if (pathname === "native-audio/start" || pathname === "native-audio/status" || pathname === "native-audio/volume") {
      return route.fulfill({
        json: {
          state: "playing",
          outputMode: "exclusive",
          fallback: "shared-webview-available",
          input: "relay; decoded by FFmpeg",
          output: "PCM16 stereo 48000 Hz",
          resampled: true,
          position: 18,
          duration: 287,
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
    if (pathname === "native-audio/stop") {
      return route.fulfill({
        json: {
          state: "stopped",
          outputMode: "exclusive",
          fallback: "shared-webview-available",
          output: "PCM16 stereo 48000 Hz",
          position: 18,
          duration: 287,
          volume: 0.78,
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

test("verifies YTM clean layout, locked 72px sidebar, no EditorialHero or burger, auto Full View, simple bottom bar", async ({ page }) => {
  await installEditorialFixture(page, { theme: "dark", language: "en" });
  await page.addInitScript(() => localStorage.removeItem("ytmusic.native-exclusive"));
  await page.goto("/");

  // Initial paused restore stays on Home browse straight into horizontal shelves (no EditorialHero or page-heading)
  await expect(page.locator(".shelf-carousel").first()).toBeVisible();
  await expect(page.getByRole("heading", { name: "Heavy Rotation" })).toBeVisible();
  await expect(page.locator(".editorial-hero")).toHaveCount(0);
  await expect(page.locator(".page-heading")).toHaveCount(0);
  await expect(page.locator(".topbar-menu-btn")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Toggle sidebar|Alihkan sidebar/i })).toHaveCount(0);
  await expect(page.locator(".brand-name")).toHaveText("ytmd");
  await expect(page.locator(".full-player-screen")).toHaveCount(0);

  // Verify Sidebar is permanently locked at 72px with ONLY Home, Explore, Library, Replay
  const sidebarAudit = await page.evaluate(() => {
    const sidebar = document.querySelector(".sidebar")!;
    const navButtons = [...sidebar.querySelectorAll(".nav-link")].map((b) =>
      b.textContent?.trim(),
    );
    return {
      width: Math.round(sidebar.getBoundingClientRect().width),
      hasExpandedClass: sidebar.classList.contains("is-expanded"),
      navButtons,
      hasCollection: !!sidebar.querySelector(".collection-link"),
      hasListenAgain: !!sidebar.querySelector(".listen-again-sidebar"),
    };
  });
  expect(sidebarAudit.width).toBe(72);
  expect(sidebarAudit.hasExpandedClass).toBe(false);
  expect(sidebarAudit.navButtons).toEqual(["Home", "Explore", "Library", "Replay"]);
  expect(sidebarAudit.hasCollection).toBe(false);
  expect(sidebarAudit.hasListenAgain).toBe(false);

  // Verify ZERO Zen Focus buttons/shortcuts
  await expect(page.getByRole("button", { name: /Zen/i })).toHaveCount(0);
  await page.keyboard.press("KeyZ");
  await expect(page.locator(".zen-overlay")).toHaveCount(0);

  // Verify simple unbloated bottom bar + Glass Dose Cap = 1
  const barAudit = await page.evaluate(() => {
    const bar = document.querySelector(".player-bar")!;
    const barRect = bar.getBoundingClientRect();
    const barStyle = getComputedStyle(bar);
    const scrubberRect = document.querySelector(".player-edge-scrubber")!.getBoundingClientRect();
    return {
      dockBlur: barStyle.backdropFilter,
      borderRadius: barStyle.borderRadius,
      left: Math.round(barRect.left),
      width: Math.round(barRect.width),
      height: Math.round(barRect.height),
      bottom: Math.round(barRect.bottom),
      innerWidth: window.innerWidth,
      innerHeight: window.innerHeight,
      scrubberWidth: Math.round(scrubberRect.width),
      sidebarBlur: getComputedStyle(document.querySelector(".sidebar")!).backdropFilter,
      topbarBlur: getComputedStyle(document.querySelector(".topbar")!).backdropFilter,
      hasExclusiveSwitchInBar: !!bar.querySelector('[role="switch"]'),
    };
  });
  expect(barAudit.dockBlur).toContain("blur(16px)");
  expect(barAudit.borderRadius).toBe("0px");
  expect(barAudit.left).toBe(0);
  expect(barAudit.width).toBe(barAudit.innerWidth);
  expect(barAudit.height).toBeLessThanOrEqual(84);
  expect(barAudit.bottom).toBe(barAudit.innerHeight);
  expect(barAudit.scrubberWidth).toBe(barAudit.innerWidth);
  expect(barAudit.sidebarBlur).toBe("none");
  expect(barAudit.topbarBlur).toBe("none");
  expect(barAudit.hasExclusiveSwitchInBar).toBe(false);

  // Verify custom frameless titlebar, seamless topbar/sidebar at rest, and spacious borderless cards
  const chromeAudit = await page.evaluate(() => {
    const titlebar = document.querySelector(".window-titlebar")!;
    const titleRect = titlebar.getBoundingClientRect();
    const titleStyle = getComputedStyle(titlebar);
    const topbar = document.querySelector(".topbar")!;
    const topbarStyle = getComputedStyle(topbar);
    const sidebar = document.querySelector(".sidebar")!;
    const sidebarStyle = getComputedStyle(sidebar);
    const card = document.querySelector(".music-card")!;
    const cardStyle = getComputedStyle(card);
    const track = document.querySelector(".shelf-track")!;
    const trackStyle = getComputedStyle(track);
    return {
      titleTop: Math.round(titleRect.top),
      titleHeight: Math.round(titleRect.height),
      titleBg: titleStyle.backgroundColor,
      topbarBg: topbarStyle.backgroundColor,
      topbarBorderBottom: topbarStyle.borderBottomColor,
      sidebarBg: sidebarStyle.backgroundColor,
      sidebarBorderRight: sidebarStyle.borderRightColor,
      cardBorderTopWidth: cardStyle.borderTopWidth,
      cardPaddingTop: cardStyle.paddingTop,
      cardWidth: Math.round(card.getBoundingClientRect().width),
      shelfGap: parseFloat(trackStyle.columnGap || "0"),
    };
  });
  expect(chromeAudit.titleTop).toBe(0);
  expect(chromeAudit.titleHeight).toBe(32);
  expect(chromeAudit.titleBg).toBe("rgba(0, 0, 0, 0)");
  await expect(page.getByRole("button", { name: "Minimize window" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Maximize window" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Close window" })).toBeVisible();
  expect(chromeAudit.topbarBg).toBe("rgba(0, 0, 0, 0)");
  expect(chromeAudit.topbarBorderBottom).toBe("rgba(0, 0, 0, 0)");
  expect(chromeAudit.sidebarBg).toBe("rgba(0, 0, 0, 0)");
  expect(chromeAudit.sidebarBorderRight).toBe("rgba(0, 0, 0, 0)");
  expect(chromeAudit.cardBorderTopWidth).toBe("0px");
  expect(chromeAudit.cardPaddingTop).toBe("0px");
  expect(chromeAudit.cardWidth).toBeGreaterThanOrEqual(184);
  expect(chromeAudit.shelfGap).toBeGreaterThanOrEqual(20);

  // 1) Capture Home browse view (no EditorialHero, no burger button, locked 72px rail straight into shelves)
  await page.screenshot({
    path: path.join(ARTIFACT_DIR, "ytm-home-trimmed.png"),
    animations: "disabled",
  });

  // Playing the restored track automatically enters Full View (NOT OS fullscreen!)
  await page.getByRole("button", { name: "Putar", exact: true }).click();
  await expect(page.locator(".full-player-screen")).toBeVisible();
  // Wait for sidebar slide-out transition to settle completely off-canvas
  await expect
    .poll(() =>
      page.evaluate(() => Math.round(document.querySelector(".sidebar")!.getBoundingClientRect().right)),
    )
    .toBeLessThanOrEqual(0);
  expect(await page.evaluate(() => Boolean(document.fullscreenElement))).toBe(false);
  await expect(page.locator(".full-player-nav")).toHaveCount(0);
  await expect(page.locator(".queue-item")).toHaveCount(4);
  await expect(page.locator(".queue-duration").first()).toHaveText("4:47");

  const playerRectAudit = await page.evaluate(() => {
    const shell = document.querySelector(".app-shell")!;
    const titlebarEl = document.querySelector(".window-titlebar")!;
    const titlebar = titlebarEl.getBoundingClientRect();
    const titlebarStyle = getComputedStyle(titlebarEl);
    const sidebar = document.querySelector(".sidebar")!.getBoundingClientRect();
    const topbarEl = document.querySelector(".topbar")!;
    const topbar = topbarEl.getBoundingClientRect();
    const topbarStyle = getComputedStyle(topbarEl);
    const playerBar = document.querySelector(".player-bar")!.getBoundingClientRect();
    const main = document.querySelector(".main-content")!.getBoundingClientRect();
    const screenEl = document.querySelector(".full-player-screen")!;
    const screen = screenEl.getBoundingClientRect();
    const artEl = document.querySelector(".full-art")!;
    const art = artEl.getBoundingClientRect();
    const artStyle = getComputedStyle(artEl);
    const panel = document.querySelector(".full-player-panel")!;
    const panelRect = panel.getBoundingClientRect();
    const panelStyle = getComputedStyle(panel);
    return {
      isFullActive: shell.classList.contains("is-full-player-active"),
      isMotionActive: screenEl.classList.contains("is-motion-active"),
      innerWidth: window.innerWidth,
      innerHeight: window.innerHeight,
      titlebarBottom: Math.round(titlebar.bottom),
      titlebarBg: titlebarStyle.backgroundColor,
      topbarBg: topbarStyle.backgroundColor,
      topbarBgImage: topbarStyle.backgroundImage,
      sidebarRight: Math.round(sidebar.right),
      topbarBottom: Math.round(topbar.bottom),
      playerBarTop: Math.round(playerBar.top),
      mainWidth: Math.round(main.width),
      screenWidth: Math.round(screen.width),
      screenHeight: Math.round(screen.height),
      screenLeft: Math.round(screen.left),
      screenTop: Math.round(screen.top),
      screenBottom: Math.round(screen.bottom),
      mainTop: Math.round(main.top),
      artWidth: Math.round(art.width),
      artHeight: Math.round(art.height),
      artLeft: Math.round(art.left),
      artRight: Math.round(art.right),
      artTop: Math.round(art.top),
      artBottom: Math.round(art.bottom),
      artRadius: parseFloat(artStyle.borderTopLeftRadius),
      artMaskImage: artStyle.maskImage || artStyle.webkitMaskImage || "none",
      panelLeft: Math.round(panelRect.left),
      panelRadius: parseFloat(panelStyle.borderTopLeftRadius),
      panelRightGap: Math.round(screen.right - panelRect.right),
      panelTop: Math.round(panelRect.top),
      panelBottom: Math.round(panelRect.bottom),
    };
  });
  expect(playerRectAudit.isFullActive).toBe(true);
  expect(playerRectAudit.isMotionActive).toBe(false);
  // Sidebar slides off-canvas (0 layout width) when Full Player is active
  expect(playerRectAudit.sidebarRight).toBeLessThanOrEqual(0);
  // Full-player screen & ambient backdrop bleed seamlessly up to y = 0 behind topbar and titlebar
  expect(playerRectAudit.screenLeft).toBe(0);
  expect(playerRectAudit.screenTop).toBe(0);
  expect(playerRectAudit.titlebarBg).toBe("rgba(0, 0, 0, 0)");
  expect(playerRectAudit.topbarBg).toBe("rgba(0, 0, 0, 0)");
  expect(playerRectAudit.topbarBgImage).toBe("none");
  expect(playerRectAudit.screenWidth).toBe(playerRectAudit.innerWidth);
  expect(playerRectAudit.screenBottom).toBe(playerRectAudit.innerHeight);
  expect(playerRectAudit.screenWidth).toBe(playerRectAudit.mainWidth);
  expect(playerRectAudit.screenTop).toBe(playerRectAudit.mainTop);
  // Static artwork mode displays a crisp centered square cover (YouTube Music style, NOT zoomed full-bleed)
  expect(Math.abs(playerRectAudit.artWidth - playerRectAudit.artHeight)).toBeLessThanOrEqual(1);
  expect(playerRectAudit.artWidth).toBeGreaterThanOrEqual(320);
  expect(playerRectAudit.artWidth).toBeLessThanOrEqual(500);
  expect(playerRectAudit.artLeft).toBeGreaterThan(40);
  expect(playerRectAudit.artRight).toBeLessThan(playerRectAudit.panelLeft - 16);
  expect(playerRectAudit.artTop).toBeGreaterThanOrEqual(playerRectAudit.topbarBottom);
  expect(playerRectAudit.artBottom).toBeLessThanOrEqual(playerRectAudit.playerBarTop);
  expect(playerRectAudit.artRadius).toBe(8);
  expect(playerRectAudit.artMaskImage).toBe("none");
  // Floating translucent rounded right panel cleanly inset below topbar and above player bar
  expect(playerRectAudit.panelRadius).toBeGreaterThanOrEqual(16);
  expect(playerRectAudit.panelRightGap).toBeGreaterThanOrEqual(12);
  expect(playerRectAudit.panelTop).toBeGreaterThanOrEqual(playerRectAudit.topbarBottom + 10);
  expect(playerRectAudit.panelBottom).toBeLessThanOrEqual(playerRectAudit.playerBarTop - 10);

  // 2) Capture Full View (UP NEXT tab active, no burger button, locked 72px left rail, clean 68px bottom bar)
  await page.screenshot({
    path: path.join(ARTIFACT_DIR, "ytm-fullview-upnext.png"),
    animations: "disabled",
  });

  // Switch to LYRICS tab
  const lyricsTab = page.locator(".full-player-screen").getByRole("tab", { name: "Lyrics" });
  await lyricsTab.click();
  await expect(lyricsTab).toHaveAttribute("aria-selected", "true");
  await expect(page.getByText("Silence")).toBeVisible();

  // Switch to AUDIO INFO tab, enable Exclusive output to verify real WASAPI stats
  const telemetryTab = page.locator(".full-player-screen").getByRole("tab", { name: "Audio Info" });
  await telemetryTab.click();
  await expect(telemetryTab).toHaveAttribute("aria-selected", "true");
  await page.getByRole("switch", { name: "Exclusive output" }).check({ force: true });
  await expect(page.getByText("Active (WASAPI Exclusive)")).toBeVisible();
  await expect(page.getByText("PCM16 stereo 48000 Hz")).toBeVisible();
  await page.getByRole("switch", { name: "Exclusive output" }).click({ force: true });
  await expect(page.getByRole("switch", { name: "Exclusive output" })).not.toBeChecked();

  // Clicking chevron ▾ closes Full View back to browsing; clicking ▴ re-opens it
  await page.getByRole("button", { name: "Close full player" }).click();
  await expect(page.locator(".full-player-screen")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Heavy Rotation" })).toBeVisible();

  await page.getByRole("button", { name: "Open full player" }).click();
  await expect(page.locator(".full-player-screen")).toBeVisible();

  // Keyboard focus (:focus-within) reveals the hidden sidebar
  const homeNavBtn = page.getByRole("navigation").getByRole("button", { name: "Home", exact: true });
  await homeNavBtn.focus();
  await expect
    .poll(() =>
      page.evaluate(() => Math.round(document.querySelector(".sidebar")!.getBoundingClientRect().left)),
    )
    .toBe(0);
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await expect
    .poll(() =>
      page.evaluate(() => Math.round(document.querySelector(".sidebar")!.getBoundingClientRect().right)),
    )
    .toBeLessThanOrEqual(0);

  // Hovering left-edge hotspot reveals the sidebar as a floating overlay, and clicking Home closes Full View
  await page.locator(".sidebar-hover-zone").hover();
  await expect
    .poll(() =>
      page.evaluate(() => Math.round(document.querySelector(".sidebar")!.getBoundingClientRect().left)),
    )
    .toBe(0);
  await homeNavBtn.click();
  await expect(page.locator(".full-player-screen")).toHaveCount(0);

  // Verify Settings Canvas + Warm Light & OLED Pitch Black themes
  await page.getByRole("button", { name: "Settings" }).click();
  await expect(page.getByRole("dialog", { name: "Settings" })).toBeVisible();

  await page.getByRole("tab", { name: "Artwork" }).click();
  await expect(page.getByText("Apple Music (Animated Artwork)")).toBeVisible();
  await expect(page.getByText("Tidal (Video Covers)")).toBeVisible();
  await expect(page.getByText("Spotify Canvas (optional)", { exact: true })).toBeVisible();
  await expect(page.getByText(/metered connection/i)).toHaveCount(0);

  await page.getByRole("tab", { name: "Playback" }).click();
  await page.getByRole("combobox", { name: "Theme" }).click();
  await page.getByRole("option", { name: "Light" }).click();
  await page.keyboard.press("Escape");
  await expect(page.locator(".app-shell")).toHaveClass(/theme-light/);

  await page.getByRole("button", { name: "Settings" }).click();
  await page.getByRole("tab", { name: "Playback" }).click();
  await page.getByRole("combobox", { name: "Theme" }).click();
  await page.getByRole("option", { name: "OLED Pitch Black" }).click();
  await page.keyboard.press("Escape");
  await expect(page.locator(".app-shell")).toHaveClass(/theme-oled/);
});

test("wires Spotify Canvas connect/disconnect and gates read-only playlists", async ({ page }) => {
  const fixture = await installEditorialFixture(page, { theme: "dark", language: "en" });
  await page.goto("/");

  // Test Spotify Canvas connect & disconnect
  await page.getByRole("button", { name: "Settings" }).click();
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

test("verifies active animated artwork full-bleed mode, curved radial blur mask, and hover brightness", async ({ page }) => {
  await page.route("**/fixtures/motion-sample.webm", (route) =>
    route.fulfill({
      status: 200,
      contentType: "video/webm",
      body: MOTION_WEBM_BYTES,
    }),
  );
  await installEditorialFixture(page, {
    theme: "dark",
    language: "en",
    motionUrl: "http://127.0.0.1:5173/fixtures/motion-sample.webm",
    colors: { background: "#0d1f24", key: "#22b8a6" },
  });
  await page.goto("/");

  await page.getByRole("button", { name: "Putar", exact: true }).click();
  await expect(page.locator(".full-player-screen.is-motion-active")).toBeVisible();
  await expect(page.locator('.full-art-motion[data-ready="true"]')).toBeVisible();
  await expect(page.locator('.full-player-backdrop-motion[data-ready="true"]')).toBeVisible();

  // Wait for motion foreground and living blurred backdrop opacity transitions to settle
  await expect
    .poll(() =>
      page.evaluate(() => ({
        artOpacity: parseFloat(getComputedStyle(document.querySelector(".full-art-motion")!).opacity),
        backdropOpacity: parseFloat(
          getComputedStyle(document.querySelector(".full-player-backdrop-motion")!).opacity,
        ),
      })),
    )
    .toEqual({ artOpacity: 1, backdropOpacity: expect.any(Number) });
  await expect
    .poll(() =>
      page.evaluate(() =>
        parseFloat(getComputedStyle(document.querySelector(".full-player-backdrop-motion")!).opacity),
      ),
    )
    .toBeGreaterThanOrEqual(0.55);

  const motionAudit = await page.evaluate(() => {
    const titlebar = document.querySelector(".window-titlebar")!.getBoundingClientRect();
    const screen = document.querySelector(".full-player-screen")!.getBoundingClientRect();
    const artEl = document.querySelector(".full-art")!;
    const art = artEl.getBoundingClientRect();
    const artStyle = getComputedStyle(artEl);
    const motionEl = document.querySelector(".full-art-motion")!;
    const motionStyle = getComputedStyle(motionEl);
    const backdropMotion = document.querySelector(".full-player-backdrop-motion")!;
    const backdropStyle = getComputedStyle(backdropMotion);
    return {
      innerWidth: window.innerWidth,
      innerHeight: window.innerHeight,
      titlebarBottom: Math.round(titlebar.bottom),
      screenWidth: Math.round(screen.width),
      artLeft: Math.round(art.left),
      artTop: Math.round(art.top),
      artBottom: Math.round(art.bottom),
      artWidth: Math.round(art.width),
      artMaskImage: artStyle.maskImage || artStyle.webkitMaskImage || "",
      motionFilterDefault: motionStyle.filter,
      backdropOpacity: parseFloat(backdropStyle.opacity),
    };
  });

  expect(motionAudit.artLeft).toBe(0);
  expect(motionAudit.artTop).toBe(0);
  expect(motionAudit.artBottom).toBe(motionAudit.innerHeight);
  expect(motionAudit.artWidth).toBeGreaterThanOrEqual(
    Math.round(motionAudit.screenWidth * 0.62),
  );
  expect(motionAudit.artMaskImage).toContain("radial-gradient");
  expect(motionAudit.motionFilterDefault).toContain("brightness(0.68)");
  expect(motionAudit.backdropOpacity).toBeGreaterThanOrEqual(0.55);

  // Hovering artwork restores full brightness without blocking right panel or controls
  await page.mouse.move(260, 420);
  await expect
    .poll(() =>
      page.evaluate(() => getComputedStyle(document.querySelector(".full-art-motion")!).filter),
    )
    .toContain("brightness(1)");

  // Clicking Lyrics tab in floating right panel still works cleanly
  const lyricsTab = page.locator(".full-player-screen").getByRole("tab", { name: "Lyrics" });
  await lyricsTab.click();
  await expect(lyricsTab).toHaveAttribute("aria-selected", "true");
});
