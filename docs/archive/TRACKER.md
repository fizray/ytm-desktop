# Tracker implementasi

Legenda: TODO belum dikerjakan; DOING aktif; DONE implementasi dan cek tercatat; MANUAL membutuhkan interaksi akun/perangkat; BLOCKED ada kendala konkret. DONE komponen tidak berarti v1 diterima.

| ID | Pekerjaan | Status | Bukti / penerimaan |
|---|---|---|---|
| DOC-01 | Spec dan keputusan | DONE | SPEC.md, keputusan percakapan |
| UI-01 | Referensi non-container dan Mantine | DONE | UI-REFERENCES.md, DESIGN.md, screenshot desktop/sempit |
| APP-01 | Wails + Go + React scaffold | DONE | Binary Windows berjalan, tanpa iframe/container |
| DATA-01 | Katalog/search/browse Go | DONE | Search 20 item, Home 2 shelf/20 item, radio 50 lagu, parser tests |
| QUEUE-01 | Queue persisten, reorder, restore paused | DONE | 5 unit test queue dan Playwright persistence; sesi panjang belum diuji |
| PLAY-01 | Resolusi audio dan playback mandiri | DONE | HTTP 206, browser playback/seek dan native playback; bukan jaminan semua konten |
| AUTH-01 | Login Google di dalam aplikasi | DONE | Login dan lifecycle akun dikonfirmasi pengguna pada akun nyata, 2026-11-08 |
| ACCOUNT-01 | Feed/library/like/playlist akun | DONE | Like/hati aktif diterima sebelumnya; pengguna mengonfirmasi playlist dan library bekerja, 2026-11-08. Cover kartu Home diperbaiki terpisah pada BUG-06 |
| HISTORY-01 | Reporting playback Google | DONE | Pengguna mengonfirmasi history akun Google berjalan, 2026-11-08; recovery/deduplikasi layanan belum diklaim |
| LASTFM-01 | Auth, now playing, scrobble, retry | DONE | Pengguna mengonfirmasi now playing dan scrobble nyata, 2026-11-08. Artist bersih dan scrobble benar pada build metadata juga dikonfirmasi pengguna |
| WIN-01 | Tray, media key, kontrol Windows | MANUAL | Native SMTC termasuk Stop/resume lulus QA dan kontrol multimedia dikonfirmasi pengguna. Klik/menu tray fisik tetap belum tercatat teruji |
| GAPLESS-01 | Gapless stream kompatibel | DONE | MediaSource sequence WebM/Opus; tiga track native satu decoder, PCM max silent run 5 sampel/48kHz; dua stream YouTube nyata pindah tanpa waiting/ended/reload. Format lain/unbuffered seek/error fallback streaming. Bukan klaim sample-perfect seluruh konten |
| QA-01 | Build, test, visual QA | DONE | VALIDATION.md: 20 Go + 5 queue + 7 UI tests, native playback/tray dan login-dialog smoke, vet/build |
| RELEASE-01 | Installer pribadi | MANUAL | Install/update/shortcut/launch/uninstall/data-preservation lulus di QaRoot terisolasi; instalasi pengguna nyata belum diuji |
| DATA-02 | Continuation/pagination katalog | DONE | Search publik halaman 20 + 20 item terverifikasi; koleksi akun tetap menunggu AUTH/ACCOUNT |
| BUG-01 | False skip saat scrub/pembatalan play | DONE | Baseline: 16 seek per drag dan AbortError memindahkan A→B. Regresi: satu seek, AbortError tidak retry/skip, pending metadata seek pulih |
| PRELOAD-01 | Buffering dan satu lagu berikutnya | DONE | Status buffering, dua elemen audio, warm element dipakai ulang; kunci resolver tidak menahan relay; cache stream menyimpan tiket terbaru |
| BUG-02 | Playback berhenti setelah 2 detik | DONE | Client Android sdkless memberi prefix tetapi menolak tail. VISIONOS lolos first/middle/tail, relay memvalidasi chunk sebelum 206, audio lewat loopback progresif. Native dua lagu masing-masing 45 detik + seek ke 80% lalu lanjut >8 detik, tanpa MediaError. VALIDATION.md |
| BUG-03 | Artist Home tercampur Song · | DONE | Dua fixture gagal sebelum fix; artist/album terpisah, queue/pending lama dinormalisasi, request Last.fm diuji. Pengguna mengonfirmasi artist bersih dan scrobble benar, 2026-11-08 |
| BUG-04 | Deteksi status like | DONE | Parser menu dan pembacaan video aktif + baca ulang sebelum toggle; test backend/browser lulus. Pengguna mengonfirmasi lagu yang sudah dilike menampilkan hati aktif, 2026-11-08 |
| QA-02 | Lifecycle akun | DONE | Pengguna mengonfirmasi lifecycle berjalan, 2026-11-08. Fixture expiry/logout sebelumnya lulus; konfirmasi umum ini tidak merinci expiry alami atau setiap kombinasi pergantian akun |

| RECOVERY-01 | Recovery dan intent pause | DONE | Browser audio fixture: online resume dari posisi sebelumnya; pause mencegah resolve/resume. Label tombol saat offline diperbaiki; 8 UI tests lulus |
| SOAK-01 | Playback panjang | DONE | Pengguna mengonfirmasi playback panjang aman dan meminta tidak menguji ulang, 2026-11-08. Bukti otomatis sebelumnya tiga menit + seek; penerimaan panjang berdasarkan konfirmasi pengguna |

| BUG-05 | Multimedia next/paused controls stuck | DONE | Adaptasi native SMTC dari JAMC: real stream Next→Stop→Play→Pause→Play→Previous lulus tanpa mouse setelah initial Play; cold next/tray/browser regresi lulus. Pengguna mengonfirmasi kontrol multimedia bekerja dengan benar pada native-media EXE, 2026-11-08 |

| BUG-06 | Cover art kartu Home kosong | MANUAL | Fallback thumbnailRenderer; regresi gagal sebelum/lulus sesudah. Native Home anonim: 30/30 URL cover, gambar baris pertama decode, screenshot diperiksa. Home personal build home-art menunggu konfirmasi |

| UI-02 | Carousel Listen again dan rekomendasi Home | DONE | Semua item per shelf dalam satu baris; panah/keyboard/scroll bebas/menu/queue lulus di 1440 dan 900px. Native data nyata dan screenshot desktop/sempit diperiksa; 13 UI tests lulus |

| BUG-07 | Carousel terasa tertahan saat middle-click scroll | DONE | Animasi, snap dan overscroll containment dihapus. Offset137 bebas bertahan dan panah instant lulus browser/native QA; 3 tes carousel lulus |

| UI-03 | Clock sticky di header | DONE | Jam lokal HH:mm:ss, update tiap detik/focus; tetap ketika konten discroll. Screenshot native desktop/900px diperiksa |
| RECOVERY-02 | Deteksi koneksi layanan dan retry setelah lagu selesai | TODO | Permintaan pengguna: warning kehilangan koneksi dan retry/backoff lagu berikutnya, hormati Pause/Stop. Alert online/offline dan retry sebelumnya sudah ada; perlu deteksi akses layanan |
| FEATURES-01 | Pemetaan fitur BitChord lanjutan | DONE | BITCHORD-NEXT.md: shuffle/repeat, sleep timer, lirik sinkron, tema cover. Source lokal dipin; fitur-fitur tersebut belum diimplementasikan |

## Checkpoint saat ini

Batch fitur lanjutan telah dimulai. Acuan eksekusi terbaru: [FEATURE-TRACKER.md](FEATURE-TRACKER.md) dan [IMPLEMENTATION-BRIEF.md](IMPLEMENTATION-BRIEF.md); pilihan/deskripsi rinci di BITCHORD-NEXT.md. LIB-09 terakhir. Impeccable tidak dipakai lagi. Checkpoint gapless di bawah merupakan baseline sebelum batch ini.

Build terbaru: `build/bin/ytmusic-desktop-gapless.exe`. Gapless WebM/Opus kompatibel, buffer bertahap dengan eviksi, autoplay mengambil rekomendasi sebelum antrean habis, serta clock header. Carousel tetap bebas tanpa animasi/snap. Memuat perbaikan cover kartu dan native-media; lihat WINDOWS-MEDIA-REFERENCE.md. Penerimaan pengguna untuk playback/scrub/buffering, akun, like, history, Last.fm dan BUG-05 tetap berlaku. Uji tambahan build gapless: Next/Stop melalui key terverifikasi, lalu Windows memilih sesi lain; guard menolak key global berikutnya dan kontrol sesi QA langsung lulus. Ini bukan penerimaan ulang semua key global.

Playlist/library, lifecycle akun, kontrol multimedia dan playback panjang sudah diterima dari konfirmasi pengguna. Penggunaan harian diuji sambil jalan sesuai arahan terbaru. Cover Home personal, tray dan instalasi mengikuti bukti sebelumnya. Batch saat ini gapless/clock; berikutnya fitur BitChord menurut BITCHORD-NEXT.md. Recovery lanjutan terpisah pada RECOVERY-02. Bukti dan batas terbaru di VALIDATION.md; lanjut dari HANDOFF.md.

## Syarat selesai

Semua kebutuhan wajib SPEC.md dibuktikan. Jangan menandai AUTH/HISTORY/LASTFM selesai tanpa pengujian akun. Catat batas luar yang perlu kredensial/interaksi pengguna, lalu lanjutkan pekerjaan independen.












