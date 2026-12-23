# Hutan Lumina — Desain (spec)

Tanggal: 2026-12-21
Status: disetujui untuk masuk tahap rencana implementasi
Domain: https://lumina.ahlulfirdaus.cv
Repo kerja: /root/workspace/hutan-lumina

## 1. Tujuan

Game platformer 2D pixel-art orisinal yang bisa dimainkan langsung di browser (desktop + mobile):
3 level dengan kurva kesulitan, mekanik inti "glow", skor + rekor lokal. Semua aset visual berasal
dari Google Flow (gambar), diolah pipeline lokal menjadi spritesheet siap-engine. Audio disintesis
lokal. Tidak ada backend.

Bukan tujuan: leaderboard online, akun pemain, multiplayer, level editor, komersialisasi.

## 2. Dunia & palet

Hutan Lumina: makhluk kecil pemijar cahaya (hero: "Lumi") di hutan bioluminesen. Orisinal;
mekanik boleh terasa familiar (lari/loncat/stomp) tetapi karakter, nama, dan visual bukan milik
waralaba lain.

Palet terkunci 16 warna (`assets/palette.json`), dipakai untuk prompt Flow dan quantization:

| # | Hex | Peran |
|---|-----|-------|
| 1 | #0b0a14 | bayangan terdalam / outline |
| 2 | #161029 | ungu malam |
| 3 | #241a3d | ungu tengah |
| 4 | #3a2a5c | ungu terang |
| 5 | #0d2b22 | hijau kabut gelap |
| 6 | #17553d | hijau daun gelap |
| 7 | #2f8a54 | hijau daun |
| 8 | #7fd66b | hijau sorot |
| 9 | #35c7c0 | cyan glow |
| 10 | #8ff5e0 | cyan terang |
| 11 | #d6fbf2 | cyan hampir putih |
| 12 | #5c1f4f | magenta gelap |
| 13 | #b83a8f | magenta |
| 14 | #ff7ad9 | magenta terang |
| 15 | #f2c14e | kuning hangat (skor, spora) |
| 16 | #fff3c4 | putih hangat (highlight) |

Chroma key untuk generate: `#FF00FF` (solid, tanpa bayangan tanah, tanpa teks).

## 3. Mekanik inti

### 3.1 Gerak dasar
- Viewport logis 480x270 px, tile 16 px, hero 32x32 px (hitbox 12x24 di tengah frame,
  dasar 1 px di atas dasar frame supaya sol sepatu tepat menapak; revisi 2026-12-23:
  sebelumnya 14x26 yang melewati tongkat dan 2 px di bawah kaki. Hitbox musuh mengikuti
  bbox siluet frame-nya: slime 18x15 di (3,8), moth 22x18 di (1,1), plant 24x21 di (0,3)).
  Kamera mengikuti hero dengan deadzone, clamp ke batas level.
- Lari: akselerasi 900 px/s², kecepatan maks 110 px/s, gesekan 1200 px/s².
- Loncat: kecepatan awal -235 px/s, gravitasi 620 px/s², variabel (lepas tombol memotong rise).
  Coyote time 100 ms, jump buffer 120 ms.
- Stomp: mendarat di atas musuh (velocity.y > 0 dan kaki di atas midline musuh) membunuh musuh
  dan memantul -160 px/s; kontak dari samping = kena (kecuali sedang invulnerable).
- Jatuh ke bawah batas level = kehilangan 1 nyawa dan respawn di checkpoint.

### 3.2 Glow (satu-satunya mekanik khusus)
- Meter `energy` 0..100, mulai 100. Tahan tombol glow: drain 25/s; lepas: regen 10/s.
- Radius cahaya: 0 → 96 px dalam 0.2 s (lerp), memudar 0.15 s saat dilepas. Butuh `energy > 0`;
  di 0 glow mati paksa sampai regen ≥ 10 (histeresis, mencegah flicker).
- Efek:
  - **Area gelap**: render texture hitam di atas dunia (di bawah HUD) dengan blend `ERASE`;
    lingkaran glow menggerus kegelapan. Gelap hanya ada di zona yang ditandai di level.
  - **Tile reveal**: tile bertanda `R` solid hanya selama berada di dalam radius glow aktif;
    di luar itu non-solid dan digambar sebagai siluet gelap.
  - **Spora**: entity `spore` di area gelap hanya tampak + bisa diambil saat terkena glow
    (di luar itu tak terlihat dan tak collide). Memberi +100 skor dan +20 energy.
  - **Musuh shade**: butuh 0.35 s kumulatif berada dalam radius glow untuk "kabur" (mati,
    +150 skor, tanpa kontak). Timer reset kalau keluar radius.
  - **Mini-boss (L3)**: butuh 3 hit glow; tiap hit = berada 0.8 s kumulatif dalam radius.
    Boss menembakkan proyektil spora gelap lambat (60 px/s) saat cooldown 2.5 s.
- Indikator: bar energy di HUD + pinggir layar sedikit cyan saat glow aktif.

### 3.3 Nyawa, checkpoint, skor
- 3 nyawa per level. Kena musuh / jatuh = -1 nyawa, respawn di checkpoint terakhir dengan
  invulnerability 1.5 s (kedip). Nyawa habis → GameOver → retry level (skor level direset).
- Checkpoint: entity `checkpoint`, aktif saat disentuh; midpoint tiap level.
- Skor: spora 100, musuh stomp 100, shade 150, boss 1000, sisa nyawa 500/orang saat level clear.
- Rekor: top 10 per level disimpan di `localStorage` key `hutan-lumina.records.v1`
  (nama opsional maks 12 karakter, default "ANON"), plus total skor campaign.

## 4. Konten

| Level | Panjang (tile) | Tema | Fokus |
|-------|---------------|------|-------|
| L1 Hutan Tepi | ~220 x 34 | hutan terang | rintangan dasar, tutorial glow (3 spora terbuka, 2 area gelap kecil) |
| L2 Gua Lumut | ~260 x 40 | gua | area gelap wajib glow, platform reveal, platform bergerak |
| L3 Jantung Hutan | ~300 x 40 | hutan dalam + gua | kombinasi, mini-boss di akhir, portal penutup |

Entity yang dipakai: `player_start`, `spore`, `spore_hidden` (butuh glow), `enemy_slime`
(patroli darat), `enemy_moth` (terbang pola sinus), `boss`, `checkpoint`, `goal_portal`,
`platform_move` (horizontal/vertikal), `hazard_thorn` (statis), `sign` (teks tutorial).

Aset final minimum: hero sheet (idle 4, run 6, jump 2, fall 1, hurt 1, glow 2), slime (walk 4),
moth (fly 4), spora (spin 4), boss (idle 2, hurt 2), portal (loop 4), 3 layer parallax
(far/mid/near), tile ground/brick/decoration, font bitmap (pixel, 5x7 atau 8x8).

## 5. Format level

Level ditulis sebagai data TS di `src/levels/level1.ts` dst:

```ts
export const level1: LevelData = {
  name: 'Hutan Tepi',
  width: 220, height: 34, tile: 16,
  palette: 'lumina16',
  rows: [ /* string[] panjang width, karakter: '#' solid, '=' one-way, 'R' reveal, '.' kosong,
             '^' thorn */ ],
  entities: [ { type: 'spore', x: 42, y: 12 }, ... ],
  darkZones: [ { x: 90, y: 0, w: 40, h: 34 } ],
  music: 'bgm_forest',
};
```

Aturan: lebar tiap baris = width; `rows` index 0 = langit; gameplay y ke bawah.
Loader membuat tilemap collider dari `#`, one-way dari `=`, dan menaruh entity.

## 6. Arsitektur teknis

Stack: Phaser 3.90.x, Vite 7, TypeScript 5.x (strict), vitest + jsdom untuk unit test logika,
Playwright (Chromium lokal) untuk verifikasi runtime di browser. Tanpa dependensi runtime lain.

```
hutan-lumina/
  package.json  vite.config.ts  tsconfig.json  index.html
  assets/flow/prompts.md          # daftar prompt generate
  assets/flow/palette.json        # 16 warna
  assets/raw/                     # hasil unduhan Flow (tidak di-commit-kan bila besar)
  tools/asset_pipeline/           # python: chroma, quantize, pack, contact sheet
  tools/audio_synth/              # node: render wav SFX + BGM
  public/assets/sprites/*.png|json
  public/assets/audio/*.wav
  src/main.ts
  src/config.ts                   # konstanta tuning (semua angka 3.1-3.3)
  src/scenes/Boot.ts Preload.ts Title.ts Game.ts HUD.ts Pause.ts GameOver.ts LevelClear.ts
  src/systems/Player.ts Glow.ts Enemy.ts InputMap.ts AudioBus.ts Records.ts LevelLoader.ts
  src/levels/level1.ts level2.ts level3.ts index.ts
  src/levels/schema.ts
  tests/*.test.ts
  scripts/deploy.sh
  docs/superpowers/specs/  docs/superpowers/plans/
```

Prinsip: logika yang bisa diuji tanpa Phaser (parse ASCII level, respawn/nyawa/skor, rekor,
energy/histeresis glow) ditaruh di fungsi murni terpisah dan diuji vitest. Scene Phaser tipis.

Phaser config: `type: AUTO`, `pixelArt: true`, `roundPixels: true`, `scale: { mode: FIT,
autoCenter: CENTER_BOTH, width: 480, height: 270 }`, `physics: { default: 'arcade', arcade: {
gravity: { y: 0 }, debug: false } }` (gravitasi diatur per-player dari config supaya bisa tuning).

Deteksi sentuh: `window.matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window`
→ tombol virtual (kiri, kanan, loncat, glow) dengan multi-touch: `pointerdown/up` per tombol,
Phaser `addPointer(2)` minimal. Saat orientasi potret, canvas tetap FIT; tombol ditata di
bawah kiri/kanan dan tidak menutupi 40% tengah.

Hook verifikasi: `window.__hutan = { scene, player, state }` di mode `?debug=1` (dan selalu saat
`import.meta.env.DEV`), diekspos untuk Playwright: `getState(): { x, y, energy, lives, score,
level, sceneKey, glowOn }`.

## 7. Pipeline aset Flow → game

Batch 1 (agen): hero idle (1 frame 32x32 bersih + contact sheet) dan 1 layer parallax far
(480x270 → 960x270 buat scroll). Bukti bahwa pipeline end-to-end menghasilkan sprite bersih.

Langkah pipeline (script python di `tools/asset_pipeline/`, venv uv dengan Pillow + numpy):

1. `chroma.py` — flood fill dari tepi pada piksel dekat #FF00FF (jarak RGB < 90), plus connected
   components area ≥ 20 untuk lubang tertutup; color unmix: `alpha = clamp((chroma - c)/(chroma -
   key), 0, 1)` agar fringe tidak magenta; simpan RGBA.
2. `quantize.py` — crop bbox alpha, nearest-neighbor ke skala target (rasio integer: 1 gambar
   Flow ~ 1024 → downscale ke 32/48/64), quantize ke 16 warna palet tanpa dithering, alpha
   threshold keras (≥128 → 255, else 0), palette snap.
3. `pack.py` — susun frame ke grid tetap (frameW x frameH), tulis atlas PNG + manifest JSON
   (`frames: { idle_0: {x,y,w,h}, ... }`, origin, hitbox saran).
4. `contact_sheet.py` — render sheet di atas latar gelap + terang untuk inspeksi manual.

Konsistensi: ingredient/reference Flow = frame yang sudah disetujui; palette snap memaksa warna
sama; semua hero frame di-anchor baseline kaki (deteksi baris alpha terbawah, sejajar).

Tile & font: tidak dari Flow. Tileset ground/brick/decoration digambar programatik dengan palet
yang sama (script python, grid 16 px). Font bitmap: `fonts` 5x7 digambar programatik atau pakai
aset public domain (OFL) dan di-quantize ke palet.

Audio: `tools/audio_synth/` Node script menulis WAV 44.1 kHz mono 16-bit: SFX `jump, land, glow_on,
glow_off, spore, stomp, hurt, death, checkpoint, portal, boss_hit, ui_move, ui_confirm` (durasi
0.08–0.5 s, square/triangle + envelope), BGM `bgm_forest` (L1, ~32 s loop), `bgm_cave` (L2,
~36 s loop), `bgm_boss` (L3, ~40 s loop) dengan pola arpeggio + bass + pad. Semua deterministik
(seed tetap), di-commit hasilnya di `public/assets/audio/`.

## 8. UI/Scenes

- Title: judul, "MULAI", pilih level (yang sudah terbuka), rekor terbaik, kredit aset.
- HUD: 3 ikon nyawa, bar energy glow, skor, nama level, tombol pause.
- Pause (ESC): lanjut, ulang level, kembali ke title.
- GameOver: skor akhir, rekor, retry / title.
- LevelClear: rincian skor (spora, musuh, nyawa), lanjut level berikutnya / title.
- Teks UI bahasa Indonesia, font bitmap yang sama.

## 9. Deploy

- `npm run build` → `dist/`; `scripts/deploy.sh` menyalin ke `/srv/hutan-lumina/web` (Caddy
  jalan sebagai user `caddy`, root tidak bisa menembus `/root`), backup Caddyfile, menambah blok
  site untuk `lumina.ahlulfirdaus.cv` (root /srv/hutan-lumina/web, file_server, index no-cache,
  `/assets/*` immutable, encode zstd gzip, security headers, log terpisah), `caddy validate` lalu
  `systemctl reload caddy`.
- Prasyarat DNS: A record `lumina` → `49.128.189.1` (apex sudah ke IP ini; subdomain belum ada).
  Sampai DNS ada, Caddy gagal mendapatkan sertifikat dan situs belum bisa diakses HTTPS — itu
  blocker dari sisi user, bukan kode.
- Verifikasi lokal sebelum deploy: `vite preview --port 4321` (bukan 3000/20128/8900) + Playwright.

## 10. Verifikasi (acceptance)

Otomatis:
1. Unit test vitest lulus: parse level (validasi lebar baris, entity valid), energy/histeresis,
   nyawa/respawn/skor, records top-10, tile reveal radius.
2. `npm run build` sukses, `tsc --noEmit` bersih.
3. Playwright terhadap build/preview: title tampil; klik MULAI → Game; hero bisa bergerak kanan
   (x bertambah) dan loncat (y naik lalu kembali ke tanah); tahan glow → energy turun, `glowOn`
   true; spora terkumpul menaikkan skor; kena musuh menurunkan nyawa; level clear menampilkan
   LevelClear; rekor tersimpan di localStorage; layout 390x844 (mobile) menampilkan tombol virtual,
   layout 1280x720 tidak.
4. Kontak aset: setiap file di `public/assets/sprites` dan audio ada di manifest; tidak ada placeholders.

Manual/visual: contact sheet tiap spritesheet (hero, slime, moth, spora, boss, portal) + screenshot
game di 480x270 (diperbesar 2x) untuk cek readability.

## 11. Risiko & mitigasi

- Output Flow tidak konsisten antar generate → palette snap + reference frame + prompt pack ketat.
- Video Flow untuk animasi → ditunda; batch 1 dan seterusnya pakai gambar (Nano Banana gratis),
  animasi dibuat dari variasi prompt pose / programatik. Hemat kredit.
- Asset Flow bisa jelek untuk sprite kecil → batch 1 proof; kalau gagal, fallback: gambar
  programatik/pixel manual dari palet yang sama (kualitas turun tapi game tetap rilis).
- DNS subdomain belum ada → deploy menunggu; verifikasi lokal tidak terblokir.
- Lisensi output Flow untuk publikasi → cek terms Google sebelum publikasi luas; kredit di Title.

## 12. Konfirmasi yang sudah masuk

TypeScript dipilih; domain `lumina.ahlulfirdaus.cv`; viewport 480x270, tile 16, hero 32x32;
semua keputusan 1-10 di `decisions.md` berlaku.

## 13. Revisi pasca-playtest (2026-12-22)

- **Hero** — diganti "Penjelajah Lentera" (anak berjubah daun bertongkat lentera). Sumber cahaya di ujung tongkat dan mengikuti arah hadap; glow memakai cincin erase bertingkat sehingga gua tetap gelap dengan lingkaran kecil di sekitar lentera.
- **Ruang gelap** — darkZone dibingkai gua batu (atap + dinding) alih-alih kotak gelap di hutan terbuka. Checkpoint memakai label `CHECKPOINT` + panah di atasnya, memudar setelah aktif.
- **Cahaya murni penerangan jalan** — cahaya lentera tidak membunuh, tidak membekukan, dan tidak mengkeretkan musuh (revisi 2026-12-23: reaksi `cower`/`frozen`/`boss_hurt` saat tersinari dihapus — slime tetap patroli, moth tetap terbang, boss tetap menembak saat tersinari). Semua kematian lewat injakan dari atas: slime/moth 1x, boss 3x (`bossHits`) dengan jeda kebal 340 ms. Boss memakai hitbox punggung 40x30 di bawah tanduk (baris 16..46 frame) supaya garis injak 32 px di atas tanah terjangkau loncatan (apex ±44 px). Skor `shade` dihapus.
- **Nyawa** — ikon hati piksel (`heart` frame `full`/`empty`) di HUD; hati pecah (kilat pink + pop) saat nyawa berkurang.
- **Animasi mati** — sesuai penyebab, direncanakan di `src/systems/deathPlan.ts` (diuji vitest) dan dijalankan `deathFx.ts`:
  - slime diinjak → kilat putih, gepeng (scaleX 1.45 / scaleY 0.18), partikel, pudar;
  - moth diinjak → kilat, berputar dan melayang jatuh;
  - boss diinjak 3x → goyang, kilat, runtuh (1.15 s);
  - pemain: `hit` terpental kecil lalu pudar (0.52 s), `fall` berputar jatuh + pudar (0.46 s), `gameover` terpental lalu rebah lebih lama (0.9 s, `TUNING.gameOverDelayMs`).
- **Layar menu** — Preload dua fase (lentera prosedural + bar progres + tips acak), Title (parallax bergerak + drift sinus, kunang-kunang, halo judul, kartu level berbingkai, panah seleksi, entrance stagger, fade masuk/keluar), Pause/GameOver/LevelClear (panel piksel, vignette, partikel, reveal bertahap). Tekstur efek procedual dibuat runtime (`src/ui/fx.ts`): `fx_halo`, `fx_dot`, `fx_pixel` (3x3), `fx_vignette`, `fx_shade`.
- **Aset tambahan** — `heart.png` (2 frame 16x16), hero `die_0`/`die_1`, slime `cower_0`/`cower_1`; generator programatik + validasi palet tetap lulus.
