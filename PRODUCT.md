# ytmd

## Platform

Windows-only desktop application (`windows/amd64`), packaged as a standalone Wails 3 WebView2 executable (`ytmd.exe`) with user-scoped PowerShell install/uninstall scripts (`%LOCALAPPDATA%\ytmd`).

## Stack

- **Shell & Backend:** Wails 3 + Go (`1.27+`) with Windows DPAPI secret storage, native Windows SMTC media controls, WASAPI audio output, and Win32 Network List Manager auto-metered detection.
- **Frontend:** React + TypeScript + Vite with a zero-Mantine **Editorial Swiss Zen** interface built on custom accessible CSS primitives.
- **Excluded:** Electron, YouTube Music web-wrapper containers/iframes, local music library scanners, and offline audio downloads.

## Audience & Job

Built for daily personal listening on Windows while working in other applications. Fast queue control, reliable Google account continuity, native media-key/audio ergonomics, and calm Swiss typography define the product.

## Product Truth

- Google account login and playback activity reflected on the user's account are core requirements; playlist actions are gated by real ownership/capability metadata.
- Scrobbling (Last.fm, ListenBrainz), Discord Rich Presence, synced/translated/romanized lyrics, Tidal-first Motion Canvas (with Apple Music, Community, and optional DPAPI-stored Spotify Canvas), WASAPI Exclusive/Shared with real telemetry, bounded streaming disk cache, and local Replay stats are all first-class features.
- Legacy `%APPDATA%\ytmusic-desktop` profiles migrate automatically and non-destructively to `%APPDATA%\ytmd` on first launch.
- Full specification and subsystem details live in `docs/SPEC.md` and `docs/FEATURE-TRACKER.md`. Reference projects (such as BitChord) remain reference-only; Pear is excluded.
