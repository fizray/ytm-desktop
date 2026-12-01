# Brainstorm dan keputusan terbuka

> Arsip sebelum interview lanjutan. Keputusan yang kini berlaku ada di [SPEC.md](SPEC.md). Pengguna sudah menyetujui Windows, penggunaan personal, login Google wajib, Last.fm v1, Wails/Go tanpa Electron, UI mandiri dengan framework UI, dan implementasi langsung. Pear Desktop dikecualikan sebagai referensi. Pertanyaan terbuka dan larangan implementasi di bawah merekam keadaan awal, bukan instruksi aktif.

Catatan ini membedakan arahan yang sudah diberikan dari asumsi sementara. Nama folder `ytmusic-desktop` hanya nama kerja.

## Keputusan / arahan yang sudah ada

- Rencanakan aplikasi desktop YouTube Music.
- Pertahankan pola yang mudah dikenali: search dan header, Home, Explore, Library, player persisten, serta queue.
- Jadikan akun Google pusat personalisasi, sambil menjelaskan perbedaan data akun dan riwayat/preferensi lokal.
- Unduhan offline dikeluarkan dari lingkup awal.
- Jangan membuat kode aplikasi sampai ada instruksi eksplisit berikutnya.
- BitChord adalah repositori referensi; belum ada source yang disalin.

## Asumsi sementara

- **Windows dulu:** asumsi untuk perencanaan, belum dikonfirmasi sebagai batas platform final.
- **Penggunaan personal:** belum ada kebutuhan multi-user atau layanan sosial yang ditetapkan.
- **Tampilan desktop padat namun familiar:** susunan dan kepadatan detail perlu diuji lewat rancangan UI.
- **Ekstensi browser:** sebagian jalur web BitChord bergantung pada ekstensi; perlu diputuskan apakah integrasi itu diganti oleh komponen desktop, tidak dipakai, atau dipertahankan sebagai opsi. Belum ada keputusan.

## Hal yang perlu diputuskan

### Akun, personalisasi, dan riwayat

- Apa mekanisme autentikasi yang dapat diterima dan dipelihara untuk aplikasi desktop?
- Apakah aplikasi perlu menyimpan riwayat pemutaran lokal? Berapa lama, bagaimana menghapusnya, dan apakah default-nya aktif?
- Sinyal personalisasi mana yang berasal dari akun/layanan dan mana yang hanya preferensi lokal?
- Bagaimana UI menyampaikan status offline, sesi kedaluwarsa, atau konten yang tidak tersedia?

### Scrobbling

- Provider yang diinginkan: Last.fm, ListenBrainz, keduanya, atau tidak ada?
- Apakah fitur opt-in per provider dan dapat di-pause dari player/settings?
- Track mana yang memenuhi syarat scrobble (durasi, ambang pemutaran, item video)?
- Bagaimana mencegah duplikasi saat retry atau ketika identitas track tidak lengkap?

### Arti “audio analyze”

- Apakah yang dimaksud visualizer audio selama pemutaran?
- Apakah yang dimaksud menampilkan codec/bitrate/kualitas stream?
- Apakah yang dimaksud estimasi BPM/key atau metadata musikal lain?
- Mana yang dapat disediakan layanan secara langsung dan mana yang membutuhkan analisis lokal? Fitur analisis lokal akan menambah beban CPU/baterai dan perlu diukur.

### Video dan crossfade

- Apakah video musik harus tampil di aplikasi, dibuka terpisah, atau tidak masuk versi awal?
- Jika video dan audio berganti, apakah pilihan audio/video melekat per lagu atau global?
- Apakah crossfade wajib, opsional, atau ditunda? Berapa durasi yang diinginkan dan bagaimana perilakunya pada pause, seek, skip, iklan, atau item video?
- Apakah transisi tanpa jeda diperlukan walaupun crossfade belum tersedia?

### Platform, runtime, dan integrasi

- Konfirmasi Windows sebagai target pertama dan versi minimum yang diperlukan.
- Runtime/stack tetap terbuka sampai riset membandingkan pembungkus web, UI native/lintas-platform, dan aplikasi browser terpasang.
- Bagaimana menangani media key, notifikasi, taskbar/tray, startup, output device, dan update?
- Integrasi mana yang harus menggantikan ketergantungan ekstensi browser? Tidak ada pilihan yang dibuat.

### Pengalaman UI

- Konfirmasi struktur familiar: search/header, Home, Explore, Library, player persisten, dan queue.
- Apakah queue berada di panel samping yang selalu tersedia atau panel yang dapat dibuka?
- Seberapa padat metadata yang tampil di layar desktop dan layout apa yang tetap nyaman di layar kecil?
- Gambar/screenshot yang disebut dalam percakapan hanya referensi visual; jangan salin atau simpan screenshot tanpa instruksi dan sumber path yang jelas.

## Catatan statis tentang BitChord

> Ini adalah lead dari eksplorasi statis sebelumnya, bukan hasil validasi runtime, pengukuran performa, atau bukti bahwa komponen cocok dipakai langsung.

- Ada indikasi shared Kotlin JVM/Android untuk Innertube/parser/resolver dan shared UI berbasis Compose.
- Area web tampak memakai React/TypeScript serta memiliki browser extension.
- Ada area backend untuk party/presence dan implementasi DSP native.
- Lead file web: `web/app/src/playback/youtube/innertube.ts` tampak menangani signed request dan transport header yang bergantung pada extension.
- `web/app/src/playback/youtube/resolver.ts` tampak memuat retry, exclusion, dan token.
- Area `playback/queue`, builder, dan timeline tampak relevan untuk ditinjau bila pemetaan source diminta.
- Informasi awal scout menyebut jalur ekstensi juga terlibat pada history playback melalui `yt.stats` dan signed `/player` tracking URL. Karena itu, mengganti ekstensi memerlukan kontrak yang mencakup transport header/signed request **serta** pencatatan playback ke akun; login dan personal feed saja belum membuktikan alur mendengarkan tercatat di akun.
- Jangan menganggap parser/resolver dapat digunakan tanpa memeriksa lisensi, dependensi, batas platform, dan jalur autentikasi. Lead scout masih perlu dipetakan lebih lengkap ke source dan batas verifikasinya.

## Log keputusan

| Tanggal | Keputusan | Status | Catatan |
|---|---|---|---|
| 2026-11-07 | Folder perencanaan dibuat sebagai `ytmusic-desktop` | Sementara | Nama folder bukan keputusan branding. |
| 2026-11-07 | Platform awal diasumsikan Windows | Belum dikonfirmasi | Asumsi kerja untuk menyusun rencana. |
| 2026-11-07 | Offline downloads tidak masuk lingkup awal | Arahan saat ini | Dapat ditinjau ulang hanya jika diminta. |
| 2026-11-07 | Stack dan runtime belum dipilih | Terbuka | Tunggu riset/keputusan, jangan mulai implementasi. |
| 2026-11-07 | Scrobbling dan audio analyze belum ditentukan | Terbuka | Pilihan provider serta arti analisis masih perlu diklarifikasi. |

## Langkah berikut yang disarankan

1. Konfirmasi platform pertama dan kebutuhan minimum UI/pemutaran.
2. Putuskan apakah scrobbling, video, crossfade, dan audio analyze masuk target awal.
3. Minta pemetaan scout BitChord ke [SOURCE-SCOUT.md](SOURCE-SCOUT.md) sebelum keputusan reuse.
4. Setelah kebutuhan cukup jelas, tinjau opsi arsitektur; implementasi tetap menunggu instruksi eksplisit.
