# Handoff — 2026-11-10

Pekerjaan dilanjutkan dan diselesaikan secara otonom. Checkpoint aktif tercatat di [FEATURE-TRACKER.md](FEATURE-TRACKER.md) dan [AUTONOMOUS-RUN.md](AUTONOMOUS-RUN.md).

## Keadaan saat ini

- Branch: `feat/remaining-roadmap`.
- Binary terbaru: `build/bin/ytmusic-desktop-retry.exe`, SHA256 `4C69617A1547627D3B612BE133EF65A2D7AF08D72ABA18E3E5FBD077EB68784E`. Binary dan artifacts dikecualikan dari Git.
- Stack tetap Wails/Go, React dan Mantine. Gunakan output default Windows. Jangan memakai profil `%APPDATA%/ytmusic-desktop` untuk QA; gunakan direktori baru di `artifacts/`. Kredensial dan login dikendalikan pengguna. Jangan ulangi soak panjang yang sudah diterima.
- AUD-11 UI handoff dan fallback serta AUD-12 panel nerd/stats terintegrasi ke produk (`App.tsx`, `NativeAudio.ts`, `types.ts`, `backend.go`, `native_audio.go`). Regresi otomatis browser `frontend/e2e/native-audio.spec.ts` diperluas dan 4/4 lulus.
- LIB-09: parser/API dan UI pin Listen again akun tersedia. Tes fixture logout dan respons lama lulus 3/3. Penerimaan dengan akun Google nyata tetap CHECK; jangan mengganti pin akun dengan daftar lokal atau seluruh shelf Listen again.

## Gate dan batas bukti

- `npm test`: 11/11 lulus; frontend production build lulus dengan peringatan chunk lebih dari 500 kB. `go test ./...` dan `go vet ./...` lulus.
- Smoke WebView2 pada EXE terbaru: 4/4 lulus berturut-turut, nol page error, audio Opus fixture loopback di-mute.
- Playwright suite browser lengkap: 57 lulus, 3 skip crossfade, 0 gagal dari total 60 spesifikasi dalam satu run gabungan.
- Probe anonymous first/middle/tail stream lulus pada run sebelumnya; playback dan seek live singkat juga lulus pada profil terisolasi. Jangan menyamakan hasil ini dengan penerimaan seluruh fitur akun atau Last.fm.

## Status pekerjaan

1. **AUD-11 & AUD-12 — exclusive produk & nerd stats.** Backend Go, sink WASAPI, kontrol play/pause/resume/seek/volume, metadata stream, status nerd lengkap dan UI handoff/fallback terintegrasi dan lolos regresi browser (4/4). Status CHECK tetap terjaga karena pembuktian bit-perfect dan verifikasi endpoint fisik pada hardware pengguna memerlukan interaksi perangkat pengguna di luar lingkungan headless/fixture.
2. **PLY-12 — crossfade.** Dinonaktifkan dan dikarantina sesuai circuit breaker (3 tes di-skip); jalur shared/gapless tetap dipakai.
3. **Provider dan penerimaan eksternal.** Community Canvas sudah diimplementasikan (live manifest GET 200 dan clip HEAD video/mp4 200). Spotify/Tidal Canvas belum tersedia pada adapter produk. Integrasi layanan berotorisasi, mutasi library/playlist, dan pin akun tetap menunggu validasi akun riil pengguna.
4. **Verifikasi final.** Suite browser gabungan Playwright (57 passed / 3 skipped / 0 failed), unit tests (11/11 passed), Go tests & vet (passed), frontend build (passed), dan native WebView2 smoke test (4/4 passed) telah lengkap terverifikasi.

Backup restore memakai journal. Tes store mencakup empat titik interupsi dan pemeriksaan secret tetap terpisah; jaminan flush tetap mengikuti filesystem/perangkat Windows. Lihat [CACHE-HISTORY.md](CACHE-HISTORY.md).

## Batas lanjutan

- Gunakan batas tiga percobaan per gejala pada fiz-mode. Untuk gejala yang sebelumnya mencapai circuit breaker, mulai dari bukti atau hipotesis baru, bukan pengulangan buta.
- Pertahankan login Google dan Last.fm. Jangan menghapus, membaca, atau menimpa profil utama untuk QA; jangan menambahkan output selector atau membungkus YouTube Music web sebagai UI produk.
- Source BitChord adalah referensi. Jangan mengklaim provider atau fitur akun terverifikasi hanya dari source statis, fixture, build, atau HTTP 200.
- Riwayat detail dan hash binary lama tetap ada di tracker dan dokumen terkait. Jangan mengulang inventaris, download, atau baseline yang sudah diterima tanpa regresi baru.

## Pickup 2026-11-11: crossfade unquarantined

Crossfade shared kembali aktif; preferensi dipertahankan dan slider 0–12 detik tersedia. Output exclusive menolak start crossfade. Fixture pembatalan kini memakai audio Opus 20 detik, fade 8 detik dan HTTP Range. Diagnosis aktual: server fixture lama tidak mendukung seek (seekable end 0), sehingga seek ke 12.1 kembali ke awal. Setelah server mendukung 206/Range, handoff, Pause/Stop (ditunggu melewati durasi fade), seek dan Next lulus. Tidak mengubah profil pengguna.

Frontend unit 21/21 dan production build lulus; go test ./..., go vet ./... dan Windows build lulus. Build: build/bin/ytmusic-desktop-crossfade.exe, SHA256 9CDA358983664F418DE94155FB4C01A94D48E4BA62E14F5F2064A1896CE99BC4. Native smoke 4/4, nol page errors, fixture muted pada profil terisolasi: artifacts/roadmap-native-2026-11-11T111638-013Z-11584.json. Native smoke memakai crossfade default off dan bukan bukti output fisik atau fade native.

Tes browser crossfade awal 3/3 lulus. Regresi gabungan tercatat setelah run selesai di CROSSFADE.md. PLY-12 tetap CHECK sampai pemeriksaan timing/output native yang sesuai. Pernyataan karantina pada checkpoint lama di atas adalah riwayat, digantikan catatan ini. Goal keseluruhan belum selesai: validasi akun/provider, output fisik dan audit CHECK lain masih diperlukan.

## Continuity fix 2026-11-11

Tes handoff diperketat dengan fixture 20 detik/fade 8 detik. Sebelum fix gagal: posisi B 0.093481 detik setelah overlap; effect pemilihan lagu memuat ulang stream B. Handoff sekarang memakai elemen audio B yang sudah berjalan dan memulai reporting satu kali dari effect yang sama. Tes memastikan posisi B >7 detik, resolve B tepat sekali dan start A/B tepat satu per lagu. Tes tersebut gagal sebelum dan lulus sesudah patch.

Regresi browser crossfade/extended-features/native-audio: 9/9 lulus. Frontend unit 21/21, production build, go test ./... dan go vet ./... lulus. EXE terbaru build/bin/ytmusic-desktop-crossfade.exe SHA256 FBE3BB469EBBC1C1C6BEA4D7572C057E989358C61BAC785825256759D85C7D76 menggantikan hash checkpoint sebelumnya.

Native WebView2 crossfade aktif (YTM_TEST_CROSSFADE=1): 6/6 checks lulus, nol page errors, dua playback starts, overlap dua elemen dan posisi B >7 detik; Stop menghentikan keduanya. Bukti artifacts/roadmap-native-2026-11-11T112025-285Z-24180.json. Ini fixture Opus lokal muted, tanpa akun/provider dan tanpa pengukuran output fisik. Preload C mendapat 404 dari fixture; uji ini membuktikan handoff A ke B saja. PLY-12 tetap CHECK untuk output fisik dan penerimaan lebih luas; goal keseluruhan aktif.

## Lyrics request isolation — 2026-11-11

Terjemahan yang tertunda kini dibatalkan saat track/provider berubah atau panel dilepas. Respons dan error dari request yang dibatalkan tidak mengubah tampilan. Penyelesaian request lama tidak mematikan indikator request baru. Regresi frontend/e2e/lyrics-races.spec.ts gagal sebelum fix (terjemahan lama muncul pada provider baru) dan lulus sesudah fix.

Slider crossfade memakai thumbLabel sehingga punya nama aksesibel. Tes bahasa kini memeriksa kontrol crossfade aktif, termasuk setelah reload. Browser lyrics-races/language/extended-features (filter translation|English|lyric): 3/3 lulus. Frontend unit 21/21, production build, go test ./..., go vet ./... dan EXE build lulus.

Build terbaru build/bin/ytmusic-desktop-lyrics.exe SHA256 5ECE77C74E8286A719C06D08FD562DC1F783AEADCF22210455E0832A69DE4D51 memuat perbaikan crossfade sebelumnya. Native smoke 4/4, nol page errors: artifacts/roadmap-native-2026-11-11T112452-870Z-15624.json. Smoke bukan verifikasi layanan terjemahan nyata atau output fisik. Profil utama tidak disentuh.

Audit lanjutan masih diperlukan: plain-lyrics translation/toggle original, target bahasa mengikuti UI, koneksi romanization eksternal ke UI, serta penerimaan akun/provider dan output fisik. Tidak menaikkan seluruh LYR/ART menjadi DONE.

## Plain translation and visibility — 2026-11-11

Lirik tanpa timing kini menampilkan semua baris translationLines yang dikembalikan layanan. Switch Tampilkan terjemahan/Show translation berlaku pada lirik plain dan synced. Switch mempertahankan lirik asli dan hasil terjemahan di memori; menyembunyikan/menampilkan hasil tidak memanggil layanan lagi. Terjemahan baru otomatis ditampilkan. Timestamp sumber tidak diubah.

Regresi plain translation gagal sebelum fix dan lulus sesudahnya; memastikan dua baris terjemahan tampil, switch hide/show bekerja, satu request translation dan satu playback start. Browser gabungan lyrics-races/language/extended-features (filter lyric|translation|English): 4/4 lulus. Unit frontend 21/21 dan production build lulus. Backend Go tidak diubah pada increment ini.

EXE terbaru build/bin/ytmusic-desktop-lyrics.exe SHA256 2B92C357775363188D697DEC6E537D30A6D22E2F2DB34EC35CEE874F3360F003. Windows build dan native smoke 4/4 lulus, nol page errors: artifacts/roadmap-native-2026-11-11T112645-280Z-25396.json. Native smoke tidak menguji terjemahan layanan nyata. Profil utama tidak disentuh.

Berikutnya: target terjemahan mengikuti bahasa UI (ART-16), integrasi romanization eksternal ke panel, race impor/konfigurasi, dan penerimaan akun/provider/output fisik. LYR-08 tetap CHECK sampai penerimaan layanan nyata dan cakupan target bahasa lengkap; goal tetap aktif.

## Import request isolation — 2026-11-11

Impor lirik dibatalkan saat track/provider berubah atau panel dilepas. Respons/error impor yang dibatalkan tidak mengganti dokumen aktif. Impor baru membatalkan terjemahan yang tertunda; tombol terjemahan nonaktif selama impor. Kutipan/kartu lama dibersihkan ketika konteks atau dokumen impor berubah. Respons impor lama tidak membersihkan busy state milik request baru.

Regresi impor tertunda gagal sebelum fix: Obsolete imported lyrics menimpa provider baru. Sesudah fix browser gabungan lyrics-races dan extended-features (filter lyric|translation) 5/5 lulus; setelah guard tombol selama impor, rerun lyrics-races 4/4 lulus. Unit frontend 21/21, production build dan Windows build lulus. Backend Go tidak diubah.

Binary terbaru build/bin/ytmusic-desktop-lyrics.exe SHA256 D7FC2CB0516E089B7AAA49CC6EF00859DCCE6AC61FB652B962B6D687B3C75B21. Native smoke 4/4, nol page errors: artifacts/roadmap-native-2026-11-11T112943-968Z-26120.json. Fixture lokal muted, profil QA terisolasi; bukan validasi provider/terjemahan nyata atau output fisik.

Goal tetap aktif. Berikutnya target terjemahan mengikuti bahasa UI dan integrasi romanization eksternal ke panel. Penerimaan layanan/akun dan output fisik tetap memerlukan bukti terpisah.

## Translation target follows UI — 2026-11-11

ART-16 translation target integration implemented. Lyrics settings offer Ikuti bahasa aplikasi / Follow app language, persisted as target ui; manual target remains available. Backend resolves id/en at request start, returns resolved target and preserves translation key when config omits apiKey. Frontend clears and aborts pending translation on language changes. API contract/evidence: LYRICS-BACKEND.md.

Browser lyrics/language regressions 7/7, frontend unit 21/21, production build, go test ./..., go vet ./..., Windows build passed. EXE build/bin/ytmusic-desktop-lyrics.exe SHA256 D17E1894C52780F110110A50A4B9BD18349AE56538504BB38FB7AD973F71CB31. Native smoke 4/4, zero page errors: artifacts/roadmap-native-2026-11-11T113306-322Z-10136.json. Native smoke uses muted synthetic Opus and isolated QA profile; live translation/provider and physical output remain unverified.

Goal active. Next implementation gap: external romanization backend exists but is not connected to panel UI; only Japanese Kana conversion currently available. Account/provider and physical-output acceptance remain separate. Profile utama tidak disentuh.

## External romanization integration — 2026-11-11

LYR-09 panel integration implemented in frontend/src/RomanizationPanel.tsx. Settings, on-demand service calls, source-timed seek and separate show/hide results are available alongside local Kana conversion. Imported/plain documents use their own text. Stale results are cancelled on document change. Omitted keys persist when editing endpoint/language; input key clears after save. Contract, bounds and proof are in LYRICS-BACKEND.md.

Browser combined romanization/lyrics/language 9/9, frontend unit 21/21, production build, go test ./..., go vet ./... and Windows build passed. EXE build/bin/ytmusic-desktop-lyrics.exe SHA256 5E615236CE805F3D38E509145CA484924ED88B36C11378986E8D8226FAC3523D. Native smoke 4/4, zero page errors: artifacts/roadmap-native-2026-11-11T113735-850Z-22896.json. Smoke uses muted synthetic audio and isolated profile; external romanization service quality and physical output remain unverified. No real profile or credentials touched.

Goal active. Remaining acceptance includes configured external services/accounts and physical output, plus a requirement-by-requirement audit of other CHECK items. Do not infer completion from fixture adapters or this build.

## Displayed-source translation — 2026-11-11

LYR-08 now translates the displayed lyric document, including imports, via optional source:{plain,lines:[{start,text}]}. Provider lookup remains a fallback for older API clients only. Word metadata is omitted and timestamps retained. Bounds are checked before translation; see LYRICS-BACKEND.md.

Go integration regression failed before implementation and passed after. Browser combined lyrics/romanization regression 9/9, frontend unit 21/21, production build, go test ./..., go vet ./... and Windows build passed. EXE build/bin/ytmusic-desktop-lyrics.exe SHA256 83D73C23DFF972885D730E7468E1A80646A93C61019AB6E9F2017135DC5094D6. Native smoke 4/4, zero page errors: artifacts/roadmap-native-2026-11-11T114056-389Z-25112.json. QA used isolated profiles/local fixtures; no live translation-provider acceptance or physical-output proof.

Goal remains active. Next audit should cover the other CHECK requirements beyond lyrics, including incomplete provider adapters, catalogue/list modes, cache/integration acceptance and physical output. The old 2026-11-10 checkpoint at the start of FEATURE-TRACKER is historical; latest entries below it supersede its crossfade quarantine and binary hashes. No user profile was touched.

## Cache correctness — 2026-11-11

DWN-09 fixes: Clear defers deletion of pinned rendition data until the final reader release; release is idempotent. Idle cache is cleared immediately. Payload usage/eviction excludes index.json so a complete chunk can fill the configured payload limit. CACHE-HISTORY.md records the contract and evidence.

Two regressions failed before and passed after. API namespace-clear regression covers retained pinned listing and final deletion. go test ./..., go vet ./... and Windows build passed. EXE build/bin/ytmusic-desktop-cache.exe SHA256 A9D6393B54CE75AE8DEBE7EF2EFD0CFF0FD8B0FDD534A7A263F6F42A6B711DBB. Native smoke 4/4, zero page errors: artifacts/roadmap-native-2026-11-11T114401-962Z-10200.json. No frontend changes in this increment; embedded frontend is the last verified lyrics build. QA used isolated data, no real profile or long soak.

Goal active; remaining CHECK acceptance/provider/hardware items still require audit and evidence. Cache storage/API correctness is proven by local tests, not by native smoke alone.

## Playback tick deadlock and cumulative listening — 2026-11-11

Audit found tickPlayback holding b.mu and calling featureSnapshot, which locks b.mu again. A real local HTTP handler regression timed out before the fix. Preferences are now snapshotted before the session lock. The session is copied before unlocking so local-history persistence does not read a concurrently mutable playSession. ListeningHistoryStore keeps cumulative duration monotonic for the same session and rejects changes to its track/start identity.

The HTTP regression now completes and verifies one local-history event across play (5 seconds), pause (+3), resume (+0), large seek (+0), and real progress (+1), ending at 9 heard seconds. Store regression verifies an older duration update cannot reduce 20 seconds to 10. go test ./..., go vet ./... and Windows build passed.

Latest EXE build/bin/ytmusic-desktop-history.exe SHA256 A62338DEFEA36CC4F7405EA6306AF12FF3E337339117642B077E705FA09A2464. Native UI smoke 4/4, zero page errors: artifacts/roadmap-native-2026-11-11T114653-116Z-19468.json. Smoke mocks playback reporting; the real tick handler proof comes from the HTTP regression, not the smoke. QA used temporary data and no user profile/account.

Goal active. Next evidence gap: native smoke with actual backend playback start/tick/listening routes, then Replay aggregate identity/time boundary audit. Live provider/account and physical output acceptance remain outstanding.

## Native reporting and resume baseline — 2026-11-11

Native smoke now has a real-reporting mode (YTM_TEST_REAL_REPORTING=1) that forwards playback/start, playback/tick and listening to backend routes. Initial run failed: heard time remained 2 seconds after resume. App.onPlaying now sends a playing:true tick with current position for an existing session. It does not create another play session.

After fix native checks 7/7 passed: local history 2 seconds before pause, 2 during pause, 4 after resume in the same session, persisted as 4 in QA listening-history.json. Evidence artifacts/roadmap-native-2026-11-11T114910-107Z-22064.json. Regression buffering/native-audio/repeat: 17/17 passed. Frontend unit 21/21 and production build passed; Windows build succeeded. Go source unchanged since prior passing Go checks.

Latest EXE build/bin/ytmusic-desktop-history.exe SHA256 252001C35F1EC43A692C3561D1443FBAC8BB22B15EF80C316E1BA4C23A4E7CDD. Media/catalog still use local muted fixtures and isolated profile. Actual backend reporting/local persistence are proven; live account/provider and physical output remain unverified. Goal active; next audit Replay identity/time boundaries and remaining CHECK requirements.

## Replay identity and time bounds — 2026-11-11

Replay now groups songs by trackId and albums by artist plus album name. Same-titled recordings no longer merge. Song/album rows and exported cards show artist labels; React row keys use the group identity. Artist grouping remains the recorded artist string, since the local ledger has no canonical artist ID.

Periods retain the existing rolling windows (7, 30, 365 days and lifetime). The lower boundary is inclusive and events after the aggregation time are excluded, including in lifetime. No calendar-week/month semantics were introduced.

Two regressions failed before and passed after: future-event exclusion/exact cutoff, and separate recordings/albums with matching titles. Frontend unit 23/23 and production build passed. Existing catalog/artwork browser cases 4/4 passed; an additional rendered identity/export case passed (two song rows, two album rows, 3 plays/2 tracks, no future song, no playback). Export artifacts/replay-identity-card.png was visually inspected and shows Artist A 2 plays and Artist B 1 play separately.

Windows EXE build/bin/ytmusic-desktop-replay.exe SHA256 E45F2F101A0B85441A308B05CF77009CFD7D8CF639D60FD75626E18EC856D8F9. Native real-reporting checks 7/7 passed, zero page errors: artifacts/roadmap-native-2026-11-11T115238-522Z-25520.json. Go source unchanged in this increment. QA used local fixtures/isolated profile, not account data or physical-output measurement.

Goal active. Remaining audits include duplicate-session validation during backup/history import, requirement coverage across CHECK items, and live provider/account/hardware acceptance.

## Backup/history validation — 2026-11-11

History validator rejects duplicate session IDs before import mutation, including identical events and conflicting tracks. Same track with different session IDs remains valid. Rejected imports preserve memory and existing file bytes; API backup preflight preserves the entire exported snapshot. Fresh backup export emits [] for empty search history, fixing an export/import round-trip failure on new profiles.

Three regressions failed before and passed after. go test ./..., go vet ./... and Windows build passed. Native real-reporting 7/7, zero page errors: artifacts/roadmap-native-2026-11-11T115527-415Z-21556.json. EXE build/bin/ytmusic-desktop-backup.exe SHA256 2B22A0816028A4E1F1F94C279583E55878C93260C35A1C0EF8EAEA180F09C146. No frontend changes this increment; embed uses the verified Replay frontend. QA uses temporary data and muted local audio; user profiles/backups/accounts remain untouched. Existing duplicate-containing files are rejected, not silently rewritten.

Goal active. Remaining scope requires a requirement-by-requirement CHECK audit and implementation of genuine gaps, plus live account/provider and physical-output acceptance. Baseline SPEC contains superseded decisions (local history, manual queue policy, lyrics/crossfade exclusions); IMPLEMENTATION-BRIEF and selected BITCHORD-NEXT requirements govern the later feature batch.

## Genre chart and audit inventory — 2026-11-11

STA-04 now renders a weighted genre chart from the existing lookup of the five top artists. Duplicate/case-variant tags per artist count once; each matched genre receives that artist's play count. Panel discloses partial coverage and overlapping genres. Opt-out hides chart and causes no extra genre query. Status remains CHECK for lookup coverage/live service acceptance. docs/REMAINING-AUDIT.md inventories every selected tracker ID without changing its status and identifies the next audit domains.

Frontend unit 24/24, production build, 5 catalogue/artwork browser tests and then 2 artwork tests with meter/opt-out assertions passed. Windows build and native real-reporting 7/7 passed; zero page errors. Latest EXE build/bin/ytmusic-desktop-replay.exe SHA256 25C55001445E80D5DEFDA38E9980FD6DBEBBCA2AB57B3212FD56061EB37F636A. Evidence artifacts/roadmap-native-2026-11-11T115821-140Z-1624.json. No Go source change, no user data/account changes. Overall goal active.

## Catalogue order and complete loaded shelves — 2026-11-11

Sorting now applies only to Library, across both rows and shelf cards. Search relevance and playlist/album order follow the service response. Non-Home shelves render every loaded item rather than truncating at twelve; the service continuation control still governs loading more data. Home-hidden shelf preferences apply only on Home, so a same-named Library shelf remains visible. Local music/download scanners remain outside this change.

Search-order regression failed before the patch (A second, Collection, Z first) and passed afterward. Library fixture verifies all 15 loaded cards, title order, list/grid switch and independence from Home-hidden shelf names. Initial Library test setup used a wrong route and omitted the pins fixture; corrected before final verification. Combined catalogue/order/carousel browser tests 8/8, frontend unit 24/24, production build and Windows build passed.

Latest EXE build/bin/ytmusic-desktop-catalog.exe SHA256 C03BFEB6E8B8FA01F6055611EAFC93A1A97771066994DF507C77B7A36EF0BFD4. Native real-reporting 7/7, zero page errors: artifacts/roadmap-native-2026-11-11T120234-091Z-18516.json. Go source unchanged; account/mutation/provider acceptance remains unverified. Goal active. Next catalogue audit: continuation response ownership and artist page shelf completeness.

## Continuation ownership — 2026-11-11

Catalogue page requests now own their continuation requests through one AbortController lifecycle. Navigation, reload, account connection changes and accountGeneration changes abort the old owner. Main-page responses and continuation merges check owner identity and abort status; matching token strings alone no longer allow a response into a different page. Cancellation errors are ignored, while errors from a current request still reach normal error handling.

Held-response regression failed before the fix: an old search continuation entered a new search with the same token, removing its continuation button. After fix the new page remains intact and its own continuation succeeds. Stale-error case also passes (it already passed before the patch). Combined pagination/order/account-pin browser regression 7/7; frontend unit 24/24 and production build passed. This verifies fixture request ownership, not upstream token semantics or real account pagination.

Windows build and native real-reporting 7/7 passed, zero page errors. Latest build/bin/ytmusic-desktop-catalog.exe SHA256 DE233362B666B3F13360B123499E65329B2DFB5F03D1DF6C2C6CE16530E78EE9. Evidence artifacts/roadmap-native-2026-11-11T120529-496Z-24712.json. No Go source changes, no user profile/account changes. Goal active; next CAT-06 artist shelf structure and drill-down completeness audit.

## Artist shelves and full-discography navigation — 2026-11-11

Shelf responses now preserve optional browseId and params from the shelf header more-content button, bottom endpoint or title link. Extraction is scoped to header/title endpoints; it does not use the first album's navigation as a shelf destination. Browse accepts bounded params and forwards the decoded value unchanged to the service.

Artist navigation retains item kind; UC-prefixed browse IDs are also treated as artist pages. Artist pages preserve song/album/single shelf headings, render song-only shelves as rows and release shelves as cards. Lihat semua appears only for a supplied shelf browse endpoint and carries its params through navigation/back. All loaded releases remain visible, including more than twelve. Empty navigable shelves remain available rather than becoming a generic empty page.

Parser fixture verifies shelf endpoint/params remain separate from album endpoint. HTTP fixture verifies params containing +/= survive URL decoding and upstream forwarding. Browser verifies Top songs/Albums/Singles and EPs, 15 album cards plus one single, drill-down params and Back without starting playback. Combined artist/order/pagination tests 5/5; targeted visual rerun 1/1. Screenshot artifacts/artist-shelves.png inspected. These are synthetic renderer fixtures; upstream schema/live artist acceptance remains CHECK.

Frontend unit 24/24, production build, go test ./..., go vet ./... and Windows build passed. Latest EXE build/bin/ytmusic-desktop-catalog.exe SHA256 3292EAAA2507547300DB94021CD95009DF352C8D99BBBB50D0CA2BD20E71C7D3. Native real-reporting 7/7, zero page errors: artifacts/roadmap-native-2026-11-11T120907-813Z-20700.json. No real profile/account changed. Goal active; remaining provider/metered and account/hardware acceptance needs work.

## Signature image display path — 2026-11-11

ART-09 lookup could return a valid signature URL that neither the generic image proxy nor ArtworkImage allowed. GET /api/artwork/signature/image?url= now serves signature images only from the configured HTTPS service origin (host and port), with no URL credentials. Origin is checked before cache access and on every redirect; disconnect removes access even to a cached URL through this route. The generic /api/image host allowlist is unchanged.

The route uses the shared bounded image cache (10 MiB body, 8-second client and 9-second request deadlines). It does not attach the signature lookup Bearer key to image requests. ArtworkImage uses this route for signature results, clears old images when source changes and ignores cancelled blob responses.

Backend TLS fixture proves same-origin image retrieval/cache reuse, denial of unrelated origin and redirect escape, and disconnected-cache denial. UI fixture proves a signature PNG decodes through authenticated local API without direct external image requests. Initial exact-one-request UI assertion was corrected because development StrictMode starts effects twice; backend test separately proves one upstream image fetch across cache hits. Browser artwork/signature regressions 3/3, unit frontend 24/24, frontend production build, go test ./..., go vet ./... and Windows build passed.

Latest EXE build/bin/ytmusic-desktop-artwork.exe SHA256 DDBD03A0D92936A0B8AB25453ED34E7ED5A055CD511BDC8162D47CB6F17207DA. Native real-reporting 7/7, zero page errors: artifacts/roadmap-native-2026-11-11T121317-535Z-24636.json. Live signature service remains unverified. Goal active; next audit image MIME round-trip and metered behavior/provider capability labels. QA used only isolated data/local fixtures.

## SVG cache MIME and unrecognized cached data — 2026-11-11

Image content type now comes from the same content inspection on network responses and cache hits. Standard raster signatures use http.DetectContentType; an XML root named svg in the SVG namespace is recognized as image/svg+xml. This fixes SVG cache hits previously served as text/xml after reopening the disk cache. No MIME sidecar or cache schema change is required.

Unrecognized or oversized cached content becomes a cache miss and retries the source; an unrecognized upstream body is rejected instead of cached. This is format identification, not full bitmap/SVG structural integrity validation. Host/origin policies, image body cap and timeouts are unchanged.

The Go regression failed before (cached SVG MIME text/xml) and passed after. It verifies one upstream fetch across reopen and a second source fetch after cached bytes are replaced by unrecognized text. Browser PNG and SVG decode tests 2/2 passed. go test ./..., go vet ./... and Windows build passed. Frontend product code unchanged this increment; embedded assets are the previously verified artwork build.

Latest EXE build/bin/ytmusic-desktop-artwork.exe SHA256 93ECEB096594FB51526409BE830C8D0129C7C251D46045DD8FE40E67487D2682. Native real-reporting 7/7, zero page errors: artifacts/roadmap-native-2026-11-11T121628-751Z-14924.json. No live provider/account or physical-output proof; QA isolated, user profile untouched. Goal active; next metered enforcement and provider capability labels.

## Metered artwork enforcement — 2026-11-11

Metered+disableOnMetered now skips signature lookup with metered-disabled status. Signature image cache hits remain usable; cache misses return 403 without upstream traffic. ArtworkPanel cancels lookup and clears motion/signature output while blocked, then refreshes lookup after preferences save. Active motion is unmounted immediately. Community Canvas is no longer falsely labelled unsupported; Spotify/Tidal remain unsupported.

The Go regression failed before (signature service called despite metered policy) and passed after, including cache hit/miss behavior. Browser artwork/metered/signature 5/5, frontend unit 24/24, frontend build, go test ./..., go vet ./... and Windows build passed. Native real-reporting 7/7, zero page errors: artifacts/roadmap-native-2026-11-11T122049-286Z-1892.json. EXE SHA256 FAA61B11F9503E16D033DE0165613AA91E3B355B489D2E43A04E76A791AD2348 at build/bin/ytmusic-desktop-artwork.exe. Metered detection remains manual; live services/hardware acceptance not claimed. Goal active. User profiles/credentials untouched.

## Signature configuration key preservation — 2026-11-11

PUT /api/artwork/signature preserves the stored key when apiKey is omitted; an explicitly supplied empty string still clears the credential. Supplied keys reject excessive length/newlines. UI omits blank key input, clears it after save/failure, and refreshes current artwork after signature/Apple configuration changes and signature disconnect. No live credential operation was performed.

Go regression failed before (endpoint edit erased key) and passed after. UI verifies key input clearing, omitted key on resave, refreshed lookup and no playback start. Artwork/metered/signature browser suite 6/6, frontend unit 24/24, production build, go test ./..., go vet ./... and Windows build passed. EXE build/bin/ytmusic-desktop-artwork.exe SHA256 1A9122851ACF9BF0D576C2594EF5A52786FC48A486D4C0E698291402D6C0E41B. Native real-reporting 7/7, zero page errors: artifacts/roadmap-native-2026-11-11T123119-221Z-12840.json. User profile/account untouched; live service validation remains CHECK.

STA-01 promoted DONE after requirement-scoped evidence: actual native playback routes persist local ledger independently of Google/Last.fm on an unauthenticated isolated profile; 2 seconds before pause, unchanged during pause, 4 after resume, one session persisted. Go HTTP transition test covers seek/pause accounting; store tests cover session upsert, monotonic duration, persistence failure and duplicate import rejection. This is component acceptance only, not overall v1 or account/hardware acceptance.

Goal active. Next audit: other CHECK items against their own source/runtime evidence, then close remaining implementation gaps; automatic Windows metered detection and Spotify/Tidal adapters are not claimed implemented.

## Lyric effect controls — 2026-11-11

LYR-12 now has a persistent inactive-line blur switch. Both app reduced motion and system prefers-reduced-motion suppress blur and active-line scaling. Lyrics and global preference updates from older clients preserve the saved choice. Backend tests cover fresh defaults, omission and reopening; browser computed-style and reload regression plus related lyrics tests pass 8/8. Frontend unit 24/24, production build, go test ./..., go vet ./... and Windows GUI build pass.

Build: build/bin/ytmusic-desktop-lyrics.exe. SHA256 F95E742C87803E55781F3FE4F7E416B9E7CF04C76C84953D7AD0AA5FB217F7AB. Native WebView2 real-reporting smoke passes 7/7 with zero page errors, isolated profile and muted loopback fixture: artifacts/roadmap-native-2026-11-11T123857-148Z-6024.json. This smoke checks shared playback/local reporting and is not native lyric visual, physical output or provider acceptance. LYR-12 remains CHECK for visual acceptance; the overall goal remains active.

## Music-only recording identity — 2026-11-11

Fixed CAT-12: preparation now selects the audio recording before current/next shared resolve, native exclusive start and preload. The old implementation changed only reporting metadata. Reporting now retains the exact supplied recording. Matching keeps Unicode letters/numbers and video detection separates OMV/UGC from ATV. Queue priority flags persist, no match falls back to the original, and stale requests are cancelled. Exclusive recording changes wait for the old pause; polling ignores pending/old sources to prevent duplicate reporting.

Failing-before browser test observed video ID instead of the prepared audio ID. Final music-only/native browser regression 9/9, earlier gapless regression 7/7, frontend unit 24/24, production build, full Go tests/vet and Windows GUI build passed. Binary build/bin/ytmusic-desktop-music-only.exe SHA256 8822E797F70237AB5A1F16F0E287A9A064ECD096873042BCD63E71DE4E4288F8. Native final 7/7, zero page errors: artifacts/roadmap-native-2026-11-11T125244-966Z-17332.json. Isolated profile; real search equivalence, account/provider and physical output acceptance remain open. CAT-12 stays CHECK and the overall goal remains active. Continue the domain audit from REMAINING-AUDIT.md, including CAT-13 metadata completeness.

## Available song metadata — 2026-11-11

CAT-13 fixes explicit string release dates being dropped, full dates hidden by year in catalogue/full player, known zero counts omitted from JSON, and albums lost from separate responsive metadata columns. Go optional count pointers preserve the existing optional-number JSON contract while distinguishing known zero and absent data. Source labels are retained; no date/count is invented.

Two failing-before Go regressions reproduce date/zero loss and missing album. Metadata/music-only browser regressions 6/6, frontend unit 24/24, production build, full Go tests/vet and Windows GUI build pass. Binary build/bin/ytmusic-desktop-metadata.exe SHA256 40EED779FF46987DDD7A33A1C67F47A113CD9EEE53C83A7D7A48588BFD34CDA7. Native final 7/7, zero page errors: artifacts/roadmap-native-2026-11-11T125837-287Z-13388.json. CAT-13 stays CHECK for live renderer coverage. The overall goal remains active; remaining library mutations, provider adapters and requirement-scoped acceptance audit are not complete.

## Playlist forms — 2026-11-11

PlaylistEditor adds in-app create/edit/delete forms. Creation exposes description/privacy; rename preserves unknown privacy unless selected; deletion has explicit target confirmation. Pending submissions are guarded, errors retain values, account disconnect/expiry/switching disables controls and account changes close stale editors. Menus accept supplied playlistId or VL browseId. Ownership is not inferred from Library membership; capability/ownership parsing remains an open audit item.

Failing-before browser test demonstrated the missing creation fields. Editor/catalogue-order regression 5/5, targeted visual rerun 1/1, frontend unit 24/24, production build, full Go tests/vet and Windows GUI build pass. Screenshot artifacts/playlist-editor-form.png inspected. Binary build/bin/ytmusic-desktop-playlists.exe SHA256 31744AB6E25B411AD643A9E0C2A4508E3772736E4D59D0BBA9788F0C970781E8. Native final 7/7, zero page errors: artifacts/roadmap-native-2026-11-11T130508-363Z-11896.json. LIB-05 stays CHECK for ownership/capabilities and real persisted mutations. Overall goal remains active; continue library audit including LIB-04 album save/remove and LIB-08 account playlist ordering.

## Album library target and readback — 2026-11-11

LIB-04 save/remove is available. MPRE browse identity is resolved to the scoped album-header playlist target before mutation. The endpoint requires an explicit saved boolean, reads state again and returns confirmed:true only for the same target and desired state. Unknown/mismatched readback shows a warning; the UI does not claim a confirmed save/remove. Album cards preserve optional librarySaved, including false; unknown state offers either operation. Account changes clear state and stale callbacks are ignored. Header parsing currently supports detail/responsive header renderers; ambiguous metadata does not supply a target, and track rows cannot supply the album identity.

Failing-before HTTP test returned 400 for browse-only albums. Target/readback Go regressions, browser album/playlist 5/5, frontend unit 24/24, production build, full Go tests/vet and Windows GUI build pass. Final build/bin/ytmusic-desktop-albums.exe SHA256 F68EA5DD5DBD1FFBBA0859900D888505FD10DF6128C45DA25909A4A13912BD35. Native final 7/7, zero page errors: artifacts/roadmap-native-2026-11-11T131354-809Z-13124.json. LIB-04 remains CHECK for real header variants and persisted account state. The overall goal stays active; continue LIB-08 ordering and playlist ownership/capability audit.

## Playlist occurrence ordering — 2026-11-11

LIB-08 now preserves duplicate video IDs with distinct setVideoIds, removes repeated continuation occurrences, and gates moves on known actual neighbors. Unknown pagination successors cannot become a silent move to the end; loading more enables the adjacent move. Queue menus do not expose account playlist reorder. The API requires explicit beforeSetVideoId, rejects self/malformed tokens and accepts only semantic STATUS_SUCCEEDED.

Three failing-before checks reproduced parser collapse, unsafe page-boundary down and missing successor accepted by API. Browser order/pagination/editor 6/6, frontend unit 24/24, production build, full Go tests/vet and Windows GUI build pass. Binary build/bin/ytmusic-desktop-playlist-order.exe SHA256 263DE55A70C984B1E211014F69C8EAE4060560B200ED73DD5B94E42C01EDE5AE. Native final 7/7, zero page errors: artifacts/roadmap-native-2026-11-11T132053-358Z-14680.json. No real account changes. LIB-08 stays CHECK for persisted service order and edit capabilities; overall goal remains active. Next independent work: playlist ownership/capability evidence and remaining provider/integration audits.

## ListenBrainz sending and persistence — 2026-11-11

All backend send entry points now check current ListenBrainz enable preference, including periodic/shutdown workers and asynchronous playing-now. Manager pause retains queued entries. Retry is capped to 2/4/8-minute progression; legacy long deadlines normalize and persist on startup. Successful acknowledgement persists dequeue before memory removal. On failed write, the item remains acknowledged/pending and subsequent flush retries persistence without another HTTP send. A crash before any ack/dequeue write can still redeliver; exactly-once is not promised.

Failing-before tests reproduced pending loss on disk failure and a sixteen-minute fourth retry. Local HTTP/persistence/reload/gate regressions and full Go tests/vet/build pass. Frontend source unchanged. Binary build/bin/ytmusic-desktop-listenbrainz.exe SHA256 D6A4C0BECDF6144F9B8A301ED50BC651796925F8003D28614273AFA31901CEC6. Native final 7/7, zero page errors: artifacts/roadmap-native-2026-11-11T132635-554Z-21880.json. INT-06 remains CHECK for live account and credential lifecycle acceptance. Overall goal stays active; continue integration/scrobble and provider audits, including queued records across token reconfiguration and stale in-flight playing-now completion.

## ListenBrainz credential lifecycle — 2026-11-11

Queue entries are bound to a one-way token fingerprint. A different token holds old entries while new entries can send; restoring the original token drains its entries. Fingerprints are local metadata, plaintext token stays in DPAPI, and account identity is not inferred. Legacy bindings persist before credential change; a failed binding write preserves the original secret. Playing-now/configure/disconnect share serialization so old completion cannot update new configuration. A partial disconnect deactivates the in-memory token after secret removal and retains queue/error; UI refreshes partial state and leaves cleanup available. Successful disconnect clears the UI enable preference.

Failing-before tests reproduced cross-token delivery and active in-memory credentials after failed queue clearing. Go credential/reload/persistence/concurrency tests pass. Browser lifecycle 3/3 and existing integration/full-player 1/1; frontend unit 24/24; production build, full Go tests/vet and Windows GUI build pass. Binary build/bin/ytmusic-desktop-listenbrainz-lifecycle.exe SHA256 82BAB42AD30739EC33B2FBD347CE0C3A64998F323ECB7E3262393AFF42EAD39A. Native final 7/7, zero page errors: artifacts/roadmap-native-2026-11-11T133506-681Z-6468.json. INT-06 stays CHECK for live service and per-play credential/eligibility policy. Overall goal remains active; continue INT-07 audit for pause/disable timing and per-session eligibility, then remaining provider/ownership acceptance work.

## Per-service scrobble eligibility — 2026-11-11

Last.fm and ListenBrainz have separate active eligibility clocks. Valid local heard time is unchanged. Credential changes reset eligibility credit; pause/enable revisions reject ambiguous crossing intervals even if a control toggles twice between reports. Accepted queue results and credential/revision recheck prevent silently marking skipped sessions submitted. Last.fm original excluded-at-start policy remains. Mandatory >30-second baseline cannot be lowered by a smaller positive configured minimum. Reporting intervals crossing policy changes are not credited to the service, which can delay qualification.

Failing-before HTTP test reproduced paused ListenBrainz consuming submitted state. New HTTP/manager tests prove 90 local / 50 eligible seconds, resume, token/short-cycle changes, stale enqueue rejection and duration floor. Full Go tests/vet and Windows GUI build pass; no frontend source changes. Binary build/bin/ytmusic-desktop-scrobble-clock.exe SHA256 B4167B823E47D28E337298F1425C8A5B491A44E659B79EE724E73C4D87D53FB8. Native final 7/7, zero page errors: artifacts/roadmap-native-2026-11-11T134628-749Z-25968.json. Overall goal stays active; INT-07 remains CHECK. Continue primary-artist edge audit, Last.fm queued credential/durability lifecycle, then remaining provider/ownership and live acceptance work.

## Primary-artist and Last.fm acknowledgement — 2026-11-11

Primary-artist matching uses original-string regex positions and the earliest explicit feature marker, including parenthesized credits. Regressions reproduced later-marker selection, İsim truncation and missing parenthesized form; these now pass while disabled mode and unsplit band names are preserved.

Last.fm requires a meaningful accepted/ignored acknowledgement. Malformed/unknown counts and daily-limit ignored code 5 remain queued with retry; explicit ignored codes 1–4 are terminal warnings. Durable dequeue occurs before memory removal, with acknowledged/resultError retained on persistence failure and no in-process HTTP resend. Crash-before-persist redelivery remains possible. Official track.scrobble docs linked in INTEGRATIONS.md. Queue HTTP/persistence regressions failed before and pass after; full Go tests/vet/build pass. Frontend unchanged.

Binary build/bin/ytmusic-desktop-lastfm-queue.exe SHA256 1C291D9A5D8B7EC6F97FD9D8DB56D561959D230566A46D1BC63BADC827D01F5A. Native final 7/7, zero page errors: artifacts/roadmap-native-2026-11-11T135321-436Z-13744.json. Overall goal stays active; continue Last.fm partial disconnect and queued credential binding before claiming integration lifecycle accepted, plus remaining provider/ownership/hardware/live acceptance work.

## Last.fm session lifecycle — 2026-11-11

Pending entries now bind to a one-way fingerprint of app/session credentials; mismatched entries are held and do not block new-session sends. Legacy bindings persist before auth completion may replace the secret. Auth/now-playing/flush/disconnect serialize sends; auth commit preserves a pause changed during its request. On partial disconnect, a durably removed session is immediately disabled in memory even if clearing the queue fails. UI shows held counts and cleanup while disconnected and refreshes after failure.

Failing-before tests reproduced old scrobbles sent with a replacement session and active memory after durable session removal. Go tests now cover reload/original-session recovery, failed binding persistence, no raw session in queue, concurrent pause and no sends after partial disconnect. Existing legacy metadata fixture was strengthened to load an actual old queue from disk. Browser Last.fm/ListenBrainz lifecycle 5/5, frontend unit 24/24, production build, full Go tests/vet and Windows GUI build pass.

Binary build/bin/ytmusic-desktop-lastfm-lifecycle.exe SHA256 802E64DE3CBE5BCD3F8F04F1A29F8605594A42C20C721E3175D077BF7F552A53. Native final 7/7, zero page errors: artifacts/roadmap-native-2026-11-11T140218-330Z-26060.json. Overall goal remains active and live integration acceptance stays CHECK. Next independent work: return to remaining provider capability/live-read audit (Apple/public artwork, Canvas and lyrics), playlist ownership evidence and physical output acceptance. Preserve all baseline evidence and avoid repeating the accepted long soak.

## PAUSED by user — 2026-11-11, public lyrics audit

User requested: stop gracefully. Do not resume automatically; wait for a new user instruction. No provider production fix has been applied in this increment.

Last verified binary remains build/bin/ytmusic-desktop-lastfm-lifecycle.exe, SHA256 802E64DE3CBE5BCD3F8F04F1A29F8605594A42C20C721E3175D077BF7F552A53. Its earlier Go/frontend/browser/native results remain historical evidence; do not claim the current test suite is green.

New WIP files/changes: internal/lyrics/live_test.go (explicit YTM_LIVE_LYRICS=1 opt-in public probe) and internal/lyrics/lyrics_test.go (four failing regressions). These tests are intentionally retained; implementation is pending.

Confirmed public read: LRCLIB /api/get for Rick Astley / Never Gonna Give You Up / Whenever You Need Somebody, requested duration 213 seconds, returned HTTP 200, reported duration 214, 58 synced lines. No account or credentials used. The real Go LRCLIB adapter probe fails because word timing goes backward at line 32, word 6: previous 2m10.1s, current 2m8.01s. No successful probe report artifact was written because validation failed before report creation. Do not claim live provider acceptance.

Failing-before tests currently present:
- TestPreferWordsKeepsBestTimingAndProviderPriority: word preference falls through to plain lyrics despite available synchronized lines; same-timing fallback also overwrites earlier provider priority.
- TestParseLRCRejectsReversedWordTimingWithoutReorderingText: parser retains reversed word timings instead of preserving text with line-only fallback.
- TestManualProviderDoesNotReplaceAutomaticCache: manually selected provider poisons subsequent automatic cache.
- TestReconfigurationCannotBeOverwrittenByOldLookup: an in-flight lookup can repopulate cache after Configure cleared it.

Additional static gap, not yet covered by a new test: backend New/configureLyrics applies LyricsOffsetSeconds to document timestamps, while LyricsPanel also adds the same preference for focus/seek/word timing. Imported raw lyrics take a different path. Plan one canonical offset application and prove it across API, seek, imported lyrics and romanization before claiming a fix.

Current primary documentation read: https://lrclib.net/docs.txt . It describes anonymous access, identified clients, Retry-After handling, hasWordSync and lyricsfile fields. Existing LRCLIB adapter has not yet been brought fully in line with those newer requirements. Do not invent an app homepage/contact, registration or verified provider support. No artwork probe was run in this increment.

Suggested resume: implement the demonstrated lyric fallback/parser/cache fixes, establish raw-vs-adjusted timestamp contract with regression coverage, rerun the opt-in live probe with a report path, then relevant UI/Go/build/native checks. Respect the pause until user explicitly resumes.
