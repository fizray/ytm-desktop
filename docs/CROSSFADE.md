# Shared output crossfade

The backend preference `crossfadeSeconds` accepts zero through twelve seconds. Shared crossfade is enabled with a settings slider; zero uses the supported MediaSource gapless route. Exclusive output does not start a fade. The continuity fix and native evidence below describe the current build. Earlier quarantine notes record the investigation history.

The isolated fixture's earlier `[true, false]` result after Pause led to guards against starting a fade without playback intent, restarting an active fade, and leaving a delayed spare-element `play()` running after a generation change. Those guards passed their targeted checks, but they do not establish Pause/Stop handoff safety.

On 2026-11-09, `npx playwright test e2e/extended-features.spec.ts --grep "pause and Stop during crossfade" --repeat-each=3 --reporter=list --output=../artifacts/fade-flake-repro3` produced 1 pass and 2 failures: Gapless A was visible before the action, then Gapless B was visible after Pause/Stop and 1.2 seconds. This is timing-confounded by the one-second fade and three-second fixture: it does not distinguish a stale callback after cancellation from normal fade completion while the click is processed. Crossfade tests are skipped until a controlled reproduction resolves that distinction. Gapless, repeat, and shuffle behavior remain enabled. Physical output timing and Windows mixer behavior have not been measured.

## Pickup 2026-11-11: crossfade unquarantined

Crossfade shared kembali aktif; preferensi dipertahankan dan slider 0–12 detik tersedia. Output exclusive menolak start crossfade. Fixture pembatalan kini memakai audio Opus 20 detik, fade 8 detik dan HTTP Range. Diagnosis aktual: server fixture lama tidak mendukung seek (seekable end 0), sehingga seek ke 12.1 kembali ke awal. Setelah server mendukung 206/Range, handoff, Pause/Stop (ditunggu melewati durasi fade), seek dan Next lulus. Tidak mengubah profil pengguna.

Frontend unit 21/21 dan production build lulus; go test ./..., go vet ./... dan Windows build lulus. Build: build/bin/ytmusic-desktop-crossfade.exe, SHA256 9CDA358983664F418DE94155FB4C01A94D48E4BA62E14F5F2064A1896CE99BC4. Native smoke 4/4, nol page errors, fixture muted pada profil terisolasi: artifacts/roadmap-native-2026-11-11T111638-013Z-11584.json. Native smoke memakai crossfade default off dan bukan bukti output fisik atau fade native.

Tes browser crossfade awal 3/3 lulus. Regresi gabungan tercatat setelah run selesai di CROSSFADE.md. PLY-12 tetap CHECK sampai pemeriksaan timing/output native yang sesuai. Pernyataan karantina pada checkpoint lama di atas adalah riwayat, digantikan catatan ini. Goal keseluruhan belum selesai: validasi akun/provider, output fisik dan audit CHECK lain masih diperlukan.

Regresi gabungan 2026-11-11: 15/15 passed (crossfade, extended-features, gapless, repeat), 0 skip, 0 gagal. Browser memakai API/media fixture; /api/native-media mengeluarkan proxy ECONNREFUSED karena backend browser tidak dijalankan. Pemeriksaan native-media terpisah ada pada native smoke yang lulus. Tidak mengklaim pengujian akun/provider atau hardware dari hasil browser.

## Continuity fix 2026-11-11

Tes handoff diperketat dengan fixture 20 detik/fade 8 detik. Sebelum fix gagal: posisi B 0.093481 detik setelah overlap; effect pemilihan lagu memuat ulang stream B. Handoff sekarang memakai elemen audio B yang sudah berjalan dan memulai reporting satu kali dari effect yang sama. Tes memastikan posisi B >7 detik, resolve B tepat sekali dan start A/B tepat satu per lagu. Tes tersebut gagal sebelum dan lulus sesudah patch.

Regresi browser crossfade/extended-features/native-audio: 9/9 lulus. Frontend unit 21/21, production build, go test ./... dan go vet ./... lulus. EXE terbaru build/bin/ytmusic-desktop-crossfade.exe SHA256 FBE3BB469EBBC1C1C6BEA4D7572C057E989358C61BAC785825256759D85C7D76 menggantikan hash checkpoint sebelumnya.

Native WebView2 crossfade aktif (YTM_TEST_CROSSFADE=1): 6/6 checks lulus, nol page errors, dua playback starts, overlap dua elemen dan posisi B >7 detik; Stop menghentikan keduanya. Bukti artifacts/roadmap-native-2026-11-11T112025-285Z-24180.json. Ini fixture Opus lokal muted, tanpa akun/provider dan tanpa pengukuran output fisik. Preload C mendapat 404 dari fixture; uji ini membuktikan handoff A ke B saja. PLY-12 tetap CHECK untuk output fisik dan penerimaan lebih luas; goal keseluruhan aktif.
