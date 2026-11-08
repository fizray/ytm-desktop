# Third-party notices

## JustAnotherMusicClient

The native Windows media-session integration in `internal/winmedia/controls_windows.go`
and the native-to-frontend transport pattern are adapted from JustAnotherMusicClient,
by its contributors, under the Apache License, Version 2.0.

Source: https://github.com/2latemc/JustAnotherMusicClient

Reference revision: `3a5c2ed3ab7e65a6eae38468055c8522c75d74a6`

Referenced files:

- `src-tauri/src/windows_media.rs`
- `src/player/useMediaSession.ts`

Changes: ported the persistent MediaPlayer/SMTC owner and explicit command forwarding
from Rust/Tauri to Go/Wails. Our owner does not play audio; existing WebView2 playback,
queue, history and scrobbling remain in use. Added explicit Stop forwarding, bounded
state updates, serialized UI command dispatch and COM cleanup. Browser hardware media
key handling is disabled to avoid duplicate dispatch.

The upstream license is included at `licenses/JAMC-APACHE-2.0.txt`. No upstream NOTICE
file was present at the referenced revision.

Moosync/MediaController was inspected as a reference. Its GPL source was not copied
or linked into this application.

## WanaKana

`frontend` depends on WanaKana 5.3.1 (`wanakana`) for Japanese Kana-to-Romaji lyric conversion.
The package is distributed under the MIT License. The complete license text is included at
`licenses/WANAKANA-MIT.txt`.
