# WASAPI exclusive feasibility spike

Run the isolated probe with `pwsh -NoProfile -File cmd/audio-probe/run.ps1`. It selects the Windows default render endpoint, reads its mix format, checks that format in exclusive mode, and attempts a short exclusive session. If exclusive does not accept that format, it attempts a shared session. The output is saved to `artifacts/audio-probe/result.json`.

## Result on this machine

2026-11-08: endpoint mix format was 48 kHz, 2 channel, 32 bit extensible. Exclusive format check returned `AUDCLNT_E_UNSUPPORTED_FORMAT` (`0x88890008`). Shared mode initialized, started, and stopped successfully. No audio samples were emitted on this path. The probe stops the stream immediately and releases COM objects.

This result shows the default endpoint does not accept its Windows mix format for exclusive use. It does not establish that another PCM format is unsupported, nor that exclusive mode fails on other devices. A follow-up can probe explicit PCM candidates and run on a device configured for exclusive access.

2026-11-09 retry isolated the failure to `IAudioRenderClient::ReleaseBuffer`. The probe passed `1` as `dwFlags`, which is `AUDCLNT_BUFFERFLAGS_DATA_DISCONTINUITY`, while this fixture is meant to submit silence. Replacing it with `AUDCLNT_BUFFERFLAGS_SILENT` (`2`) fixed the failure. The probe now requests the complete endpoint buffer, matching Microsoft's exclusive-mode render example. The default endpoint accepted exclusive PCM16 at 44.1 kHz and 48 kHz; it rejected the other tested candidates during `IsFormatSupported` with `AUDCLNT_E_UNSUPPORTED_FORMAT` (`0x88890008`). For both accepted formats, the probe started the stream, submitted one silent buffer, and stopped successfully. Microsoft documents filling the full buffer in its [exclusive-mode rendering example](https://learn.microsoft.com/en-us/windows/win32/coreaudio/exclusive-mode-streams) and defines the render flags in [`AUDCLNT_BUFFERFLAGS`](https://learn.microsoft.com/en-us/windows/win32/api/audioclient/ne-audioclient-_audclnt_bufferflags).

This verifies only a silent WASAPI exclusive session on one local endpoint. It does not verify decoded music, audible output, seek, volume, or application integration. No native pipeline is integrated; AUD-11 remains open.

2026-11-09 standalone sink retry: the draft initially failed at `CoCreateInstance` because its enumerator CLSID Data4 bytes were `8E-3D-C4-57-92-9E-16-2E`. The registered CLSID is `BCDE0395-E52F-467C-8E3D-C4579291692E`, whose final bytes are `8E-3D-C4-57-92-91-69-2E`, matching the successful C# probe. After correcting that constant, `go build -o artifacts/native-audio.exe ./cmd/native-audio` succeeded. Two separate `artifacts/native-audio.exe -fixture` runs each decoded a 0.35-second synthetic 440 Hz tone through FFmpeg to PCM16 stereo 48 kHz, submitted 16,800 frames to the default endpoint in exclusive mode, reached EOF, stopped, released COM objects, and reacquired the endpoint on the next run. The fixture used normal render flags (`0`), so it exercised sample submission and produced the synthetic tone on the selected output.

This is isolated sink evidence only. It does not connect the sink to the app decoder/player or verify user music, seek, volume, crossfade, or long-run stability. AUD-11 remains open.

The probe does not integrate with Wails playback. It does not verify stream decode, seek, volume behavior, bit-perfect output, crossfade, or audible playback. The existing WebView player remains shared-mode. Keep AUD-11 open; this spike is feasibility evidence only.
