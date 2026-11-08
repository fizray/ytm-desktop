# Rencana proyek (draf)

> Arsip perencanaan awal. Pada 2026-11-07 pengguna menetapkan Wails/Go, menyetujui kebutuhan melalui interview, dan mengotorisasi implementasi. Pernyataan belum ada izin/stack di bawah adalah catatan historis, bukan batas aktif. Acuan sekarang: [SPEC.md](SPEC.md) dan [TRACKER.md](TRACKER.md).

Dokumen ini menyimpan ruang lingkup awal dan hal yang belum diputuskan. Ini bukan spesifikasi final dan tidak memilih framework, bahasa, atau runtime. Belum ada kode yang boleh dimulai sampai pengguna memberi instruksi.

## 1. Kebutuhan yang sudah dinyatakan

- Tujuan: merencanakan aplikasi desktop YouTube Music.
- Pengalaman perlu terasa akrab bagi pengguna YouTube Music: pencarian dan header, navigasi Home / Explore / Library, pemutar persisten, serta queue.
- Google Account merupakan pusat personalisasi. Data personalisasi akun (misalnya rekomendasi dan library yang tersedia melalui layanan) perlu dibedakan dari riwayat lokal aplikasi dan preferensi lokal.
- Folder `../BitChord` adalah referensi untuk penyelidikan kemungkinan penggunaan ulang. Belum ada kode yang disalin atau disetujui untuk digunakan.
- Unduhan offline tidak termasuk lingkup awal.
- Belum ada izin untuk membuat kode aplikasi.

## 2. Asumsi kerja yang perlu dikonfirmasi

- Windows adalah platform pertama yang dipertimbangkan.
- Target awal adalah aplikasi desktop pribadi, bukan layanan multi-pengguna.
- UI menampilkan informasi padat yang relevan untuk menemukan dan mengendalikan musik, tetapi tetap mengikuti pola familiar YouTube Music.
- Akun Google dipakai untuk mengakses pengalaman personal, tetapi metode autentikasi dan batas penggunaan layanan belum ditentukan.

## 3. Arah produk yang masih berupa usulan

- Antarmuka inti: pencarian/header; Home, Explore, Library; area konten; pemutar persisten; queue yang dapat diperiksa dan diatur.
- Jelaskan status login dan bedakan konten berbasis akun dari data lokal tanpa membuat pengguna mengira riwayat lokal tersinkron ke Google.
- Pertimbangkan pengaturan lokal seperti tema, perangkat output, perilaku startup, dan preferensi pemutar setelah kebutuhan inti dikonfirmasi.
- Jangan memasukkan layanan party, automix berat, atau sumber musik tambahan dalam lingkup awal.

## 4. Opsi arsitektur yang belum diputuskan

Opsi berikut adalah bahan evaluasi, bukan keputusan:

1. **Pembungkus web desktop** — berpotensi memakai kembali sebagian UI web dan integrasi browser, dengan konsekuensi untuk lifecycle proses, media key, notifikasi, dan packaging.
2. **UI native atau lintas-platform** — dapat memberi integrasi desktop yang lebih langsung, tetapi mungkin memerlukan implementasi ulang UI dan lapisan pemutaran.
3. **Aplikasi berbasis browser terpasang** — sederhana untuk distribusi/operasi, tetapi kemampuan integrasi sistem dan batas sesi/fitur perlu dibuktikan.

Perbandingan harus menilai kemampuan pemutaran yang didukung, cara autentikasi yang sesuai, media session dan kontrol sistem, aksesibilitas, update/distribusi, penggunaan memori/CPU, serta besarnya logika BitChord yang benar-benar portabel. Belum ada opsi yang dipilih.

## 5. Batas lingkup awal

### Pertimbangkan untuk versi pertama

- Login atau sesi akun Google melalui jalur yang dapat diterima dan dipelihara.
- Pencarian dan navigasi Home / Explore / Library sesuai kemampuan layanan yang tersedia.
- Pemutaran musik, queue, kontrol dasar, dan player persisten.
- Penanganan loading, gagal jaringan, sesi kedaluwarsa, item tidak tersedia, serta pemulihan pemutaran.
- Pengaturan lokal minimum dan pemisahan jelas antara data akun dan data lokal.

### Belum termasuk atau belum disetujui

- Unduhan offline.
- Party/listening room, multi-source, automix berat.
- Scrobbling sampai provider dan aturan privasi diputuskan.
- Video sampai perilaku produk, dukungan, dan interaksi audio/video ditentukan.
- Crossfade sampai dukungan gapless, perilaku queue, dan transisi saat seek/skip dirancang.
- Analisis audio sampai arti fitur diklarifikasi.

## 6. Milestone dan kriteria penerimaan

Milestone ini adalah urutan usulan. Jadwal dan target angka belum ditentukan.

### M0 — Konfirmasi kebutuhan dan batas layanan

- Catat platform sasaran, kebutuhan akun, fitur inti, dan hal yang sengaja dikecualikan.
- Tentukan arti “audio analyze”, pilihan scrobbling, dan kebutuhan video/crossfade.
- **Diterima bila:** keputusan penting dan pertanyaan terbuka tercatat eksplisit; belum ada stack yang dipaksakan.

### M1 — Riset kelayakan dan pemetaan referensi

- Tinjau BitChord secara statis untuk memisahkan logika reusable dari integrasi khusus browser/Android/backend.
- Evaluasi jalur akun, pemutaran, media session, dan batas layanan secara terpisah.
- **Diterima bila:** tiap komponen yang dipertimbangkan memiliki bukti sumber, dependensi, batas kompatibilitas, dan status verifikasi (statis atau runtime).

### M2 — Rancangan pengalaman dan state

- Rancang alur login, pencarian, navigasi, pemutaran, queue, error, dan sesi akun kedaluwarsa.
- Bedakan rekomendasi/library akun, riwayat lokal, serta preferensi aplikasi.
- **Diterima bila:** alur inti dan state kosong/loading/error dapat ditinjau; belum ada klaim sinkronisasi yang tidak didukung.

### M3 — Pilihan arsitektur dan rencana pengukuran

- Bandingkan opsi arsitektur terhadap kriteria produk, integrasi sistem, pemeliharaan, serta bukti M1.
- Tetapkan cara mengukur startup, waktu respons interaksi, konsumsi CPU/memori, stabilitas pemutaran, dan latensi perpindahan lagu.
- **Diterima bila:** pilihan (jika diminta) disertai trade-off dan prosedur ukur yang bisa diulang. Nilai anggaran numerik tetap TBD sampai target perangkat dan baseline disetujui.

### M4 — Implementasi bertahap (menunggu instruksi pengguna)

- Baru dimulai setelah pengguna secara eksplisit meminta implementasi serta keputusan prasyarat cukup jelas.
- Pecah vertikal: shell dan navigasi; sesi/akun; pencarian dan katalog; pemutaran/queue; integrasi sistem; lalu fitur opsional.
- **Diterima bila:** setiap irisan memiliki kriteria yang dapat diverifikasi dan perilaku error yang jelas; klaim runtime dibatasi pada pengujian yang benar-benar dilakukan.

## 7. Rencana performa

Belum ada benchmark atau target angka. Jangan menyajikan angka contoh sebagai hasil.

Metrik yang perlu dipilih dan diukur pada perangkat target:

- Waktu dari peluncuran hingga UI siap dan hingga konten pertama tampil.
- Respons pencarian dan navigasi (p50/p95 setelah metode dan kondisi jaringan disepakati).
- Penggunaan memori dan CPU saat diam, browsing, pemutaran, dan queue panjang.
- Waktu mulai audio, jeda/gangguan selama sesi, dan waktu transisi lagu.
- Ukuran instalasi/update dan waktu pemulihan setelah jaringan atau sesi gagal.

Sebelum target disepakati, laporkan hasil sebagai pengukuran observasi beserta perangkat, versi, kondisi jaringan, dan prosedurnya; jangan klaim memenuhi anggaran yang belum ada.

## 8. Pemisahan data dan privasi

- **Akun Google/layanan:** personalisasi, rekomendasi, dan library yang benar-benar disediakan oleh layanan dan sesi yang sah.
- **Lokal aplikasi:** preferensi UI/perangkat dan, jika nantinya disetujui, riwayat pemutaran lokal. Retensi, reset, dan ekspor perlu dijelaskan.
- Jangan menyamakan riwayat lokal dengan YouTube watch history atau menyiratkan sinkronisasi jika tidak ada bukti dan rancangan eksplisit.
- Scrobbling pihak ketiga, jika ditambahkan, memerlukan opt-in, pilihan akun/provider, dan penjelasan data yang dikirim.

## 9. Ketergantungan dan risiko yang perlu diteliti

- Autentikasi dan akses akun harus memakai mekanisme yang dapat dipertanggungjawabkan; ketergantungan pada cookie/browser extension perlu diidentifikasi.
- Perubahan protokol atau layanan dapat memengaruhi ketersediaan. Rancangan perlu menangani kegagalan dengan jelas.
- Komponen BitChord mungkin terikat pada Android, browser extension, backend, atau runtime tertentu sehingga tidak otomatis dapat dipakai ulang.
- Klaim performa dan kompatibilitas harus berasal dari pengukuran/pengujian target, bukan pembacaan statis.
