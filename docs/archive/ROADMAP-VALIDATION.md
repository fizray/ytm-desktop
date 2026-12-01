# Roadmap native validation

## Status

Native UI smoke passed on `build/bin/ytmusic-desktop-retry.exe` on 2026-11-09.

- Result: `artifacts/roadmap-native-2026-11-09T143440-128Z-4632.json`
- Screenshot: `artifacts/roadmap-native-2026-11-09T143440-128Z-4632.png`
- Checks: embedded UI, muted synthetic Opus playback, Stop pauses all audio, and Settings Playback tab; 4/4 passed with zero page errors.
- The WebView2 CDP target initially reported `about:blank`. The fixture fetch shim was installed before its first app navigation so the initial queue was seeded before UI hydration. The shim handled `/api/state`, `/api/status`, `/api/preferences`, `/api/search-history`, `/api/browse`, `/api/artwork`, `/api/resolve`, and `/api/playback/start`; `/api/quit` and `/api/native-media` passed through to the app.
- The fixture served only local Opus files over loopback. The run recorded no external requests and used no account credentials or provider services.

## Run

From the repository root:

```powershell
node frontend/e2e/roadmap-native.mjs
```

The default binary is `build/bin/ytmusic-desktop-roadmap.exe`. Override it with `YTM_TEST_BINARY` when the built executable is elsewhere:

```powershell
$env:YTM_TEST_BINARY = 'build/bin/ytmusic-desktop-roadmap.exe'
node frontend/e2e/roadmap-native.mjs
```

The runner refuses to attach if loopback port 9297 is already occupied. Each run gets a unique profile under `artifacts/roadmap-native-profile/` and unique JSON and screenshot files under `artifacts/`.

## Checks

- Connect to the native WebView2 through CDP and load the embedded app UI.
- Play the local synthetic Opus fixture with every media element muted.
- Press the UI Stop control and confirm all audio elements are paused.
- Open Settings and confirm its Playback tab is visible.
- Require zero browser page errors.

The native runner installs a fetch shim before the embedded WebView2 app loads, seeds the playback queue before its first UI hydration, and serves local synthetic Opus media over loopback. It does not use a Google account, provider credentials, remote playback source, or account mutation. The runner does not build the app.

The JSON result records the binary path, isolated profile, check counts, fixture starts, page errors, screenshot path, and limits. This is a native UI smoke check only. It does not verify physical speakers, exclusive WASAPI, or account-backed playback.
