# Spesifikasi v1

Status: disepakati melalui brainstorm 2026-11-07; implementasi diotorisasi pengguna.
Nama produk belum diputuskan. `ytmusic-desktop` tetap nama kerja.

## Tujuan dan batas

Aplikasi Windows pribadi untuk mendengarkan YouTube Music sambil bekerja. UI dirancang sendiri, bukan container situs. Electron dilarang. Pear Desktop dicoret sebagai referensi: pengguna sudah memakainya dan menginginkan pengalaman berbeda.

Stack: Wails 3.1.0, Go, React/TypeScript, Vite, Mantine. WebView2 hanya merender frontend milik aplikasi. Katalog dan integrasi akun berada di Go. Tidak ada source BitChord yang disalin; repositori tersebut berlisensi GPL-3.0 dan merupakan referensi statis saja.

## Akun dan data

- Wajib login Google melalui halaman Google di dialog aplikasi, tanpa browser eksternal dan tanpa salin cookie/token manual; satu akun aktif dan sesi persisten. Preferensi in-app ditegaskan pengguna setelah build awal.
- Home/rekomendasi, library, pencarian, like/unlike, penambahan/penghapusan lagu dalam playlist.
- Library: playlist, liked songs, album, artis. Membuat/mengganti nama/menghapus playlist ditunda.
- Aktivitas mendengarkan wajib tercermin di akun Google untuk penerimaan v1. Login dan feed saja bukan bukti.
- Sesi kedaluwarsa: pertahankan queue/posisi, minta login ulang, kemudian tunggu Play.
- Logout/pergantian akun: hentikan playback, bersihkan queue/cache akun. Preferensi dan koneksi Last.fm tetap terpisah.
- Tidak ada riwayat mendengarkan lokal terpisah.
- Sesi sensitif hanya di backend, dienkripsi Windows DPAPI dalam direktori aplikasi. Jangan membaca profil browser pribadi atau log cookie/token.

## Playback dan queue

- Audio dahulu, kualitas tertinggi yang tersedia, opsi kualitas lebih rendah. Tampilkan format aktual jika tersedia.
- Gapless merupakan target kelayakan, belum dijanjikan.
- Memutar dari konteks baru mengganti queue, termasuk tambahan manual. Tersedia Putar berikutnya, Tambahkan ke antrean, hapus, drag reorder.
- Queue, lagu, posisi, status panel, dan Autoplay tersimpan; pembukaan ulang dalam keadaan pause.
- Autoplay default aktif, bisa dimatikan, rekomendasi lanjutan ditandai.
- Coba ulang terbatas; kegagalan satu item dapat dilewati. Kegagalan beruntun menghentikan playback.
- `waiting`, `stalled` dan seek adalah keadaan buffering, bukan bukti stream gagal. Tampilkan status buffering; jangan menggunakan jatah retry atau skip karena buffering/AbortError.
- Slider menampilkan preview selama drag dan melakukan seek satu kali setelah dilepas. Seek sebelum metadata siap disimpan lalu diterapkan saat metadata tersedia.
- Preload satu lagu berikutnya dari queue, menggunakan elemen audio cadangan yang sama saat giliran lagu itu tiba. Preload tidak memutar suara atau memulai reporting/scrobble. Kegagalannya tidak mengganggu lagu aktif. Ini bukan klaim gapless.
- Pulih jaringan hanya melanjutkan jika maksud terakhir pengguna tetap memutar.
- Ikuti output default Windows. Output selector tidak diperlukan.

## Integrasi Windows

Media key dan kontrol media Windows wajib. X menutup ke tray; Keluar menghentikan aplikasi. Startup Windows default mati. Installer lokal; update manual.

## Last.fm

Masuk v1, opt-in melalui hubungan akun, bisa dijeda. Lagu selama jeda tidak dikirim belakangan. Pengiriman gagal disimpan dan dicoba ulang dengan deduplikasi; disconnect menghapus pending. Pergantian Google tidak memutus Last.fm. Aturan minimum durasi dan ambang dengar mengikuti dokumentasi provider, bukan posisi seek.

## UI dan UX

Navigasi kiri, konten tengah, queue kanan dapat ditutup, player bawah. Home, Explore, Library, hasil pencarian lagu/album/artis/playlist. Prioritas queue serta kontrol selama bekerja. Detail codec/bitrate/sample rate/channel sesuai data aktual. Semua kontrol memiliki loading/error/empty/disabled dan nama aksesibel.

Referensi pola saja: Moosync dan Harmony Music; jangan menyalin source, logo, atau mengklaim fitur mereka tersedia di sini. Mantine adalah fondasi komponen.

## Di luar v1

Offline download, video, lirik, ListenBrainz, crossfade, EQ, visualizer, BPM/key, mini-player, shortcut global khusus, filter lanjutan, rekomendasi buatan aplikasi, auto-update, distribusi publik, macOS/Linux.

## Gerbang penerimaan

1. Build Windows berhasil dan aplikasi custom UI bisa dijalankan.
2. Login Google -> konten personal -> playback -> aktivitas Google terlihat -> Last.fm menerima scrobble, dibuktikan dengan akun pengguna.
3. Queue, pemulihan, pergantian akun, dan retry memenuhi perilaku di atas.
4. Uji media Windows/tray dan sesi panjang pada desktop.
5. Tidak ada klaim v1 selesai sampai semua syarat wajib lolos. Hasil statis, unit test, build, request jaringan, dan pengujian akun/manual dilaporkan terpisah.

## Keputusan teknis yang perlu divalidasi

Login eksperimental menampilkan halaman Google dalam dialog WebView2 aplikasi. Dialog berjalan sebagai proses pembantu dari EXE yang sama, tanpa API/layanan/asset main-app, menggunakan profil sementara terisolasi. Backend membaca cookie melalui koneksi loopback sementara yang hanya dimiliki dialog login, lalu memverifikasi akun dan menyimpan sesi terenkripsi. WebView utama tetap tidak mengaktifkan debugging produksi. Dialog ditutup setelah verifikasi, pembatalan, atau aplikasi keluar. Tidak membuka msedge.exe dan tidak membuat form password sendiri. Halaman login sudah diuji tampil; keberhasilan login akun Google belum diasumsikan. Pembatasan Google terhadap embedded OAuth tetap merupakan risiko yang perlu dibedakan dari mekanisme sesi layanan ini. Transport Innertube tidak resmi dapat berubah. Resolver stream harus diuji terhadap akses aktual dan codec WebView2; tidak boleh mengganti kegagalan menjadi demo yang tampak berhasil.

Kegagalan pelaporan Google tidak menghentikan audio; tampilkan status nyata. Belum ada jaminan aktivitas Google dapat diputar ulang setelah gagal.
