# Kandidat fitur BitChord yang relevan untuk desktop

2026-11-08. Hasil kurasi inventaris BitChord untuk aplikasi Windows pribadi ini. Referensi tetap checkout lokal `../BitChord`, commit `acf219a7e4a7f52f026d4336d5c7ac5cf7bfafcc`. Daftar awal 146 item dipangkas menjadi **81 pilihan desktop**: fitur khusus perangkat lain dibuang, fitur dasar yang sudah ada dipindahkan ke baseline, dan opsi kecil digabung ke fitur induknya. Setelah pilihan dan briefing pengguna: **46 dipilih**, **8 audio dilewati**, dan **27 belum diputuskan**. Briefing di bawah mengatur detail scope; centang bukan status sudah diimplementasikan.

Penilaian relevansi desktop adalah hasil kurasi, bukan bukti fitur tersebut sudah di-port atau berjalan di Windows. Bukti referensi tetap pemeriksaan statis snapshot lokal, bukan pengujian runtime BitChord atau rilis upstream terbaru. Tidak ada source BitChord yang disalin. Implementasi Wails/Go/custom React tetap dipakai.

## Cara membaca dan memilih

- Kolom **Pilih** boleh diubah menjadi `ambil`, `nanti`, atau `lewati`; `[ ]` berarti belum diputuskan. Bisa juga cukup menyebut ID, misalnya `PLY-03, PLY-12, LYR-01`.
- ID lama dipertahankan supaya rujukan sebelumnya tetap jelas; nomor yang loncat memang sudah dibuang atau digabung. Nama/perilaku pada tabel disesuaikan untuk desktop; sumber aslinya bisa berupa Android atau web.
- **Kode Sxx** merujuk ke sumber yang bisa diklik pada bagian Bukti source di bawah. Adanya pengaturan/source membuktikan implementasi atau permukaan fitur tertulis, belum membuktikan berfungsi di perangkat atau layanan saat ini.
- Baseline yang sudah ada dicatat terpisah dan tidak ditawarkan lagi sebagai fitur baru. Opsi besar seperti offline, DSP atau source tambahan tetap tersedia untuk dipilih karena punya kegunaan nyata di desktop, meskipun sebelumnya di luar v1.

Total **81 pilihan dalam 13 kategori**. Pengaturan pendukung mengikuti fitur induknya; memilih fitur tidak otomatis menyetujui seluruh detail desain atau layanan pendukung.

| Kelompok ID | Kategori | Item |
|---|---|---|
| CAT | Katalog, pencarian, discovery | 7 |
| LIB | Library dan playlist | 7 |
| PLY | Playback, queue, transisi | 10 |
| AUD | Kualitas audio, DSP, output | 10 |
| LYR | Lirik | 9 |
| ART | Tampilan dan personalisasi | 10 |
| SRC | Source tambahan dan file | 7 |
| DWN | Download dan cache | 6 |
| INT | Integrasi layanan | 5 |
| JAM | Listen Together | 2 |
| STA | Statistik, Replay, backup | 5 |
| SYS | Sistem dan pemeliharaan | 2 |
| DEV | Cast ke perangkat lain | 1 |

## Briefing pengguna — 2026-11-08

Bagian ini merekam keputusan pengguna setelah memilih fitur dan menjadi acuan ketika deskripsi inventaris lama berbeda. Ini brief implementasi lanjutan; belum menandai perubahan produk sebagai selesai. CAT, PLY dan INT mengikuti pilihan yang dicentang tanpa tambahan; seluruh pilihan STA tetap dipertahankan.

Instruksi eksekusi terbaru: langsung implementasi/integrasi; **LIB-09 pin Listen again paling akhir**. Impeccable dihapus dari workflow proyek. Resume melalui [IMPLEMENTATION-BRIEF.md](IMPLEMENTATION-BRIEF.md) dan [FEATURE-TRACKER.md](FEATURE-TRACKER.md), tanpa mengulang inventaris/interview. Deskripsi seluruh fitur tetap pada tabel di dokumen ini.

### Library dan pin akun — LIB-09

- Ambil pin yang sudah dibuat pengguna pada **Listen again YouTube Music** sebagai sumber utama untuk akses cepat di aplikasi. Pertahankan identitas item dan urutan yang diberikan layanan; jangan menganggap semua item pada shelf sebagai pinned.
- Periksa respons Home akun dan metadata/menu/badge pin yang benar-benar tersedia. Hubungkan hasilnya ke sidebar/library. Data harus mengikuti akun aktif dan disegarkan ketika Home diperbarui.
- Ini mengganti rencana awal pin playlist lokal ala BitChord. Tidak membuat daftar pin lokal tandingan atau menyamakan keduanya tanpa keputusan baru. Read pin akun adalah sasaran awal; dukungan write pin/unpin ke layanan perlu endpoint yang terverifikasi sebelum dijanjikan.
- Bukti saat briefing: `AppSettings.togglePinnedPlaylist` BitChord menyimpan `pinned_playlists` di preferences lokal, sehingga bukan bukti API pin akun. Parser aplikasi kita `internal/music/parser.go:parseItem` saat ini belum mengekstrak status pin. Pembacaan pin Listen again akun **belum tervalidasi runtime**; tindak lanjut LIB-09 membutuhkan respons akun yang relevan, bukan tebakan nama field.
- Sorting, CRUD playlist/lagu dan simpan/hapus album mengikuti pilihan LIB yang dicentang. Pemilihan sorting tidak otomatis menambahkan library file lokal atau downloads.

### Audio — hanya AUD-11 dan AUD-12

- **AUD-11:** mode output exclusive Windows. Fokusnya mengambil jalur output exclusive; tidak menambahkan lossless source, direct-source stream atau source alignment. Gunakan default output Windows sebagai dasar; pemilihan perangkat terpisah belum diminta.
- Exclusive dan bit-perfect harus dibedakan. Jangan menampilkan label bit-perfect hanya karena exclusive aktif, atau menganggap stream lossy menjadi lossless. Status bergantung format decoded audio, format output, volume dan pemrosesan yang benar-benar dipakai.
- Exclusive opt-in dengan status aktif/gagal yang jelas dan jalan kembali ke output biasa jika perangkat tidak tersedia. Hubungan exclusive dengan crossfade/gapless harus dinyatakan dan diuji pada implementasi; jangan menjanjikan kombinasi yang belum didukung.
- **AUD-12:** panel nerd/stats menampilkan informasi nyata yang tersedia: source, codec, bitrate, sample rate, channel/bit depth, jalur output, status exclusive dan pemrosesan yang aktif. Bedakan format sumber dan format output; nilai yang tidak diketahui ditampilkan sebagai tidak tersedia.
- Seluruh AUD lain dilewati untuk scope ini, termasuk AUD-02/03/04 yang sebelumnya dicentang. Lossless/source tambahan tidak menjadi dependency tersembunyi.

### Lirik — seluruh LYR

Implementasikan semua sembilan pilihan LYR: line-synced/plain fallback, word/syllable highlight, multi-provider, seek/offset, terjemahan, romanization, animasi/fokus/blur, kartu kutipan dan embedded lyrics. UI lirik lengkap digunakan bersama oleh dua mode player. Timing mengikuti data provider; loading, tidak tersedia dan gagal harus jelas, serta pergantian lagu membatalkan hasil/request lama. Embedded lyrics tidak otomatis menambah scanner library lokal atau download manager.

### Dua mode player — ART-04, ART-10 dan ART-15

Referensi dari pengguna disimpan di [player ringkas Spotify](references/player-minimized-spotify.png) dan [player penuh YouTube Music](references/player-full-youtube-music.png). Gambar menjadi referensi komposisi dan perilaku, bukan aset UI yang disalin ke produk.

| Bagian | Player penuh / expanded | Player ringkas / minimized |
|---|---|---|
| Permukaan utama | Now Playing besar seperti referensi YouTube Music; artwork atau Canvas menjadi fokus. | Home/library/browsing tetap terlihat seperti referensi Spotify. |
| Queue dan lirik | Area/tab **Up next** dan **Lyrics**, dengan tampilan lirik lengkap. | Panel Now Playing di kanan untuk Canvas/artwork, metadata dan akses queue/lirik. |
| Panel kanan khusus mode ringkas | Tidak menumpuk sidebar Now Playing kedua; area queue/lirik merupakan bagian layout penuh. | Sidebar player khusus mode ini, mengikuti pola Spotify. Sidebar navigasi aplikasi merupakan hal terpisah. |
| Bar kontrol bawah | Bar playback bersama tetap tersedia. | Bar playback yang sama tetap tersedia. |

- **Comments dan Related dilewati**, mengikuti kalimat pengguna “comments dan related skip”. Tidak menampilkan tab kosong untuk keduanya.
- Berpindah mode mempertahankan lagu, posisi, play/pause, queue dan sesi pelaporan; tidak memulai ulang audio atau memasang player audio kedua hanya untuk layout.
- Canvas adalah visual bergerak yang mengikuti lagu, terpisah dari mode layout dan sumber audio. Pakai cover statis ketika Canvas tidak tersedia; kegagalan visual tidak menahan playback. Render/pause visual sesuai visibilitas dan opsi reduce motion.
- Minimized berarti tampilan player ringkas di dalam aplikasi, bukan minimize jendela Windows atau mini-player mengambang baru.
- Player penuh dan fullscreen dicakup kategori ART. Keduanya memakai komposisi yang sama; fullscreen jendela adalah keadaan tampilan, bukan engine playback lain. Pertahankan cara keluar yang jelas dan bar kontrol bawah.

### Bahasa visual dan cover kualitas tinggi — ART

- Arah visual: **Apple Music / liquid glass**, dengan kecepatan interaksi Spotify dan YouTube Music. Material transparan/blur digunakan untuk memperjelas lapisan dan kontrol; kontras teks, fokus keyboard, kepadatan informasi dan respons kontrol tetap utama.
- Warna **seluruh aplikasi** mengikuti artwork: latar, panel, header, navigasi dan bar playback memakai palet turunan yang tetap terbaca. Artwork berubah/gagal tidak membuat teks atau kontrol hilang; palet dasar menjadi fallback.
- Seluruh pilihan ART lain tetap dipertahankan. Batasi area blur dan pekerjaan visual berulang; Canvas, artwork HQ, lookup warna dan lirik tidak boleh menghalangi play/pause/seek, navigasi atau scrolling. Clock sticky tetap terlihat. Carousel tetap bebas tanpa animasi/snap.
- Untuk player besar/fullscreen, cari **cover asli dengan kualitas tertinggi yang tersedia**. Pilih resolusi terbaik dari sumber yang ada; bila hasil YouTube Music kurang, resolusi artwork tambahan boleh dicari dengan pencocokan artis, album dan versi rilis. Jangan mengganti dengan cover edisi lain hanya karena lebih besar atau menganggap URL yang diperbesar berarti detail asli bertambah.
- Tampilkan cover yang sudah tersedia lebih dahulu, lalu tingkatkan kualitas secara asinkron. Simpan hasil/cocokannya di cache dan batalkan penerapan hasil jika lagu sudah berganti. Artwork HQ merupakan kebutuhan visual, tidak menambahkan layanan playback/lossless baru.
- Pernyataan bahwa cover YouTube Music kurang HQ diperlakukan sebagai masalah kualitas yang ingin diselesaikan pengguna; ketersediaan resolusi harus diverifikasi per sumber, bukan dianggap batas universal layanan.

### Cache streaming dan gambar — DWN-09

- Tujuan utama: lagu yang sering diputar serta artwork dapat dipakai ulang dari disk untuk mengurangi streaming dan waktu load. Ini cache baca ulang otomatis, bukan sekadar halaman pemakaian disk.
- Sediakan **max cache size** yang dapat diatur, pemakaian saat ini dan clear audio/gambar terpisah. Pengguna menyerahkan kebijakan eviction; keputusan teknis awal **LRU**, membuang yang paling lama tidak diakses agar item yang sering dipakai lebih mungkin bertahan. Angka default limit belum ditentukan pengguna.
- Cache audio harus dapat melayani seek/range secara benar. Simpan berdasarkan identitas lagu, format/kualitas dan cakupan byte yang sudah benar-benar diterima; URL stream bertanda tangan yang berubah bukan identitas cache. Data parsial tidak boleh dianggap file lengkap.
- Lindungi data yang sedang dimainkan dari eviction. Cache miss/rusak kembali ke stream normal; pembersihan dan limit tidak menghapus data akun, pengaturan atau history. Pisahkan media cache dari respons akun dan rahasia autentikasi.
- Cache bukan jaminan semua lagu tersedia offline dan tidak otomatis menambahkan download manager, ekspor file, playlist offline sync atau library file lokal.

### Batas penerimaan batch lanjutan

Pin akun dinilai dengan respons akun yang benar-benar memuat pin. Dua mode player dinilai dari komposisi referensi, queue/lirik dan kontrol bersama tanpa restart playback. Cache dinilai dari pemakaian ulang byte, seek dan batas disk; artwork HQ dari resolusi dan kecocokan rilis; exclusive dari jalur output native yang benar-benar aktif. Pengujian terarah ini tidak membuka ulang soak playback panjang yang sudah diterima pengguna.

## Baseline desktop yang sudah ada

Login dan lifecycle Google, Home/rekomendasi, Explore, pencarian dasar, browse koleksi, playback/seek/volume, like/unlike, operasi lagu dalam playlist, Play Next/Add to Queue/reorder, autoplay, history reporting Google, Last.fm, kontrol multimedia dan tray sudah termasuk implementasi aplikasi. Status penerimaan masing-masing tetap mengikuti TRACKER.md; terutama klik tray fisik tidak dipromosikan menjadi teruji oleh kurasi ini.

Build terakhir menambahkan gapless WebM/Opus kompatibel, rekomendasi autoplay lebih awal dan clock header. Carousel tetap bebas tanpa animasi/snap. Item dasar ini dikeluarkan dari daftar pilihan fitur baru. Jika tabel mempertahankan opsi terkait, yang dipilih adalah perluasannya, misalnya queue history atau stats pipeline lengkap.

## 1. Katalog, pencarian dan discovery

| ID | Pilih | Fitur dan perilaku | Catatan desktop / bukti |
|---|---|---|---|
| CAT-04 | [x] | Saran pencarian/typeahead sebelum query selesai diketik. | S02 |
| CAT-05 | [x] | Riwayat kata pencarian lokal. | S03 |
| CAT-06 | [x] | Halaman artis: top songs, album, single/EP dan discography. | S02 |
| CAT-09 | [ ] | Shelf Top Picks dan recents pada Home. Tentukan apakah recents berasal dari akun atau history lokal. | Perluasan feed; history lokal terkait STA-01. · S02, S03 |
| CAT-11 | [x] | Personalisasi Home: pilih shelf yang ditampilkan dan sembunyikan video atau kategori tertentu. | Pengaturan feed desktop, digabung dari toggle Home phone. · S03 |
| CAT-12 | [x] | Prefer music-only: cari/pakai versi audio dari item music video. | S03 |
| CAT-13 | [x] | Info lagu tambahan: album, tahun/tanggal rilis serta jumlah views/likes/comments jika tersedia. | S16 |

## 2. Library dan playlist

| ID | Pilih | Fitur dan perilaku | Catatan desktop / bukti |
|---|---|---|---|
| LIB-04 | [x] | Tambah/hapus album atau release dari library. | S02 |
| LIB-05 | [x] | Pengelolaan playlist lengkap: buat, atur privacy, ganti nama dan hapus playlist milik sendiri. | Pelengkap operasi lagu dalam playlist yang sudah ada. · S02 |
| LIB-08 | [x] | Mengubah urutan lagu dalam playlist akun; berbeda dari reorder antrean sementara. | S02 |
| LIB-09 | [x] | Baca pin Listen again dari akun YouTube Music untuk akses cepat di sidebar/library, mengikuti identitas/urutan dari layanan. | Menggantikan pin playlist lokal referensi; validasi metadata pin akun masih diperlukan. Lihat briefing. · S02, S03 |
| LIB-10 | [x] | Sorting library dan daftar lagu; pilihan list/grid untuk local music dan downloads. | S03 |
| LIB-11 | [ ] | Membaca history YouTube Music dan menghapus item history. | S02 |
| LIB-12 | [ ] | Share Listening Activity: toggle pelaporan playback ke history akun Google. | S11 |

## 3. Playback, queue dan transisi

| ID | Pilih | Fitur dan perilaku | Catatan desktop / bukti |
|---|---|---|---|
| PLY-03 | [x] | Shuffle/Mix untuk mengacak urutan, termasuk mulai collection dalam mode shuffle. | S03, S04 |
| PLY-04 | [x] | Repeat off/all/one. | S03, S04 |
| PLY-06 | [x] | Antrean bertingkat: konteks album/playlist, tambahan manual, kemudian autoplay; tambahan manual bertahan saat konteks berganti. | Mengubah keputusan saat ini yang mengganti queue ketika memulai konteks baru; pilih semantiknya dahulu. · S04 |
| PLY-08 | [ ] | Menampilkan bagian queue history serta asal lagu/Playing from. | S03, S04 |
| PLY-10 | [x] | Hindari rekomendasi lagu yang sudah disarankan/diputar pada sesi ini. | S03 |
| PLY-12 | [x] | Crossfade dengan durasi yang dapat diatur, sampai 12 detik pada referensi. | S01, S03, S04 |
| PLY-13 | [ ] | AutoMix beta: beat matching, tempo/key/phrase analysis, time-stretching, instrumental loops dan fallback crossfade; termasuk blend length/anggaran CPU. | Fitur besar; memerlukan engine analisis dan penjadwalan sendiri. · S03, S04 |
| PLY-15 | [ ] | Playback speed, 0.5×–2× menurut README. | S01, S03 |
| PLY-16 | [ ] | Skip silence; perlu membedakan silence rekaman dari kegagalan/buffering jaringan. | S03 |
| PLY-17 | [ ] | Sleep timer: preset 15/30/45/60 menit, durasi custom, atau berhenti setelah lagu ini. | S03, S07 |

## 4. Kualitas audio, DSP dan output

| ID | Pilih | Fitur dan perilaku | Catatan desktop / bukti |
|---|---|---|---|
| AUD-01 | lewati | Batas kualitas berbeda untuk koneksi metered dan unmetered. | Dipangkas pada briefing audio. · S03 |
| AUD-02 | lewati | Lossless/hi-res FLAC/ALAC dari source tambahan; bukan klaim bahwa stream YouTube menjadi lossless. | Pilihan lama dibatalkan pada briefing. · S01, S08 |
| AUD-03 | lewati | Direct Source Stream: mulai langsung dari source yang diprioritaskan, bukan selalu upgrade setelah YouTube mulai. | Pilihan lama dibatalkan pada briefing. · S03, S08 |
| AUD-04 | lewati | Smart audio/version alignment ketika mengganti recording/source agar posisi lebih cocok. | Pilihan lama dibatalkan pada briefing. · S03 |
| AUD-05 | lewati | Loudness normalization agar volume antarlagu lebih konsisten. | Dipangkas pada briefing audio. · S03 |
| AUD-06 | lewati | EQ internal: tone pad Broad/Focused, tujuh band manual, preset/custom dan balance kiri/kanan. | Dipangkas pada briefing audio. · S03 |
| AUD-08 | lewati | Spatial stereo widening/cross-feed. Ini bukan object-based Atmos dari stream stereo YouTube. | Dipangkas pada briefing audio. · S03, S15 |
| AUD-09 | lewati | Playback rendition Dolby Atmos dari source yang memang menyediakannya. | Dipangkas pada briefing audio. · S03 |
| AUD-11 | [x] | Output exclusive Windows dengan status jalur output, format dan volume yang jelas; bit-perfect hanya jika kondisi nyata mendukung. | Fokus exclusive, tanpa source lossless baru. Default output sebagai dasar; selector terpisah belum diminta. · S03 |
| AUD-12 | [x] | Panel nerd/stats: source, codec, bitrate, sample rate, channel/bit depth, format output, exclusive dan pemrosesan aktif. | Bedakan informasi sumber dan output; tampilkan nilai yang benar-benar diketahui. · S01, S03, S04 |

## 5. Lirik

| ID | Pilih | Fitur dan perilaku | Catatan desktop / bukti |
|---|---|---|---|
| LYR-01 | [x] | Panel lirik line-synced dan current-line strip, dengan plain lyrics sebagai fallback. | Lirik dasar, panel dan fallback dijadikan satu paket. · S05, S06 |
| LYR-02 | [x] | Word/syllable highlighting, dengan opsi memprioritaskan provider yang memiliki timing tersebut. | Bergantung kualitas timing provider. · S03, S05 |
| LYR-04 | [x] | Multi-provider lirik: urutan prioritas, enable/disable, pilihan manual dan status sumber gagal. | Debug queries merupakan alat bantu di fitur ini, bukan fitur terpisah. · S03, S05 |
| LYR-06 | [x] | Klik baris lirik untuk seek dan atur offset lirik maju/mundur. | Kontrol mouse/keyboard untuk panel desktop. · S03, S05 |
| LYR-08 | [x] | Terjemahan lirik on demand dengan toggle original/terjemahan dan bahasa tujuan. | Cache dan pembatalan request termasuk perilaku dasar implementasinya. · S06 |
| LYR-09 | [x] | Romanization/transliterasi lirik ke aksara Latin dengan toggle terpisah. | Dapat memakai cache yang sama dengan terjemahan. · S06 |
| LYR-12 | [x] | Animasi ala Apple Music, fokus baris aktif, opsi blur baris tidak aktif dan reduce animation. | S01, S03 |
| LYR-13 | [x] | Pilih kutipan lirik lalu ekspor/salin kartu gambar bersama cover art. | Padanan desktop berupa simpan PNG/copy image; tidak bergantung Android share sheet atau format story. · S16 |
| LYR-14 | [x] | Membaca embedded lyrics pada file lokal/download yang memiliki metadata lirik. | S10 |

Provider yang tercantum pada snapshot: lrc.red, BiniLyrics, BetterLyrics, BetterLyrics Portato/QQ, PaxSenix, varian PaxSenix Spotify/Musixmatch yang membutuhkan API key, LyricsPlus, Unison, YouTube captions, YouTube Music plain lyrics, KuGou, LRCLIB, Musixmatch dan Genius. README juga menyebut SimpMusic dan Megalobiz; source web menandainya sebagai entry tersembunyi, sehingga jangan menganggap semuanya merupakan opsi yang ditawarkan pada setiap platform. Daftar provider bukan jaminan layanan sedang online. Terjemahan mempertahankan timing baris; timing kata terjemahan adalah proyeksi, bukan alignment semantik yang presisi.

## 6. Tampilan dan personalisasi

| ID | Pilih | Fitur dan perilaku | Catatan desktop / bukti |
|---|---|---|---|
| ART-01 | [x] | Palet seluruh aplikasi mengikuti artwork, termasuk halaman, header, navigasi, panel dan bar playback; pertahankan kontras. | Arah Apple Music/liquid glass, interaksi cepat. Lihat briefing. · S01, S02 |
| ART-02 | [x] | Theme mode dan pilihan font. | S03 |
| ART-03 | [x] | Backdrop dari cover dan material liquid glass/blur yang fungsional, ringan dan tetap terbaca. | Mesh/solid mengikuti pilihan tema; shader Android tidak dipindahkan langsung. Lihat briefing. · S03 |
| ART-04 | [x] | Animated canvas/motion cover dengan pilihan sumber Apple Music, Spotify, Tidal/community, prioritas dan pembatasan koneksi metered. | Satu fitur dengan adapter provider. Spotify dapat memerlukan sesi; gagal lookup tetap menampilkan cover statis. · S01, S03, S11 |
| ART-06 | [x] | Foto, logo dan warna artis dari halaman publik Apple Music. | Terpisah dari motion cover dan playback Apple Music. · S11 |
| ART-09 | [x] | Artist signatures/logo melalui endpoint API yang dapat dikonfigurasi. | S03 |
| ART-10 | [x] | Cover full-bleed, player penuh/fullscreen dan artwork dengan kualitas asli tertinggi yang tersedia; toggle detail album/playlist. | Lookup HQ asinkron dengan pencocokan rilis dan fallback cover tersedia. Lihat briefing. · S03 |
| ART-12 | [x] | Reduce motion/effects dan blur untuk aksesibilitas serta penggunaan CPU/GPU lebih ringan. | Tetap pertahankan carousel bebas tanpa animasi sesuai preferensi yang sudah disepakati. · S03 |
| ART-15 | [x] | Dua mode player: penuh seperti YouTube Music dengan Up next/Lyrics; ringkas seperti Spotify dengan sidebar Now Playing. Bar kontrol bawah bersama selalu tersedia. | Comments/Related dilewati; perpindahan mode tidak restart playback. Lihat dua gambar dan briefing. · S03, S05 |
| ART-16 | [x] | Bahasa aplikasi yang dapat dipilih; lirik terjemahan bisa mengikuti bahasa tersebut. | Penggantian launcher icon Android tidak dimasukkan. · S03, S06 |

## 7. Source tambahan dan koleksi file

| ID | Pilih | Fitur dan perilaku | Catatan desktop / bukti |
|---|---|---|---|
| SRC-01 | [ ] | Source manager untuk module/addon: tambah/edit/nonaktifkan, uji health, baca manifest dan pilih kualitas yang ditawarkan. | Satu paket pengelolaan source; membutuhkan adapter/runtime yang sesuai desktop. · S08 |
| SRC-04 | [ ] | Prioritas/fallback source dengan batas kualitas dan kebijakan source yang jelas. | Mencakup quality ceiling dan izin download; bukan toggle internal terpisah. · S03, S08 |
| SRC-05 | [ ] | JioSaavn sebagai source alternatif opt-in dengan pencocokan recording. | S08 |
| SRC-07 | [ ] | Library file lokal: scan folder pilihan, songs/artists/albums, artwork, sorting/list-grid dan filter audio nonmusik. | Termasuk dukungan format yang benar-benar dapat didekode di Windows; daftar format Android bukan jaminan. · S03, S09 |
| SRC-10 | [ ] | WebDAV music library dengan config akun, test koneksi dan artwork dari file gambar di folder. | S09 |
| SRC-11 | [ ] | Upload file ke WebDAV; konflik dapat overwrite, keep both atau skip. | S09 |
| SRC-12 | [ ] | Library musik di NAS/SMB/Windows share. | Di Windows bisa memanfaatkan UNC/mapped drive; tidak wajib membawa client SMB Android. · S09 |

## 8. Offline download dan cache

| ID | Pilih | Fitur dan perilaku | Catatan desktop / bukti |
|---|---|---|---|
| DWN-01 | [ ] | Download lagu/album/playlist untuk offline, dengan progress batch, cancel dan retry. | Pengelolaan paket HLS/DASH bila dibutuhkan merupakan detail format di dalam fitur ini. · S01, S10 |
| DWN-02 | [ ] | Kualitas download terpisah dari streaming dan pembatasan download pada koneksi metered. | Berlaku pada Windows/hotspot; lossless memerlukan source yang menyediakannya. · S03, S10 |
| DWN-05 | [ ] | Simpan metadata/cover/lirik dalam format download yang didukung tagger. | S10 |
| DWN-06 | [ ] | Pilih penyimpanan privat aplikasi atau ekspor file kompatibel ke folder pengguna. | Memakai folder Windows pilihan pengguna; bukan path Music/BitChord Android. · S03, S10 |
| DWN-07 | [ ] | Playlist download auto-sync: ambil lagu baru yang ditambahkan ke playlist. | S03, S10 |
| DWN-09 | [x] | Cache disk audio/gambar yang dipakai ulang saat streaming: max size, pemakaian disk, clear terpisah dan opsi melihat cached songs. | Eviction LRU dipilih untuk retensi lagu yang sering dipakai; seek/range dan data parsial harus benar. Lihat briefing. · S03 |

## 9. Integrasi layanan

| ID | Pilih | Fitur dan perilaku | Catatan desktop / bukti |
|---|---|---|---|
| INT-01 | [ ] | Spotify login/integrasi untuk membaca playlist dan Liked Songs. | S01, S11 |
| INT-02 | [ ] | Import playlist Spotify berdasarkan link/ID, match ke katalog YouTube dan laporkan item yang tidak cocok. | S11 |
| INT-03 | [x] | Discord Rich Presence: metadata/progress, pilihan activity/status, informasi kualitas dan tombol. | Termasuk kustomisasi presence; integrasi desktop perlu adapter sendiri. · S01, S03, S11 |
| INT-06 | [x] | ListenBrainz playing-now/listen submission. | S01, S03 |
| INT-07 | [x] | Pengaturan scrobble: minimum durasi, ambang waktu/persentase dan primary artist only. | S03 |

Spotify integration di sini tidak membuktikan audio stream Spotify diputar langsung. Import/matching katalog dan Spotify Canvas merupakan kemampuan terpisah. Apple Music pada bagian artwork juga tidak berarti dukungan playback subscription Apple Music.

## 10. Listen Together / sesi bersama

| ID | Pilih | Fitur dan perilaku | Catatan desktop / bukti |
|---|---|---|---|
| JAM-01 | [ ] | Listen Together: buat/join party, sinkron play/pause/seek, queue bersama, member list, host-only controls dan reconnect. | Satu paket sesi bersama dengan backend; default referensi lima perangkat/kode enam karakter. · S12 |
| JAM-07 | [ ] | Konfigurasi party server sendiri/custom endpoint. | S12 |

Ini memerlukan client protocol dan layanan tersendiri. Repo menyediakan backend Go/WebSocket; tidak otomatis cocok dipasang pada backend app lokal yang sekarang.

## 11. History lokal, statistik, Replay dan backup

| ID | Pilih | Fitur dan perilaku | Catatan desktop / bukti |
|---|---|---|---|
| STA-01 | [x] | Pencatatan waktu dengar/plays lokal di perangkat, terpisah dari history Google dan Last.fm. | S13 |
| STA-02 | [x] | Replay mingguan/bulanan/tahunan/lifetime: top songs/artists/albums, plays, durasi, item unik dan pola jam dengar. | Seluruh dashboard ringkasan menjadi satu fitur. · S13 |
| STA-04 | [x] | Genre chart dari lookup nama artis; dapat dinonaktifkan terpisah. | S03, S13 |
| STA-06 | [x] | Ekspor kartu/poster atau rangkuman Replay yang dapat dibagikan. | Prioritaskan file gambar/clipboard di desktop; story UI Android tidak menjadi kewajiban. · S13 |
| STA-07 | [x] | Export settings dan listening history ke JSON; import/restore dengan validasi schema. Bukan backup file lagu. | S13 |

## 12. Sistem dan pemeliharaan

| ID | Pilih | Fitur dan perilaku | Catatan desktop / bukti |
|---|---|---|---|
| SYS-05 | [ ] | Pencarian pengaturan agar opsi yang banyak dapat ditemukan. | S03 |
| SYS-08 | [ ] | Cek versi terbaru, tampilkan release notes dan tawarkan download/update aplikasi. | Padanan Windows perlu paket EXE/installer dan mekanisme update sendiri; tidak mem-port APK installer. · S14 |

## 13. Cast ke perangkat lain

| ID | Pilih | Fitur dan perilaku | Catatan desktop / bukti |
|---|---|---|---|
| DEV-01 | [ ] | Google Cast ke speaker/receiver: discovery, connect/disconnect, kontrol sesi dan volume receiver. | Tetap relevan di desktop; membutuhkan protokol/SDK yang sesuai Windows. · S15 |

## Batas pembacaan: jangan diasumsikan dari nama fitur

- Gapless, crossfade dan AutoMix adalah tiga kemampuan berbeda; pilih terpisah.
- EQ, spatial effect, normalization dan bit-perfect output dapat saling membatasi. Memilih semuanya tidak berarti semuanya dapat aktif bersamaan.
- Search menemukan tipe podcast/episode pada model web, tetapi kelengkapan halaman/player podcast tidak ditelusuri. Dukungan podcast penuh belum dimasukkan sebagai fitur terkonfirmasi.
- Katalog video dan opsi music-only terkonfirmasi di source; pemutar video penuh lintas platform belum diverifikasi dalam inventaris ini.
- Visualizer audio mandiri, universal multi-room audio, native Windows bit-perfect driver, auto-update EXE aplikasi kita dan playback langsung Spotify/Apple Music tidak boleh dianggap tersedia hanya karena ada nama/dependency terkait.
- Source Android/web adalah referensi perilaku; komponen platformnya bukan komponen Wails siap pakai.

## Yang dipangkas dan digabung

- **Dibuang:** Android Auto, TV/QR sign-in, Wear OS/ambient/watch speaker, launcher icon, widget home screen Android, status bar phone, recent-tasks lifecycle, pilihan refresh rate perangkat, panel equalizer Android dan browser extension bridge.
- **Dikeluarkan dari pilihan baru:** fitur dasar aplikasi yang sudah ada, termasuk playback, akun, antrean dasar, like, autoplay, Last.fm dan gapless.
- **Digabung:** tuning AutoMix ke AutoMix; provider/cache/fallback lirik ke fitur lirik; opsi sumber/metered canvas ke animated artwork; scan/filter/format/grouping file lokal ke local library; progress/retry/format paket ke offline download; member/host/reconnect/queue sync ke Listen Together; grafik dan periode ke Replay.
- **Diadaptasi:** APK updater menjadi konsep updater Windows, kartu story menjadi ekspor gambar/clipboard, kualitas mobile menjadi metered-connection policy, network share memakai opsi UNC/mapped drive, dan Cast tetap kandidat untuk speaker/receiver desktop.
- **Tetap kandidat lanjutan:** bit-perfect/exclusive output dan DSP karena relevan untuk desktop audiophile. Ini tidak mengaktifkan output selector; preferensi default output Windows tetap berlaku sampai ada keputusan baru.

## Bukti source

Path di bawah mengarah ke checkout lokal yang dipin di awal dokumen. Hasil pemeriksaan source adalah bukti statis; tidak ada build atau tes runtime BitChord dijalankan.

| Ref | Sumber utama |
|---|---|
| S01 | [README fitur](../../BitChord/README.md). |
| S02 | [YtMusicRepository](../../BitChord/shared/src/jvmSharedMain/kotlin/com/music/bitchord/data/YtMusicRepository.kt), [LibraryScreen](../../BitChord/sharedUi/src/jvmSharedMain/kotlin/com/music/bitchord/ui/screens/LibraryScreen.kt), halaman [Search](../../BitChord/web/app/src/pages/SearchPage.tsx), [Playlist](../../BitChord/web/app/src/pages/PlaylistPage.tsx), serta `data/settings/SearchHistory.kt`. |
| S03 | [AppSettings](../../BitChord/app/src/main/java/com/music/bitchord/data/settings/AppSettings.kt), [SettingsSheet](../../BitChord/app/src/main/java/com/music/bitchord/ui/screens/SettingsSheet.kt), [strings menu](../../BitChord/app/src/main/res/values/strings.xml). Opsi yang disebut mencerminkan pengaturan/source pada snapshot. |
| S04 | [Player web](../../BitChord/web/app/src/state/player.ts), [Queue timeline](../../BitChord/web/app/src/playback/queue/timeline.ts), [Track menu](../../BitChord/web/app/src/components/music/TrackMenu.tsx), [Settings web](../../BitChord/web/app/src/pages/SettingsPage.tsx). |
| S05 | [Provider lirik web](../../BitChord/web/app/src/lyrics/sources.ts), [useLyrics](../../BitChord/web/app/src/lyrics/useLyrics.ts), [PlayerSidePanels](../../BitChord/sharedUi/src/jvmSharedMain/kotlin/com/music/bitchord/ui/player/PlayerSidePanels.kt) dan [NowPlayingScreen](../../BitChord/sharedUi/src/jvmSharedMain/kotlin/com/music/bitchord/ui/player/NowPlayingScreen.kt). |
| S06 | [Dokumentasi terjemahan](../../BitChord/docs/LYRICS_TRANSLATION.md), [LyricsTranslation](../../BitChord/shared/src/jvmSharedMain/kotlin/com/music/bitchord/data/lyrics/LyricsTranslation.kt), pengaturan bahasa/offset pada S03. |
| S07 | [SleepTimer](../../BitChord/app/src/main/java/com/music/bitchord/playback/SleepTimer.kt). |
| S08 | [SourceRegistry](../../BitChord/app/src/main/java/com/music/bitchord/data/sources/SourceRegistry.kt), [SourcesScreen](../../BitChord/app/src/main/java/com/music/bitchord/ui/screens/SourcesScreen.kt), direktori `data/sources/module/` dan `data/sources/addon/`. |
| S09 | [LocalMediaRepository](../../BitChord/app/src/main/java/com/music/bitchord/data/LocalMediaRepository.kt), [WebDAV repository](../../BitChord/app/src/main/java/com/music/bitchord/data/webdav/WebDavRepository.kt), [WebDAV client](../../BitChord/app/src/main/java/com/music/bitchord/data/webdav/WebDavClient.kt), [SMB repository](../../BitChord/app/src/main/java/com/music/bitchord/data/smb/SmbRepository.kt). |
| S10 | [Download manager UI](../../BitChord/app/src/main/java/com/music/bitchord/ui/components/DownloadManagerSheet.kt), [Downloads](../../BitChord/app/src/main/java/com/music/bitchord/download/Downloads.kt), direktori `download/` berisi PlaylistSync, OfflineHls/OfflineDash dan tagger; [EmbeddedLyrics](../../BitChord/app/src/main/java/com/music/bitchord/data/lyrics/EmbeddedLyrics.kt). |
| S11 | [IntegrationSettings web](../../BitChord/web/app/src/pages/IntegrationSettings.tsx), [SpotifyImporter](../../BitChord/shared/src/jvmSharedMain/kotlin/com/music/bitchord/data/spotify/SpotifyImporter.kt), [historyReporting](../../BitChord/web/app/src/playback/historyReporting.ts), [CanvasRepository](../../BitChord/app/src/main/java/com/music/bitchord/data/canvas/CanvasRepository.kt) dan direktori Android `data/scrobbling/`. |
| S12 | [Backend Listen Together](../../BitChord/backend/README.md), [ListenTogetherScreen](../../BitChord/app/src/main/java/com/music/bitchord/ui/screens/ListenTogetherScreen.kt), [PartyServerEditor](../../BitChord/app/src/main/java/com/music/bitchord/ui/screens/PartyServerEditor.kt), halaman web `pages/ListenTogetherPage.tsx`. |
| S13 | [ListeningStats](../../BitChord/app/src/main/java/com/music/bitchord/data/stats/ListeningStats.kt), [ReplayModel](../../BitChord/app/src/main/java/com/music/bitchord/ui/replay/ReplayModel.kt), direktori `ui/replay/`, [Backup](../../BitChord/app/src/main/java/com/music/bitchord/data/stats/Backup.kt). |
| S14 | [AppUpdateChecker](../../BitChord/app/src/main/java/com/music/bitchord/data/AppUpdateChecker.kt), sebagai referensi pengalaman cek versi/release notes/update; implementasi APK bukan updater Windows. |
| S15 | [CastController](../../BitChord/app/src/main/java/com/music/bitchord/playback/cast/CastController.kt), sebagai referensi sesi/volume receiver. |
| S16 | [SongInfoRepository](../../BitChord/shared/src/jvmSharedMain/kotlin/com/music/bitchord/data/SongInfoRepository.kt), [LyricsShareCard](../../BitChord/app/src/main/java/com/music/bitchord/ui/player/LyricsShareCard.kt). |

Pemeriksaan graph/source dilakukan pada area-area ini, lalu menu/pengaturan dan dokumen platform dibaca langsung. Ada parse-partial kecil di `ListeningStats.kt:414–415`; rentang tersebut dibaca langsung. Dokumentasi terjemahan berada di subtree yang tidak diindeks dan dibaca langsung. Tidak mengklaim audit call-chain lengkap atau parity semua platform.

## Recovery yang diminta pengguna

Ada alert berbasis online/offline dan satu retry stream saat ini. Kebutuhan lanjutan: deteksi kehilangan akses layanan walaupun adaptor Windows masih online; warning persisten yang menjelaskan apakah buffer masih bisa dimainkan; ketika lagu berakhir dan lagu berikutnya belum dapat dimuat, pertahankan pilihan/intent dan lakukan retry terbatas dengan backoff; pulih saat koneksi kembali; Pause/Stop membatalkan resume. Jangan mengganti buffering biasa menjadi skip. Track sebagai RECOVERY-02, terpisah dari batch gapless.

## Keputusan scope setelah briefing

Pilihan bertanda `[x]` beserta briefing di atas menjadi scope fitur lanjutan yang diminta pengguna; status implementasi dan penerimaannya tetap dilacak terpisah. Delapan AUD selain AUD-11/12 eksplisit dilewati. Item `[ ]` belum diputuskan dan tidak ditambahkan melalui dependency tersembunyi. Tidak mengambil seluruh dependency Android/web extension sebagai efek samping. Output biasa tetap mengikuti default Windows; mode exclusive yang kini dipilih memerlukan jalur native dan tidak otomatis meminta selector perangkat terpisah. Brief ini tidak menandai pin akun, provider lirik, artwork HQ atau exclusive sebagai sudah berjalan.
