# YouTube Music Desktop

Aplikasi Windows pribadi dengan **Wails 3.1.0 + Go + React/TypeScript + Mantine**. UI milik aplikasi, tanpa Electron dan tanpa iframe/container situs YouTube Music. `ytmusic-desktop` masih nama kerja.

## Status

Pengguna sudah mengonfirmasi playback panjang/scrub/buffering, login Google, liked songs dan hati aktif, history Google, now playing/scrobble Last.fm dengan artist bersih, kontrol multimedia, lifecycle akun, playlist dan library. Build terbaru menambahkan gapless WebM/Opus kompatibel dan clock header. Tiga track sintetis lulus pengukuran output decoder native; dua stream YouTube nyata berpindah tanpa buffering/reload di sambungan. Penggunaan harian diuji sambil jalan sesuai arahan pengguna. Lihat [tracker](docs/TRACKER.md), [validasi gapless](docs/GAPLESS.md) dan [hasil validasi sebelumnya](docs/VALIDATION.md) untuk batas bukti dan penerimaan v1.

## Jalankan

Build terbaru dengan gapless kompatibel, clock header, carousel Home bebas, kontrol multimedia native dan cover kartu: **`build/bin/ytmusic-desktop-gapless.exe`**. Build sebelumnya dipertahankan; build dari source menghasilkan nama standar `ytmusic-desktop.exe`.

Build dari source (PowerShell, Go 1.27+, Node/npm, Windows WebView2):

```powershell
.\scripts\build.ps1
```

Pasang untuk pengguna Windows saat ini, tanpa admin dan tanpa startup otomatis:

```powershell
.\scripts\install.ps1 -BinaryPath .\build\bin\ytmusic-desktop-gapless.exe
```

Installer PowerShell hanya menyalin binary dan membuat shortcut Start Menu. Belum tersedia paket MSI/NSIS. Uninstall: `scripts/uninstall.ps1`; data aplikasi tetap disimpan.

Uji install/update/shortcut/launch/uninstall tanpa menyentuh instalasi pengguna: `./scripts/test-install.ps1`. Pengujian memakai subdirektori acak di `artifacts/` dan profil kosong. Opsi `-QaRoot` pada install/uninstall hanya menerima lokasi di bawah `artifacts/`.

Metadata artist Home dan status like sudah dikonfirmasi pengguna pada akun nyata. Build native-media mengadaptasi kontrol Windows dari JustAnotherMusicClient (Apache-2.0). Urutan Next → Stop → Play/Pause → Previous lulus pada stream nyata di QA, termasuk resume tanpa mouse. Kontrol multimedia juga sudah dikonfirmasi bekerja oleh pengguna; lihat docs/WINDOWS-MEDIA-REFERENCE.md dan THIRD_PARTY_NOTICES.md.

## Penggunaan

- Clock lokal HH:mm:ss tetap terlihat di tengah header ketika konten discroll; tooltip menampilkan tanggal lokal.
- Gapless memakai satu timeline audio untuk WebM/Opus dengan konfigurasi sama. Buffer diisi bertahap dan paket yang lewat dibuang. Rekomendasi autoplay diminta sebelum antrean habis. Format lain, batas buffer atau seek di luar buffer memakai streaming biasa; tidak menjanjikan gapless untuk semua format/jaringan.

- Listen again dan rekomendasi Home tampil sebagai carousel horizontal. Geser bebas tanpa animasi atau snap, termasuk native middle-click autoscroll. Gunakan panah per baris atau scroll horizontal; fokus pada baris untuk memakai Arrow Left/Right dan Home/End. Menu kartu dan konteks antrean tetap tersedia untuk seluruh item yang sudah dimuat.

- Cari musik, pilih kategori, lalu putar. Menu tiga titik menyediakan Putar berikutnya dan Tambahkan ke antrean.
- Queue dapat diurutkan dengan drag atau menu Pindah ke atas/bawah. Queue tersimpan; pembukaan ulang dalam keadaan pause.
- Player menampilkan Buffering saat menunggu data. Drag seek hanya memindahkan audio saat dilepas. Satu lagu berikutnya dipreload; label Siap diputar muncul jika buffer siap. Buffering normal dan pembatalan play tidak menyebabkan skip.
- Masuk Google membuka halaman Google di dialog aplikasi sendiri. Setelah login, pemeriksaan sesi berjalan otomatis; Periksa login tetap tersedia. Tidak meluncurkan Edge terpisah, tidak menggunakan profil browser pribadi, tidak meminta salin cookie, dan tidak membuat form password sendiri. Login dengan akun pengguna sudah dikonfirmasi; expiry dan pergantian akun masih perlu diuji.
- Pengaturan → Last.fm: masukkan API key/shared secret aplikasi Last.fm milikmu, hubungkan akun di browser, lalu pilih Saya sudah memberi izin. Jangan menaruh kredensial di source atau percakapan. Provider mewajibkan kredensial aplikasi; build ini tidak meminjam key aplikasi lain.
- X menyembunyikan jendela ke tray. Keluar melalui menu tray atau Pengaturan untuk menghentikan aplikasi.

## Data lokal

Default `%APPDATA%/ytmusic-desktop`: queue/preferensi di `state.json`, sesi Google dan Last.fm dalam file Windows DPAPI, pending scrobble di `scrobble-pending.json`. Profil WebView2 terpisah di `webview/`. Profil dialog login sementara hanya milik aplikasi dan dibersihkan setelah login atau pembatalan; kegagalan cleanup ditampilkan. Jembatan cookie loopback hanya aktif pada dialog login terisolasi, bukan WebView utama.

Tidak ada unduhan offline atau fitur riwayat lokal terpisah. Audio direlay dalam memori. Data sesi tidak dikirim ke frontend. Login ulang akun yang sama mempertahankan queue; berganti akun membersihkannya. Identitas akun menggunakan email/channel handle jika tersedia, dengan nama akun sebagai fallback yang masih perlu diuji.

## Pengembangan dan pengujian

```powershell
go test ./...
go vet ./...
cd frontend
npm test
```

UI end-to-end memerlukan server QA terpisah. Dari root:

```powershell
.\build\bin\ytmusic-desktop.exe --serve --data-dir artifacts/qa-profile
```

Lalu dari `frontend`: `npm run test:ui`. Native smoke: `node e2e/native-smoke.mjs`. Smoke menggunakan profil QA terpisah, debug port hanya untuk proses uji, mematikan suara pengujian, dan menghentikan proses yang dibuatnya sendiri. `--debug-port` tidak aktif secara default dan mewajibkan `--data-dir` eksplisit. Server QA hanya mendengarkan loopback.

## Dokumen

- [Spesifikasi v1](docs/SPEC.md) — keputusan produk yang berlaku.
- [Tracker](docs/TRACKER.md) — status implementasi dan penerimaan.
- [Referensi UI](docs/UI-REFERENCES.md) — pola non-container; Pear dikecualikan.
- [Rencana proyek awal](docs/PLAN.md) — arsip sebelum keputusan stack dan izin implementasi.
- [Brainstorm awal](docs/BRAINSTORM.md) — arsip pertanyaan awal, superseded oleh SPEC.md.
- [Catatan scout BitChord](docs/SOURCE-SCOUT.md) — lead pemetaan source dengan path/line dan batas bukti statis.

## Referensi implementasi

Repositori saudara [BitChord](../BitChord) akan ditinjau untuk mencari logika yang mungkin dapat digunakan ulang. Belum ada source yang disalin ke folder ini. Catatan awal tentang area yang tampak relevan berasal dari peninjauan statis terdahulu dan belum membuktikan perilaku runtime atau kompatibilitas langsung.

## Batas awal

Windows adalah target v1; Last.fm masuk v1. Offline download, video, lirik, ListenBrainz, crossfade, EQ, visualizer, BPM/key dan output selector tidak masuk implementasi awal. Kelayakan gapless dan integrasi kontrol media Windows tetap perlu dibuktikan. Resolver dan endpoint layanan tidak resmi dapat berubah; kegagalan ditampilkan, bukan diganti dengan data demo.











