# Native Windows media controls: OSS reference and adaptation

## Selected reference

[JustAnotherMusicClient](https://github.com/2latemc/JustAnotherMusicClient), pinned to
`3a5c2ed3ab7e65a6eae38468055c8522c75d74a6`, Apache-2.0.

- [windows_media.rs](https://github.com/2latemc/JustAnotherMusicClient/blob/3a5c2ed3ab7e65a6eae38468055c8522c75d74a6/src-tauri/src/windows_media.rs): persistent native MediaPlayer, SMTC, enabled command behaviors, Handled callbacks, native event forwarding.
- [useMediaSession.ts](https://github.com/2latemc/JustAnotherMusicClient/blob/3a5c2ed3ab7e65a6eae38468055c8522c75d74a6/src/player/useMediaSession.ts): explicit play/pause/next/previous dispatch, frontend state updates to the native owner, separate native/browser media paths.

Moosync/MediaController was also inspected (GPL-3.0, commit
`185de380ad3b3c8c0c137ab314e52ea44a218cb2`). No GPL source was copied/linked into this application.
The selected reference is an actual custom YouTube Music desktop client; its Tauri runtime is not added to this Wails project.

## Adaptation in this app

- `internal/winmedia`: keep one owner-only Windows MediaPlayer alive, obtain its SMTC, enable command-manager behaviors and forward handled commands. Native owner never receives an audio source, cookies or signed stream URLs.
- `main.go`: create the bridge once on ApplicationStarted; disable WebView2 HardwareMediaKeyHandling to avoid duplicate control paths; send native actions through Wails ExecJS.
- `frontend/src/main.tsx`: import Wails' bundled runtime on the native origin before rendering. Without its ready handshake, Wails queues ExecJS and commands never reach the page. Local browser QA continues using HTTP only.
- `frontend/src/App.tsx`: keep a stable native event listener; dispatch to current explicit player actions; serialize state snapshots to `/api/native-media`. State uses title, artist, transport flags only. Stop pauses with position retained and native session enabled.
- Backend validates the media snapshot through the same origin/client guard as other APIs. Initialization/update failures are reported in nativeMedia status and displayed in Settings.
- Native lifetime is independent of the two audio elements. COM callbacks queue commands to a separate serialized dispatcher, rather than waiting on the UI inside a Windows callback. Events are unregistered and COM/WinRT references closed on shutdown.

This is a Go adaptation of the reference's control pattern. It does not claim to reproduce every feature of the Rust app. Timeline/artwork improvements remain outside this bug fix.

## Acceptance evidence, 2026-11-08

`artifacts/media-live-native-final.json`: native EXE, real public YouTube streams,
synthesized Windows multimedia keys, initial mouse Play only. Next, dedicated Stop,
Play, Pause, Play, Previous all reach the native path once each; audio advances
after resume and the first track returns after Previous. The helper rejects keys
unless the system's current session exactly matches the unique QA title/artist,
and rejects duplicate matching sessions. Session remains ready after Stop.

`artifacts/native-transition.json`: native pause/play, Next with a 5-second cold
resolver, Previous and preload reuse pass. Event handoff in this run is 13.3 ms;
this is not a measurement of audible gaplessness.

`artifacts/native-smoke.json`: playback and WM_CLOSE hide/audio-continues pass;
no JavaScript errors. Installer QA includes upstream notices and passes.

Ten browser regressions, five queue tests, 34 Go tests and vet pass. The delegate-IID
test protects against a COM registration failure that a normal compile cannot detect.
The user subsequently confirmed multimedia controls work properly on this EXE (2026-11-08). BUG-05 is accepted for the reported device; no claim is made for every keyboard/headset model.

## Attribution

See [THIRD_PARTY_NOTICES.md](../THIRD_PARTY_NOTICES.md) and
[the upstream license](../licenses/JAMC-APACHE-2.0.txt). Build/install scripts carry both
alongside the executable. No new external runtime or Go dependency was added.

