# Tracker fitur lanjutan

Acuan: IMPLEMENTATION-BRIEF.md dan BITCHORD-NEXT.md. TODO belum dikerjakan; DOING aktif; CHECK implementasi ada, validasi belum lengkap; DONE implementasi dan bukti cek tercatat.

Urutan eksekusi dan dependency/blocker: [IMPLEMENTATION-ORDER.md](IMPLEMENTATION-ORDER.md). Blocker dan penerimaan yang tersisa tercatat pada checkpoint aktif; jangan menafsirkan build sukses sebagai seluruh fitur DONE.

## Checkpoint aktif

2026-11-09 retry: pin stale-response/logout fixture lulus 3/3; validasi akun nyata masih CHECK. Bahasa Inggris untuk pengaturan akun/playback/integrasi/library bertambah dan test persistensi lulus. Community Canvas punya adapter match ketat dan lookup live GET manifest 200 serta HEAD video/mp4 200. Spotify/Tidal Canvas belum tersedia melalui adapter produk. Backup restore memiliki journal recovery; simulasi empat titik pergantian file dan secret terpisah lulus, dengan batas flush filesystem Windows sebagaimana dokumentasi.

Exclusive: probe senyap PCM16 44.1/48 kHz berhasil; sink native 48 kHz mengirim 16.800 frame dan melepas/reacquire perangkat pada dua run setelah perbaikan buffer. Backend kontrol/resampling/volume software sudah ada dan tes Go lulus, tetapi UI handoff/fallback belum tervalidasi; draft disimpan di artifacts/native-audio-unverified dan tidak disertakan produk. AUD-11 tetap CHECK. Crossfade dikarantina nonaktif: reproduksi 1/3 lulus, 2/3 gagal setelah Pause/Stop namun waktu fixture tidak membedakan fade alami dari callback terlambat. Tesnya di-skip; shared gapless tetap aktif. PLY-12 CHECK/BLOCKED; detail dan perintah pada CROSSFADE.md.

Gate: frontend 11 unit dan build lulus; go test ./... -timeout 45s dan go vet ./... lulus. Native WebView smoke terakhir 4/4 tanpa page error, fixture API pre-hydration dan audio loopback muted; artifacts/roadmap-native-2026-11-09T143440-128Z-4632.json. Browser artifacts/final-circuit-playwright.json: 52 lulus, 3 skip crossfade, 1 gagal karena fixture mode player berpindah track secara alami; fixture diperbaiki pada 0342902 dan kedua tes mode/fullscreen lulus terarah. Ini bukan satu suite gabungan yang seluruhnya hijau. Profil utama tidak dipakai.

Binary build/bin/ytmusic-desktop-retry.exe SHA256 670AF8903A6DA86150C824B8A99022C40986A4132F0F7CC11DADB2C61B5E151B. Mutasi akun, provider berotorisasi, exclusive player nyata dan timing output fisik belum diuji. Branch feat/remaining-roadmap.
## Fitur terpilih

| ID | Status | Deskripsi / penerimaan |
|---|---|---|
| CAT-04 | CHECK | Saran pencarian/typeahead sebelum query selesai diketik. |
| CAT-05 | CHECK | Riwayat kata pencarian lokal. |
| CAT-06 | CHECK | Halaman artis: top songs, album, single/EP dan discography. |
| CAT-11 | CHECK | Personalisasi Home: pilih shelf yang ditampilkan dan sembunyikan video atau kategori tertentu. |
| CAT-12 | CHECK | Prefer music-only: cari/pakai versi audio dari item music video. |
| CAT-13 | CHECK | Info lagu tambahan: album, tahun/tanggal rilis serta jumlah views/likes/comments jika tersedia. |
| LIB-04 | CHECK | Tambah/hapus album atau release dari library. |
| LIB-05 | CHECK | Pengelolaan playlist lengkap: buat, atur privacy, ganti nama dan hapus playlist milik sendiri. |
| LIB-08 | CHECK | Mengubah urutan lagu dalam playlist akun; berbeda dari reorder antrean sementara. |
| LIB-09 | CHECK | TERAKHIR: Baca pin Listen again dari akun YouTube Music untuk akses cepat di sidebar/library, mengikuti identitas/urutan dari layanan. |
| LIB-10 | CHECK | Sorting library dan daftar lagu; pilihan list/grid untuk local music dan downloads. |
| PLY-03 | DONE | Shuffle/Mix untuk mengacak urutan, termasuk mulai collection dalam mode shuffle. |
| PLY-04 | DONE | Repeat off/all/one. |
| PLY-06 | DONE | Antrean bertingkat: konteks album/playlist, tambahan manual, kemudian autoplay; tambahan manual bertahan saat konteks berganti. |
| PLY-10 | DONE | Hindari rekomendasi lagu yang sudah disarankan/diputar pada sesi ini. |
| PLY-12 | CHECK | Crossfade dengan durasi yang dapat diatur, sampai 12 detik pada referensi. |
| AUD-11 | CHECK | Output exclusive Windows dengan status jalur output, format dan volume yang jelas; bit-perfect hanya jika kondisi nyata mendukung. |
| AUD-12 | CHECK | Panel nerd/stats: source, codec, bitrate, sample rate, channel/bit depth, format output, exclusive dan pemrosesan aktif. |
| LYR-01 | CHECK | Panel lirik line-synced dan current-line strip, dengan plain lyrics sebagai fallback. |
| LYR-02 | CHECK | Word/syllable highlighting, dengan opsi memprioritaskan provider yang memiliki timing tersebut. |
| LYR-04 | CHECK | Multi-provider lirik: urutan prioritas, enable/disable, pilihan manual dan status sumber gagal. |
| LYR-06 | CHECK | Klik baris lirik untuk seek dan atur offset lirik maju/mundur. |
| LYR-08 | CHECK | Terjemahan lirik on demand dengan toggle original/terjemahan dan bahasa tujuan. |
| LYR-09 | CHECK | Romanization/transliterasi lirik ke aksara Latin dengan toggle terpisah. |
| LYR-12 | CHECK | Animasi ala Apple Music, fokus baris aktif, opsi blur baris tidak aktif dan reduce animation. |
| LYR-13 | CHECK | Pilih kutipan lirik lalu ekspor/salin kartu gambar bersama cover art. |
| LYR-14 | CHECK | Membaca embedded lyrics pada file lokal/download yang memiliki metadata lirik. |
| ART-01 | CHECK | Palet seluruh aplikasi mengikuti artwork, termasuk halaman, header, navigasi, panel dan bar playback; pertahankan kontras. |
| ART-02 | CHECK | Theme mode dan pilihan font. |
| ART-03 | CHECK | Backdrop dari cover dan material liquid glass/blur yang fungsional, ringan dan tetap terbaca. |
| ART-04 | CHECK | Animated canvas/motion cover dengan pilihan sumber Apple Music, Spotify, Tidal/community, prioritas dan pembatasan koneksi metered. |
| ART-06 | CHECK | Foto, logo dan warna artis dari halaman publik Apple Music. |
| ART-09 | CHECK | Artist signatures/logo melalui endpoint API yang dapat dikonfigurasi. |
| ART-10 | CHECK | Cover full-bleed, player penuh/fullscreen dan artwork dengan kualitas asli tertinggi yang tersedia; toggle detail album/playlist. |
| ART-12 | CHECK | Reduce motion/effects dan blur untuk aksesibilitas serta penggunaan CPU/GPU lebih ringan. |
| ART-15 | CHECK | Dua mode player: penuh seperti YouTube Music dengan Up next/Lyrics; ringkas seperti Spotify dengan sidebar Now Playing. Bar kontrol bawah bersama selalu tersedia. |
| ART-16 | CHECK | Bahasa aplikasi yang dapat dipilih; lirik terjemahan bisa mengikuti bahasa tersebut. |
| DWN-09 | CHECK | Cache disk audio/gambar yang dipakai ulang saat streaming: max size, pemakaian disk, clear terpisah dan opsi melihat cached songs. |
| INT-03 | CHECK | Discord Rich Presence: metadata/progress, pilihan activity/status, informasi kualitas dan tombol. |
| INT-06 | CHECK | ListenBrainz playing-now/listen submission. |
| INT-07 | CHECK | Pengaturan scrobble: minimum durasi, ambang waktu/persentase dan primary artist only. |
| STA-01 | CHECK | Pencatatan waktu dengar/plays lokal di perangkat, terpisah dari history Google dan Last.fm. |
| STA-02 | CHECK | Replay mingguan/bulanan/tahunan/lifetime: top songs/artists/albums, plays, durasi, item unik dan pola jam dengar. |
| STA-04 | CHECK | Genre chart dari lookup nama artis; dapat dinonaktifkan terpisah. |
| STA-06 | CHECK | Ekspor kartu/poster atau rangkuman Replay yang dapat dibagikan. |
| STA-07 | DONE | Export settings dan listening history ke JSON; import/restore dengan validasi schema. Bukan backup file lagu. |

## Integrasi tambahan

| ID | Status | Penerimaan |
|---|---|---|
| RECOVERY-02 | DONE | Deteksi akses layanan, warning, retry/backoff akhir track; Pause/Stop membatalkan resume |

## Resume

Baca checkpoint dan IMPLEMENTATION-BRIEF.md setelah compaction; lanjutkan batch aktif. Catat tes, keterbatasan runtime dan binary baru.

Checkpoint urutan 1: perubahan awal queue.ts menandai item manual dan mempertahankannya saat replaceQueue; model Go mempersist queueSource. Tujuh unit test frontend lulus. PLY-06 belum lengkap: shuffle harus mempertahankan prioritas manual, jalur Putar acak di App.tsx harus mempertahankan manual, reorder dan restore perlu diverifikasi. PLY-10 dan RECOVERY-02 belum dimulai. Belum build atau uji integrasi; binary sebelumnya tidak memuat perubahan ini. Lanjutkan implementasi ketiga pekerjaan tersebut sebelum menandai urutan 1 selesai.

Kelanjutan: shuffle kini memisahkan manual, konteks dan rekomendasi; Putar acak memakai replaceQueue sehingga manual tetap dibawa. Delapan unit test dan build frontend lulus. Tetap perlu tes integrasi termasuk reorder/restore dan pemeriksaan perilaku shuffle, serta implementasi PLY-10 dan RECOVERY-02. Binary Windows belum dibangun ulang dan tidak memuat perubahan ini.

Kelanjutan PLY-10: mulai menyimpan ID yang dimainkan/disarankan selama sesi dan memfilter radio foreground/background serta duplikat dalam respons. Sembilan unit test dan build frontend lulus sebelum penyesuaian guard async terakhir; perlu ulang build/test dan tambah uji integrasi race, pergantian konteks dan kedua jalur radio. RECOVERY-02 belum dimulai. EXE belum dibangun ulang.

Kelanjutan RECOVERY-02: implementasi awal warning kegagalan radio dan retry backoff 1/2/4 detik dengan intent/generasi untuk membatalkan setelah Pause/Stop. Masih perlu uji integrasi, menguji recovery setelah retry habis dan memastikan warning/intent tetap benar untuk kegagalan resolve/stream, queue berubah dan event online. Jangan tandai selesai. Build/test dan EXE belum diperbarui sejak perubahan ini.

Uji tambahan: frontend/e2e/radio-recovery.spec.ts lulus 2/2 di browser: radio 503 saat lagu berakhir kemudian pulih dan memutar lagu berikut; Pause membatalkan retry tertunda. Masih perlu uji Stop, retry habis/online, perubahan queue dan resolve/stream; perubahan produk belum dibangun menjadi EXE.

Kelanjutan: kegagalan resolve/stream sekarang mempertahankan lagu dan intent, mencoba 1/2/4 detik dan menampilkan warning setelah batas retry, tanpa skip otomatis. Event online membedakan retry lagu yang gagal dari akhir lagu normal. Perubahan ini belum diuji; tes lama yang mengasumsikan satu retry harus diperbarui sesuai perilaku baru, lalu jalankan regresi browser dan Go serta build EXE.

Tes lanjutan buffering.spec.ts lulus 2/2: empat kegagalan resolve tetap memilih lagu semula dan pulih ketika event online dikirim setelah layanan kembali; Stop membatalkan retry resolve tertunda. Masih perlu validasi kegagalan stream nyata, Stop pada retry radio, perubahan queue selama request, tes PLY-06/10 end-to-end, regresi menyeluruh dan build EXE. Goal belum selesai.

Guard async diperkuat: perubahan konteks, pemilihan antrean dan gapless handoff membatalkan generasi/timer radio lama; append foreground juga memeriksa kembali konteks. Warning radio dibersihkan setelah request preload berhasil. Sembilan unit test dan build frontend lulus; tes race browser masih diperlukan dan binary belum dibangun.

Penyimpanan manual diverifikasi: test Go store memastikan queueSource bertahan round-trip, dan test frontend memastikan urutan dua tambahan manual tetap ada setelah serialisasi serta pergantian konteks. `go test ./internal/store` dan 10 unit test frontend lulus. Ini belum menggantikan tes UI reload/reorder dan integrasi urutan 1.

Regresi gabungan browser: 22/22 lulus dari buffering.spec.ts, gapless.spec.ts, repeat.spec.ts dan radio-recovery.spec.ts. Cakupan termasuk retry resolve, Stop, recovery radio, Pause, gapless dan repeat; belum mencakup UI antrean bertingkat/reload, deduplikasi lintas pergantian konteks atau race request radio. Binary belum dibangun ulang.

UI tiered-queue.spec.ts lulus: menambah lagu manual, mengganti konteks ke lagu lain, memastikan manual berikutnya, lalu reload dan memastikan state kembali paused. Fixture sekarang mempertahankan state PUT/GET. Masih perlu uji UI reorder, deduplikasi lintas konteks dan race radio, serta pengujian ulang fixture yang memakai gaplessFixture karena perilaku persistence fixture berubah.

Tes browser tiered-queue.spec.ts kini 2/2: radio fixture menyarankan duplikat dan lagu yang sudah diputar, aplikasi memainkan A → B → C tanpa duplikasi. Ini membuktikan satu rangkaian autoplay dalam sesi; deduplikasi setelah pengguna mengganti konteks, race radio dan UI reorder masih perlu diuji. Belum build EXE.

UI reorder dua item manual lalu reload paused lulus. Percobaan awal tes memilih menu yang masih dalam transisi penutupan, sehingga aksi kedua mengenai item lama; setelah menunggu menu tertutup dan memverifikasi urutan sebelum reorder, tes lulus. Race radio dan deduplikasi setelah ganti konteks masih perlu diuji; belum build EXE.

Uji browser race preload radio lulus: respons radio ditahan, konteks lagu diganti, lalu respons lama dilepas; lagu stale tidak masuk antrean baru. Ini hanya menguji jalur preload; race radio foreground/Next dan deduplikasi setelah ganti konteks masih perlu diuji. Fixture gapless berubah lagi sehingga suite terkait perlu dijalankan ulang sebelum membangun EXE.

Tes race radio foreground/Next lulus: preload gagal, respons Next ditahan, lagu baru dipilih, kemudian respons Next lama dilepas; lagu baru tetap aktif dan hasil lama tidak masuk antrean. Deduplikasi setelah ganti konteks serta suite fixture yang diperbarui masih memerlukan validasi; EXE belum dibangun.

PAUSED atas permintaan pengguna untuk lanjut di sesi baru. Test baru `radio remembers prior suggestions when the collection changes` dan opsi `splitShelves` di fixture sudah ditulis, tetapi perintah Vite terinterupsi sebelum test dijalankan. Mulai lagi dengan menjalankan test tersebut, kemudian regresi terkait, menuntaskan kasus recovery/race yang tercatat, dan membangun EXE setelah lulus. Jangan mengklaim urutan 1 selesai; tidak ada perubahan yang di-commit. Goal thread berstatus paused.


Kelanjutan 2026-11-08 — URUTAN 1 SELESAI. Test checkpoint deduplikasi setelah ganti koleksi lulus. Regresi gabungan buffering/gapless/repeat/tiered-queue 26/26 lulus; radio-recovery 5/5 lulus. Tiga kasus recovery tambahan membuktikan Stop membatalkan retry radio dan online tidak memulai ulang, retry radio berhenti setelah preload + 4 percobaan lalu pulih online tanpa replay lagu yang berakhir, serta HTTP stream 503 nyata dari server fixture mempertahankan lagu dan pulih online. Unit frontend 10/10, frontend build, go test ./... dan go vet ./... lulus.

Binary baru: build/bin/ytmusic-desktop-features.exe, 21,929,984 byte; SHA256 0FA36FB23712517D715A63AA7C4D653B9A699F1CCBA4D116A0C9BD85B67C39A3. Dibangun setelah frontend/dist stabil. Bukti runtime sesi ini berasal dari Chromium dengan API/media fixture lokal, bukan uji ulang native WebView2, provider Google nyata atau hardware media key. Profil nyata tidak disentuh. Tidak mengulang soak panjang. Tidak ada commit. Berikutnya urutan 2: spike native exclusive AUD-11 dan informasi dasar AUD-12; belum dimulai.
## Bukti checkpoint shuffle/repeat

- SHA256 EXE: 3C1D4DBC1595B6C61D9A526405B7775B6F338EFDFB368A55747C823003EDFC74.
- Shuffle hanya mengubah item mendatang, mempertahankan objek aktif dan posisi; off mengurutkan kembali item mendatang menurut urutan semula. Tombol Putar acak pada koleksi mengacak seluruh koleksi dan memulai item pertama hasil acak.
- Repeat off/all/one memakai nextQueueIndex yang sama untuk scheduler gapless dan kontrol. Repeat-one hanya akhir alami; Next manual maju. Repeat-all kembali awal. Preferensi dan penanda urutan shuffle dipersist melalui model Go; restore tetap paused.
- 7 unit queue, seluruh go test ./..., go vet ./..., frontend build lulus. 10 UI gapless/repeat lulus, lalu 16 UI repeat/buffering/carousel/likes lulus (23 kasus unik).
- Native WebView2 EXE terbaru: tiga tone Opus satu decoder, max internal silence 5 sampel/48kHz (0.104ms), screenshot desktop diperiksa. artifacts/gapless-native.json dan gapless-clock-native*.png. Ini fixture sintetis, bukan penerimaan ulang hardware media key atau semua provider. Gapless binary lama tetap tersedia.
- Satu cek Go awal bertabrakan dengan rebuild frontend/dist (aset embed diganti). Diulang setelah frontend build stabil; seluruh cek Go dan Windows build lulus. Jangan menjalankan go test/build bersamaan dengan mutasi frontend/dist.
- Impeccable: .impeccable/design.json dihapus; folder kosong tidak dipakai. Skill global di luar proyek tidak diubah. Penghapusan rekursif awal ditolak tool; patch file tunggal berhasil.
- Git init berhasil; git check-ignore membuktikan artifacts, frontend/node_modules, frontend/dist dan build/bin dikecualikan. Tidak melakukan stage/commit atau menyentuh profil nyata.



## Checkpoint run aktif 2–13

Implementasi bertahap sudah di-commit: 199bbfa probe WASAPI (exclusive format mix ditolak, shared berhasil); 25dc2e6 cache/history foundation; a94ec79 model/provider lirik; 0ff0528 API cache/history/preferences/lyrics; eb3792e panel lirik dan preferensi UI. CHECK menandakan implementasi parsial/integrasi belum memenuhi seluruh penerimaan. Jangan menyamakan pengaturan mode dengan layout selesai, format mix gagal dengan semua exclusive tidak tersedia, atau fixture adapter dengan penerimaan akun nyata. Worker katalog dan layout masih aktif. Binary lama belum dibangun ulang untuk increment ini.
