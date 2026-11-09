# Handoff aktif

Pekerjaan dihentikan pada 2026-11-09. Gunakan [RESUME-HANDOFF.md](RESUME-HANDOFF.md) dan checkpoint aktif [FEATURE-TRACKER.md](FEATURE-TRACKER.md) untuk melanjutkan. Catatan di bawah adalah riwayat yang telah digantikan.

# Checkpoint fitur lanjutan — 2026-11-08

Prioritas terbaru: IMPLEMENTATION-ORDER.md mengatur urutan dan blocker; lanjut PLY-06/PLY-10/RECOVERY-02, lalu spike exclusive dan fondasi cache/history. Urutan ini menggantikan rencana crossfade langsung pada catatan checkpoint lama. LIB-09 tetap terakhir.

Baca IMPLEMENTATION-BRIEF.md dan FEATURE-TRACKER.md dahulu. BITCHORD-NEXT.md menyimpan 46 pilihan beserta briefing/deskripsi. LIB-09 paling akhir; Impeccable tidak dipakai lagi. Git sudah init, belum commit. PLY-03 shuffle dan PLY-04 repeat selesai dan tervalidasi; berikutnya PLY-06, PLY-10, PLY-12, RECOVERY-02. INT-07 belum dimulai. Binary baru build/bin/ytmusic-desktop-features.exe, hash dan bukti tes di FEATURE-TRACKER.md. Jangan mengulang inventaris atau soak panjang. Catatan lama berikut merupakan riwayat baseline.
# Current handoff: gapless compatible streams and persistent header clock

2026-11-08. Latest EXE `build/bin/ytmusic-desktop-gapless.exe`, SHA256 `0623985483ACFB3F3C4452C9C504AF5F34F1827B3AFFF1C68F97159505126DA0`. Full implementation/evidence/limits: GAPLESS.md.

User accepts long playback and explicitly says no additional soak. Daily use checks happen while using the app. Prioritize gapless and header clock now; recovery service-loss warning and retry/backoff after track end are RECOVERY-02. Preserve all earlier account/playlist/Last.fm/media-key acceptance and unanimated/free carousel behavior.

New GaplessStream uses a single MSE sequence decoder for compatible WebM/Opus, incremental 64KiB appends, 45s lookahead and played-data eviction. Full two-track buffering exceeded Chromium audio quota; final bounded path passes native public-stream transition without waiting/ended/reload. Other formats, failed buffering and unbuffered seeks fall back to existing streaming. Logical time/reporting remain per-track. Manual Next reuses resolved tickets; autoplay radio extends early. HeaderClock is centered, local HH:mm:ss and remains visible on content scroll.

20 browser tests, 5 queue tests, Go tests/vet and production build pass. Final EXE native synthetic decoded-PCM continuity and live public transition pass; screenshots desktop/900px viewed. Notices/licenses remain beside EXE. Windows QA: Next/Stop keys passed; after Stop OS chose another session, guard rejected more global keys. Direct API to the unique QA session then passed Play/Pause/Play/Previous. Do not describe this as full hardware rerouting acceptance. Native bridge source unchanged; no user sessions/processes touched. No independent reviewer used.

Next feature batch is mapped in BITCHORD-NEXT.md from local BitChord commit acf219a7e4a7f52f026d4336d5c7ac5cf7bfafcc: shuffle/repeat, sleep timer, lyrics, optional artwork theming. These are proposed next steps, not implemented features. No BitChord code copied. Do not re-run accepted lifecycle/long-playback checklists without a new report.

# Historical handoffs (superseded)

# Current handoff: free carousel scrolling

2026-11-08. Latest EXE `build/bin/ytmusic-desktop-free-scroll.exe`, SHA256 `5115DC6A8371F4B2A4429E7F1FD9F45C8C2D9F4CDF11B0A665AD7E1EDA86864C`.

User explicitly rejects animated/snapped carousel: middle-button scroll feels constrained. Removed smooth JS paging, CSS snap/alignment/padding and overscroll containment. Arrows always instant; rows native free-scroll. No middle-button custom interception. Preserve this preference in future UI work.

3 carousel tests (1440/900px, menus/context, arbitrary offset stays fixed, no animated drift) and frontend build pass. Native WebView2 verifies offset137 persists, snap:none, behavior:auto; covers/arrows work, no JS errors. Screenshot reviewed; Impeccable detector []. User physical mouse not separately exercised. No backend/native control changes. Older accepted features/binaries preserved.

# Historical handoffs (superseded)

# Current handoff: Home shelves are carousels

2026-11-08. Latest EXE `build/bin/ytmusic-desktop-home-carousel.exe`, SHA256 `2DE8626367E7ACCF6997BBF21E4138EC61E8E426A48B95ABB99041A15E5823FD`. User supplied carousel reference for Listen again/recommendations. Implemented Home-only ShelfCarousel, preserving other grids/rows and shared card menus/playback context.

All loaded shelf items render (removed Home 12-item truncation), independent arrows disabled at edges, native horizontal scroll and snap, focused-row arrows/Home/End, reduced motion, ResizeObserver for viewport/queue changes. Cards 156–208px, row gaps16–20px. No autoplay rotation. Data/behavior remain actual provider content.

13 browser tests, 5 queue tests, frontend build, 35 Go tests/vet pass. Native real anonymous Home has two single-row shelves (20/15 items in displayed response), arrows and covers work; screenshots desktop and900px viewed. artifacts/home-carousel-native.json/png and home-carousel-narrow.png. Native playback/tray smoke passes without JS errors. Impeccable mechanical detector []. No independent reviewer. Existing Impeccable product/design schema drift not migrated as part of task.

Existing lifecycle/playlist/library/metadata/scrobble/media-key user acceptance preserved. No user profile read/changed. UI-02 implemented and verified; await user's personal Home feedback. Earlier cover-art fix still included; all older binaries preserved. No backend/native playback logic change in this UI task.

# Historical handoffs (superseded)

# Current handoff: Home cover parsing fixed

2026-11-08. Latest EXE `build/bin/ytmusic-desktop-home-art.exe`, SHA256 `93C48A615F2008909F2CECD0AC83BA557D8FD83B830BF72F1DD7A705479A25C4`. User accepted playlist/library. ACCOUNT-01 is DONE; do not repeat checklist without a new report.

New report: Home cards all lack artwork while queue/player art works. Fixed internal/music/parser.go fallback from thumbnail to thumbnailRenderer (two-row Home cards). Only these primary image fields are considered; unrelated menu artwork excluded. Existing native-media, lifecycle, likes/history/Last.fm acceptance preserved. No frontend/player/native-media changes.

New parser regression failed before/pass after. 35 Go tests/vet/build pass. frontend/e2e/home-art-native.mjs uses isolated anonymous profile: 30/30 Home items have art URLs, first row decodes, 22 images loaded at snapshot, no page errors. Screenshot artifacts/home-art-native.png viewed; JSON artifacts/home-art-native.json. Lazy loading beyond viewport expected. User personal Home acceptance on new EXE pending; no user session read/changed. Older binaries retained.

Next: confirm Home covers on new build; remaining manual tray/install/long-session checks only after that. Latest source notices/license remain alongside EXE in build/bin.

# Historical handoffs (superseded)

# Current handoff: native multimedia fix using OSS client reference

2026-11-08. Latest EXE `build/bin/ytmusic-desktop-native-media.exe`, SHA256 `B861B9D2F4F5305C9A8D258CE4CF004A85916AF52F88C694ADD918F8CB85B39E`. User requested an OSS reference. Adapted JustAnotherMusicClient (Apache-2.0) persistent Windows MediaPlayer/SMTC and handled command-manager callbacks into Go/Wails. See WINDOWS-MEDIA-REFERENCE.md, THIRD_PARTY_NOTICES.md, licenses/JAMC-APACHE-2.0.txt. No GPL source copied into product, no runtime/dependency stack change.

Key integration finding: frontend had not loaded Wails runtime. ExecJS queues until runtime-ready, so native callbacks did not reach UI. main.tsx now conditionally imports bundled /wails/runtime.js before rendering on wails.localhost. Backend /api/native-media accepts bounded transport metadata only; bridge created once on ApplicationStarted. Disable WebView2 HardwareMediaKeyHandling; serialized native callbacks dispatch to explicit frontend actions. Owner-only MediaPlayer has no audio source; actual playback remains in existing two audio elements.

Final build: 11-stage real-stream Windows key test passed Next→Stop→Play→Pause→Play→Previous, no mouse after initial Play. Every action reached native path once; audio progress checked, Previous returns first track; no duplicate matching sessions. artifacts/media-live-native-final.json. Dedicated Stop loss from earlier builds is resolved in this tested path. User subsequently confirmed multimedia controls work properly on this build (2026-11-08). BUG-05 is accepted and closed; do not reopen without a new report. This does not assert every other hardware model was tested.

5-second cold next native fixture, preload reuse and tray/audio-continues smoke pass. 10 browser tests, 5 queue tests, 34 Go tests/vet/build pass. Installer QA passes and carries notices/license. No user profile/credentials or user process touched. No DEBUG instrumentation remains. Older binaries preserved. Multimedia bug accepted by user. User subsequently confirmed account lifecycle works (2026-11-08). AUTH-01 and QA-02 accepted; do not repeat the lifecycle checklist without a new report. Confirmation was general, not a detailed trace of natural expiry or every account-switch combination. Next: playlist/library, long-session and other manual acceptance work; tray clicks and user installation remain separate checks.

# Historical handoffs below (superseded)

# Active handoff: multimedia stuck report, partial fix

2026-11-08: user reports multimedia Next stuck in pause; play/stop/back need mouse intervention. Candidate `build/bin/ytmusic-desktop-mediakeys.exe` SHA256 `FFE2E112774CCD6491B3D97E2A9D280EE0C8513C598FE6D666448F0C26441286`. Keep prior recovery EXE. Do not call issue fully fixed.

Fixed proven MediaSession Play no-op when internal intent is true but audio externally paused after Next. Explicit Play, shared Pause/Stop, stable action registrations and shared media seek. Two regressions fail before/pass after; 10 browser tests, build, 5 queue tests, 33 Go tests/vet pass. Stop preserves position. No account profile touched.

Native fixture synthesized multimedia Next + SMTC pause/play/previous passes, including 5-second cold resolver; title AND audio advancement checked. Real-service key Next/play-pause/previous harness exists in frontend/e2e/media-live.mjs, results artifacts/media-live.json. Metadata is tagged with unique QA titles; guard rejects keys unless Windows current session is exact QA target. No physical keyboard acceptance claimed.

UNRESOLVED: dedicated Stop receives JS handler and pauses but removes the exposed Windows session; cannot safely send next play, helper refuses. Before/after evidence artifacts/media-live-stop-before.json / media-live-stop-after.json. One targeted follow-up (preserve position instead of reset zero) did not resolve it. Escalate lifecycle at WebView2/Windows boundary, no more speculative retries for that question. Original Next-only trigger has not stuck in QA; need user acceptance/context. Async question about visible/minimized window was sent, no answer at checkpoint. Do not broaden to account lifecycle before resolving this report.

# Earlier handoffs (superseded)

# Current handoff: recovery, Windows SMTC and installer QA

Updated 2026-11-08. Recommended EXE: `build/bin/ytmusic-desktop-recovery.exe`. SHA256: `13C44DF6EF55A7756B05DCC152E87AD8138AD37C6EE518297766AB73D09E8F62`.

User accepted metadata/like fixes on real account; retain that acceptance. Latest product change synchronizes playback intent with the Pause/Play label after offline errors. Browser fixture proves online resumes selected track after 20 seconds and Pause prevents new resolution/resume, immediately showing Play. Eight browser tests, five queue tests, frontend build, 33 Go tests and vet pass. Native recovery playback/tray smoke passes.

Windows SMTC pause/play/next/previous passed through system API and observed native WebView changes, targeting only a unique QA-title silence fixture session. Muting hid the session; unmuted silence exposed it and all four actions passed. No global media keys sent. Physical hardware keys/tray clicks remain manual. QA helper Python runs through uv, not app runtime. See artifacts/windows-media-smoke.json.

Installer accepts optional QaRoot only under project artifacts. scripts/test-install.ps1 passed install/update/hash/shortcut/installed-copy launch/status/uninstall twice/data preservation on recovery EXE. Actual user installation remains untested. No user profile/secrets or installed app were read/changed/stopped by QA.

Soak: metadata EXE ran Radiohead for 180 seconds plus seek. Recovery Radiohead attempt got resolve 502 twice before audio load; preserved in artifacts/playback-soak-recovery-provider-failure.json. Get Lucky comparison passed 180.649767 seconds, seek 295→303.010965 with zero MediaError; artifacts/playback-soak-180s-recovery.json. Radiohead resolve failure cause remains undetermined. Do not assert all-content reliability or multi-hour acceptance.

Remaining acceptance: real account expiry/switch/logout, full library/playlist operations, multi-hour/network interruption scenarios, physical media keys and tray menu, actual user installation. Gapless remains feasibility target; local event handoff (latest 6.4 ms) is not sample-accurate audible evidence.

# Historical handoffs below (superseded)

# Current handoff: metadata and account like state

Updated 2026-11-08. Recommended EXE: `build/bin/ytmusic-desktop-metadata.exe`. SHA256: `552D76C0F7C7668F79F9B2E96AC46F91958F6DCFE42FB654EE3949009D5CE382`.

User confirmed real playback/scrubbing/buffering, Google login, likes written, Google history, Last.fm scrobble and now playing. Reported Home artist polluted by Song · prefix and existing likes not detected.

Fixed Home metadata extraction for both renderer layouts, legacy queue/pending metadata on read/send, menu toggle like parsing and active-track readback via GET /api/like. Like clicks re-read before deciding action; unknown prevents mutation. Existing liked collection shelves now agree with top-level items. Readback does not borrow a recommendation's like state.

33 Go tests, vet, frontend build, 5 queue tests, 6 Playwright regression tests passed. Native playback/close smoke passed. Native local silence fixture handoff reused preloaded element; latest ended→playing event delta 8.7 ms. This is not audible/sample-accurate gapless or YouTube network measurement. See VALIDATION.md and artifacts/native-transition.json.

User has now confirmed the metadata build: Last.fm artist clean, scrobbles correct and existing liked tracks show an active heart. BUG-03 and BUG-04 accepted on the real account. Next: remaining v1 acceptance below. No user profile/secrets were read, copied or modified, and no user app was stopped. Submitted incorrect Last.fm entries were not modified. Keep old playback EXE available. Remaining v1: real account expiry/switch/logout, full library/playlist mutation acceptance, long sessions/network recovery, real gapless/audio measurement, Windows hardware/SMTC/tray clicks, installer acceptance. Do not repeat setup or already-passed checks without a new reason.

# Historical handoff below (superseded)

# Current handoff: playback stall fixed and verified

Updated 2026-11-07 after resuming the reboot checkpoint. Recommended binary: `build/bin/ytmusic-desktop-playback.exe`. SHA256: `0AFEE5CB07F40D8926D43ADEBD393149D837FCCD76DEAE7F11F607E17C87776C`.

- Replaced Android sdkless stream metadata with VISIONOS through the existing Go SDK. Configured once at package initialization, never changed while resolving. No yt-dlp, Python, HLS.js or other runtime was added to the product.
- New tickets must pass exact first AND tail Content-Range/body checks. Stream-specific media User-Agent is retained.
- Go relay validates a complete first 1 MiB chunk before committing 200/206, rejects invalid/denied/short responses, retries incomplete reads at most once and aborts an already-started failed response. Signed URL queries remain unchanged.
- Windows Wails buffers asset responses until completion, so actual media now uses an ephemeral `127.0.0.1` Go HTTP server, Host checked, opaque tickets only, no account APIs. Flushes each validated chunk; socket closes with app context.
- Resolver failures now retry once and preserve the selected track instead of skipping. Existing buffering/preload/seek fixes remain.
- Anonymous media metadata deliberately excludes account cookies. Google login/catalogue/history paths remain separate. Premium/private/age-restricted/account-only playback has NOT been verified. Do not claim these cases or Google history / Last.fm acceptance.
- Native Radiohead Let Down: 45.325787 seconds, seek to 239 then 247.015844 seconds, zero media errors. `artifacts/playback-soak-radiohead.json`.
- Native Daft Punk Get Lucky: 45.310627 seconds, seek to 295 then 303.007607 seconds, zero media errors. `artifacts/playback-soak-daftpunk.json`. This run used the final playback EXE.
- 24 Go tests, vet, frontend build, 5 queue tests, 5 buffering/retry UI tests, 3 live-service UI tests passed. Explicit anonymous first/middle/tail test passed. No reviewer agent was used.
- Removed temporary DEBUG-relay logs, old experimental Go probe and throwaway Python extractor comparison. Durable opt-in test: `YTM_LIVE_PROBE=1 go test ./internal/music -run TestLiveResolvedStreamIncludesMiddleAndTail -v -count=1` (set env using PowerShell syntax on Windows).
- User profile was not read/copied/cleared and no user application was stopped. Only isolated QA profiles were used.

Next: user confirmation on real account playback, then remaining Google history / Last.fm and account lifecycle acceptance in TRACKER.md. Multi-hour/network interruption/gapless/Windows hardware tests remain open. The following checkpoint is historical evidence, not the current task state.

# Archived checkpoint: playback stalls after 2 seconds

Saved 2026-11-07 at user request before laptop restart. Work is paused at this checkpoint; do not repeat project setup, install dependencies, or treat probe binaries as fixes.

## Product and current delivered app

- Windows personal YouTube Music client, Wails 3.1.0 + Go + React/TypeScript + Mantine. No Electron, no Pear-style site container.
- Latest delivered binary before this investigation: `build/bin/ytmusic-desktop-buffered.exe`.
- User confirmed in-app Google login, liked songs and playback start work. Google history and real Last.fm results remain unverified.
- Keep real account state under `%APPDATA%/ytmusic-desktop` intact. All agent tests used `artifacts/*` data directories. Do not read/copy credentials, stop the user's app, or clear their profile.

## Active bug and exact reproduction

User: every new playback advances roughly 2 seconds, buffers, stops and appears to loop retry.

`frontend/e2e/playback-soak.mjs` now launches an isolated native Wails instance and records media events, buffered ranges and sanitized response metadata over 45 seconds. Default binary is the delivered `-buffered` version; override with `YTM_TEST_BINARY`. `YTM_SOAK_SECONDS` supports shorter diagnostic runs, but those are not stability acceptance.

Baseline native 45-second result on public Radiohead / Let Down:

- First active MediaError code 2 at position 2.460439 seconds.
- One frontend retry, second error at position 4.040710 seconds; position stays there to the end.
- Browser has buffered approximately 58.343 seconds, so this is not merely absence of buffered audio.
- Browser repeatedly requests byte range starting at 1048576 (1 MiB), receiving misleading 206 responses with declared lengths of several MB but no complete body.
- `artifacts/playback-soak-before.json` preserves the baseline.

## Findings and experiments already performed

1. Frontend fixes from previous turn remain valid and tested: one seek on drag release, AbortError ignored, buffering state, one real preloaded audio slot reused for next song, network failure does not auto-skip. These did not fix the upstream body truncation described here.
2. Temporary Go diagnostics in `internal/music/stream.go`, gated by `YTM_DIAG_RELAY=1`, show:
   - range 0-1048575 -> HTTP 206, exactly 1048576 bytes copied.
   - range 1048576-2097151 -> HTTP 403, zero body, repeatedly.
   - Relay has already sent a 206/full-length header before that failure, causing browser retries and MediaError 2.
3. Found that signed query URLs should not be rewritten for ranges. Source was changed to preserve the original URL and use HTTP Range headers for probe and relay. Added `TestRelayPreservesSignedURLAcrossChunkBoundary`, which fails before the change at exactly 1048576 bytes and passes after it.
   **Important: this correction alone DID NOT fix native playback.** `ytmusic-desktop-rangefix.exe` still stalls at ~4.04 seconds. Do not report it as the solution.
4. Added SDK-matching User-Agent and Origin to the stream request as another experiment. `ytmusic-desktop-headerprobe.exe` also still fails. No claim that these header additions are the final solution.
5. Read-only `TestLiveStreamTailProbe` (explicit `YTM_LIVE_PROBE=1`) tested public formats and offsets:
   - ANDROID 251: offset 0/1024 bytes -> 206; offset 1048576/1024 bytes -> 206; last 1024 bytes of 5379183-byte format -> 403.
   - ANDROID 140: offset 0 -> 206; offset 1048576 -> 206; last 1024 bytes of 4846769-byte format -> 403.
   - ANDROID 249 and 139: prefix succeeds, offset 1048576 and tail fail 403.
   - IOS metadata failed with youtube.ErrUnexpectedStatusCode.
   - WEB metadata available but GetStreamURLContext failed for tested audio formats.
   This means **not every request beyond exactly 1 MiB fails**: small ranges there can succeed, while requested later chunks/tail remain forbidden. Do not overstate a universal 1 MiB hard limit.
6. Installed `github.com/kkdai/youtube/v2@v2.10.7` source notes Android VR prefix-only behavior and defaults to Android sdkless. Our resolver already uses its default AndroidClient; do not propose simply switching to that default as untried work.
7. Wails v3.1.0 Windows asset response writer buffers the whole body until Finish and cannot progressively stream. Verified in installed `internal/assetserver/webview/responsewriter_windows.go` and Context7 docs. This is a separate relevant transport limitation. Moving audio to a private loopback HTTP server was considered but **NOT implemented**. It will not by itself make a provider-denied tail accessible.

## Current working-tree changes, not a completed fix

- `internal/music/stream.go`: original signed URL preservation, HTTP Range header, SDK UA/Origin experiment, temporary `[DEBUG-relay]` diagnostics.
- `internal/music/stream_test.go`: signed-URL/chunk-boundary regression added; it passes now, but is not a faithful simulation of every real provider restriction.
- `internal/music/live_probe_test.go`: explicit, anonymous read-only network probe, skipped unless YTM_LIVE_PROBE=1. Temporary; remove or move to a diagnostic command before shipping.
- `frontend/e2e/playback-soak.mjs`: durable native long-playback feedback loop. Sanitizes paths and never logs signed stream URLs, cookies or tokens. Muted test audio, isolated profile, closes only its own process.
- Probe binaries: `-rangefix.exe`, `-streamprobe.exe`, `-headerprobe.exe`. **Not recommended for user installation.**
- `artifacts/playback-soak-output.log`: last short diagnostic log, includes safe chunk status/byte counts when debug env was enabled.
- `artifacts/playback-soak.json`: last diagnostic result; baseline separately preserved in `-before.json`.

## Resume next

1. Read this checkpoint and relevant source first. Do not repeat the 3-second smoke as proof of stable playback.
2. Diagnose why the resolved URL grants a prefix but rejects the tail. Require a successful real tail/range probe before accepting a format as playable. A prefix-only 1024-byte probe is insufficient.
3. Compare transport/provider behavior carefully with the installed resolver's supported request path. If investigating alternative resolvers, use current primary documentation and isolate diagnostics; do not silently add a new runtime or reuse another app's keys.
4. Fix truthful relay error handling: avoid announcing a successful full-length 206 before validating upstream data, and prevent repeated empty partial responses. Keep retries bounded and preserve current track/position.
5. Consider real loopback audio transport for the Windows asset-server limitation, separately from provider access.
6. Acceptance: native playback advances for at least 45 seconds, nonzero/tail bytes are actually available, then seek beyond the first chunk and resume. Also run existing buffering/queue tests. Test another track before declaring stable.
7. Remove temporary `[DEBUG-relay]` probes before shipping; record limits honestly in tracker/validation.

## Useful commands

```powershell
go test ./internal/music -run TestRelayPreservesSignedURLAcrossChunkBoundary -count=1
$env:YTM_LIVE_PROBE='1'
go test ./internal/music -run TestLiveStreamTailProbe -v -count=1
```

From `frontend`:

```powershell
$env:YTM_TEST_BINARY='build/bin/ytmusic-desktop-buffered.exe'
node e2e/playback-soak.mjs
```

No successful replacement build has been produced for this stall yet. Resume from the provider tail denial, not the already-fixed frontend AbortError problem.












