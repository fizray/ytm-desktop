# Autonomous roadmap run — 2026-11-08

Branch: feat/remaining-roadmap. Baseline: initial checkpoint commit before workers. Root coordinates architecture, ownership, integration and final evidence. Workers own implementation and checks. No reviewer until explicit user confirmation. Real profile and credentials are excluded from QA. LIB-09 stays last.

## Queue

- [ ] 1. Batch 2: native exclusive feasibility and truthful stats contract (native_audio).
- [ ] 2. Batch 3: bounded reusable media cache, local listening history and backup schema (cache_history).
- [ ] 3. Batches 4–5: catalogue/library backend and UI integration.
- [ ] 4. Batch 6: lyrics providers/timing/seek foundation.
- [ ] 5. Batches 7–9: player modes, lyrics extensions, appearance/artwork.
- [ ] 6. Batches 10–11: crossfade/native integration and external submission/presence settings.
- [ ] 7. Batch 12: Replay, genre and export/import UI.
- [ ] 8. Batch 13: account Listen again pins, after all prior work has been attempted and checked.

## Decisions and evidence

- Preserve existing verified queue/recovery baseline in git before concurrent implementation.
- Parallelize native probe and cache/history because their owned files do not overlap.
- Native probe initially stopped on absent C++ toolchain; root rejected that as sufficient blocker because Go syscall and PowerShell Add-Type are installed. One targeted follow-up uses those existing mechanisms.

Statuses remain TODO/DOING/CHECK until implementation and relevant verification exist; a provider name or generic configurable endpoint alone is not a completed provider integration. Native probe success is not complete AUD-11 acceptance.

- Native spike commit 199bbfa: default mix 48kHz stereo 32-bit exclusive unsupported; shared fallback starts/stops. AUD-11 remains CHECK until alternate formats and real product transport work.
- Cache/history foundation commit 25dc2e6: targeted Go tests/vet pass. Cache requires stable rendition identity, active pins/image path and backend/UI integration before DWN-09 completion.
- Backend worker owns backend/model/parser and feature routes; lyrics worker owns isolated internal/lyrics package. Frontend integration waits for their concrete contracts to avoid divergent schemas.

- 013b46c adds image disk cache, separate persisted limits, synchronized preference snapshots and backup validation/rollback. Authenticated frontend image fetches now route approved artwork through cached Blob URLs (c65e276).
- Native ticket BLOCKED after three repairs at render-buffer E_INVALIDARG (93a59a5). PCM16/24/32 at44.1/48/96 initialize exclusive successfully; error is interop/render, not unsupported endpoint. No additional native repair this run.
- 9552d69 full/compact modes and fullscreen verified2 browser cases; c65e276 catalog/cache/Replay UI and one aggregation test, new management surfaces still need browser acceptance.
- Next independent tickets active: shared crossfade + UI acceptance, external submissions/presence. LIB-09 untouched and remains last.

- 0413a3f shared crossfade implemented; 5 targeted browser tests pass for new catalogue/lyrics/cache/Replay/backup surfaces. Full view still closing layout acceptance. 9f1b0a7 integration adapters/tests pass, live services remain unverified and require configuration.
- LYR extensions and integration UI active. Native remains BLOCKED; crossfade is shared-output only. Upcoming unattempted backend work: catalogue metadata/music-only, artwork/Canvas/signatures, genre lookup. LIB-09 still last.

## Resume 2026-11-09

Usage limit interrupted the prior final gates, leaving backend pin and UI regression work uncommitted. Backend pin c051df2 and recovery/carousel 4a326e8 now have targeted passing checks. Pin UI is the last implementation batch. Workspace live-stream timeout is under request/click tracing; previous full run's 35 failures include a lost Vite server and cannot be counted as 35 product defects. Native/crossfade remain blocked; crossfade is disabled. Full-language unverified changes were saved under artifacts and rolled back before this pickup. Final combined browser gate and native roadmap smoke still required after source is stable.

## Checkpoint 2026-11-09 selesai verifikasi yang memungkinkan

- UI pin akun dan autocomplete: 7ca04ce; respons lama setelah logout belum terbukti dan satu test di-skip. LIB-09 CHECK sampai account-backed validation.
- Workspace live selector e26471d; playback/seek/pause lulus 9.2s. Fixture carousel 6e54fd5; like/player/radio integration a8f0ef5; lyrics fixture pause 7ea3e04.
- Go test/vet, frontend 11 unit/build, native smoke 4/4 lulus; EXE build/bin/ytmusic-desktop-roadmap-final.exe SHA256 8044CFC0070D8B341AF69E7C898E6790CFCADD47D24311B55C833C457EF5740B. Native result artifacts/roadmap-native-2026-11-09T090057-193Z-19284.json.
- Browser run artifacts/final-playwright-complete.json: 50 pass, 3 skip, 1 failed lyrics fixture due to track change; targeted corrected case passed separately. Do not claim a single all-green suite. Crossfade tests and stale pin logout test remain skipped.
- Remaining: exclusive render failure 0x80070057; crossfade cancellation [true,false] disabled; language coverage partial; Spotify/Tidal/community motion adapters unsupported; live-account/provider checks pending; backup crash atomicity absent. These are not DONE.

## Retry berikutnya 2026-11-09

- Pin logout fixture 1f1a78e lulus 3/3; account-backed proof tetap menunggu akun terisolasi yang diotorisasi.
- WASAPI: f794433 memperbaiki flag buffer senyap, 6e7ce30 memperbaiki CLSID sink, 6d14434 membatasi cleanup FFmpeg, 306acaf memperbaiki pointer COM untuk vet, ee62e23 membatasi ukuran buffer. Dua fixture senyap mengirim 16.800 frame dan reacquire endpoint. Backend kontrol ada (7e03ec7, ca093db), namun draft UI dikembalikan setelah fixture awal tidak merender; artefak disimpan pada artifacts/native-audio-unverified.
- Crossfade: 0fd1745 lulus gate awal, tetapi reproduksi berikutnya 1/3 pass 2/3 fail dengan waktu yang belum terkontrol; 22e41e0 mengkarantina fade dan menjaga gapless. Jangan melaporkan crossfade sebagai DONE.
- eadf4cc memperluas bahasa English; b20d964 menambah Community Canvas (live manifest GET 200 dan clip HEAD video/mp4 200); 48b6b59 menambah journal restore. Spotify/Tidal tetap unsupported di produk.
- Go test/vet, frontend unit/build, dan native fixture smoke 4/4 lulus. Browser final-circuit: 52 pass / 3 skip / 1 gagal fixture mode; 0342902 memperbaiki fixture dan rerun mode/fullscreen 2/2 lulus. Tidak ada klaim satu suite full hijau.
- Binary build/bin/ytmusic-desktop-retry.exe SHA256 670AF8903A6DA86150C824B8A99022C40986A4132F0F7CC11DADB2C61B5E151B. Selesaikan UI exclusive dan buktikan lifecycle/physical output sebelum AUD11 DONE; buktikan account-backed pins sebelum LIB09 DONE.

## Kelanjutan otonom 2026-11-10

- UI AUD-11 (exclusive output) dan AUD-12 (panel nerd/stats) diintegrasikan dan diperbaiki secara menyeluruh ke `frontend/src/App.tsx`, `NativeAudio.ts`, `types.ts`, `internal/app/backend.go`, dan `internal/app/native_audio.go`.
- Memperbaiki sejumlah bug kritis dari iterasi sebelumnya:
  1. AUD-12 nerd stats panel ("Informasi audio") sekarang menyajikan data lengkap dan jujur di kedua mode (source, codec, bitrate, sample rate, channel & bit depth, format output, exclusive mode, pemrosesan aktif) alih-alih menampilkan teks kosong saat exclusive mode aktif atau output hardcoded shared.
  2. Preservasi posisi saat switching output (shared <-> exclusive) sekarang presisi dan lancar: backend `start` mendukung parameter initial seek position yang langsung diteruskan ke FFmpeg `-ss`, menghindari rewind ke 0 atau loncatan audio.
  3. Race condition pada polling status `nativeAudioStatus` diperbaiki: `nativeEndedTrack.current` hanya dibersihkan saat state backend bertransisi ke `starting` atau `playing`, mencegah skip ganda prematur saat resolusi track baru dan memungkinkan repeat-one berulang tanpa macet.
  4. Durasi playback native di `playbackDuration()` sekarang membaca status durasi native alih-alih menghasilkan 0 ketika audio shared tidak dimuat.
  5. Fallback error mematikan `intent.current` agar tidak terjadi auto-resume tak terduga ke speaker bersama tanpa klik tombol Play oleh pengguna.
- Test `frontend/e2e/native-audio.spec.ts` diperluas mencakup AUD-12 modal info, transisi pergantian output posisi presisi, dan repeat-one looping: 4/4 lulus.
- Seluruh gate browser Playwright dijalankan dalam satu kesatuan run gabungan dengan server QA mandiri dan dev server: 57 lulus, 3 skip (crossfade), 0 gagal dari total 60 spesifikasi. Tidak ada flakiness atau unexpected failures.
- Unit test vitest (11/11), frontend production build, Go tests `go test ./...` (11/11) dan `go vet ./...` semuanya lulus.
- Binary dibangun ulang: `build/bin/ytmusic-desktop-retry.exe` (SHA256 `4C69617A1547627D3B612BE133EF65A2D7AF08D72ABA18E3E5FBD077EB68784E`).
- Native WebView2 smoke pada binary baru lulus 4/4 berturut-turut dengan 0 page error.
- Crossfade tetap dikarantina nonaktif (PLY-12 CHECK/BLOCKED). Status AUD-11 dan LIB-09 tetap CHECK sesuai batasan fisik/otorisasi eksternal.
