# ytmd

`ytmd` is a Windows desktop client for YouTube Music built with **Wails 3**, **Go**, and a **zero-Mantine Editorial Swiss Zen** React/TypeScript interface. It renders its own UI over WebView2 without Electron and without embedding the YouTube Music web app in an iframe.

## Scope & Exclusions

- **Target platform:** Windows 10/11 (`amd64`, WebView2 runtime).
- **Non-goals:** No Electron, no web-wrapper container, no local music library scanner, and no offline song downloads.

## Features

- **Editorial Swiss Zen UI:** Modular React/TypeScript frontend with custom accessible primitives (zero Mantine), four calibrated themes (`System`, `Dark Graphite`, `OLED Pitch Black`, `Warm Light`), optional cover-derived accent tint, sticky header clock, horizontal free-scroll shelves, Floating Island dock, and `Z`-key Zen Focus mode.
- **Playback & Queue:** Tiered queue (`manual` -> `context` -> `autoplay` with session deduplication), shuffle, repeat (`off` / `all` / `one`), compatible WebM/Opus gapless playback, configurable crossfade, and native Windows SMTC media-key integration.
- **WASAPI & Real Telemetry:** Windows WASAPI Exclusive/Shared output selection with handoff/fallback, plus an audio pipeline inspector reporting real source, codec, bitrate, sample rate, bit depth, buffer readiness, and active processing.
- **Synced Lyrics:** Multi-provider lookup (LRCLIB and configured providers) with line and word/syllable sync, click-to-seek, single-source `lyricsOffsetSeconds` adjustment, on-demand translation, romanization (external + WanaKana), inactive-line blur / reduced-motion support, local `.lrc`/embedded import, and quote card PNG export.
- **Artwork & Motion Canvas:** Tidal Canvas as the default no-account motion source, alongside Apple Music, Community Canvas, and optional Spotify Canvas (session persisted in Windows DPAPI; never echoed to the UI). Respects Windows Network List Manager (NLM) auto-metered detection (`auto` / `metered` / `unmetered`).
- **Account & Integrations:** Isolated in-app Google sign-in dialog (no external browser profile scraping), YouTube Music Listen Again pins, ownership-gated playlist edits, Last.fm and ListenBrainz scrobbling, and Discord Rich Presence.
- **Cache, Stats & Backup:** Bounded disk cache for streamed audio/images with independent clear controls, local Replay listening stats, and schema-validated JSON export/import of settings and listening history.

## Build & Install (Windows)

Requirements: Windows 10/11, Go `1.27+`, Node.js `22+`, npm, and Microsoft Edge WebView2.

### Build from source

```powershell
.\scripts\build.ps1
```

Outputs `build\bin\ytmd.exe` along with `THIRD_PARTY_NOTICES.md` and `licenses\`.

### Install for current user

No administrator privileges and no startup entry are created:

```powershell
.\scripts\install.ps1
```

- Installs `ytmd.exe`, notices, and licenses to `%LOCALAPPDATA%\ytmd`
- Creates a Start Menu shortcut at `ytmd.lnk`
- Works both from a git checkout and from an extracted `ytmd-windows-amd64.zip` portable bundle
- Uninstall with `.\scripts\uninstall.ps1` (preserves `%APPDATA%\ytmd` user data)

### Isolated install/uninstall smoke test

```powershell
.\scripts\test-install.ps1
```

Runs install, in-place update, headless `--serve` status verification, uninstall, repeat uninstall, data-preservation check, and `-QaRoot` path-guard checks inside a disposable `artifacts\install-qa-*` directory.

## CI & Portable Release Artifact

GitHub Actions workflow [`.github/workflows/windows-ci.yml`](.github/workflows/windows-ci.yml) runs on `windows-latest` for pushes/PRs to `main` and manual dispatch:

1. Frontend: `npm ci`, `npm test`, `npm run build`
2. Backend: `go vet ./...`, `go test ./...`
3. Packaging & Smoke: `.\scripts\build.ps1 -SkipInstall -SkipTests` and `.\scripts\test-install.ps1`
4. Artifact: uploads `ytmd-windows-amd64.zip` containing `ytmd.exe`, `install.ps1`, `uninstall.ps1`, `THIRD_PARTY_NOTICES.md`, and `licenses/`.

## Local Data & Automatic Migration

- **Data directory:** `%APPDATA%\ytmd` (`state.json`, `listening-history.json`, `search-history.json`, scrobble pending queues, `webview\` WebView2 profile, and Windows DPAPI `.dpapi` secrets).
- **Automatic legacy migration:** On first launch against the default data directory, if `%APPDATA%\ytmd\state.json` does not exist and `%APPDATA%\ytmusic-desktop` contains existing data, `ytmd` atomically copies state, history, pending queues, and DPAPI vaults into `%APPDATA%\ytmd`. The legacy `%APPDATA%\ytmusic-desktop` folder is never deleted or modified. Explicit `--data-dir` QA launches never trigger migration.

## Development & Testing

```powershell
cd frontend
npm ci
npm test
npm run build
cd ..
go vet ./...
go test ./...
```

Playwright end-to-end tests run against an isolated QA server:

```powershell
.\build\bin\ytmd.exe --serve --data-dir artifacts\qa-profile
cd frontend
npm run test:ui
```

## Documentation

- [Product scope](PRODUCT.md)
- [Manual Windows UAT checklist](docs/WINDOWS-UAT-CHECKLIST.md)
- [Specification](docs/SPEC.md)
- [Feature tracker](docs/FEATURE-TRACKER.md)
- [Architecture & subsystem references](docs/):
  - [Audio spike](docs/AUDIO-SPIKE.md), [Gapless](docs/GAPLESS.md), [Crossfade](docs/CROSSFADE.md), [Windows SMTC media controls](docs/WINDOWS-MEDIA-REFERENCE.md)
  - [Lyrics backend](docs/LYRICS-BACKEND.md), [Artwork & Canvas API](docs/ARTWORK-API.md), [Palette](docs/PALETTE.md)
  - [Catalog API](docs/CATALOG-API.md), [Account pins](docs/ACCOUNT-PINS.md), [Cache & history](docs/CACHE-HISTORY.md), [Integrations](docs/INTEGRATIONS.md)
  - [UI references](docs/UI-REFERENCES.md), [BitChord reference notes](docs/BITCHORD-NEXT.md)
- Historical audit, planning, and checkpoint logs are archived under `docs/archive/`.
- Third-party attributions and licenses: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) and `licenses/`.
