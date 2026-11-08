# Brief implementasi lanjutan

Keputusan 2026-11-08. Baca file ini, FEATURE-TRACKER.md dan checkpoint terbarunya setelah compaction, lalu buka baris fitur terkait di BITCHORD-NEXT.md. Jangan mengulang interview atau inventaris. User meminta langsung implementasi/integrasi. Pin Listen again dikerjakan **paling akhir**.

## Acuan dan batas

- BITCHORD-NEXT.md memuat 46 pilihan dan briefing rinci, termasuk deskripsi tiap fitur; FEATURE-TRACKER.md mencatat status eksekusi, bukan daftar ide.
- Wails/Go/custom React/Mantine tetap digunakan. BitChord adalah referensi perilaku yang dipin, bukan komponen siap port. Jangan memasukkan dependency Android/extension seluruhnya.
- Impeccable dilepas dari workflow dan metadata proyek atas permintaan pengguna. Jangan menjalankannya, memperbaiki sidecar atau menjadikannya approval gate.
- Jangan membaca/mengubah profil nyata untuk QA. Gunakan artifacts/* dan proses QA milik sendiri. Jangan menguji soak panjang lagi; sudah diterima pengguna. Penerimaan akun/media key sebelumnya tetap berlaku.
- Dokumentasikan hasil tes dan keterbatasan runtime dengan jujur. Jangan mengubah status semua fitur menjadi selesai karena build sukses. Jangan menghapus pilihan pengguna saat merapikan tracker.

## Produk yang dituju

CAT sesuai pilihan. LIB CRUD/sorting sesuai pilihan; LIB-09 membaca pin Listen again akun, bukan daftar lokal baru. PLY shuffle, repeat, queue bertingkat, deduplikasi rekomendasi dan crossfade; urutan preload/gapless mengikuti urutan efektif. Repeat-one hanya akhir alami; Next manual tetap maju. Simpan preferensi, restore paused.

AUD hanya exclusive Windows dan panel nerd; tidak ada lossless/source manager/alignment baru. Exclusive tidak otomatis berarti bit-perfect. Bedakan format sumber, decoded audio dan output. Tampilkan batas DSP/crossfade jika jalur exclusive belum mendukung.

LYR seluruh sembilan pilihan. ART seluruh pilihan dengan dua mode: penuh seperti YouTube Music (artwork/Canvas besar, Up next/Lyrics) dan ringkas seperti Spotify (browsing + sidebar Now Playing). Comments/Related dilewati. Bar kontrol bawah bersama selalu ada, pindah mode tidak restart audio. Fullscreen masuk ART. Palet seluruh aplikasi dari artwork, material Apple Music/liquid glass, kontrol cepat. Cover HQ dicocokkan rilis, dimuat asinkron; Canvas gagal kembali cover statis. Clock tetap sticky, carousel tanpa animasi/snap.

DWN-09 cache disk audio/gambar dengan max size, pemakaian dan clear terpisah. LRU dipilih; byte/range/partial harus benar dan aktif tidak dievikt. Cache harus mengurangi request ulang; tidak otomatis menambah download manager. INT dan STA mengikuti pilihan.

## Urutan kerja

Urutan rinci dan matriks dependency/blocker berada di [IMPLEMENTATION-ORDER.md](IMPLEMENTATION-ORDER.md). Setelah shuffle/repeat: queue/deduplikasi/recovery, spike exclusive, cache/history lokal/schema, katalog/library, fondasi lirik, dua mode player/bahasa/reduce effects, lirik lanjutan, visual/Canvas/HQ, crossfade + exclusive penuh, integrasi, Replay/backup, lalu **LIB-09 terakhir**. Spike exclusive dilakukan awal untuk membatasi risiko bongkar ulang crossfade; history lokal dimulai awal agar Replay punya data.

Urutan dependency boleh disesuaikan untuk integrasi; pin tetap terakhir. Setiap checkpoint mencatat perubahan nyata, tes, binary dan langkah berikutnya. TRACKER.md tetap acuan penerimaan baseline.
