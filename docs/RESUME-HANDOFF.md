# Handoff — 2026-11-09

Pekerjaan dihentikan atas permintaan pengguna. Untuk melanjutkan, baca checkpoint aktif di [FEATURE-TRACKER.md](FEATURE-TRACKER.md), lalu bagian yang relevan di [AUTONOMOUS-RUN.md](AUTONOMOUS-RUN.md). Handoff lama di [HANDOFF.md](HANDOFF.md) adalah riwayat dan tidak menggantikan dokumen ini.

## Keadaan saat dihentikan

- Branch: `feat/remaining-roadmap`. Checkpoint source dan tracker terakhir sebelum handoff: `358df67`; lihat `git log` untuk commit handoff ini.
- Binary terbaru: `build/bin/ytmusic-desktop-retry.exe`, SHA256 `670AF8903A6DA86150C824B8A99022C40986A4132F0F7CC11DADB2C61B5E151B`. Binary dan artifacts dikecualikan dari Git.
- Stack tetap Wails/Go, React dan Mantine. Gunakan output default Windows. Jangan memakai profil `%APPDATA%/ytmusic-desktop` untuk QA; gunakan direktori baru di `artifacts/`. Kredensial dan login dikendalikan pengguna. Jangan ulangi soak panjang yang sudah diterima.
- LIB-09 sudah dikerjakan paling akhir pada batch roadmap: parser/API dan UI pin Listen again akun tersedia. Tes fixture logout dan respons lama lulus 3/3. Penerimaan dengan akun Google nyata masih CHECK; jangan mengganti pin akun dengan daftar lokal atau seluruh shelf Listen again.

## Gate dan batas bukti terakhir

- `npm test`: 11/11 lulus; frontend build lulus dengan peringatan chunk lebih dari 500 kB. `go test ./... -timeout 45s` dan `go vet ./...` lulus.
- Smoke WebView2 pada EXE terbaru: 4/4 lulus, nol page error, audio Opus fixture loopback di-mute. Bukti: `artifacts/roadmap-native-2026-11-09T143440-128Z-4632.json`. API fixture dipasang sebelum UI dimuat; ini bukan uji akun atau speaker fisik.
- `artifacts/final-circuit-playwright.json`: 52 lulus, 3 skip crossfade, 1 gagal karena track fixture mode player berganti alami. Test-only fix `0342902` menjaga track yang sama; rerun terarah mode/fullscreen lulus 2/2. Tidak ada satu run gabungan terbaru yang seluruh kasus aktifnya hijau.
- Probe anonymous first/middle/tail stream lulus pada run sebelumnya; playback dan seek live singkat juga lulus pada profil terisolasi. Jangan menyamakan hasil ini dengan penerimaan seluruh fitur akun atau Last.fm.

## Pekerjaan terbuka

1. **AUD-11 — exclusive produk.** Probe senyap PCM16 44,1/48 kHz lulus; sink native 48 kHz mengirim 16.800 frame dan perangkat berhasil dibuka ulang. Backend start/pause/resume/seek/volume/stop ada, memakai FFmpeg dan relay loopback. UI handoff/fallback belum terverifikasi dan tidak aktif di produk. Draft yang belum lulus disimpan di `artifacts/native-audio-unverified/`. Lihat [AUDIO-SPIKE.md](AUDIO-SPIKE.md); jangan mengklaim bit-perfect, fallback otomatis, atau kontrol perangkat fisik sudah teruji.
2. **PLY-12 — crossfade.** Dinonaktifkan; jalur shared/gapless tetap dipakai. Tiga pengulangan menghasilkan satu lulus dan dua gagal: A berubah ke B setelah aksi Pause/Stop, tetapi fade 1 detik dan fixture 3 detik tidak membedakan transisi alami sebelum klik dari callback terlambat. Buat reproduksi terkendali dengan bukti waktu sebelum memperbaiki. Perintah dan diff eksperimen tercatat di [CROSSFADE.md](CROSSFADE.md) dan `artifacts/fade-flake-experiment.patch`.
3. **Provider dan penerimaan eksternal.** Community Canvas sudah diimplementasikan dan satu lookup live mengembalikan manifest HTTP 200 serta HEAD `video/mp4` 200. Spotify/Tidal Canvas belum tersedia pada adapter produk. Integrasi layanan berotorisasi, mutasi library/playlist, dan pin akun perlu validasi akun yang diotorisasi. Romanisasi lokal mencakup kana Jepang; layanan lain memerlukan konfigurasi.
4. **Verifikasi final.** Setelah perubahan berikutnya, jalankan cek terarah dan build, lalu suite browser yang relevan dengan server QA milik sendiri. Jalankan smoke native pada binary yang benar. Catat hasil gabungan dan skip dengan jujur; jangan hitung rerun terarah sebagai satu suite gabungan hijau.

Backup restore memakai journal. Tes store mencakup empat titik interupsi dan pemeriksaan secret tetap terpisah; jaminan flush tetap mengikuti filesystem/perangkat Windows. Lihat [CACHE-HISTORY.md](CACHE-HISTORY.md).

## Batas lanjutan

- Gunakan batas tiga percobaan per gejala pada fiz-mode. Untuk gejala yang sebelumnya mencapai circuit breaker, mulai dari bukti atau hipotesis baru, bukan pengulangan buta.
- Pertahankan login Google dan Last.fm. Jangan menghapus, membaca, atau menimpa profil utama untuk QA; jangan menambahkan output selector atau membungkus YouTube Music web sebagai UI produk.
- Source BitChord adalah referensi. Jangan mengklaim provider atau fitur akun terverifikasi hanya dari source statis, fixture, build, atau HTTP 200.
- Riwayat detail dan hash binary lama tetap ada di tracker dan dokumen terkait. Jangan mengulang inventaris, download, atau baseline yang sudah diterima tanpa regresi baru.
