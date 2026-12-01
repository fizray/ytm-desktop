# Windows UAT Checklist (`ytmd`)

Manual verification steps on a real Windows 10/11 machine for hardware, OS, and live-account behaviors that cannot be fully simulated in headless CI.

## 1. Legacy Profile Migration (`%APPDATA%\ytmusic-desktop` -> `%APPDATA%\ytmd`)

- [ ] Before first launch of `ytmd.exe`, back up `%APPDATA%\ytmusic-desktop` if present, and confirm `%APPDATA%\ytmd` does not yet exist.
- [ ] Launch `ytmd.exe` normally (no `--data-dir`).
- [ ] Verify `%APPDATA%\ytmd` is created with migrated `state.json`, `listening-history.json`, `search-history.json`, pending scrobble files, and `.dpapi` secret vaults.
- [ ] Verify `%APPDATA%\ytmusic-desktop` still exists untouched (no deleted or mutated files).
- [ ] Restart `ytmd.exe` and confirm migration is idempotent (queue, preferences, and connected accounts persist cleanly).
- [ ] Verify an isolated QA launch (`ytmd.exe --serve --data-dir artifacts\uat-qa`) does **not** trigger migration or touch `%APPDATA%\ytmd`.

## 2. Install, Start Menu Shortcut & Uninstall

- [ ] Run `.\scripts\install.ps1` (either from repo checkout or from extracted `ytmd-windows-amd64.zip`).
- [ ] Confirm `%LOCALAPPDATA%\ytmd\ytmd.exe`, `THIRD_PARTY_NOTICES.md`, and `licenses\*` exist.
- [ ] Confirm Start Menu shortcut `ytmd` launches the app cleanly and closing the window minimizes to system tray (`ytmd` tooltip/menu).
- [ ] Run `.\scripts\uninstall.ps1` and verify binary, shortcut, notices, and licenses are removed while `%APPDATA%\ytmd` remains intact.

## 3. Real Google Login, Account Pins & Playlist Mutations

- [ ] Sign in via the in-app Google dialog; confirm account identity appears and temporary login profile cleans up afterward.
- [ ] Confirm Home Listen Again pins (`LIB-09`) load in the left rail and match your YouTube Music account order.
- [ ] Like/unlike a track and confirm the heart state persists across refresh and reflects on YouTube Music.
- [ ] Open a **read-only / public** playlist: verify rename, delete, and reorder controls are hidden/disabled (`editable: false`).
- [ ] Open an **owned** playlist: create or edit, reorder tracks, and confirm mutations succeed and persist.

## 4. Scrobbling (Last.fm & ListenBrainz) & Discord RPC

- [ ] Configure Last.fm API key/secret in Settings, authorize in browser, play a track past the scrobble threshold, and confirm **Now Playing** and **Scrobble** appear on your Last.fm profile with clean artist metadata.
- [ ] Configure ListenBrainz token in Settings, play a track past threshold, and confirm **Playing Now** and **Listen** submission on ListenBrainz.
- [ ] Restart `ytmd` and confirm DPAPI-stored credentials stay connected without re-entering secrets.
- [ ] Enable Discord Rich Presence and verify live track title, artist, and progress appear in Discord.

## 5. Optional Spotify Canvas & DPAPI Persistence

- [ ] Confirm Tidal Canvas (default primary) plays square looping motion cover in Zen Focus mode (`Z`) without signing into Spotify.
- [ ] In Settings -> Artwork/Canvas, connect optional Spotify Canvas with a valid `sp_dc` cookie/token (`PUT /api/artwork/spotify`).
- [ ] Confirm status shows connected and the secret value is **never** echoed back in the UI or network responses (`GET /api/artwork/spotify`).
- [ ] Restart `ytmd` and verify Spotify Canvas remains connected via DPAPI (`spotify-canvas.dpapi`).
- [ ] Disconnect Spotify Canvas (`DELETE /api/artwork/spotify`) and confirm the secret file is wiped and Tidal/Apple/Community fallback continues working.

## 6. Win32 NLM Auto-Metered Network Detection

- [ ] In Settings -> Artwork/Canvas, set **Metered mode** to `Auto` with **Disable motion canvas on metered connections** enabled.
- [ ] On an unmetered Ethernet/Wi-Fi connection, confirm `autoMetered` reports `false` and motion canvas loads normally.
- [ ] Mark the active Windows Wi-Fi/hotspot connection as **Metered connection** in Windows Settings -> Network & Internet (or tether to a mobile hotspot).
- [ ] Confirm `ytmd` detects the metered network (`autoMetered: true`) and suppresses motion canvas downloads automatically.
- [ ] Test manual overrides (`Metered` forces suppression; `Unmetered` allows motion canvas) and verify `Auto` tracks Windows NLM again.

## 7. Physical WASAPI Exclusive, Audio Telemetry & Acoustic Crossfade

- [ ] Open the **WASAPI Telemetry** panel during playback and confirm real source, codec, bitrate, sample rate, bit depth, and buffer state update accurately.
- [ ] Toggle **WASAPI Exclusive** mode on a physical audio endpoint (DAC / headphones / speakers):
  - [ ] Confirm playback position is preserved across the handoff with no stuck buffer or runaway CPU.
  - [ ] Confirm hardware volume / exclusive status reflects actual endpoint state, and disconnecting or locking the device falls back cleanly to Shared mode without auto-resuming unexpectedly.
- [ ] Test **Hardware Media Keys** (Play/Pause, Next, Previous, Stop via keyboard/headset) and Windows lock-screen/flyout SMTC controls; verify no duplicate double-skip triggers.
- [ ] Enable **Crossfade** (e.g., 4-6s) and listen across two real tracks: verify smooth acoustic transition without clipping, dead air, or telemetry desync.
- [ ] Test **Gapless** playback on a continuous album (WebM/Opus streams) and verify seamless track boundary transition.
