# Tracker fitur lanjutan

Acuan: IMPLEMENTATION-BRIEF.md dan BITCHORD-NEXT.md. TODO belum dikerjakan; DOING aktif; CHECK implementasi ada, validasi belum lengkap; DONE implementasi dan bukti cek tercatat.

Urutan eksekusi dan dependency/blocker: [IMPLEMENTATION-ORDER.md](IMPLEMENTATION-ORDER.md). Blocker dan penerimaan yang tersisa tercatat pada checkpoint aktif; jangan menafsirkan build sukses sebagai seluruh fitur DONE.

## Checkpoint aktif

PAUSED atas permintaan pengguna (2026-11-11). Audit provider lirik berhenti pada tes regresi yang masih merah; belum ada fix production provider pada increment ini. Detail resume ada di bagian PAUSED terbaru pada RESUME-HANDOFF.md. Binary terakhir yang terverifikasi tetap `build/bin/ytmusic-desktop-lastfm-lifecycle.exe` (SHA256 `802E64DE3CBE5BCD3F8F04F1A29F8605594A42C20C721E3175D077BF7F552A53`). Jangan mengklaim test suite worktree saat ini lulus: empat regresi lyrics baru dan probe live opt-in masih gagal. Jangan melanjutkan sebelum instruksi pengguna.
## Checkpoint historis 2026-11-10

2026-11-10 pickup: UI exclusive output (AUD-11 handoff/fallback) dan panel informasi audio nerd/stats (AUD-12) terintegrasi penuh ke produk (`App.tsx`, `NativeAudio.ts`, `types.ts`, `backend.go`, `native_audio.go`). Preservasi posisi seek saat berganti output, resolusi stream info, penanganan repeat-one pada output native, dan perlindungan race condition status polling selesai. Regresi Playwright `frontend/e2e/native-audio.spec.ts` diperluas dan lulus 4/4 (kontrol eksklusif, polling status, seek, volume, info nerd stats AUD-12, pergantian output posisi presisi, fallback error tanpa auto-resume, dan looping repeat-one). AUD-11 dan AUD-12 tetap CHECK untuk verifikasi akustik fisik pada endpoint hardware pengguna. Crossfade tetap dikarantina nonaktif (PLY-12 CHECK/BLOCKED); 3 tes crossfade di-skip secara konsisten.

Gate gabungan: Frontend unit test vitest 11/11 lulus; frontend production build lulus; Go tests `go test ./...` dan `go vet ./...` lulus. Suite browser gabungan Playwright dijalankan lengkap dengan server QA independen dan dev server aktif: 57 lulus, 3 skip (crossfade), 0 gagal dari seluruh 60 spesifikasi. Smoke native WebView2 pada EXE terbaru lulus 4/4 berturut-turut dengan 0 page error.

Binary build/bin/ytmusic-desktop-retry.exe SHA256 4C69617A1547627D3B612BE133EF65A2D7AF08D72ABA18E3E5FBD077EB68784E. Mutasi akun, provider berotorisasi, exclusive player fisik nyata dan timing output fisik belum diuji. Branch feat/remaining-roadmap.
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
| STA-01 | DONE | Pencatatan waktu dengar/plays lokal di perangkat, terpisah dari history Google dan Last.fm. |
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
