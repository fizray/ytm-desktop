# Scout source BitChord

## Status dan batas bukti

Catatan ini merangkum peninjauan source secara statis. File dan baris di bawah adalah lead untuk penilaian reuse, bukan bukti runtime, kompatibilitas desktop, atau efek layanan yang sudah terverifikasi. Tes yang disebut hanya dibaca sebagai source; tidak dijalankan. Belum ada kode yang disalin.

Rekomendasi awal scout: **jadikan implementasi TypeScript di `web/app` kandidat dasar untuk pemetaan ekstraksi** karena sudah memiliki UI web dan alur playback TypeScript. Ini bukan pilihan stack atau keputusan implementasi. Dependensi extension, autentikasi, dan pelaporan history perlu diganti atau dikontrak ulang sebelum dianggap sebagai aplikasi desktop mandiri.

## Temuan per area

### 1. Jembatan autentikasi dan request akun

- `web/app/src/extension/useYtAuth.ts:13` dan `web/app/src/playback/youtube/innertube.ts:13,21` menunjukkan jalur signed/anonymous account bridge.
- Extension tampak memiliki tanggung jawab atas cookie/header dan identitas akun. Karena itu, ekstraksi UI atau player saja tidak membuktikan aplikasi desktop dapat melakukan request akun.
- **Belum diketahui:** mekanisme pengganti yang dapat diterima, ketahanan terhadap perubahan layanan, dan hasil login/feed dalam runtime.

### 2. Feed, library, dan perbedaan riwayat

- `web/app/src/pages/HomePage.tsx:27` merender feed remote, tetapi shelf “Recently Played” memakai riwayat lokal sebagai pengganti.
- `web/app/src/data/music/library.ts:1` dan `shared/src/jvmSharedMain/kotlin/com/music/bitchord/data/YtMusicRepository.kt:208` menjadi lead untuk library/Quick Picks dan ID library.
- Rancangan desktop perlu mempertahankan perbedaan antara shelf remote “Listen again” dan riwayat terbaru lokal; jangan menyajikan keduanya sebagai data yang sama atau menyiratkan riwayat lokal tersinkron ke akun.
- **Belum diketahui:** cakupan endpoint akun, perilaku feed untuk akun berbeda, serta persistensi dan reset history lokal.

### 3. Queue dan timeline

- `web/app/src/playback/queue/timeline.ts:19` dan `web/app/src/playback/queue/builder.ts:1` tampak mencakup konteks queue, item manual, dan autoplay.
- Scout menilai implementasi TypeScript sebagai port dari logika Kotlin. Perlu menelusuri tipe, state, dan dependensi sebelum mengambil keputusan reuse.
- **Belum diverifikasi:** perilaku queue pada sesi panjang, perubahan konteks, item yang gagal, atau perpindahan ke lagu berikutnya di runtime.

### 4. Pelaporan playback/history akun

- `web/app/src/playback/historyReporting.ts:17,63,72,128,198` mencatat lead untuk play start, ATR, serta watchtime periodik/akhir.
- Pelaporan tampak memerlukan signed `/player` tracking URL, signature timestamp, dan extension `yt.stats`.
- Alur reporting tampak best effort dan terpisah dari pemutaran. Source mengindikasikan intent untuk memengaruhi rekomendasi, tetapi efek nyata pada akun belum diverifikasi.
- **Kontrak pengganti extension yang harus dibuktikan end-to-end:** identitas/sesi dan transport request yang diperlukan, akses ke signed player tracking data, play-start/ATR/watchtime reporting, retry/failure handling, serta hasil aktual bahwa sesi mendengarkan tercermin pada akun. Login dan personal feed saja tidak memenuhi kriteria ini.

### 5. Scrobbling

- `app/src/main/java/com/music/bitchord/data/scrobbling/LastFM.kt:111` menjadi lead untuk autentikasi dan now-playing Last.fm.
- `app/src/main/java/com/music/bitchord/data/scrobbling/ScrobbleManager.kt:13` menjadi lead untuk timing scrobble.
- `app/src/main/java/com/music/bitchord/data/scrobbling/ListenBrainzManager.kt:16` menjadi lead untuk playing-now dan finished ListenBrainz.
- Ini adalah implementasi Kotlin dengan dependensi platform/config/model. Semantiknya bisa dipelajari, tetapi bukan drop-in untuk TypeScript.
- Provider yang dipilih tetap terbuka: Last.fm, ListenBrainz, keduanya, atau tidak ada.

### 6. Engine dan format pemutaran

- `web/app/src/playback/youtube/engine.ts:394` menunjukkan lead untuk pemilihan audio variant menurut codec, bitrate, sample rate, dan channel.
- Source memiliki kode yang mampu menangani video, tetapi kemampuan dan perilakunya belum diuji runtime.
- **Belum ditelusuri cukup:** crossfade, visualizer, dan automix; tetap pertanyaan terbuka, bukan fitur yang diasumsikan ada.

### 7. Izin extension dan dependensi web

- `web/extension/wxt.config.ts:18` menjadi lead untuk cookie/host permissions. Alur Spotify/Discord perlu dikeluarkan dari lingkup aplikasi ini.
- `web/app/package.json` memiliki dependensi Shaka, HLS, Essentia, ONNX, dan time-stretching yang perlu diaudit satu per satu sebelum reuse atau pengemasan desktop.
- Keberadaan dependency di manifest tidak membuktikan dependency tersebut dipakai oleh alur inti atau bisa dikemas aman.

## Kandidat acceptance untuk evaluasi reuse

Sebelum menyebut ekstraksi berhasil, rancangan/prototipe yang kelak diotorisasi perlu membuktikan sekurangnya:

1. Login dan request akun bekerja pada mekanisme integrasi yang dipilih.
2. Feed/library remote dapat dibedakan dengan tegas dari riwayat lokal.
3. Queue mempertahankan konteks item manual dan autoplay sesuai rancangan.
4. Pemutaran yang berhasil dapat mengirim pelaporan akun melalui kontrak pengganti extension yang telah ditetapkan; verifikasi end-to-end memastikan aktivitas mendengarkan sungguh tercermin pada akun.
5. Provider scrobbling, bila dipilih, mengikuti timing dan state yang sudah disetujui.

Ini adalah usulan kriteria evaluasi, bukan hasil pengujian.

## Tes yang terlihat dalam source

- `web/app/src/playback/queue/queue.test.ts:36`
- `web/app/src/playback/historyReporting.test.ts:53`

Kedua file tes tersebut hanya diperiksa sebagai source dan **tidak dijalankan**. Tidak ada klaim lulus tes.

## Kesimpulan terbatas

TypeScript web tampak sebagai kandidat pemetaan ekstraksi paling langsung. Ketergantungan pada extension mencakup bagian penting dari request akun dan history reporting, sehingga kontrak penggantinya merupakan risiko utama. Keputusan stack, reuse, runtime, kompatibilitas, dan efektivitas pelaporan tetap terbuka sampai ada validasi yang sesuai.
