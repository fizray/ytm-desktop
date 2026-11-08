# Roadmap native validation

## Status

Runner prepared. **NOT RUN**: the roadmap binary is not built yet. Root should run it after the UI merge is stable and report the JSON result, screenshot, and any page errors before marking native UI smoke complete.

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

The Playwright API fixture intercepts app API calls and serves local synthetic media. It does not use a Google account, provider credentials, remote playback source, or account mutation. The runner does not build the app.

The JSON result records the binary path, isolated profile, check counts, fixture starts, page errors, screenshot path, and limits. This is a native UI smoke check only. It does not verify physical speakers, exclusive WASAPI, or account-backed playback.
