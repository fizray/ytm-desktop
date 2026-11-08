# Gapless dan clock header, 2026-11-08

Build `build/bin/ytmusic-desktop-gapless.exe`, SHA256 `0623985483ACFB3F3C4452C9C504AF5F34F1827B3AFFF1C68F97159505126DA0`.

## Perilaku

WebM/Opus dengan MIME/channel/sample rate yang sama menggunakan satu MediaSource/SourceBuffer dalam mode sequence. Lagu berikutnya masuk timeline sebelum akhir lagu aktif; perpindahan queue/metadata tidak pause, mengganti src atau memanggil play lagi. Reporting memakai waktu relatif per lagu dan final tick sebelum start lagu berikutnya. Manual Next bisa memakai tiket yang sudah diresolve sebelum buffer berikutnya siap. Radio/autoplay diperpanjang lebih awal agar rekomendasi bisa dipreload.

Buffer diisi per potongan 64KiB, sekitar 45 detik di depan playhead dan membuang data sekitar 20 detik ke belakang. Ini menghindari QuotaExceededError yang ditemukan pada prototipe membuffer penuh dua lagu panjang. Batas file 40MiB; format/config berbeda, error atau seek di luar rentang yang sudah dibuffer kembali ke streaming biasa. Background preload tidak memulai reporting/scrobble. Queue yang diubah membuang audio masa depan yang sudah usang. Tidak menambahkan crossfade, silence trimming, file unduhan atau dependency decoder.

Relay media memberi CORS hanya kepada origin aplikasi/QA yang sudah dipercaya; Host/tiket/range validation tetap berlaku. Tidak mengekspos API akun atau credentials melalui relay.

Clock lokal HH:mm:ss berada di tengah header yang tetap di luar scroll konten. Komponen terpisah mencegah update jam merender ulang player setiap detik. Update juga pada focus/visibility, tooltip tanggal, tanpa animasi atau aria-live per detik. Screenshot desktop/900px diperiksa.

## Bukti

- `go test ./...`, `go vet ./...`, TypeScript/Vite build dan 5 queue unit tests lulus. Build masih memberi warning bundle sekitar 575kB.
- 20 Playwright tests lulus: 7 gapless/clock, 9 buffering/retry/media/seek, 3 carousel dan 1 account-like fixture. Termasuk tiga track satu elemen, output PCM, final report relatif, pause/seek/manual Next, tiket preload belum siap, penghapusan lagu mendatang, fallback format dan autoplay awal.
- Native WebView2 `frontend/e2e/gapless-native.mjs`: tiga fixture Opus 48kHz, satu playing dan hanya satu ended di akhir seluruh rangkaian. Output decoder ditangkap lewat graph Web Audio test-only dengan sink senyap. Max silent run internal 5 sampel = 0.1042ms, tanpa gap diam antartrack. `artifacts/gapless-native.json`; screenshots `gapless-clock-native.png` dan `gapless-clock-native-narrow.png`.
- Native stream publik `frontend/e2e/gapless-live.mjs`: Get Lucky -> Get Lucky Radio Edit, satu elemen dan src MSE tetap; tidak ada waiting/ended/emptied/error di sekitar join; audio terus maju. `artifacts/gapless-live.json`. Prefill dipercepat 16x untuk mencapai jendela buffer tanpa soak panjang, dikembalikan 1x sebelum seek dua detik dari akhir dan transisi. Tidak memakai akun pengguna.
- Kontrol Windows pada EXE ini: Next/Stop melalui key yang diverifikasi mengarah ke sesi QA. Setelah Stop, Windows memilih sesi lain sehingga helper menolak global key berikutnya. Follow-up memakai API langsung ke judul/artist sesi QA unik: Play/Pause/Play/Previous diterima dan audio maju. `artifacts/media-live.json`, 15 tahap termasuk empat guard/fallback. Tidak mengirim key global ke sesi lain. Ini bukan bukti penuh hardware routing setelah Stop pada build gapless; penerimaan pengguna terhadap BUG-05 sebelumnya tetap berlaku. Tidak mengubah bridge native untuk asumsi baru ini.
- Impeccable detector `[]`; screenshot diperiksa langsung. Tidak ada reviewer independen.

## Batas

Pengukuran PCM memakai tone sintetis hasil ffmpeg libopus, bukan rekaman WASAPI/speaker atau klaim sample-perfect untuk semua encoder/container. Silence bawaan rekaman tidak dipotong. Dua stream publik tidak membuktikan semua konten. Format di luar WebM/Opus tetap memakai jalur streaming/preload sebelumnya. Long playback diterima berdasarkan konfirmasi pengguna dan tidak dijalankan ulang. Profil akun nyata dan proses pengguna tidak disentuh.

Recovery lanjutan (deteksi akses layanan, warning koneksi, retry/backoff ketika lagu selesai) dicatat RECOVERY-02. Penggunaan harian mengikuti konfirmasi sambil jalan. Fitur BitChord selanjutnya ada di BITCHORD-NEXT.md; belum ditambahkan dalam build ini.
