# WASAPI exclusive feasibility spike

Run the isolated probe with `pwsh -NoProfile -File cmd/audio-probe/run.ps1`. It selects the Windows default render endpoint, reads its mix format, checks that format in exclusive mode, and attempts a short exclusive session. If exclusive does not accept that format, it attempts a shared session. The output is saved to `artifacts/audio-probe/result.json`.

## Result on this machine

2026-11-08: endpoint mix format was 48 kHz, 2 channel, 32 bit extensible. Exclusive format check returned `AUDCLNT_E_UNSUPPORTED_FORMAT` (`0x88890008`). Shared mode initialized, started, and stopped successfully. No audio samples were emitted on this path. The probe stops the stream immediately and releases COM objects.

This result shows the default endpoint does not accept its Windows mix format for exclusive use. It does not establish that another PCM format is unsupported, nor that exclusive mode fails on other devices. A follow-up can probe explicit PCM candidates and run on a device configured for exclusive access.

The probe does not integrate with Wails playback. It does not verify stream decode, seek, volume behavior, bit-perfect output, crossfade, or audible playback. The existing WebView player remains shared-mode. Keep AUD-11 open; this spike is feasibility evidence only.
