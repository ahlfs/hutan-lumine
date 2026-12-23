# Hutan Lumina — keputusan brainstorming

Status: brainstorming selesai; desain disetujui 2026-12-21. Spec: docs/superpowers/specs/2026-12-21-hutan-lumina-design.md

1. **Tujuan** — Game beneran di web: menu, beberapa level, skor. Bukan cuma showcase pipeline.
2. **Dunia** — Hutan Lumina: makhluk kecil pemijar cahaya di hutan bioluminesen. Palet hijau-ungu gelap + aksen glow cyan/magenta. Orisinal (bukan Mario).
3. **Mekanik inti** — Meter *glow*: tahan tombol untuk menyinari area gelap. Platform + spora tersembunyi muncul; musuh kecil kabur/mati kena cahaya. Satu mekanik utama.
4. **Produksi aset** — Hybrid: agent generate batch pertama di Google Flow (hero idle + 1 background parallax) sebagai proof of pipeline; sisanya user lanjut atau agent lanjut sesuai hasil batch 1.
5. **Cakupan** — 3 level kurva kesulitan: L1 rintangan dasar, L2 area gelap wajib glow, L3 kombinasi + mini-boss. Aset ramping: 2 musuh, 1 spora, 1 tema tile tambahan.
6. **Input** — Keyboard desktop (panah/WASD, Space/Z loncat, tahan X/Shift glow) + tombol virtual sentuh otomatis di mobile; kamera menyesuaikan orientasi. Deteksi via pointer kasar / ukuran layar.
7. **Gagal & skor** — 3 nyawa per level, kena musuh / jatuh = -1 nyawa, habis reset ke awal level, checkpoint tengah level. Skor + rekor top 10 di localStorage, tanpa backend.
8. **Engine** — Phaser 3 + Vite, pixelArt + roundPixels true, bundle statis.
9. **Audio** — Semua prosedural lokal: SFX chip via WebAudio/jsfxr yang di-render jadi file, BGM looping disintesis sendiri. BGM Flow Music jadi opsi gelombang 2 tanpa ubah kode.
10. **Deploy** — Self-host di VPS lewat Caddy subdomain. Domain: `lumina.ahlulfirdaus.cv` (A record ke 49.128.189.1 belum ada — perlu ditambah user). Build disalin ke /srv/hutan-lumina/web.
11. **Bahasa** — TypeScript (strict), Vite, Phaser 3.90, vitest, Playwright.
12. **Dimensi** — Viewport logis 480x270, tile 16 px, hero 32x32 px, palet 16 warna (`#FF00FF` chroma key saat generate).

## Revisi setelah playtest

13. **Hero** — "Penjelajah Lentera" (anak berjubah daun + tongkat lentera), glow bersumber di ujung tongkat dengan falloff bertingkat; ruang gelap dibingkai gua batu; checkpoint berlabel CHECKPOINT + panah.
14. **Nyawa** — ikon hati piksel (full/empty) di HUD, bukan sprite hero.
15. **Cahaya tidak membunuh** — lentera murni penerangan jalan: tidak membekukan, tidak mengkeretkan, tidak melukai musuh (revisi: efek cower/beku dihapus total). Kematian hanya lewat injakan dari atas (slime, moth, tumbuhan 1x; boss 3x). Skor shade dihapus.
16. **Animasi mati** — berbeda per penyebab: slime gepeng, moth berputar jatuh, boss runtuh, pemain terpental (kena musuh) / berputar jatuh (jurang) / rebah lebih lama (game over).
17. **Layar menu** — Preload, Title, Pause, GameOver, LevelClear diberi efek: parallax bergerak, kunang-kunang, halo, panel piksel, partikel, animasi masuk, transisi fade.
18. **Lucky box** — kotak emas solid yang disundul dari bawah (kepala menumbuk sisi bawah). Sekali pakai: hadiah acak berbobot spora 55 / energi +30 30 / hati 15; hati saat nyawa penuh atau energi saat meter penuh diganti skor (300 / 100) agar hadiah tidak terbuang. Setelah disundul frame jadi `used` dan kotak tetap solid.
19. **Musuh lebih banyak + tipe baru** — kepadatan naik: L1 7, L2 11, L3 12 (plus boss). Tipe baru *tumbuhan spora*: diam, menembak spora melengkung ke pemain bila |dx| 24..110 px & |dy| ≤ 96 px, jeda 1,8 dtk, bisa diinjak (mati layu). Musuh & kotak minimal 8–10 tile dari spawn/checkpoint; di L1 semua musuh di luar gua gelap. Slime berbalik di bibir jurang (bukan melangkah ke udara).
20. **Kotak per level** — L1 3, L2 4, L3 4, mengambang 2 tile di atas tanah dengan ruang kosong di atasnya.

21. **Cerita (varian 2 — Jantung yang sakit)** — Anak desa tersesat di hutan bioluminesen berbahaya. Jantung Hutan sendiri yang memanggilnya dengan cahaya, lalu menyandera di dalam pohon. Bos (penjaga bertanduk bermantel lumut) adalah boneka pohon yang menyerang siapa pun yang mendekat — karena itu lentera tidak melukainya. Setelah 3 injakan, jalan ke dalam pohon terbuka. Penyelamatan dilakukan dengan lentera (cahaya yang tidak membakar) supaya akar melepas anak tersebut.
22. **Akhir cerita** — Layar penutup saja (tanpa level epilog): LevelClear level 3 menampilkan adegan penyelamatan (akar terbuka, anak berdiri, lentera menyala, 2–3 baris teks).


23. **Cerita dipasang (mode 1: semua di dalam game + PPT)** — sinopsis emas di layar judul ("JANTUNG HUTAN MEMANGGIL DENGAN CAHAYA."); kartu pembuka `Intro` sebelum level 1 (3 baris, teks diketik, ENTER/SPASI/klik menyelesaikan lalu lanjut, ESC lewati, sekali per sesi); layar penutup level 3 jadi adegan penyelamatan "ANAK ITU PULANG" — ilustrasi pohon Jantung Hutan dengan bukaan akar, anak desa di dalamnya, penjelajah menyinari dengan lentera, tiga baris epilog, total skor, tombol TITLE.

24. **Pengaturan volume suara** — Halaman `Settings` (scene overlay) dibuka dari layar judul (tombol "SETELAN [S]" kanan bawah atau tombol S) dan dari menu jeda (opsi kedua SETELAN). Dua baris: MUSIK dan EFEK SUARA, masing-masing 10 langkah (0 = bisu, default 10/10). Keyboard: ATAS/BAWAH pilih baris, KIRI/KANAN atur, ESC/ENTER kembali. Sentuh/klik: klik baris + segmen bar atau tombol KEMBALI. Perubahan langsung berlaku (musik lewat fade, SFX seketika) dan tersimpan di localStorage `hutan-lumina.volume.v1`; gain SFX dan BGM dipakai bersama semua scene.

25. **Hitbox mengikuti siluet** — keluhan: kotak fisika terasa lebih besar dari karakter. Penyebab: hero 14x26 di (9,6) mencakup tongkat dan 2 px di bawah sol; slime/moth/plant memakai seluruh frame 24x24 (slime terhitung 8 px di atas kepalanya, moth 6 px di bawah sayapnya). Sekarang hero 12x24 di tengah frame dengan `bottomInset` 1 (kotak = baris 7..30, sol di baris 30), dan musuh memakai bbox siluet frame-nya (slime 18x15 di (3,8), moth 22x18 di (1,1), plant 24x21 di (0,3)) lewat `src/systems/spriteBody.ts`. `Player.respawn` memanggil `body.updateFromGameObject()` setelah `body.reset` agar badan langsung di posisi benar.
