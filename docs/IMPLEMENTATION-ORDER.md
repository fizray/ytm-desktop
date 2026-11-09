# Prioritas implementasi dan blocker

2026-11-08. Urutan eksekusi setelah checkpoint shuffle/repeat. Ini rencana dependency berdasarkan implementasi dan briefing yang sudah tercatat, bukan klaim seluruh provider/API/perangkat sudah diuji. Menggantikan urutan kasar lama pada IMPLEMENTATION-BRIEF.md. Status implementasi tetap di FEATURE-TRACKER.md; deskripsi dan scope pengguna di BITCHORD-NEXT.md.

## Urutan utama

| Urutan | Batch / ID | Hasil yang harus terlihat | Prasyarat dan alasan |
|---|---|---|---|
| 0 | PLY-03, PLY-04 | Shuffle/repeat, preferensi persisten, jadwal gapless sesuai urutan efektif. | DONE pada checkpoint features; jangan dibuka ulang tanpa laporan atau regresi baru. |
| 1 | PLY-06, PLY-10, RECOVERY-02 | Queue manual/konteks/autoplay yang jelas; rekomendasi tidak berulang dalam sesi; loss-of-service warning dan retry akhir track yang menghormati Pause/Stop. | DONE pada checkpoint lanjutan urutan 1 (31 tes browser, 10 unit frontend dan cek Go lulus). Fondasi seluruh mode player dan pergantian lagu; tidak membutuhkan provider visual/lirik. |
| 2 | AUD-11 uji kelayakan, AUD-12 informasi dasar | Buktikan jalur native exclusive pada fixture lokal terisolasi dan satu format yang didukung, lalu petakan integrasi stream, seek, volume dan format output. Stats awal menampilkan yang benar-benar diketahui. | Kerjakan sebelum desain crossfade final. Lulus spike tidak berarti AUD-11 DONE; jalur produk penuh dan uji perangkat tetap wajib. Jika spike gagal, simpan bukti dan lanjut fitur independen. |
| 3 | DWN-09, STA-01, STA-07 schema dasar | Cache disk LRU yang benar-benar dipakai ulang; catatan listening lokal; schema/version/migrasi untuk data yang kelak diekspor. | Cache mengurangi request sejak awal. History dicatat sekarang agar Replay tidak mulai dengan data kosong. STA-07 belum DONE sampai export/import UI dan validasi selesai. |
| 4 | CAT-05, CAT-04, LIB-04, LIB-05, LIB-08, LIB-10 | History/saran pencarian; simpan album; CRUD/reorder playlist akun; sorting koleksi. | Berdiri di atas API/katalog yang ada. Mutasi akun perlu konfirmasi dari respons layanan dan uji akun; sorting jangan memperluas scope ke local/download library. |
| 5 | CAT-06, CAT-11, CAT-12, CAT-13 | Halaman artis, pengaturan shelf Home, prefer music-only dan informasi lagu. | Identitas lagu/album/versi harus cukup jelas sebelum artwork/Canvas dicocokkan. Music-only perlu fallback jika recording setara tidak ditemukan. |
| 6 | LYR-04, LYR-01, LYR-02, LYR-06 | Repository/provider lirik, model timing, line/word highlighting, seek dan offset. | Fondasi full lyrics; provider gagal tidak mengganggu playback. Bangun komponen yang sama untuk player penuh dan sidebar. |
| 7 | ART-15, ART-10 layout/fullscreen, ART-12, ART-16 | Dua mode player dan bar kontrol bersama; Up next/Lyrics; fullscreen; reduced effects; fondasi bahasa UI. | Setelah queue dan komponen lirik tersedia. Jangan membuat engine audio kedua. Bahasa UI disiapkan sebelum banyak teks baru dan pengaturan terjemahan bertambah. |
| 8 | LYR-08, LYR-09, LYR-12, LYR-13, LYR-14 | Terjemahan, romanization, presentasi lirik lengkap, kartu kutipan dan embedded lyrics. | Model lirik/cache sudah ada. Embedded lyrics perlu pintu masuk file minimal atau fixture sampai jalur file tersedia; bukan izin menambah scanner/download manager. |
| 9 | ART-01, ART-02, ART-03, ART-04, ART-06, ART-09, penyelesaian HQ ART-10 | Palet seluruh app, tema/font, liquid glass, Canvas, identitas artis dan cover HQ. | Layout sudah stabil, cache dipakai bersama. Artwork statis tetap tampil saat lookup/Canvas gagal. Jangan menahan UI menunggu seluruh provider tersedia. |
| 10 | PLY-12, penyelesaian AUD-11/AUD-12 | Crossfade yang mengikuti queue; exclusive produk penuh; stats jalur sumber/output yang akurat. | Gunakan hasil spike batch 2 dan cache batch 3. Jika jalur exclusive tidak mendukung crossfade, buat perilaku mode yang eksplisit dan teruji; jangan mengklaim keduanya aktif bersamaan tanpa bukti. |
| 11 | INT-07, INT-03, INT-06 | Opsi scrobble, Discord Presence dan ListenBrainz dengan lifecycle/retry yang benar. | Memakai event playback yang sudah stabil. Bisa dimajukan sebagai pekerjaan independen saat provider/artwork/native menunggu bukti eksternal. |
| 12 | STA-02, STA-04, STA-06, penyelesaian STA-07 | Replay, genre chart opsional, ekspor kartu dan backup/restore tervalidasi. | Memakai history yang sudah dikumpulkan sejak batch 3. Backup final mengikuti schema fitur yang sudah diintegrasikan. |
| 13 | LIB-09 | Parser fixture dan API read-only untuk pin Listen again akun; validasi akses cepat dengan identitas/urutan yang benar. | **Paling akhir atas instruksi pengguna**, termasuk jika pekerjaan lain mengalami kendala. Backend fixture tersedia, tetapi status penerimaan tetap CHECK sampai Home akun terisolasi membuktikan field pin, identitas, urutan dan continuation; jangan menyamakan semua Listen again dengan pinned. |

Urutan nomor adalah jalur utama. Batch independen boleh maju ketika batch lain menunggu layanan/perangkat, tanpa menandai pekerjaan yang menunggu sebagai selesai. LIB-09 tidak dimajukan. Semua 46 ID pilihan tercakup; RECOVERY-02 adalah kebutuhan integrasi tambahan.

## Dependency dan blocker

BLOCKED hanya dipakai saat ada kegagalan konkret yang menghentikan langkah berikutnya. Dependency yang belum dikerjakan dicatat sebagai menunggu prasyarat. Ketidakpastian provider dicatat sebagai perlu pembuktian, bukan dianggap layanan mati. Sampai checkpoint ini belum ada blocker runtime baru yang terkonfirmasi untuk seluruh program implementasi.

| ID | Jenis / fitur terdampak | Kondisi sekarang | Cara membuka dan batas selesai |
|---|---|---|---|
| DEP-01 | Internal: PLY-12, ART-15, reporting | Selesai pada checkpoint urutan 1; queue manual, deduplikasi lintas konteks dan pembatalan retry teruji dengan fixture. | Selesaikan batch 1; uji manual additions bertahan saat konteks berubah, urutan efektif konsisten dengan preload, Pause/Stop membatalkan retry. |
| DEP-02 | Internal: ART-15, LYR lanjutan | Repository lirik dan model timing bersama belum ada. | Selesaikan batch 6 dengan fixture timing, pembatalan request, fallback plain dan seek/offset; lalu gunakan di kedua mode. |
| DEP-03 | Internal: STA-02/04/06/07 | History lokal statistik dan schema backup belum ada. | Mulai STA-01/schema lebih awal. Replay memakai data lokal dan fixture berlabel; jangan mengimpor data Google/Last.fm secara diam-diam. |
| DEP-04 | Internal: DWN-09, Canvas/HQ | Cache disk media yang melayani range/partial belum ada; tiket stream/preload yang ada belum memenuhi DWN-09. | Buktikan cache hit mengurangi byte/request, seek benar, partial tidak dianggap lengkap, batas ukuran dan eviction aman. |
| TECH-01 | Perlu pembuktian: AUD-11, PLY-12 | Jalur exclusive native belum dibangun; kemampuan WebView audio saat ini tidak membuktikan exclusive. | Spike native: acquire/release device, format negotiation, decode/output, stop/seek/volume, fallback shared. Simpan bukti format sumber/decoded/output; tentukan batas crossfade sebelum integrasi penuh. |
| TECH-02 | Perlu pembuktian: LYR-04/02/08/09 | Inventaris source bukan bukti semua provider timing/terjemahan sedang dapat diakses. | Uji adapter satu per satu. Kegagalan satu provider tidak memblokir model/UI atau provider lain. Bila butuh kunci/sesi pengguna, uji adapter dengan fixture dan tandai hanya validasi layanan nyata yang menunggu. |
| TECH-03 | Perlu pembuktian: ART-04/06/09/10 | Belum ada bukti runtime resolver Canvas, signatures, dan HQ untuk recording yang sama. | Validasi provider, kecocokan edisi/rilis, resolusi asli, fallback dan cache. Endpoint signatures belum ditentukan; jangan membuat hasil palsu atau janji semua lagu punya Canvas/HQ. |
| TECH-04 | Integrasi belum ada: LYR-14 | Local library dan downloads tidak dipilih, sehingga belum ada alur file untuk embedded lyrics pengguna. | Tambahkan pintu masuk file minimal yang sesuai scope lirik; uji metadata dengan fixture. Parser bisa dikerjakan tanpa menunggu scanner/download manager. |
| EXT-01 | Validasi akun: LIB mutasi, CAT personal, INT-06 | Implementasi bisa berjalan dengan fixture; operasi/pelaporan akun nyata membutuhkan akun/otorisasi layanan yang sesuai. | Jangan menyalin secret atau mengubah akun nyata lewat QA otomatis. Bedakan tes request/parser dan bukti end-to-end akun. Hanya langkah yang benar-benar memerlukan otorisasi yang menunggu pengguna. |
| EXT-02 | Validasi perangkat: AUD-11 | Belum ada bukti exclusive pada perangkat output pengguna untuk implementasi baru. | Setelah spike/integrasi, uji pada perangkat yang mendukung dengan format nyata, kegagalan device busy dan pelepasan sesi. Jangan menahan fitur UI/katalog karena ini. |
| TECH-05 | Terakhir: LIB-09 | Parser/API read-only terimplementasi dan diuji dengan fixture; respons Home akun nyata dan urutan pin belum tervalidasi. Snapshot pin BitChord adalah preferensi lokal, bukan bukti pin Listen again akun. Status tetap CHECK. | Pada batch terakhir, validasi respons akun terisolasi yang benar-benar memuat pin, identitas, urutan dan continuation. Bila field/endpoint tidak tersedia, laporkan bukti spesifik; jangan mengganti dengan pin lokal tanpa keputusan pengguna. |

## Aturan resume dan eskalasi

1. Baca checkpoint FEATURE-TRACKER.md, pilih batch siap terdepan dari tabel ini, lalu buka deskripsi/briefing ID terkait.
2. Jangan menyebut dependency/ketidakpastian sebagai blocker eksternal sebelum dicoba. Saat gagal, catat target, bukti, dampak, pekerjaan independen dan syarat membuka kendala.
3. Kerjakan hal yang sudah diotorisasi tanpa interview ulang. Kredensial/otorisasi/perangkat diminta hanya saat langkah nyata memerlukannya, sambil meneruskan pekerjaan independen.
4. Selesai per batch: tes yang relevan, build ketika source berubah, update status dan bukti/checkpoint. Tidak mengulang soak panjang atau penerimaan baseline tanpa regresi baru.

