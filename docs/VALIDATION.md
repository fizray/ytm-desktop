# Validasi implementasi awal

Validasi terbaru 2026-11-08: lihat [GAPLESS.md](GAPLESS.md) untuk build gapless/clock, 20 UI tests, kontinuitas output PCM native, sambungan dua stream YouTube, batas format/buffer dan kontrol Windows. Pengguna menerima playback panjang dan meminta tidak mengulang soak; penggunaan harian berjalan sambil jalan. Catatan di bawah dipertahankan sebagai bukti historis; penerimaan akun/perangkat terbaru ada di TRACKER.md.

Tanggal: 2026-11-07. Build 0.1.0, bukan pernyataan bahwa seluruh v1 selesai.

## Lingkungan

Windows 11 Enterprise, Go 1.27.0 windows/amd64, Node 26.13.0, Wails 3.1.0, WebView2 157.0.4341.42. React 19.3.1, Mantine 9.7.5, Vite 8.3.6. Versi dependency lengkap di go.mod/go.sum dan frontend/package-lock.json.

## Lulus

- Frontend TypeScript + Vite production build. Ada peringatan bundle JavaScript sekitar 560 kB sebelum gzip; bukan error, belum ada klaim anggaran performa.
- `go test ./...`: 20 test backend, meliputi pembatasan direktori dialog login, parser, identitas song/album, radio panel, continuation, HTTP Range, relay saat resolver sibuk, cache stream, persistence, DPAPI round-trip, batas origin, waktu dengar, seek/suspension, signature Last.fm, durable retry/backoff, deduplikasi pending, disconnect, pause, dan batas host pelaporan.
- `go vet ./...`.
- `npm test`: 5 test queue, termasuk duplicate song IDs, penghapusan sebelum/saat lagu aktif, penggantian konteks dan queue kosong.
- Playwright: 3 alur lulus menggunakan backend lokal nyata dan request layanan nyata. Pencarian, tambah queue dari menu, simpan/pulihkan tanpa autoplay, panel queue, layout 1440×940 dan 900×700, dialog Google/Last.fm, penolakan origin asing, audio berjalan, seek ke 30 detik lalu posisi melewati 31 detik, pause. Tidak ada error JavaScript pada alur yang diperiksa.
- Native Wails/WebView2: halaman `http://wails.localhost/`, 20 item queue dari pencarian nyata, audio berjalan melewati 2 detik, tanpa iframe, tidak ada error JavaScript. Pesan WM_CLOSE dikirim hanya ke HWND milik proses uji: jendela tersembunyi dan audio tetap maju. Setelah uji, proses milik uji dihentikan.
- Pemeriksaan mekanis UI Impeccable menghasilkan `[]`. Screenshot dilihat untuk desktop dan layout sempit. Tidak ada independent reviewer; per instruksi pengguna peran reviewer ditunda sampai konfirmasi eksplisit.

## Probe jaringan nyata

- Pencarian `Radiohead`, kategori lagu: 20 item. Artist/album/duration dipisahkan, bukan satu string subtitle untuk scrobble.
- Home anonim: 2 shelf, 20 item dalam observasi ini. Data tersebut berasal dari layanan, bukan rekomendasi personal akun.
- Radio layanan: 50 item lagu bertanda rekomendasi dalam observasi setelah menyertakan konteks radio. Belum menguji seluruh antrean tersebut sampai selesai.
- Continuation pencarian: halaman pertama 20 item, halaman berikutnya 20 item tambahan dan token lanjutan masih tersedia. Koleksi akun tetap belum diuji.
- Resolver lagu uji: `audio/webm; codecs="opus"`, 175065 bps, 48000 Hz, 2 channel, durasi stream 299 detik. Ini observasi satu lagu, bukan jaminan semua format/akun.
- Relay range `bytes=0-4095`: HTTP 206, 4096 byte, Content-Range `bytes 0-4095/5379183`.
- Halaman metadata player publik menyediakan script `/s/player/.../base.js` dan signature timestamp. Homepage tidak selalu memuat URL script; implementasi memiliki fallback metadata dan regression test. Ini belum membuktikan signed player/history akun.

## Bukti lokal

- `artifacts/native-wails.png`: capture WebView2 native sebelum jendela disembunyikan.
- `artifacts/native-smoke.json`: hasil native, termasuk closeHidesWindow dan audioContinuesWhileHidden.
- `artifacts/workspace-desktop.png`, `workspace-narrow.png`: workspace dengan data layanan.
- `artifacts/playback-live.png`, `settings-lastfm.png`: playback dan state provider belum terhubung.
- `frontend/e2e/`: skrip pengujian yang dapat diulang. Profil uji terisolasi; tidak membaca profil browser pribadi.

## Belum terbukti / pekerjaan tersisa

1. Login Google dengan akun pengguna, penerimaan Google atas WebView aplikasi, sesi persisten dan expiry. DPAPI dan penampilan halaman Google diuji terpisah, bukan bukti login akun.
2. Home personal, empat kategori library, like/unlike, penambahan/penghapusan item playlist, pergantian akun. Endpoint dan UI tersedia tetapi efek akun belum diuji. Continuation dan tombol Muat lebih banyak tersedia untuk search/collection/library; koleksi panjang akun tetap membutuhkan validasi.
3. Pelaporan Google: jalur pengambilan timestamp/signed player, start/ATR/watchtime dan interval dengar sudah ditulis. Belum ada akun untuk membuktikan signed tracking URL, pengiriman, atau aktivitas benar-benar terlihat di Google. HTTP 2xx tidak cukup sebagai penerimaan. Tidak ada jaminan replay setelah gagal atau exact-once di sisi layanan.
4. Last.fm: auth, now playing, threshold, pause, durable pending dan retry ditulis. Unit test memakai respons provider terkendali; belum login provider atau scrobble ke akun nyata. Pengguna perlu API key/shared secret aplikasi Last.fm sendiri.
5. Autoplay memakai radio dari layanan; kualitas dan kesesuaian rekomendasi, sesi panjang serta recovery jaringan perlu uji lebih lanjut. Preload satu lagu berikutnya tersedia dan diuji; gapless belum diukur atau dinyatakan berhasil.
6. Media Session API sudah dipasang. Tombol hardware, SMTC/flyout Windows dan perilaku bersama aplikasi musik lain belum diuji. Tray close-to-hide diuji; klik ikon/menu tray secara fisik belum diuji.
7. Script installer/uninstaller pribadi tersedia. Belum dijalankan terhadap instalasi pengguna; tidak ada MSI/NSIS, code signing atau auto-update.
8. Login sementara memakai profil acak milik aplikasi dan mencoba cleanup setelah import/keluar. Cleanup dan logout pada sesi Google nyata masih membutuhkan validasi. Identitas akun memakai email/channel handle jika tersedia, fallback nama belum dapat menjamin pembedaan dua akun dengan nama identik.

Tidak ada benchmark CPU/RAM, klaim gapless, atau klaim seluruh v1 selesai.

## Perubahan login in-app, 2026-11-07

Pengguna meminta login di dalam aplikasi. Implementasi Edge eksternal diganti dialog WebView2 yang dijalankan oleh EXE aplikasi yang sama dalam mode login-only. Tidak ada layanan backend/main-app assets pada helper. Browser utama tidak mendapat debug port produksi; endpoint loopback sementara hanya milik helper dan berakhir saat dialog ditutup.

Build: `build/bin/ytmusic-desktop-inapp.exe`. Build lama sedang dipakai oleh pengguna sehingga dipertahankan.

`frontend/e2e/login-native.mjs` lulus: helper adalah EXE aplikasi, halaman `https://accounts.google.com/v3/signin/identifier` tampil, tidak memasukkan kredensial, sesi tanpa akun ditolak, cancel menutup helper dan cleanup berhasil. Bukti: `artifacts/google-login-inapp.png` dan `artifacts/google-login-inapp.json`. Native playback/tray smoke juga lulus pada EXE baru. Ini belum membuktikan Google menerima login setelah kredensial dimasukkan.

## Konfirmasi pengguna dan perbaikan buffering

Pengguna kemudian mengonfirmasi login in-app berhasil. Screenshot percakapan menunjukkan akun terhubung, liked songs akun dimuat dan playback aktif. Ini bukti pengguna untuk alur tersebut, bukan validasi history Google atau Last.fm. Screenshot pribadi tidak disalin ke repo.

Baseline yang direproduksi sebelum perbaikan: satu drag slider menghasilkan 16 assignment currentTime; dua pembatalan play berupa DOMException AbortError menghabiskan retry lalu memindahkan pilihan dari lagu A ke B. Buffering normal sendiri tidak langsung memanggil skip; player tidak memiliki state/indikator buffering dan memakai preload=none.

Perbaikan: commit seek hanya pada akhir drag, simpan seek yang menunggu metadata, abaikan pembatalan normal, deduplikasi error per percobaan, batasi timer retry pada generasi/lagu yang sama, pertahankan lagu pada kegagalan jaringan setelah retry, dan tampilkan buffering. Elemen audio kedua menyiapkan satu lagu berikutnya dan dipakai ulang saat transisi, tanpa play/reporting sebelum dipilih. Kunci library resolver dipisahkan dari lookup relay; eviksi cache mengikuti stream terlama agar tiket baru tidak terhapus acak.

Empat regresi browser memakai audio fixture silence asli dan HTTP yang sengaja ditahan: drag satu seek, AbortError tanpa skip/re-resolve, buffering tanpa skip + unduh berikutnya + reuse elemen yang sama, dan seek saat metadata tertunda yang lanjut melewati posisi 36 detik setelah data dilepas. Ditambah tiga UI/live-service test sebelumnya, total tujuh alur. `artifacts/buffering-state.png` adalah capture kondisi jaringan ditahan dengan data fixture, bukan library pengguna. Native playback dan WM_CLOSE/audio lanjut diuji pada EXE buffered.

Build: `build/bin/ytmusic-desktop-buffered.exe`. Belum mengklaim bahwa semua toast pengguna memiliki akar penyebab yang sama; error stream upstream yang nyata tetap mungkin dan kini dibedakan dari buffering/pembatalan.

## Perbaikan stall 2 detik: hasil terbaru, 2026-11-07

Build yang direkomendasikan: `build/bin/ytmusic-desktop-playback.exe` (SHA256 `0AFEE5CB07F40D8926D43ADEBD393149D837FCCD76DEAE7F11F607E17C87776C`). Bagian native smoke beberapa detik di atas adalah bukti historis dan tidak dipakai sebagai bukti stabilitas.

Penyebab yang diamati: URL Android sdkless lolos pembacaan prefix tetapi menolak range lanjutan/tail dengan 403; relay sudah mengumumkan 206/panjang penuh, sehingga browser menerima body terpotong lalu retry. Mengubah query menjadi Range header saja tidak menyelesaikan kegagalan. SDK client VISIONOS memberi URL yang lolos pemeriksaan byte awal, tengah dan akhir. Perbandingan sementara memakai yt-dlp mengonfirmasi jalur client ini; yt-dlp/Python tidak ditambahkan ke aplikasi. Referensi perilaku upstream: [isu SDK-less 403](https://github.com/yt-dlp/yt-dlp/issues/15712) dan [definisi client extractor](https://github.com/yt-dlp/yt-dlp/blob/master/yt_dlp/extractor/youtube/_base.py).

Transport Windows Wails 3.1.0 mengumpulkan response asset sebelum Finish (source terpasang `internal/assetserver/webview/responsewriter_windows.go`). Media kini melalui server HTTP Go pada port loopback acak, terbatas pada tiket media, dengan validasi Host. Setiap chunk divalidasi sebelum ditulis dan di-flush. Kegagalan chunk pertama menghasilkan 502, bukan partial success palsu. Retry pembacaan dibatasi dua percobaan; kegagalan setelah response dimulai menutup response. Tidak ada file audio/offline download.

Pengujian terbaru:

- `go test ./...`: 24 top-level tests lulus; probe jaringan opt-in dilewati secara default. `go vet ./...` lulus.
- `YTM_LIVE_PROBE=1` pada test `TestLiveResolvedStreamIncludesMiddleAndTail`: first/middle/tail masing-masing 1024 byte valid; Opus 175065 bps, durasi 299 detik.
- Frontend production build dan 5 queue tests lulus. Peringatan bundle size masih ada.
- 5 tes UI buffering/retry lulus, termasuk penolakan resolver 502: tepat satu retry, lagu tidak berpindah. Tes lain: satu seek per drag, AbortError, buffering/preload/reuse, metadata seek tertunda.
- 3 tes UI/live-service lulus pada backend terisolasi: workspace, playback/seek lewat relay, state provider/origin.
- Native Let Down / Radiohead: 45.325787 detik terus maju; seek ke 239 detik, lanjut ke 247.015844; tidak ada MediaError. Bukti `artifacts/playback-soak-radiohead.json`.
- Native Get Lucky / Daft Punk: 45.310627 detik terus maju; seek ke 295 detik, lanjut ke 303.007607; tidak ada MediaError. Bukti `artifacts/playback-soak-daftpunk.json`; menggunakan binary final.
- `frontend/e2e/playback-soak.mjs` sekarang default ke binary playback, memeriksa kemajuan sepanjang soak, lalu seek ke 80% durasi dan menunggu >8 detik kemajuan pada lagu yang sama. Override pencarian melalui `YTM_SOAK_QUERY`.
- Temporary DEBUG-relay, Go probe eksperimental dan Python diagnostic telah dibersihkan. Profil pengujian terisolasi; profil/session pengguna tidak dibaca atau diubah.

Batas: dua lagu publik bukan jaminan semua konten/region atau sesi berjam-jam. Metadata media client ini anonim; Premium, private, age-restricted dan konten khusus akun belum dibuktikan. Login/library tetap memakai sesi Google aplikasi, sedangkan history Google dan scrobble Last.fm nyata tetap memerlukan validasi akun terpisah. Tidak mengklaim v1 selesai.
## Konfirmasi akun dan perbaikan metadata/like, 2026-11-08

Pengguna mengonfirmasi playback, scrub tanpa delay, buffering, login Google, perubahan like masuk ke akun, history Google, scrobble dan now playing Last.fm berjalan pada akun nyata. Screenshot menunjukkan now playing 5X memakai artist salah `Song · Don Toliver`. Konfirmasi ini melengkapi bukti alur tersebut; tidak mencakup expiry/ganti akun, semua library/playlist, sesi berjam-jam atau hardware Windows.

Build baru: `build/bin/ytmusic-desktop-metadata.exe`, SHA256 `552D76C0F7C7668F79F9B2E96AC46F91958F6DCFE42FB654EE3949009D5CE382`.

- Reproduksi sebelum fix: dua fixture parser gagal; kartu Home dua baris menyalin seluruh subtitle ke artist, sedangkan pemisahan artist/album hanya berlaku untuk responsive rows. Kini keduanya memakai artist/album navigation runs; fallback membuang label jenis dan durasi dengan separator bullet/middle dot. Metadata non-song tetap dipertahankan.
- Queue lama diperbaiki saat dibaca/disimpan dan di batas pengiriman Last.fm, termasuk pending lama. Profil pengguna tidak dibaca/diubah oleh pengujian. Scrobble yang sudah diterima Last.fm tidak diedit atau dihapus.
- Status like dibaca dari menu toggle (default action INDIFFERENT berarti sedang LIKE), termasuk radio, dan semua item/shelf liked songs. GET /api/like menggunakan next untuk video yang diminta saja; respons tanpa state dikenali sebagai unknown. Frontend memeriksa lagu aktif dan membaca ulang sebelum mengubah like, tidak mengirim perubahan jika state tidak diketahui. Respons pembacaan lama tidak menimpa hasil klik like yang lebih baru.
- Referensi bentuk menu: [parser watch ytmusicapi](https://github.com/sigma67/ytmusicapi/blob/main/ytmusicapi/parsers/watch.py) dan [parser status](https://github.com/sigma67/ytmusicapi/blob/main/ytmusicapi/parsers/songs.py). Tidak menambahkan dependency atau runtime provider lain.
- `go test ./...`: 33 tests lulus; `go vet ./...` lulus. Termasuk artist/album Home, kedua separator, inverse like, scope video, now playing dan pending scrobble lama, expiry dan logout pada profil terisolasi dengan transport fixture. Expiry/logout akun nyata tetap belum diuji.
- Frontend production build dan 5 queue tests lulus; bundle warning sekitar 565 kB tetap ada. Playwright: 5 regresi buffering/retry/seek dan 1 alur like existing → unlike → reload → like lulus. Like memakai respons fixture, bukan perubahan akun nyata.
- Native metadata EXE: playback singkat dan close-to-tray/audio lanjut lulus, tanpa page error. Bukti terbaru `artifacts/native-smoke.json`. Ini smoke, bukan soak panjang baru.
- `node frontend/e2e/native-transition.mjs` (jalankan dari frontend sebagai `node e2e/native-transition.mjs`): fixture MP3 silence lokal, muted, seek ke satu detik sebelum akhir; elemen preloaded digunakan ulang, terakhir 8.7 ms antara ended dan playing, tanpa media error. Bukti `artifacts/native-transition.json`. Skrip menunggu event handoff sebelum membaca hasil. Ini hanya event timing; belum pengukuran sample audio atau gapless stream YouTube.

Penerimaan yang masih perlu pada build baru: artist 5X tampil sebagai Don Toliver di aplikasi dan Last.fm; hati membaca lagu yang sudah dilike, unlike dan pembukaan ulang dari akun. Perbaikan telah diuji dengan fixture, penerimaan akun build baru belum dikonfirmasi.

## Penerimaan build metadata oleh pengguna, 2026-11-08

Pengguna mengonfirmasi seluruh perbaikan yang diminta pada build metadata bekerja: artist Last.fm sudah bersih, scrobble diterima dengan benar di Last.fm, dan lagu yang sebelumnya sudah dilike menampilkan hati aktif. BUG-03 dan BUG-04 diterima berdasarkan pengujian akun nyata oleh pengguna. Tidak menjalankan ulang tes atau mengubah source/binary pada pencatatan ini. Lifecycle akun, playlist lengkap, sesi panjang/network recovery, hardware Windows, installer dan gapless nyata tetap mengikuti batas bukti sebelumnya.

## Recovery, SMTC Windows dan installer terisolasi, 2026-11-08

Build: `build/bin/ytmusic-desktop-recovery.exe`, SHA256 `13C44DF6EF55A7756B05DCC152E87AD8138AD37C6EE518297766AB73D09E8F62`. Perubahan produk hanya menyelaraskan label/ikon tombol playback dengan intent yang menunggu jaringan: setelah error offline, Pause tetap berarti membatalkan resume. Intent kini memicu render sehingga klik Pause langsung menampilkan Putar walaupun elemen audio sudah paused akibat kegagalan. Metadata/like/akun yang telah diterima tetap menjadi baseline.

- Tes baru memakai HTTP audio fixture nyata dengan event offline/online dan media error terkontrol. Resume melanjutkan lagu A dari >20 detik; pause sebelum online tidak memanggil resolve baru dan tidak memutar ulang. Ini menguji state/recovery aplikasi, bukan pemutusan router atau semua kegagalan upstream. Reproduksi menemukan tombol kehilangan label Pause saat error walau intent masih play; perbaikan menyelaraskan state UI tersebut.
- Playwright 8 tests lulus: 7 buffering/seek/retry/recovery dan 1 like. Frontend build dan 5 queue tests lulus; 33 Go tests dan vet lulus. Warning bundle ~565 kB tetap ada.
- Native recovery EXE: playback singkat, WM_CLOSE hide dan audio terus maju lulus tanpa JavaScript error. Bukti `artifacts/native-smoke.json`.
- SMTC sistem Windows diuji melalui GlobalSystemMediaTransportControlsSessionManager. Empat aksi pause/play/next/previous diterima Windows dan efeknya diverifikasi di WebView instance QA. Hanya sesi dengan judul unik YTM QA dan artist Local silence fixture yang dikontrol; tidak menggunakan current/global session dan tidak mengirim tombol global. Fixture MP3 berisi silence, tidak dimute untuk tes SMTC. Percobaan muted sebelumnya tidak menampilkan sesi; sesudah unmute keempat aksi lulus. Bukti `artifacts/windows-media-smoke.json`. Skrip QA Python melalui uv saja, tidak menjadi dependency aplikasi. [Referensi API Microsoft](https://learn.microsoft.com/en-us/uwp/api/windows.media.control.globalsystemmediatransportcontrolssessionmanager).
- Native fixture terbaru: elemen preload digunakan ulang, handoff event ended→playing 6.4 ms tanpa error. Ini bukan ukuran audible gap/sample dan bukan transisi jaringan YouTube. Tombol fisik keyboard/headset serta klik tray fisik tetap belum diuji.
- Installer/uninstaller memiliki opsi `-QaRoot` terbatas pada subdirektori artifacts proyek. Tanpa opsi ini target pemasangan pengguna tetap berlaku. `scripts/test-install.ps1` lulus install, update, hash EXE, target shortcut, launch copy terpasang memakai profil QA, status akun kosong, uninstall dua kali, serta preservasi file data. Pengujian menolak port QA yang sedang dipakai, menghentikan hanya proses yang diluncurkannya, dan tidak memasang ke Start Menu/profil pengguna. Bukti `artifacts/install-smoke.json`. Jalur instalasi pengguna nyata belum dijalankan.
- Soak native build metadata pada Radiohead Let Down: 180.633796 detik maju terus, seek 239→247.012986, tanpa MediaError. Bukti `artifacts/playback-soak-180s-metadata.json`. Tiga menit tidak membuktikan sesi berjam-jam; hasil build recovery dicatat terpisah setelah selesai.

Pengujian recovery EXE pada Radiohead gagal sebelum audio mulai: dua response resolve 502, tidak ada media load/error event. Bukti `artifacts/playback-soak-recovery-provider-failure.json`. Satu pemeriksaan pembanding Get Lucky dijalankan; jangan menyimpulkan regresi atau sifat transient dari status 502 saja. Tidak mengubah resolver pada pekerjaan recovery ini.

Hasil pembanding final pada recovery EXE: Get Lucky berjalan 180.649767 detik terus maju, seek ke 295 lalu maju ke 303.010965 pada lagu yang sama, nol MediaError. Bukti `artifacts/playback-soak-180s-recovery.json`. Jadi soak tiga menit + seek build baru lulus pada lagu pembanding; kegagalan resolve Radiohead sebelumnya tetap tercatat dan penyebabnya belum ditentukan. Tidak mengklaim sesi berjam-jam atau semua konten stabil.

## Perbaikan kontrol multimedia parsial, 2026-11-08

Laporan pengguna: tombol multimedia Next menyebabkan stuck pause; play/stop/back tidak memulihkan sampai memakai mouse. Belum mereproduksi keseluruhan trigger Next saja pada QA, jadi jangan menutup laporan sebagai tuntas berdasarkan tes yang lebih sempit.

Candidate EXE: `build/bin/ytmusic-desktop-mediakeys.exe`, SHA256 `FFE2E112774CCD6491B3D97E2A9D280EE0C8513C598FE6D666448F0C26441286`. Build recovery sebelumnya dipertahankan.

Dua regresi terbukti pada kode lama: (1) setelah Next, jika elemen audio ter-pause dari luar toggle, perintah MediaSession Play tidak melakukan apa-apa karena intent masih true; posisi fixture tetap 0.304474 selama timeout; (2) handler stop tidak terpasang. Kini Play merupakan aksi eksplisit, mencoba memutar elemen aktif walaupun intent sudah true, dan resolve ulang bila sumber error. Pause dan Stop membatalkan intent/retry, menghentikan audio dan mempertahankan posisi. Handler MediaSession dipasang sekali sampai unmount, dispatch ke fungsi terbaru melalui ref; pembaruan metadata/playback state terpisah. Seek media memakai commitSeek yang sama dengan UI.

Hasil: dua tes gagal sebelum fix dan lulus sesudah fix. Sepuluh tes browser (9 player/recovery/media dan 1 like), frontend build, 5 queue tests, 33 Go tests dan vet lulus. Setelah perubahan Stop terakhir menjadi pause-preserve-position, dua regresi media dan build diulang dan lulus.

Native fixture: pause/play, synthesized Windows Next dan previous SMTC lulus, termasuk resolver berikutnya ditahan 5 detik, pemeriksaan audio benar-benar maju setelah Next, serta preload transition. QA helper mengecek current Windows media session mempunyai judul QA unik dan artist fixture sebelum mengirim multimedia key; bukan mengirim key tanpa pemeriksaan target. Bukti artifacts/native-transition.json. Tidak mengklaim keyboard fisik pengguna sudah diuji.

Batas penting: tes stream nyata dengan tombol Stop khusus masih gagal. Handler stop menerima perintah dan audio paused, tetapi session kemudian tidak ditemukan lagi oleh Windows SMTC; helper menolak mengirim Play ke sesi lain. Kandidat ini belum menyelesaikan resume native setelah Stop khusus. Bukti artifacts/media-live-stop-before.json dan media-live-stop-after.json. Cukup satu follow-up perubahan posisi stop, lalu kegagalan tetap ada; eskalasi berikutnya perlu menelusuri lifecycle sesi WebView2/Windows, bukan retry spekulatif. Percobaan hide-window tambahan dihentikan karena harness tidak menemukan visible HWND; opsi eksperimental itu sudah dibuang.

Skrip `frontend/e2e/media-live.mjs` menjalankan pencarian/stream nyata pada profil terisolasi dan menandai metadata OS saja dengan judul QA unik. Urutan Next → Play/Pause dua kali → Previous dijalankan tanpa klik mouse setelah initial play, memeriksa kemajuan waktu audio. `YTM_TEST_STOP=1` menambahkan jalur Stop khusus yang masih gagal. Volume QA stream sangat rendah, bukan muted karena muted dapat menghilangkan SMTC. Tidak membaca atau mengubah profil/session akun pengguna. Tidak ada instrumentation produk sementara yang ditinggalkan.

## Native media session adapted from an OSS client, 2026-11-08

Supersedes the partial-fix limitation above for the tested Windows key path. User requested using an OSS desktop YouTube Music client's implementation. Selected JustAnotherMusicClient, Apache-2.0, pinned `3a5c2ed3ab7e65a6eae38468055c8522c75d74a6`; adapted persistent MediaPlayer/SMTC ownership and handled command-manager forwarding to Go/Wails. Source/changes/license recorded in WINDOWS-MEDIA-REFERENCE.md and THIRD_PARTY_NOTICES.md. Moosync GPL source was inspected, not copied into product.

Build: `build/bin/ytmusic-desktop-native-media.exe`, SHA256 `B861B9D2F4F5305C9A8D258CE4CF004A85916AF52F88C694ADD918F8CB85B39E`.

Native owner keeps its Windows session independently of WebView2 audio/preload. WebView2 hardware key handling is disabled. The Wails bundled runtime now loads before native UI rendering; its runtime-ready handshake is necessary for ExecJS delivery. No Tauri, Rust, Node or Python runtime was added to the product. COM callbacks are serialized off the Windows callback thread, references/tokens cleaned up at shutdown, errors visible in Settings. Metadata snapshots contain no stream URLs or account data.

Final real-stream acceptance: `artifacts/media-live-native-final.json` passed 11 stages. Synthesized Windows keys produced exactly one native action each: Next → Stop → Play → Pause → Play → Previous. After Next the new track actually advances; Stop leaves the native session available; Play advances audio; Previous returns the initial track and advances. Current-session title/artist guard protects other players, and duplicate matching sessions are rejected by the helper. No mouse used after initial Play. Physical user keyboard/headset acceptance remains pending.

Final native fixture: 5-second cold next resolution, pause/play, Windows Next, Previous and preload reuse pass; event handoff 13.3 ms, not audible gapless evidence. Native playback/close-to-hide/audio-continues smoke passes without JS errors. Ten browser tests, 5 queue tests, 34 Go tests and vet pass. Bundle-size warning remains ~565 kB. Isolated install/update/launch/uninstall/data-preservation QA passes with notices/license included. Real account profile and user processes were not modified/stopped.

## Penerimaan kontrol multimedia oleh pengguna, 2026-11-08

Setelah menerima native-media EXE dan menguji tombol multimedia, pengguna mengonfirmasi "udah work properly". Ini menerima perbaikan laporan Next menyebabkan stuck pause dan kontrol Stop/Play-Pause/Previous yang sebelumnya perlu mouse. BUG-05 ditutup berdasarkan konfirmasi pengguna pada perangkatnya. Tidak memperluas bukti menjadi semua model keyboard/headset, klik/menu tray, lifecycle akun atau sesi berjam-jam. Pencatatan ini hanya mengubah dokumentasi; source dan binary tidak berubah dan tes tidak diulang.

## Penerimaan lifecycle akun oleh pengguna, 2026-11-08

Setelah checklist lifecycle disampaikan, pengguna mengonfirmasi "lifecycle bisa kok". AUTH-01 dan QA-02 diterima berdasarkan konfirmasi umum tersebut dan fixture expiry/logout yang sebelumnya lulus. Tidak mengklaim observasi terpisah atas expiry alami atau seluruh kombinasi akun. Tidak perlu mengulang checklist tanpa laporan baru. Source/binary tidak berubah, hanya dokumentasi; berikutnya operasi playlist/library.

## Playlist/library accepted; Home cover art fixed, 2026-11-08

Pengguna mengonfirmasi playlist dan library bekerja, lalu melaporkan semua kartu Home memakai placeholder sementara queue/player menampilkan cover. ACCOUNT-01 diterima berdasarkan konfirmasi tersebut.

Penyebab: parser item hanya membaca field `thumbnail`; renderer dua baris Home menggunakan `thumbnailRenderer.musicThumbnailRenderer.thumbnail.thumbnails`. Tambahkan fallback pada field gambar kartu tersebut saja; tidak menelusuri seluruh item/menu sehingga gambar menu yang tidak berkaitan tidak terambil. Jalur thumbnail lama tetap diprioritaskan.

Regresi `TestHomeTwoRowCoverUsesThumbnailRenderer` gagal sebelum fix (Thumbnail kosong), lalu lulus. Test memeriksa cover resolusi terbesar dan konsistensi items/shelves serta fixture gambar menu yang harus diabaikan. `go test ./...` (35 tests) dan `go vet ./...` lulus; Windows EXE dibuild. Tidak ada perubahan frontend atau jalur playback/native-media.

Build: `build/bin/ytmusic-desktop-home-art.exe`, SHA256 `93C48A615F2008909F2CECD0AC83BA557D8FD83B830BF72F1DD7A705479A25C4`.

`frontend/e2e/home-art-native.mjs` lulus pada profil QA anonim: 30 dari 30 item Home mempunyai URL cover, baris pertama gambar berhasil decode (naturalWidth > 0), 22 image sudah termuat saat snapshot terakhir, nol page error. Item di luar viewport tetap lazy-loaded. Screenshot native dilihat dan cover kartu tampil. Bukti `artifacts/home-art-native.json` dan `artifacts/home-art-native.png`. Tidak membaca sesi akun pengguna atau memakai fixture sebagai klaim konten personal. Konfirmasi Home personal pada build baru masih perlu.

## Home carousel layout, 2026-11-08

User requested horizontal carousel shelves for Listen again and Home recommendations, matching supplied reference. Added ShelfCarousel component; Home uses one row per shelf, all loaded items accessible, independent left/right page controls with disabled edge states, scroll snap and native horizontal scrolling. Keyboard on focused row supports arrows/Home/End, respects child control focus and reduced motion. ResizeObserver keeps edge states in sync after viewport/queue changes. Existing card/menu/playback behavior shared through renderCards; non-Home views retain their grids/rows.

Build: `build/bin/ytmusic-desktop-home-carousel.exe`, SHA256 `2DE8626367E7ACCF6997BBF21E4138EC61E8E426A48B95ABB99041A15E5823FD`.

- Three dedicated browser tests pass: 1440px and 900px single-row layout, full 20-item access, independent short shelf, left/right edge controls, keyboard navigation, menu add-to-queue, play last item with entire shelf queue, queue close/resize and no document overflow; reduced-motion navigation.
- All 13 browser tests and 5 queue tests pass. TypeScript/production frontend build passes; bundle warning remains ~567 kB. 35 Go tests and vet pass.
- Native anonymous live Home: two shelf rows with 20 and 15 cards respectively, each one row. Image URLs and visible image decode validated. Native arrow navigation succeeds. Desktop and 900px screenshots viewed: `artifacts/home-carousel-native.png`, `artifacts/home-carousel-narrow.png`. Data is public anonymous service content, not user's personal library. Separate probe response counts can differ as the live Home response changes.
- Native final build playback and close-to-hide/audio-continues smoke passes without JS errors. Evidence `artifacts/native-smoke.json`; this is not a new long soak or a repeat of physical media-key acceptance.
- Mechanical Impeccable detector on changed App.tsx, ShelfCarousel.tsx and style.css returned `[]`. No independent reviewer agent used. Context metadata drift reported by the skill is left outside this task.

Source/behavior changes are confined to frontend shelf layout; no provider/account/native playback logic changed. Existing user confirmations remain accepted. User profile/session not read or changed.

## Free carousel scrolling, 2026-11-08

User requested no carousel animation and reported middle-button scrolling feels constrained. Removed CSS scroll-snap-type, scroll-snap-align, scroll-padding and overscroll containment. Set scroll-behavior:auto; arrow paging always uses instant behavior. No custom pointer/middle-button handlers were added, leaving native autoscroll untouched.

Build: `build/bin/ytmusic-desktop-free-scroll.exe`, SHA256 `5115DC6A8371F4B2A4429E7F1FD9F45C8C2D9F4CDF11B0A665AD7E1EDA86864C`.

Three carousel browser tests pass, including 1440/900px navigation/playback/menu and an arbitrary offset137 that remains fixed, computed scroll-snap-type:none, immediate arrow movement without later animation drift. TypeScript/Vite production build passes. Native WebView2 anonymous Home check passes: position137 stays fixed after200ms, snap:none, behavior:auto; arrows and covers work, no page errors. Screenshot reviewed. Artifacts home-carousel-native.json/png. Impeccable detector []. Actual user's mouse hardware not separately exercised. Frontend-only narrow change; backend/native controls unchanged.
