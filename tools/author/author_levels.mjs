#!/usr/bin/env node
// Generator level Hutan Lumina. Menulis literal TS ke src/levels/level{1,2,3}.ts.
// Deterministik (seed tetap). Jalankan: node tools/author/author_levels.mjs
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const OUT_DIR = join(dirname(fileURLToPath(import.meta.url)), '../../src/levels');

function mulberry32(a) {
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/** Profil terrain: `top[x]` = baris pertama solid (ground line) atau null untuk jurang. */
function genTerrain(spec) {
  const { width, height, seed, groundRow, minGy, maxGy, tailFlat, pitProb, stepProb, maxPit, maxStep, flatMin, flatMax } = spec;
  const rng = mulberry32(seed);
  const top = new Array(width).fill(null);
  const flats = [];
  const pits = [];
  let x = 0;
  let gy = groundRow;
  const startLen = 10;
  for (let i = 0; i < startLen; i++) top[x++] = gy;
  flats.push({ x0: 0, x1: x - 1, gy });
  const limit = width - tailFlat;

  while (x < limit) {
    const r = rng();
    if (r < pitProb && x + maxPit + 4 <= limit) {
      const w = 2 + Math.floor(rng() * (maxPit - 1));
      const px0 = x;
      for (let i = 0; i < w; i++) top[x++] = null;
      const gyAfter = spec.flatPits ? gy : clamp(gy + (rng() < 0.6 ? 0 : rng() < 0.5 ? -1 : 1), minGy, maxGy);
      pits.push({ x0: px0, x1: px0 + w - 1, gyBefore: gy, gyAfter });
      gy = gyAfter;
      const len = flatMin + Math.floor(rng() * (flatMax - flatMin + 1));
      const x0 = x;
      for (let i = 0; i < len && x < limit; i++) top[x++] = gy;
      flats.push({ x0, x1: x - 1, gy });
    } else if (r < pitProb + stepProb) {
      const d = 1 + Math.floor(rng() * maxStep);
      const sign = rng() < 0.5 ? -1 : 1;
      const nextGy = clamp(gy + sign * d, minGy, maxGy);
      const len = flatMin + Math.floor(rng() * (flatMax - flatMin + 1));
      const x0 = x;
      if (nextGy !== gy) {
        gy = nextGy;
        for (let i = 0; i < len && x < limit; i++) top[x++] = gy;
        flats.push({ x0, x1: x - 1, gy });
      }
    } else {
      const len = 4 + Math.floor(rng() * 7);
      const x0 = x;
      for (let i = 0; i < len && x < limit; i++) top[x++] = gy;
      flats.push({ x0, x1: x - 1, gy });
    }
  }

  const x0 = x;
  while (x < width) top[x++] = gy;
  flats.push({ x0, x1: width - 1, gy });
  return { top, flats, pits, height };
}

function renderRows(width, height, top, extra = new Map()) {
  const rows = [];
  for (let y = 0; y < height; y++) {
    let row = '';
    for (let x = 0; x < width; x++) {
      let ch = top[x] !== null && y >= top[x] ? '#' : '.';
      const e = extra.get(`${x},${y}`);
      if (e && ch === '.') ch = e;
      row += ch;
    }
    rows.push(row);
  }
  return rows;
}

/** Slot entitas unik: cari kolom flat (lebar minW) terdekat dari targetX, berjarak `gap` dari yang lain. */
function makePlacer(top) {
  const used = [];
  const W = top.length;
  return {
    mark(x) {
      used.push(x);
    },
    spot(targetX, minW = 3, gap = 8, from = 4, to = W - 4) {
      let best = null;
      let bestD = Infinity;
      for (let x = Math.max(from, 4); x < Math.min(to, W - 4); x++) {
        const t = top[x];
        if (t === null) continue;
        let ok = true;
        for (let i = 0; i < minW; i++) {
          if (top[x + i] !== t) {
            ok = false;
            break;
          }
        }
        if (!ok) continue;
        if (used.some((u) => Math.abs(u - x) < gap)) continue;
        const d = Math.abs(x - targetX);
        if (d < bestD) {
          best = x;
          bestD = d;
        }
      }
      if (best === null) throw new Error(`tidak ada slot dekat x=${targetX}`);
      used.push(best);
      return best;
    },
  };
}

/** Tandai R-bridge di atas pit datar; kembalikan daftar pit yang dipilih. */
function bridgePits(pits, top, extra, { pick = () => true, minX = 20, maxX = 1e9 } = {}) {
  const chosen = [];
  for (let i = 0; i < pits.length; i++) {
    const p = pits[i];
    const flat = p.gyBefore === p.gyAfter && top[p.x0 - 1] === p.gyBefore && top[p.x1 + 1] === p.gyAfter;
    if (!flat) continue;
    if (p.x0 < minX || p.x1 > maxX) continue;
    if (!pick(i, p)) continue;
    for (let x = p.x0; x <= p.x1; x++) extra.set(`${x},${p.gyBefore - 1}`, 'R');
    chosen.push(p);
  }
  return chosen;
}

function buildLevel1() {
  const spec = {
    width: 220,
    height: 34,
    seed: 101,
    groundRow: 28,
    minGy: 24,
    maxGy: 29,
    tailFlat: 14,
    pitProb: 0.13,
    stepProb: 0.32,
    maxPit: 3,
    maxStep: 2,
    flatMin: 5,
    flatMax: 11,
  };
  const { top, pits } = genTerrain(spec);
  const place = makePlacer(top);
  const extra = new Map();
  const entities = [];

  const groundY = (x) => top[x] - 1;
  place.mark(3);
  entities.push({ type: 'player_start', x: 3, y: groundY(3) });

  const s1 = place.spot(10, 3, 6);
  entities.push({ type: 'sign', x: s1, y: groundY(s1), text: 'TAHAN X UNTUK BERSINAR' });
  const s2 = place.spot(26, 3, 6);
  entities.push({ type: 'sign', x: s2, y: groundY(s2), text: 'SPORA EMAS MENAMBAH CAHAYA' });

  for (const tx of [42, 98, 168]) {
    const x = place.spot(tx, 3, 8);
    entities.push({ type: 'spore', x, y: top[x] - 2 });
  }
  for (const tx of [62, 132]) {
    const x = place.spot(tx, 4, 10);
    entities.push({ type: 'enemy_slime', x, y: groundY(x) });
  }
  {
    const x = place.spot(88, 3, 10);
    entities.push({ type: 'enemy_moth', x, y: top[x] - 5 });
  }
  {
    const x = place.spot(110, 3, 10);
    entities.push({ type: 'checkpoint', x, y: groundY(x) });
  }
  const px = spec.width - 5;
  entities.push({ type: 'goal_portal', x: px, y: groundY(px) });

  const darkZones = [
    { x: 56, y: 13, w: 20, h: 12 },
    { x: 140, y: 14, w: 18, h: 11 },
  ];

  return {
    name: 'Hutan Tepi',
    width: spec.width,
    height: spec.height,
    tile: 16,
    rows: renderRows(spec.width, spec.height, top, extra),
    entities,
    darkZones,
    music: 'bgm_forest',
    __meta: { seed: spec.seed, pits: pits.length },
  };
}

function buildLevel2() {
  const spec = {
    width: 260,
    height: 40,
    seed: 202,
    groundRow: 32,
    minGy: 27,
    maxGy: 33,
    tailFlat: 14,
    pitProb: 0.26,
    stepProb: 0.3,
    maxPit: 4,
    flatPits: true,
    maxStep: 2,
    flatMin: 5,
    flatMax: 10,
  };
  const { top, pits } = genTerrain(spec);
  const place = makePlacer(top);
  const extra = new Map();
  const entities = [];
  const groundY = (x) => top[x] - 1;

  place.mark(3);
  entities.push({ type: 'player_start', x: 3, y: groundY(3) });

  // R-bridge pada pit datar di paruh pertama; paruh kedua dibiarkan tanpa bridge.
  const bridged = bridgePits(pits, top, extra, {
    minX: 8,
    pick: (i, p) => (i === 2 || i === 3) && p.x0 < 200 && p.gyBefore === p.gyAfter,
  });

  // Dua platform bergerak: satu horizontal di atas pit terbuka, satu vertikal di area flat.
  const platPitCandidates = pits
    .filter((p) => p.gyBefore === p.gyAfter && !bridged.includes(p) && p.x0 >= 30 && p.x0 < 230)
    .sort((a, b) => b.x1 - b.x0 - (a.x1 - a.x0));
  const hPit = platPitCandidates[0] ?? pits.filter((p) => p.gyBefore === p.gyAfter)[0];
  if (hPit) {
    entities.push({ type: 'platform_move', x: hPit.x0, y: hPit.gyBefore - 2, dx: hPit.x1 - hPit.x0, dy: 0 });
  }
  {
    const vx = place.spot(186, 4, 12, 150, 240);
    entities.push({ type: 'platform_move', x: vx, y: top[vx] - 3, dx: 0, dy: -4 });
  }

  // 5 darkZone besar membagi level.
  const darkZones = [];
  for (let i = 0; i < 5; i++) {
    const x = 16 + i * 47;
    darkZones.push({ x, y: 1, w: Math.min(42, spec.width - x - 2), h: 36 });
  }

  // 6 spora tersembunyi di area gelap + 3 slime + 3 moth.
  for (const tx of [40, 74, 104, 142, 176, 214]) {
    const x = place.spot(tx, 3, 8);
    entities.push({ type: 'spore_hidden', x, y: top[x] - 2 });
  }
  for (const tx of [58, 120, 200]) {
    const x = place.spot(tx, 4, 10);
    entities.push({ type: 'enemy_slime', x, y: groundY(x) });
  }
  for (const tx of [86, 158, 226]) {
    const x = place.spot(tx, 3, 10);
    entities.push({ type: 'enemy_moth', x, y: top[x] - 5 });
  }
  {
    const x = place.spot(130, 3, 10);
    entities.push({ type: 'checkpoint', x, y: groundY(x) });
  }
  const px = spec.width - 5;
  entities.push({ type: 'goal_portal', x: px, y: groundY(px) });

  return {
    name: 'Gua Lumut',
    width: spec.width,
    height: spec.height,
    tile: 16,
    rows: renderRows(spec.width, spec.height, top, extra),
    entities,
    darkZones,
    music: 'bgm_cave',
    __meta: { seed: spec.seed, pits: pits.length, bridged: bridged.length, pitList: pits.map((q) => [q.x0, q.x1]) },
  };
}

function buildLevel3() {
  const spec = {
    width: 300,
    height: 40,
    seed: 303,
    groundRow: 32,
    minGy: 27,
    maxGy: 33,
    tailFlat: 40,
    flatPits: true,
    pitProb: 0.22,
    stepProb: 0.32,
    maxPit: 4,
    maxStep: 2,
    flatMin: 5,
    flatMax: 10,
  };
  const { top, pits } = genTerrain(spec);
  const place = makePlacer(top);
  const extra = new Map();
  const entities = [];
  const groundY = (x) => top[x] - 1;
  const arenaStart = spec.width - spec.tailFlat;

  place.mark(3);
  entities.push({ type: 'player_start', x: 3, y: groundY(3) });

  const bridged = bridgePits(pits, top, extra, {
    pick: (i, p) => (i === 0 || i === 2) && p.x0 < arenaStart - 10 && p.gyBefore === p.gyAfter,
  });

  const platPit = pits.find((p) => p.gyBefore === p.gyAfter && !bridged.includes(p));
  if (platPit) {
    entities.push({ type: 'platform_move', x: platPit.x0, y: platPit.gyBefore - 2, dx: platPit.x1 - platPit.x0, dy: 0 });
  }
  {
    const vx = place.spot(150, 4, 12, 100, 220);
    entities.push({ type: 'platform_move', x: vx, y: top[vx] - 3, dx: 0, dy: -4 });
  }

  const darkZones = [
    { x: 28, y: 6, w: 36, h: 30 },
    { x: 118, y: 1, w: 40, h: 36 },
    { x: arenaStart - 8, y: 4, w: 44, h: 32 },
  ];

  for (const tx of [52, 100, 170]) {
    const x = place.spot(tx, 3, 8);
    entities.push({ type: 'spore', x, y: top[x] - 2 });
  }
  for (const tx of [70, 132, 190]) {
    const x = place.spot(tx, 3, 8);
    entities.push({ type: 'spore_hidden', x, y: top[x] - 2 });
  }
  for (const tx of [46, 112, 196]) {
    const x = place.spot(tx, 4, 10);
    entities.push({ type: 'enemy_slime', x, y: groundY(x) });
  }
  for (const tx of [84, 146, 214]) {
    const x = place.spot(tx, 3, 10);
    entities.push({ type: 'enemy_moth', x, y: top[x] - 5 });
  }
  {
    const x = place.spot(240, 3, 10, 200, arenaStart - 4);
    entities.push({ type: 'checkpoint', x, y: groundY(x) });
  }
  // Spora bantu di arena boss (isi ulang energi) lalu boss dan portal.
  for (const tx of [arenaStart + 6, spec.width - 12]) {
    entities.push({ type: 'spore', x: tx, y: top[tx] - 2 });
  }
  entities.push({ type: 'boss', x: arenaStart + 16, y: groundY(arenaStart + 16) });
  const px = spec.width - 5;
  entities.push({ type: 'goal_portal', x: px, y: groundY(px) });

  return {
    name: 'Jantung Hutan',
    width: spec.width,
    height: spec.height,
    tile: 16,
    rows: renderRows(spec.width, spec.height, top, extra),
    entities,
    darkZones,
    music: 'bgm_boss',
    __meta: { seed: spec.seed, pits: pits.length, bridged: bridged.length, arenaStart, pitList: pits.map((q) => [q.x0, q.x1]) },
  };
}

function toTs(exportName, data) {
  const rows = data.rows.map((r) => `    '${r}',`).join('\n');
  const entities = data.entities.map((e) => `    ${JSON.stringify(e)},`).join('\n');
  const zones = data.darkZones.map((z) => `    ${JSON.stringify(z)},`).join('\n');
  return `import type { LevelData } from './schema';

/**
 * Dibangkitkan oleh tools/author/author_levels.mjs (seed ${data.__meta.seed}).
 * Ubah generator lalu jalankan ulang; jangan sunting baris secara manual.
 */
export const ${exportName}: LevelData = {
  name: '${data.name}',
  width: ${data.width},
  height: ${data.height},
  tile: 16,
  rows: [
${rows}
  ],
  entities: [
${entities}
  ],
  darkZones: [
${zones}
  ],
  music: '${data.music}',
};
`;
}

for (const [i, build] of [
  [1, buildLevel1],
  [2, buildLevel2],
  [3, buildLevel3],
]) {
  const data = build();
  const out = join(OUT_DIR, `level${i}.ts`);
  writeFileSync(out, toTs(`level${i}`, data));
  const counts = {};
  for (const e of data.entities) counts[e.type] = (counts[e.type] ?? 0) + 1;
  const rCount = data.rows.join('').split('').filter((c) => c === 'R').length;
  console.log(`level${i}: ${data.width}x${data.height}`, JSON.stringify({ ...data.__meta, revealTiles: rCount, counts, darkZones: data.darkZones.length }));
}

process.exit(0);
