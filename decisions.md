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
