# Hutan Lumina Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Platformer pixel-art orisinal "Hutan Lumina" (Phaser 3 + TypeScript) dengan 3 level, mekanik glow, skor lokal, aset dari Google Flow lewat pipeline lokal, dan deploy statis di lumina.ahlulfirdaus.cv.

**Architecture:** Logika yang bisa diuji (parse level ASCII, energy/histeresis, nyawa/respawn/skor, rekor) berupa fungsi murni di `src/systems` dan `src/levels`, diuji vitest tanpa Phaser. Scene Phaser tipis memakai fungsi itu. Aset dibuat lewat dua jalur: programatik (tileset, font, fallback sprite) dan pipeline Flow (chroma → quantize → pack → contact sheet). Audio disintesis Node. Build statis disajikan Caddy.

**Tech Stack:** Phaser 3.90, Vite 7, TypeScript 5 strict, vitest + jsdom, Playwright (Chromium), Python (uv venv, Pillow, numpy), Node script WAV synth, Caddy.

**Spec:** `docs/superpowers/specs/2026-12-21-hutan-lumina-design.md`

## Global Constraints

- Viewport logis 480x270, tile 16 px, hero 32x32 px, pixelArt + roundPixels true, scale FIT + autoCenter CENTER_BOTH.
- Palet 16 warna di `assets/flow/palette.json` (lihat spec §2). Chroma key #FF00FF.
- Semua angka tuning hidup di `src/config.ts` (`TUNING`), tidak ada magic number di scene.
- Logika murni dilarang mengimpor `phaser`; scene dilarang menghitung skor/nyawa sendiri.
- Bahasa UI: Indonesia.
- Port dev/preview: 4321 atau 5174 (JANGAN 3000, 20128, 3035, 8900).
- Node 26.13, npm 11.20, pnpm 12.23 tersedia; Python pakai uv venv (PEP 668).
- Tidak ada placeholder: setiap sprite/audio yang di-load harus ada file nyata di `public/assets`.
- Commit kecil per langkah; pesan `feat:`, `test:`, `chore:`.

---

### Task 1: Scaffold proyek + config

**Files:**
- Create: `package.json`, `tsconfig.json`, `vite.config.ts`, `index.html`, `.gitignore`, `src/config.ts`, `src/palette.ts`
- Test: `tests/config.test.ts`

**Interfaces:**
- Produces: `src/config.ts` → `VIEW`, `TILE`, `HERO`, `TUNING` (objek `as const` berisi semua angka spec §3), `SCORE`.
- Produces: `src/palette.ts` → `PALETTE: readonly string[]` (16 hex, urutan spec §2).

- [ ] **Step 1: Init repo dan dependensi**

```bash
cd /root/workspace/hutan-lumina
git init -b main
npm init -y
npm i phaser@3.90.0
npm i -D vite@^7 typescript@^5.6 vitest@^3 jsdom @types/node
```

- [ ] **Step 2: Tulis `tsconfig.json`, `vite.config.ts`, `index.html`, `.gitignore`**

`tsconfig.json`: `target ES2022`, `module ESNext`, `moduleResolution bundler`, `strict true`, `noUnusedLocals true`, `types: ["vite/client"]`, `include: ["src", "tests"]`.
`vite.config.ts`: `import { defineConfig } from 'vite'; export default defineConfig({ base: './', build: { outDir: 'dist', assetsInlineLimit: 0 }, test: { environment: 'jsdom' } });` (tambah `/// <reference types="vitest" />` di atasnya agar `test` valid).
`index.html`: `<div id="game"></div>`, `<script type="module" src="/src/main.ts"></script>`, meta viewport `width=device-width,initial-scale=1,user-scalable=no`, style `html,body{margin:0;background:#0b0a14;overflow:hidden;height:100%}` + `#game{width:100vw;height:100vh}`.
`.gitignore`: `node_modules`, `dist`, `.venv`, `assets/raw/`, `tools/**/.venv`, `test-results`, `playwright-report`.

- [ ] **Step 3: Test gagal untuk config**

```ts
// tests/config.test.ts
import { describe, it, expect } from 'vitest';
import { VIEW, TILE, HERO, TUNING, SCORE } from '../src/config';
import { PALETTE } from '../src/palette';

describe('config', () => {
  it('dimensi sesuai spec', () => {
    expect(VIEW).toEqual({ w: 480, h: 270 });
    expect(TILE).toBe(16);
    expect(HERO).toBe(32);
  });
  it('tuning inti', () => {
    expect(TUNING.glowDrain).toBe(25);
    expect(TUNING.glowRegen).toBe(10);
    expect(TUNING.glowRadius).toBe(96);
    expect(TUNING.maxLives).toBe(3);
    expect(SCORE.spore).toBe(100);
    expect(SCORE.boss).toBe(1000);
  });
  it('palet 16 warna unik', () => {
    expect(PALETTE).toHaveLength(16);
    expect(new Set(PALETTE).size).toBe(16);
  });
});
```

- [ ] **Step 4: Jalankan, pastikan gagal**

Run: `npx vitest run tests/config.test.ts` → FAIL (module not found).

- [ ] **Step 5: Implementasi `src/config.ts` dan `src/palette.ts`**

```ts
// src/config.ts
export const VIEW = { w: 480, h: 270 } as const;
export const TILE = 16;
export const HERO = 32;
export const TUNING = {
  runAccel: 900, runMax: 110, drag: 1200, gravity: 620, jump: 235, jumpCut: 0.45,
  coyoteMs: 100, jumpBufferMs: 120,
  stompBounce: 160, hitbox: { w: 14, h: 26 },
  glowDrain: 25, glowRegen: 10, glowRadius: 96, glowOnMs: 200, glowOffMs: 150, glowRestartAt: 10,
  shadeKillMs: 350, bossHitMs: 800, bossHits: 3, bossShotSpeed: 60, bossShotCooldownMs: 2500,
  maxLives: 3, invulnMs: 1500, respawnDelayMs: 600, levelClearDelayMs: 800,
} as const;
export const SCORE = { spore: 100, stomp: 100, shade: 150, boss: 1000, lifeBonus: 500 } as const;
```

```ts
// src/palette.ts
export const PALETTE = [
  '#0b0a14', '#161029', '#241a3d', '#3a2a5c',
  '#0d2b22', '#17553d', '#2f8a54', '#7fd66b',
  '#35c7c0', '#8ff5e0', '#d6fbf2', '#5c1f4f',
  '#b83a8f', '#ff7ad9', '#f2c14e', '#fff3c4',
] as const;
```

- [ ] **Step 6: Test lulus, commit**

Run: `npx vitest run` → PASS. `git add -A && git commit -m "chore: scaffold vite+phaser+ts and tuning config"`.

---

### Task 2: Schema & parser level (murni)

**Files:**
- Create: `src/levels/schema.ts`, `src/levels/index.ts` (registry kosong dulu), `tests/level-parse.test.ts`

**Interfaces:**
- Produces:
```ts
export type EntityType = 'player_start'|'spore'|'spore_hidden'|'enemy_slime'|'enemy_moth'|'boss'|'checkpoint'|'goal_portal'|'platform_move'|'hazard_thorn'|'sign';
export interface EntityDef { type: EntityType; x: number; y: number; dx?: number; dy?: number; text?: string; }
export interface DarkZone { x: number; y: number; w: number; h: number; }
export interface LevelData { name: string; width: number; height: number; tile: number; rows: string[]; entities: EntityDef[]; darkZones: DarkZone[]; music: string; }
export type TileKind = 'empty'|'solid'|'oneway'|'reveal'|'thorn';
export interface ParsedLevel { data: LevelData; tiles: TileKind[][]; spawn: { x: number; y: number }; }
export function parseLevel(data: LevelData): ParsedLevel; // throw Error bila rows[].length != width, rows.length != height, atau entity di luar batas
```

- [ ] **Step 1: Test gagal**

```ts
// tests/level-parse.test.ts
import { describe, it, expect } from 'vitest';
import { parseLevel, type LevelData } from '../src/levels/schema';

const base: LevelData = {
  name: 't', width: 5, height: 3, tile: 16, music: 'bgm_forest',
  rows: ['.....', '..R..', '##^#='],
  entities: [{ type: 'player_start', x: 1, y: 1 }, { type: 'spore', x: 3, y: 1 }],
  darkZones: [],
};

describe('parseLevel', () => {
  it('memetakan karakter ke TileKind dan menemukan spawn', () => {
    const p = parseLevel(base);
    expect(p.tiles[1][2]).toBe('reveal');
    expect(p.tiles[2][0]).toBe('solid');
    expect(p.tiles[2][2]).toBe('thorn');
    expect(p.tiles[2][4]).toBe('oneway');
    expect(p.spawn).toEqual({ x: 1, y: 1 });
  });
  it('menolak lebar baris salah', () => {
    expect(() => parseLevel({ ...base, rows: ['....', '.....', '#####'] })).toThrow(/width/);
  });
  it('menolak entity di luar batas', () => {
    expect(() => parseLevel({ ...base, entities: [{ type: 'spore', x: 9, y: 1 }] })).toThrow(/entity/);
  });
  it('menolak tanpa player_start', () => {
    expect(() => parseLevel({ ...base, entities: [{ type: 'spore', x: 1, y: 1 }] })).toThrow(/player_start/);
  });
});
```

- [ ] **Step 2: Run test** → FAIL.

- [ ] **Step 3: Implementasi `src/levels/schema.ts`**

```ts
const CHAR: Record<string, TileKind> = { '.': 'empty', '#': 'solid', '=': 'oneway', 'R': 'reveal', '^': 'thorn' };
export function parseLevel(data: LevelData): ParsedLevel {
  if (data.rows.length !== data.height) throw new Error(`height mismatch: ${data.rows.length} != ${data.height}`);
  const tiles: TileKind[][] = data.rows.map((row, y) => {
    if (row.length !== data.width) throw new Error(`row ${y} width ${row.length} != ${data.width}`);
    return [...row].map((ch, x) => {
      const k = CHAR[ch];
      if (!k) throw new Error(`unknown tile char '${ch}' at ${x},${y}`);
      return k;
    });
  });
  for (const e of data.entities) {
    if (e.x < 0 || e.y < 0 || e.x >= data.width || e.y >= data.height)
      throw new Error(`entity ${e.type} out of bounds at ${e.x},${e.y}`);
  }
  const start = data.entities.find(e => e.type === 'player_start');
  if (!start) throw new Error('level needs player_start');
  return { data, tiles, spawn: { x: start.x, y: start.y } };
}
```

- [ ] **Step 4: Run test** → PASS. **Step 5: Commit** `feat: level schema and ascii parser`.

---

### Task 3: State murni — energy/histeresis, nyawa, skor

**Files:**
- Create: `src/systems/energy.ts`, `src/systems/run.ts`, `tests/energy.test.ts`, `tests/run-state.test.ts`

**Interfaces:**
- Produces:
```ts
// energy.ts
export interface EnergyState { energy: number; on: boolean; locked: boolean; }
export function createEnergy(): EnergyState; // { energy: 100, on: false, locked: false }
export function stepEnergy(s: EnergyState, dtMs: number, wantGlow: boolean): EnergyState; // pure, returns new
// run.ts
export interface RunState { lives: number; score: number; checkpoint: { x: number; y: number } | null; dead: boolean; }
export function createRun(lives?: number): RunState;
export function hit(st: RunState): { state: RunState; gameOver: boolean }; // lives-1, dead=true bila >0; gameOver bila 0
export function respawn(st: RunState, x: number, y: number): RunState; // dead=false, checkpoint update
export function addScore(st: RunState, points: number): RunState;
export function clearBonus(st: RunState): { state: RunState; bonus: number }; // bonus = lives * 500
```

- [ ] **Step 1: Tests gagal**

```ts
// tests/energy.test.ts
import { describe, it, expect } from 'vitest';
import { createEnergy, stepEnergy } from '../src/systems/energy';

it('drain 25/s saat glow, regen 10/s saat lepas', () => {
  let s = createEnergy();
  s = stepEnergy(s, 1000, true); expect(s.energy).toBe(75); expect(s.on).toBe(true);
  s = stepEnergy(s, 1000, false); expect(s.energy).toBe(85); expect(s.on).toBe(false);
});
it('habis → terkunci sampai regen 10', () => {
  let s = createEnergy();
  s = stepEnergy(s, 4000, true); expect(s.energy).toBe(0); expect(s.on).toBe(false); expect(s.locked).toBe(true);
  s = stepEnergy(s, 500, true); expect(s.on).toBe(false); // masih <10
  s = stepEnergy(s, 600, false); expect(s.energy).toBe(10); expect(s.locked).toBe(false);
  s = stepEnergy(s, 100, true); expect(s.on).toBe(true);
});
it('clamp 0..100', () => {
  let s = createEnergy(); s = stepEnergy(s, 99999, false); expect(s.energy).toBe(100);
});
it('spora menambah 20', () => { const s = stepEnergy(createEnergy(), 2000, true); expect(Math.min(100, s.energy + 20)).toBe(100); });
```

```ts
// tests/run-state.test.ts
import { createRun, hit, respawn, addScore, clearBonus } from '../src/systems/run';
it('nyawa berkurang lalu game over', () => {
  let { state, gameOver } = hit(createRun()); expect(state.lives).toBe(2); expect(gameOver).toBe(false);
  ({ state } = hit(state)); ({ state, gameOver } = hit(state)); expect(state.lives).toBe(0); expect(gameOver).toBe(true);
});
it('respawn memakai checkpoint', () => {
  const s = respawn({ ...createRun(), dead: true, checkpoint: { x: 5, y: 6 } }, 5, 6);
  expect(s.dead).toBe(false); expect(s.checkpoint).toEqual({ x: 5, y: 6 });
});
it('skor dan bonus clear', () => {
  const s = addScore(createRun(), 250); expect(s.score).toBe(250);
  const { bonus } = clearBonus(s); expect(bonus).toBe(1500);
});
```

- [ ] **Step 2: Run** → FAIL. **Step 3: Implementasi** (fungsi murni, `stepEnergy` mengembalikan objek baru: clamp energy, `locked` diset true saat energy menyentuh 0 dengan `wantGlow`, dilepas saat energy ≥ `TUNING.glowRestartAt`; `on = wantGlow && !locked && energy > 0`).
- [ ] **Step 4: Run** → PASS. **Step 5: Commit** `feat: pure energy and run state`.

---

### Task 4: Records localStorage

**Files:**
- Create: `src/systems/records.ts`, `tests/records.test.ts`

**Interfaces:**
```ts
export interface ScoreEntry { name: string; score: number; level: string; at: number; }
export const RECORDS_KEY = 'hutan-lumina.records.v1';
export function loadRecords(storage: Storage): Record<string, ScoreEntry[]>;
export function saveScore(storage: Storage, level: string, name: string, score: number): ScoreEntry[]; // urut desc, maks 10
export function bestScore(storage: Storage, level: string): number;
```

- [ ] **Step 1: Test gagal** (pakai `localStorage` jsdom): simpan 12 skor → panjang 10, urut desc, skor rendah terbuang; JSON rusak → `{}` tanpa throw; nama di-trim dan dipotong 12 char, kosong → "ANON".
- [ ] **Step 2–4:** run FAIL → implementasi (try/catch JSON.parse, sort, slice(0,10)) → PASS.
- [ ] **Step 5: Commit** `feat: local records`.

---

### Task 5: Aset programatik (palet) — tile, font, sprite fallback

**Files:**
- Create: `tools/asset_pipeline/.venv/` (uv), `tools/asset_pipeline/common.py`, `tools/asset_pipeline/gen_programmatic.py`
- Output: `public/assets/sprites/tiles.png` + `tiles.json`, `public/assets/fonts/lumina_font.png` + `lumina_font.json`, `hero.png`, `slime.png`, `moth.png`, `spore.png`, `boss.png`, `portal.png`, `checkpoint.png`, `bg_far.png`, `bg_mid.png`, `bg_near.png`, `atlas.json`

**Interfaces:**
- Produces: atlas manifest `public/assets/sprites/atlas.json` dengan struktur `{ "meta": { "tile": 16, "hero": 32, "frameW": 32, "frameH": 32 }, "images": { "hero": { "file": "hero.png", "frames": { "idle_0": { "x":0,"y":0,"w":32,"h":32 }, ... } } } }` — dipakai `Preload` di Task 7.
- Nama frame minimum: `hero: idle_0..idle_3, run_0..run_5, jump_0, jump_1, fall_0, hurt_0, glow_0, glow_1`; `slime: walk_0..walk_3`; `moth: fly_0..fly_3`; `spore: spin_0..spin_3`; `boss: idle_0, idle_1, hurt_0, hurt_1`; `portal: loop_0..loop_3`; `checkpoint: off, on`.

- [ ] **Step 1: Setup venv**

```bash
cd /root/workspace/hutan-lumina/tools/asset_pipeline
uv venv .venv && uv pip install --python .venv/bin/python pillow numpy
```

- [ ] **Step 2: `common.py`** — muat `assets/flow/palette.json` (buat file dengan 16 hex yang sama seperti `src/palette.ts`), helper `nearest_palette(rgb, palette)`, `save_png`, `write_json`, `grid_frames(w,h,fw,fh,names)` menghasilkan dict frame.

- [ ] **Step 3: `gen_programmatic.py`** — gambar tiap aset di grid palet:
  - `hero.png`: 32x32 per frame, 8 kolom; makhluk bulat hijau (#2f8a54 body, #7fd66b sotot, outline #0b0a14) dengan inti glow cyan (#35c7c0 / #8ff5e0) di dada; 4 idle (ping-pong bob 1px), 6 run (kaki ganti), 2 jump, 1 fall, 1 hurt (tint magenta), 2 glow (inti membesar).
  - `slime.png`: 24x24, 4 frame walk (body magenta gelap #5c1f4f, mata #fff3c4).
  - `moth.png`: 24x24, 4 frame sayap cyan.
  - `spore.png`: 16x16, 4 frame kuning #f2c14e dengan halo #fff3c4.
  - `boss.png`: 48x48, 2 idle (mata magenta), 2 hurt.
  - `portal.png`: 32x48, 4 frame cincin cyan berputar.
  - `checkpoint.png`: 16x32, dua state (lampu kuning redup/terang).
  - `tiles.png`: 16x16 grid: `ground_top`, `ground_mid`, `brick`, `oneway`, `reveal_solid`, `reveal_silhouette`, `thorn`, `deco_1..deco_3` — programatik (pola deterministik dengan seed).
  - `bg_far/mid/near.png`: 960x270 layer parallax (far: siluet ungu #161029/#241a3d + bintang cyan; mid: pohon hijau gelap; near: semak #0d2b22).
  - `lumina_font.png`: 5x7 glyph ASCII 32..126, tata 16 kolom; tulis `lumina_font.json` berisi `cellW 6, cellH 8, first 32`.
  - Tulis `atlas.json` lengkap.
- [ ] **Step 4: Run & verifikasi**

Run: `tools/asset_pipeline/.venv/bin/python tools/asset_pipeline/gen_programmatic.py` lalu cek `ls public/assets/sprites` dan validasi dimensi tiap PNG (harus kelipatan frame) + `atlas.json` parse. Semua file < 100 KB agar bundle kecil.
- [ ] **Step 5: Commit** `feat: procedural palette-locked art assets`.

---

### Task 6: Pipeline aset Flow (batch 1 + reusable)

**Files:**
- Create: `tools/asset_pipeline/chroma.py`, `quantize.py`, `pack_flow.py`, `contact_sheet.py`, `tests/test_pipeline.py`
- Create: `assets/flow/prompts.md`, `assets/flow/palette.json`
- Output (setelah batch Flow): `public/assets/sprites/hero_flow.png` + `atlas_flow.json`, `assets/raw/*.png`, `docs/asset-review/batch1.png`

**Interfaces:**
- `chroma.py`: `key_out(img: Image) -> Image` (flood fill tepi + komponen tertutup area ≥ 20 pada jarak RGB < 90 dari #FF00FF; color unmix; alpha 0/255).
- `quantize.py`: `quantize_sprite(img, palette, target_w, target_h) -> Image` (crop bbox, resize NEAREST ke target, quantize tanpa dither, alpha threshold 128).
- `pack_flow.py`: CLI `pack_flow.py --npm raw/a.png --name hero --frame 32x32 --out ... --sheet 8x1` → sheet + contact sheet.

- [ ] **Step 1: Tulis `prompts.md`** — daftar prompt per aset dengan blok tetap: "pixel art game sprite, side view, 32x32 logical size rendered at 1024x1024, crisp hard edges, no anti-aliasing, flat solid magenta background #FF00FF, no shadow, no text, centered, full body", plus deskripsi hero (makhluk kecil bipedal bulat, tubuh hijau lumut #2f8a54 dengan sorot #7fd66b, inti cyan bercahaya di dada, mata kuning #f2c14e, outline gelap #0b0a14), dan daftar pose (`idle`, `run 6 frame`, `jump`, `fall`, `hurt`, `glow`). Untuk background: "wide pixel art parallax background far layer, nighttime bioluminescent forest silhouette, 960x270 composition, palette {hex list}, no characters, no text, seamless horizontal tiling". Cantumkan palet hex di setiap prompt.

- [ ] **Step 2: Tulis test pipeline dengan gambar sintetik** (tanpa butuh jaringan/Flow):

```python
# tests/test_pipeline.py
import numpy as np
from PIL import Image
from chroma import key_out
from quantize import quantize_sprite
PALETTE = ['#0b0a14','#161029','#241a3d','#3a2a5c','#0d2b22','#17553d','#2f8a54','#7fd66b','#35c7c0','#8ff5e0','#d6fbf2','#5c1f4f','#b83a8f','#ff7ad9','#f2c14e','#fff3c4']
def test_key_out_makes_corners_transparent_and_keeps_body():
    arr = np.zeros((64,64,3), np.uint8); arr[:] = (255,0,255)
    arr[20:44,20:44] = (47,138,84)
    out = np.array(key_out(Image.fromarray(arr)))
    assert out[0,0,3] == 0 and out[32,32,3] == 255
    assert tuple(out[32,32,:3]) == (47,138,84)
def test_key_out_unmixes_fringe():
    arr = np.zeros((16,16,3), np.uint8); arr[:] = (255,0,255)
    arr[4:12,4:12] = (47,138,84); arr[6,3] = (150,70,165)  # fringe: blend body+magenta
    out = np.array(key_out(Image.fromarray(arr)))
    assert out[6,3,3] == 255 and out[6,3,0] < 150  # tidak lagi keunguan
def test_quantize_hits_palette_and_target_size():
    arr = np.zeros((200,200,3), np.uint8); arr[:] = (255,0,255)
    arr[50:150,50:150] = (50,140,85)
    rgba = key_out(Image.fromarray(arr))
    out = np.array(quantize_sprite(rgba, PALETTE, 32, 32))
    assert out.shape[:2] == (32,32)
    hexes = set('#' + ''.join(f'{c:02x}' for c in px[:3]) for px in out.reshape(-1,4) if px[3])
    assert hexes <= set(PALETTE)
```

- [ ] **Step 3:** Run `tools/asset_pipeline/.venv/bin/python -m pytest tests/test_pipeline.py` (tambah `pytest` ke venv) → FAIL (import belum ada).
- [ ] **Step 4:** Implementasi `chroma.py`, `quantize.py`, `pack_flow.py`, `contact_sheet.py` sesuai kontrak. Unmix: untuk piksel batas, `a = clamp(255 - min(r,g,b) komponen magenta ... )` — implementasi: `t = clamp((r - g) / (255 - 0), 0, 1)`? Gunakan rumus: fringe = `c = a*body + (1-a)*key`; estimasi `a` dari kanal hijau: `a = 1 - g/255` untuk body yang g-nya rendah? Lebih aman: `a = clamp(max(|r-g|,|b-g|) ... )`. Implementasi konkret: karena body palet punya g > r dan magenta punya g ≪ r, hitung `a = clamp((bodyG_est + ...))` — pakai pendekatan standar: `a = clamp((r - g) / 128, 0, 1)` dibalik untuk magenta-dominant: `a = 1 - clamp((r - g) / 255, 0, 1)` lalu `rgb = (c - (1-a)*key)/a` clamp 0..255, dengan `a<0.1 → alpha 0`.
- [ ] **Step 5:** PASS, commit `feat: flow asset pipeline (chroma, quantize, pack, contact sheet)`.

- [ ] **Step 6 (setelah browser Flow siap):** jalankan generate batch 1 (lihat Task 15 catatan browser). Simpan ke `assets/raw/`, jalankan `pack_flow.py`, hasilkan `docs/asset-review/batch1.png`, periksa manual: hero 32x32 terbaca, tanpa fringe magenta, parallax far tidak punya band hitam. Bila lolos: pakai `hero.png` dari Flow (rename `hero_flow.png` dan update `atlas.json`), bila tidak: tetap pakai programatik dan catat di `decisions.md`.

---

### Task 7: Audio synth

**Files:**
- Create: `tools/audio_synth/synth.mjs`, `tools/audio_synth/test_synth.mjs`

**Interfaces:**
- Output `public/assets/audio/*.wav` (mono 16-bit 44100 Hz): `jump.wav`, `land.wav`, `glow_on.wav`, `glow_off.wav`, `spore.wav`, `stomp.wav`, `hurt.wav`, `death.wav`, `checkpoint.wav`, `portal.wav`, `boss_hit.wav`, `ui_move.wav`, `ui_confirm.wav`, `bgm_forest.wav`, `bgm_cave.wav`, `bgm_boss.wav`.

- [ ] **Step 1:** `synth.mjs` — modulator persegi/segitiga dengan envelope ADSR sederhana, seed LCG tetap; SFX 0.08–0.5 s; BGM: `forest` 32 s (120 bpm, arpeggio pentatonik + bass), `cave` 36 s (90 bpm, drone rendah + nada jarang), `boss` 40 s (140 bpm, ostinato); semua seamless loop (panjang = kelipatan panjang bar, fade tidak dipakai di ujung; pastikan fase nada kembali 0 di akhir).
- [ ] **Step 2:** `test_synth.mjs` — assert file ada, ukuran header RIFF/WAVE valid, durasi (samples/44100) sesuai, tidak ada semua-nol, RMS < 0.5.
- [ ] **Step 3:** `node tools/audio_synth/synth.mjs && node tools/audio_synth/test_synth.mjs` → PASS. Cek total ukuran < 4 MB.
- [ ] **Step 4:** Commit `feat: procedural audio synth`.

---

### Task 8: Boot, Preload, Title, main

**Files:**
- Create: `src/main.ts`, `src/scenes/Boot.ts`, `src/scenes/Preload.ts`, `src/scenes/Title.ts`, `src/ui/bitmapText.ts`, `src/systems/InputMap.ts`, `src/systems/AudioBus.ts`, `src/debug.ts`

**Interfaces:**
- `main.ts`: membuat `new Phaser.Game(config)` dengan scene list `[Boot, Preload, Title, Game, HUD, Pause, GameOver, LevelClear]`, `pixelArt: true`, `roundPixels: true`, `scale: { mode: FIT, autoCenter: CENTER_BOTH, width: VIEW.w, height: VIEW.h }`, `physics.arcade.gravity.y = 0`, `input: { activePointers: 3 }`.
- `debug.ts`: `export function exposeDebug(getState: () => object)` sets `window.__hutan = { getState, ... }`.
- `InputMap.ts`: `class InputMap { left: boolean; right: boolean; jumpPressed: boolean; jumpHeld: boolean; glowHeld: boolean; update(): void }` menggabungkan keyboard (Arrow/WASD, Space/Z, X/Shift, ESC pause) + state tombol virtual (`setTouch(name, down)`).
- `AudioBus.ts`: preload map keys → sfx; `play(name)`, `music(key)` (loop, fade 0.3 s), `setMuted(bool)`; ambil dari `this.sound.add`.
- `bitmapText.ts`: `addBitmapText(scene, x, y, text, size?)` pakai `lumina_font` (retroFont via `this.cache.bitmapFont.add` dari JSON + PNG; atau gambar manual glyph per glyph bila lebih sederhana — pilih salah satu, konsisten).

- [ ] **Step 1:** Boot: set `scale` background `#0b0a14`, langsung `scene.start('Preload')`.
- [ ] **Step 2:** Preload: tampilkan bar sederhana, `this.load.atlas` per gambar memakai `atlas.json` (loop `images`), `this.load.audio` semua file, `create()` → animasi (`idle` 4 frame 6 fps, `run` 6 frame 12 fps, `jump`, `fall`, `hurt`, `glow` 2 frame 8 fps, `slime_walk`, `moth_fly`, `spore_spin`, `boss_idle`, `portal_loop`, `checkpoint`), lalu `scene.start('Title')`. Gagal load (bukan 404) → tampilkan teks error di canvas.
- [ ] **Step 3:** Title: judul "HUTAN LUMINA", tombol MULAI (Enter/Space/klik/pilih), daftar level terbuka (pakai records + progress `localStorage 'hutan-lumina.progress.v1'`, default level 1), tampilkan rekor terbaik per level, kredit aset. Input panah kiri/kanan + Enter.
- [ ] **Step 4:** Verifikasi: `npx vite --port 5174` + Playwright (script sementara) → `document.title` dan `window.__hutan.getState().sceneKey === 'Title'`.
- [ ] **Step 5:** Commit `feat: boot, preload, title scenes and input map`.

---

### Task 9: Game scene — tilemap, player, kamera

**Files:**
- Create: `src/systems/LevelLoader.ts`, `src/systems/Player.ts`, `src/scenes/Game.ts`, `tests/player-movement.test.ts`

**Interfaces:**
- `LevelLoader.ts`: `export function buildTilemap(scene, parsed: ParsedLevel): { solids: Phaser.Physics.Arcade.StaticGroup; reveal: Map<string, Phaser.GameObjects.Image>; spawned: SpawnedEntities }` — buat `ground` dari `#`, `oneway` dari `=`, `thorn` dari `^` (hazard group), `reveal` dicatat di map dengan key `x,y`; entity dibuat lewat factory `spawnEntities(scene, parsed.entities)` → `{ playerStart, spores, hiddenSpores, slimes, moths, boss, checkpoints, portal, movingPlatforms, signs }`.
- `Player.ts`: `class Player { sprite: Phaser.Physics.Arcade.Sprite; update(dtMs: number, input: InputMap, canMove: boolean): void; hitboxSize/offset dari TUNING; respawn(x,y); setGlowing(bool); }` — menerapkan akselerasi, drag, loncat variabel, coyote/buffer, klamp ke batas dunia.
- `Game.ts`: init `{ level: 1 }`, `create()`: parse level, gambar 3 layer parallax (`tilePositionX` 0.2/0.5/0.8 * camera scroll), `physics.add.collider(player, solids)`, one-way (`body.checkCollision.down=false` style via collider `oneway`), kamera `setBounds(0,0,w*16,h*16)`, `startFollow(smooth 0.15)`, `setZoom(1)`. Update: input, player, glow, enemies, checkpoint touch, portal overlap, expose `window.__hutan`.

- [ ] **Step 1:** Test gerak murni — tarik rumus gerak ke `src/systems/playerPhysics.ts` (`stepPlayerMotion(state, input, dtMs, TUNING)` murni: `{ vx, vy, onGround, coyoteMs, bufferMs }`) agar bisa diuji tanpa Phaser:

```ts
// tests/player-movement.test.ts
import { describe, it, expect } from 'vitest';
import { stepMotion, createMotion } from '../src/systems/playerPhysics';
import { TUNING } from '../src/config';
const inp = (o: Partial<{left:boolean;right:boolean;jumpPressed:boolean;jumpHeld:boolean}> = {}) =>
  ({ left:false, right:false, jumpPressed:false, jumpHeld:false, ...o });
it('akselerasi sampai runMax lalu drag berhenti', () => {
  let s = createMotion();
  for (let i=0;i<60;i++) s = stepMotion(s, inp({right:true}), 16, TUNING, false);
  expect(s.vx).toBeCloseTo(TUNING.runMax, 0);
  for (let i=0;i<60;i++) s = stepMotion(s, inp(), 16, TUNING, false);
  expect(Math.abs(s.vx)).toBeLessThan(1);
});
it('loncat hanya saat onGround', () => {
  let s = createMotion(); s = stepMotion(s, inp({jumpPressed:true,jumpHeld:true}), 16, TUNING, true);
  expect(s.vy).toBeLessThan(-TUNING.jump + 10); s = stepMotion(s, inp({jumpPressed:true,jumpHeld:true}), 16, TUNING, false);
  expect(s.vy).toBeGreaterThan(-TUNING.jump + 10);
});
it('coyote time 100ms', () => {
  let s = { ...createMotion(), onGround: false, coyoteMs: 0 };
  s = stepMotion(s, inp({jumpPressed:true,jumpHeld:true}), 16, TUNING, true); // dari onGround true
  expect(s.vy).toBeLessThan(0);
});
```

- [ ] **Step 2:** FAIL → implementasi `playerPhysics.ts` sesuai spec §3.1 (akselerasi, drag, gravitasi, jump cut 0.45, coyote 100ms, buffer 120ms) → PASS.
- [ ] **Step 3:** `LevelLoader.ts` + `Player.ts` + `Game.ts` memakai `stepMotion` untuk vx/vy lalu `sprite.body.setVelocity(vx, vy)`.
- [ ] **Step 4:** Verifikasi Playwright dengan `?debug=1`: state `sceneKey==='Game'`, tahan ArrowRight 300 ms → `x` naik ≥ 20; tekan Space → `y` turun minimal 20 dari ground lalu kembali; ArrowLeft → x turun.
- [ ] **Step 5:** Commit `feat: game scene, tilemap, player motion`.

---

### Task 10: Glow — energy, darkness, reveal tiles

**Files:**
- Create: `src/systems/Glow.ts`, `tests/glow-logic.test.ts`

**Interfaces:**
- `Glow.ts`: `class Glow { state: EnergyState; radius: number; active: boolean; constructor(scene, camera); update(dtMs: number, wantGlow: boolean, playerX, playerY): void; lightIntersects(x,y,w,h): boolean; lightsEntity(e: {x,y}): boolean; }` — memakai `stepEnergy`; render texture ukuran VIEW di-scroll `setScrollFactor(0)`; layer gelap menggambar darkZones (rect hitam alpha 0.92) ke texture, lalu `erase(circle)` di posisi layar pemain dengan radius; hanya digambar bila ada darkZone aktif di viewport (hemat). Blending: `RT` di atas kamera via `scene.add.renderTexture(...).setBlendMode(Phaser.BlendModes.NORMAL)`, erase dengan `rt.erase(mask, x, y)`. Glow aktif menambah partikel cyan kecil ringan (opsional).
- Reveal: `Glow.lightIntersects` dipakai `LevelLoader` tiap frame: tile `reveal` di dalam radius → swap silhouette → solid body enabled; di luar → non-solid (cek setiap 4 frame).
- Hidden spore: visible + overlap hanya bila `lightIntersects`.

- [ ] **Step 1:** Test murni: `lightIntersects` dan `stepEnergy` terintegrasi (bikin `circleIntersectsRect` di `src/systems/glowMath.ts` + test: titik dalam radius true, tepi, di luar false).
- [ ] **Step 2:** FAIL → implementasi `glowMath.ts` → PASS.
- [ ] **Step 3:** `Glow.ts` ke scene; tambahkan pembacaan `hadir` di `Game.update`.
- [ ] **Step 4:** Playwright: di level 2 area gelap, tahan X 500 ms → `energy` turun ~12, `glowOn true`; lepas → regen. Reveal platform: posisi pemain di dekat platform R → tile jadi solid (state `revealsActive` di `__hutan.getState()`).
- [ ] **Step 5:** Commit `feat: glow system with darkness mask and reveal tiles`.

---

### Task 11: Musuh, stomp, shade, spora, checkpoint, portal, boss

**Files:**
- Create: `src/systems/Enemy.ts`, `src/systems/Collectibles.ts`, `tests/encounter-logic.test.ts`

**Interfaces:**
- `Enemy.ts`: `class Slime extends Phaser.Physics.Arcade.Sprite` (patroli 40 px/s bolak-balik pada platform, flip saat mentok/di tepi); `Moth` (terbang: `x = x0 + t*speed`, `y = y0 + sin(t*2)*12`, statis di physics body, gerak manual), `Boss` (turun di arena, menembak proyektil tiap 2.5 s, counter hit glow `0.8 s` dalam radius → hurt anim, 3 hit → mati, +1000).
- Pure helper `src/systems/encounterLogic.ts`: `shouldStomp(playerVy, playerBottom, enemyTop, enemyH, prevBottom)`, `shadeTimer(prevMs, inLight, dtMs)` → `{ ms, killed }` (kill saat ≥ 350 ms).
- `Collectibles.ts`: spore (overlap → +100, +20 energy, destroy), hidden spore, checkpoint (touch → aktif + simpan posisi ke RunState), portal (overlap → `LevelClear` setelah delay 0.8 s).

- [ ] **Step 1:** Test `shouldStomp` (vy>0 dan prevBottom <= enemyTop+4 → true; dari samping → false) dan `shadeTimer` (350ms kumulatif, reset saat keluar) → FAIL → implementasi → PASS.
- [ ] **Step 2:** Sambungkan di `Game.ts`: overlap player–slime/moth (stomp atau hit), player–boss, player–portal, player–spore, player–checkpoint, projectile–player.
- [ ] **Step 3:** Hit: kurangi nyawa (`hit()`), `AudioBus.play('hurt')`, kamera shake 80 ms, respawn delay 600 ms di checkpoint, invuln 1.5 s. GameOver saat `gameOver` true → `scene.start('GameOver', { level, score })`.
- [ ] **Step 4:** Verifikasi Playwright: spawn slime di level 1, dorong pemain ke slime → lives 2; stomp → skor +100.
- [ ] **Step 5:** Commit `feat: enemies, collectibles, checkpoints, boss`.

---

### Task 12: HUD, Pause, GameOver, LevelClear

**Files:**
- Create: `src/scenes/HUD.ts`, `src/scenes/Pause.ts`, `src/scenes/GameOver.ts`, `src/scenes/LevelClear.ts`, `tests/level-clear.test.ts`

**Interfaces:**
- HUD (scene overlay `scene.launch('HUD')`): ikon nyawa (sprite hero head 12x12 x3), bar energy 60x6 (fill cyan, warna magenta bila < 25), teks skor (bitmap font), nama level; update via event `scene.events.on('hud', data)`.
- Pause: ESC toggle; tombol Lanjut / Ulang Level / Title; `physics.world.pause()`.
- GameOver: `{ level, score }` → skor, rekor (bestScore), input nama (default ANON, ketik maks 12), simpan `saveScore`, tombol Retry / Title.
- LevelClear: `{ level, score, breakdown }` → `clearBonus` dihitung di `Game` sebelum start; simpan progress level berikutnya (`hutan-lumina.progress.v1`); tombol Lanjut / Title.

- [ ] **Step 1:** Test `tests/level-clear.test.ts` untuk `saveProgress/loadProgress` (`src/systems/progress.ts`: `getUnlocked(storage)`, `unlockNext(storage, level, maxLevel=3)` clamp 1..3) → FAIL → implementasi → PASS.
- [ ] **Step 2:** Implementasi keempat scene; HUD membaca state tiap frame via registry (`scene.registry.set('runState', ...)`).
- [ ] **Step 3:** Verifikasi Playwright: state nyawa 0 → scene `GameOver`; tombol Retry → `Game` lives 3.
- [ ] **Step 4:** Commit `feat: hud, pause, gameover, level clear`.

---

### Task 13: Kontrol sentuh & responsif

**Files:**
- Create: `src/ui/TouchControls.ts`, `tests/touch-detect.test.ts`

**Interfaces:**
- `isTouchDevice(): boolean` di `src/ui/touchDetect.ts` = `matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0`.
- `TouchControls` (dom overlay `#touch` atau Phaser container `setScrollFactor(0)`): tombol kiri/kanan bawah-kiri, loncat/glow bawah-kanan; pointerdown → `InputMap.setTouch(name, true)`, pointerup/out → false; multi-touch aman (`addPointer` 3). Tidak muncul di desktop.

- [ ] **Step 1:** Test `isTouchDevice` (mock matchMedia & maxTouchPoints: coarse → true; halus + 0 → false).
- [ ] **Step 2:** Implementasi; tombol hanya `visible` bila true; opacity 0.65; area sentuh minimal 48x48 px CSS.
- [ ] **Step 3:** Playwright ukuran 390x844 dengan `hasTouch: true` → tombol ada (`[data-touch="left"]`), menekannya menggerakkan pemain; 1280x720 tanpa touch → tidak ada.
- [ ] **Step 4:** Cek FIT di potret (canvas tidak overflow, tidak ada scrollbar). Commit `feat: touch controls and responsive layout`.

---

### Task 14: Level 1, 2, 3

**Files:**
- Create: `src/levels/level1.ts`, `level2.ts`, `level3.ts`, `src/levels/index.ts`, `tests/levels.test.ts`

**Interfaces:**
- `export const LEVELS: LevelData[] = [level1, level2, level3];`
- Level 1: 220x34, hutan terang, 3 spora terbuka, 2 darkZone kecil (w 18-22), 2 slime, 1 moth, checkpoint di x=110, portal di ujung, 2 sign tutorial ("TAHAN X UNTUK BERSINAR", "SPORA EMAS MENAMBAH CAHAYA").
- Level 2: 260x40, gua: 5 darkZone besar, platform `R` di atas jurang, platform bergerak horizontal & vertikal, 3 slime, 3 moth, 6 hidden spore, checkpoint x=130.
- Level 3: 300x40, kombinasi + arena boss (flat w 30, darkZone), checkpoint sebelum arena x=240, boss, portal setelah boss mati.

- [ ] **Step 1:** Test validasi semua level: `LEVELS.every(l => parseLevel tidak throw)`, tiap level punya `player_start`, `checkpoint`, `goal_portal`, lebar/tinggi sesuai tabel spec; jarak antar checkpoint masuk akal (< 160 tile); setiap darkZone berada dalam batas.
- [ ] **Step 2:** Authoring dengan generator kecil `tools/author/author_levels.mjs` (menggambar terrain dari seed + menaruh fitur, menulis TS) atau tulis tangan string rows — pilih generator agar konsisten, output di-commit sebagai TS literal. Verifikasi Playwright: tiap level load tanpa error, pemain bisa mencapai portal (bot: tahan kanan + loncat tiap 400 ms, 60 s; cek state pernah `LevelClear`).
- [ ] **Step 3:** Commit `feat: three levels with difficulty curve`.

---

### Task 15: Batch 1 Google Flow + verifikasi E2E

**Files:**
- Create: `e2e/smoke.spec.ts`, `playwright.config.ts`, `docs/asset-review/batch1.png`
- Modify: `decisions.md` (catat hasil batch 1)

- [ ] **Step 1:** Pasang Playwright: `npm i -D @playwright/test` ; config `webServer` = `npm run preview -- --port 4321`, `use.baseURL http://localhost:4321`, browser chromium (path: `/snap/bin/chromium` atau `playwright install chromium` jika perlu).
- [ ] **Step 2:** Smoke test `e2e/smoke.spec.ts`: title → mulai → `__hutan.getState()`; gerak, loncat, glow (energy turun), spora (+100), nyawa turun, pause ESC, gameover retry, localStorage records; mobile 390x844 tombol sentuh ada; desktop 1280x720 tidak ada. Semua lewat `window.__hutan` + keyboard Playwright.
- [ ] **Step 3:** Jalankan `npm run build && npx playwright test` → semua PASS.
- [ ] **Step 4 (Flow batch 1):** buka Flow via browser automation (sesi Google user; bila belum login, minta user login di jendela browser). Generate: (a) hero idle kanvas 1024x1024 latar #FF00FF pakai prompt di `prompts.md`, (b) parallax far 16:9. Unduh PNG ke `assets/raw/`. Jalankan `pack_flow.py` + `contact_sheet.py`. Tinjau `docs/asset-review/batch1.png` (hero terbaca 32x32, tak ada fringe, far layer tidak gelap total).
- [ ] **Step 5:** Bila hero Flow lolos: pakai sebagai `hero.png` (update atlas + animasi), rebuild, jalankan ulang smoke + screenshot game; bila tidak: catat di decisions.md, lanjut dengan hero programatik. Commit `test: e2e smoke and flow batch 1 results`.

---

### Task 16: Deploy Caddy + DNS

**Files:**
- Create: `scripts/deploy.sh`, `deploy/caddy/lumina.caddy`, `docs/DEPLOY.md`

**Interfaces:**
- `deploy.sh`: `npm run build`; `mkdir -p /srv/hutan-lumina/web`; `rsync -a --delete dist/ /srv/hutan-lumina/web/`; backup Caddyfile `/etc/caddy/Caddyfile.bak-lumina-$(date +%Y%m%d-%H%M%S)`; sisipkan blok `deploy/caddy/lumina.caddy` bila belum ada (marker `# --- hutan-lumina ---`); `caddy validate --config /etc/caddy/Caddyfile`; `systemctl reload caddy`; `curl -sfI https://lumina.ahlulfirdaus.cv` dan laporkan status.

Blok Caddy:
```
# --- hutan-lumina ---
lumina.ahlulfirdaus.cv {
    encode zstd gzip
    header {
        -Server
        X-Content-Type-Options nosniff
        Referrer-Policy strict-origin-when-cross-origin
        Strict-Transport-Security "max-age=31536000"
    }
    @assets path /assets/*
    header @assets >Cache-Control "public, max-age=31536000, immutable"
    @docs not path /assets/*
    header @docs >Cache-Control "no-cache"
    log {
        output file /var/log/caddy/lumina.log {
            roll_size 20MiB
            roll_keep 5
        }
    }
    root * /srv/hutan-lumina/web
    file_server
}
```

- [ ] **Step 1:** Tulis file di atas; `chmod +x scripts/deploy.sh`; jalankan `scripts/deploy.sh` (DNS belum ada → `curl` gagal; itu diharapkan, laporkan).
- [ ] **Step 2:** Cek DNS `dig +short A lumina.ahlulfirdaus.cv` → kosong ⇒ minta user menambah A record `lumina` → `49.128.189.1` di ns1.hola.cv. Setelah ada, jalankan ulang `curl -I` → 200 dan `curl -s https://lumina.ahlulfirdaus.cv | grep -o '<title>[^<]*'`.
- [ ] **Step 3:** Verifikasi build statis juga secara lokal: `npx vite preview --port 4321` + `curl -I localhost:4321` 200, header cache sesuai (cek via Caddy setelah live).
- [ ] **Step 4:** Commit `feat: caddy deploy script and block`.

---

## Self-review singkat

- Spec §3 angka → Task 1 config, Task 3 energy, Task 9 motion, Task 11 musuh.
- Spec §4 konten → Task 14. §5 format → Task 2. §6 arsitektur → Task 8-13. §7 pipeline Flow → Task 6. §8 UI → Task 12. §9 deploy → Task 16. §10 verifikasi → Task 15 + tiap task Step verifikasi.
- Tipe: `EnergyState`/`RunState`/`ParsedLevel`/`LevelData` konsisten dipakai Task 2-12.
- Belum ada: pengisian `darkZones` visual mask detail per level (Task 14 authoring), nama `hero_head` untuk ikon HUD (Task 12 pakai crop frame hero idle).
