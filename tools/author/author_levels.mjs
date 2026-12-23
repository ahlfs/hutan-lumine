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

/**
 * Slot entitas unik: cari kolom flat (lebar minW) terdekat dari targetX, berjarak `gap` dari yang lain.
 * `blocked` berisi sel batu gua (key "x,y") supaya kotak tidak diletakkan menembus atap/dinding.
 */
function makePlacer(top, avoid = new Set(), blocked = new Map()) {
  const used = [];
  const W = top.length;
  const isBlocked = (x, y) => blocked.has(`${x},${y}`);
  return {
    mark(x) {
      used.push(x);
    },
    spot(targetX, minW = 3, gap = 8, from = 4, to = W - 4, spans = []) {
      let best = null;
      let bestD = Infinity;
      for (let x = Math.max(from, 4); x < Math.min(to, W - 4); x++) {
        const t = top[x];
        if (t === null) continue;
        let ok = true;
        // jangan menaruh entity di dalam pilar batu gua (atau menempel dindingnya)
        if (avoid.has(x - 1) || avoid.has(x + minW)) ok = false;
        for (let i = 0; i < minW && ok; i++) {
          if (top[x + i] !== t || avoid.has(x + i)) {
            ok = false;
            break;
          }
        }
        // opsional: hindari rentang kolom tertentu (mis. interior gua gelap)
        if (ok && spans.some(([a, b]) => x + minW > a && x < b)) ok = false;
        if (!ok) continue;
        if (used.some((u) => Math.abs(u - x) < gap)) continue;
        const d = Math.abs(x - targetX);
        if (d < bestD) {
          best = x;
          bestD = d;
        }
      }
      if (best === null) {
        throw new Error(
          `tidak ada slot dekat x=${targetX} (minW=${minW}, gap=${gap}, used=${JSON.stringify([...used].sort((a, b) => a - b))})`,
        );
      }
      used.push(best);
      return best;
    },
    /**
     * Kolom untuk lucky box mengambang: tanah flat ≥ 2 kolom dan ruang kosong
     * 3 tile di atas kepala (tidak ada batu gua) supaya pemain bisa melompat menyundulnya.
     * Wajib jauh dari bibir jurang (tanah solid ≥ 5 kolom di kiri dan kanan): kotak yang
     * menempel jurang menghadang busur lompatan saat pemain menyeberang.
     */
    boxSpot(targetX, gap = 8, from = 6, to = W - 6, spans = []) {
      let best = null;
      let bestD = Infinity;
      for (let x = Math.max(from, 4); x < Math.min(to, W - 6); x++) {
        const t = top[x];
        if (t === null || top[x + 1] !== t) continue;
        let ok = true;
        // lahan untuk mendarat di kiri dan kanan kotak: tidak ada jurang dalam 5 tile
        // ke kiri / 6 tile ke kanan (lompatan menyeberang jurang mendarat di 4-5 tile),
        // tinggi tanah paling berbeda 1 tile (tangga 2 tile menghadang busur lompatan).
        for (let i = -5; i <= 6 && ok; i++) {
          const g = top[x + i];
          if (g === null || Math.abs(g - t) > 1) ok = false;
        }
        if (!ok) continue;
        // jangan menaruh kotak di dekat portal akhir / arena boss
        if (x > W - 14) continue;
        for (let i = 0; i < 2 && ok; i++) {
          if (avoid.has(x + i - 1) || avoid.has(x + i + 1)) ok = false;
          if (top[x + i] === null) ok = false;
        }
        for (let i = 0; i < 2 && ok; i++) {
          for (let dy = -4; dy <= -2; dy++) {
            if (isBlocked(x + i, t + dy)) ok = false;
          }
        }
        if (ok && spans.some(([a, b]) => x + 2 > a && x < b)) ok = false;
        if (!ok) continue;
        if (used.some((u) => Math.abs(u - x) < gap)) continue;
        const d = Math.abs(x - targetX);
        if (d < bestD) {
          best = x;
          bestD = d;
        }
      }
      if (best === null) throw new Error(`tidak ada slot kotak dekat x=${targetX} (gap=${gap}, used=${JSON.stringify([...used].sort((a, b) => a - b))})`);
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

/**
 * Rencanakan gua: ruang gelap harus berupa gua batu sungguhan, bukan kotak gelap
 * mengambang di udara. Tiap gua punya atap batu (baris 0..ceilRow), dua pilar
 * dinding di kiri/kanan dengan pintu masuk setinggi `doorH` tile di atas tanah,
 * dan interior kosong setinggi `interiorH` tile di atas lantai tertinggi.
 */
function planCaves(top, spans, { interiorH = 9, doorH = 4 } = {}) {
  const W = top.length;
  return spans.map((span) => {
    let a = Math.max(3, span.x0);
    let b = Math.min(W - 3, span.x1);
    // rapikan batas ke kolom yang berdiri di tanah (bukan mulut jurang)
    while (a < b - 12 && (top[a - 1] === null || top[a - 2] === null)) a++;
    while (b > a + 12 && (top[b + 1] === null || top[b + 2] === null)) b--;
    for (const x of [a - 2, a - 1, b + 1, b + 2]) {
      if (top[x] === null) throw new Error(`gua ${span.x0}..${span.x1} tidak punya batas solid (x=${x})`);
    }
    let baseY = Infinity;
    for (let x = a - 2; x <= b + 2; x++) {
      if (top[x] !== null) baseY = Math.min(baseY, top[x]);
    }
    const ceilRow = baseY - interiorH - 1;
    if (ceilRow < 1) throw new Error(`gua ${a}..${b}: atap tidak muat (ceilRow ${ceilRow})`);
    return { a, b, ceilRow, doorH };
  });
}

function caveWallCols(caves) {
  const s = new Set();
  for (const c of caves) {
    for (const x of [c.a - 2, c.a - 1, c.b + 1, c.b + 2]) s.add(x);
  }
  return s;
}

/** Tulis batu gua ke `extra` (atap + pilar berpintu) dan kembalikan darkZone interiornya. */
function buildCave(extra, top, cave, mapH) {
  const { a, b, ceilRow, doorH } = cave;
  // Pilar 2 tile tebal supaya mulut gua terbaca sebagai batu padat, bukan garis tipis.
  for (let x = a - 2; x <= b + 2; x++) {
    const isWall = x < a || x > b;
    if (isWall) {
      const doorTop = top[x] - doorH;
      for (let y = 0; y < doorTop; y++) extra.set(`${x},${y}`, '#');
    } else {
      for (let y = 0; y <= ceilRow; y++) extra.set(`${x},${y}`, '#');
    }
  }
  // Bibir lengkung mulut gua: 1 tile di dalam mulut langit-langit turun ke bingkai
  // pintu, lalu 1 tile berikutnya bertangga -> bukaan tampak melengkung, bukan kotak.
  for (const [x, wallTop] of [[a, top[a - 1]], [b, top[b + 1]]]) {
    const doorTop = wallTop - doorH;
    for (let y = ceilRow + 1; y < doorTop; y++) extra.set(`${x},${y}`, '#');
  }
  const leftTop = top[a - 1] - doorH;
  const rightTop = top[b + 1] - doorH;
  for (let y = ceilRow + 1; y < leftTop - 2; y++) extra.set(`${a + 1},${y}`, '#');
  for (let y = ceilRow + 1; y < rightTop - 2; y++) extra.set(`${b - 1},${y}`, '#');
  return { x: a, y: ceilRow + 1, w: b - a + 1, h: mapH - (ceilRow + 1) };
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
  // Dua gua batu: interior lebar 21 tile (tes meminta 18..22).
  const caves = planCaves(top, [
    { x0: 56, x1: 76 },
    { x0: 139, x1: 159 },
  ]);
  const extra = new Map();
  // Batu gua ditulis lebih dulu supaya penempatan kotak bisa memeriksa ruang kosong.
  const darkZones = caves.map((c) => buildCave(extra, top, c, spec.height));
  const place = makePlacer(top, caveWallCols(caves), extra);
  const entities = [];

  const groundY = (x) => top[x] - 1;
  place.mark(3);
  entities.push({ type: 'player_start', x: 3, y: groundY(3) });

  // Checkpoint ditandai lebih dulu supaya musuh & kotak menjaga jarak dari titik respawn.
  {
    const x = place.spot(110, 3, 10);
    entities.push({ type: 'checkpoint', x, y: groundY(x) });
  }

  const s1 = place.spot(10, 3, 6);
  entities.push({ type: 'sign', x: s1, y: groundY(s1), text: 'TAHAN X UNTUK BERSINAR' });
  const s2 = place.spot(26, 3, 6);
  entities.push({ type: 'sign', x: s2, y: groundY(s2), text: 'SPORA EMAS MENAMBAH CAHAYA' });

  for (const tx of [42, 98, 168]) {
    const x = place.spot(tx, 3, 8);
    entities.push({ type: 'spore', x, y: top[x] - 2 });
  }
  // 7 musuh: 3 slime, 2 moth, 2 tumbuhan spora — semuanya di luar gua gelap
  // supaya level pertama tetap terbaca (pemain belum terbiasa bertarung dalam gelap).
  const noCave = caves.map((c) => [c.a - 1, c.b + 1]);
  for (const tx of [62, 132, 176]) {
    const x = place.spot(tx, 4, 10, 4, spec.width - 4, noCave);
    entities.push({ type: 'enemy_slime', x, y: groundY(x) });
  }
  for (const tx of [85, 150]) {
    const x = place.spot(tx, 3, 10, 4, spec.width - 4, noCave);
    entities.push({ type: 'enemy_moth', x, y: top[x] - 5 });
  }
  for (const tx of [160, 205]) {
    const x = place.spot(tx, 3, 8, 4, spec.width - 4, noCave);
    entities.push({ type: 'enemy_plant', x, y: groundY(x) });
  }
  // 3 lucky box mengambang 2 tile di atas tanah.
  for (const tx of [34, 96, 168]) {
    const x = place.boxSpot(tx, 4, 6, spec.width - 6, noCave);
    entities.push({ type: 'lucky_box', x, y: top[x] - 3 });
  }
  const px = spec.width - 5;
  entities.push({ type: 'goal_portal', x: px, y: groundY(px) });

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
  // 5 gua batu membagi level (interior lebar ~42 tile, setelah dirapikan ≥ 30).
  const caves = planCaves(top, [0, 1, 2, 3, 4].map((i) => {
    const x0 = 16 + i * 47;
    return { x0, x1: Math.min(x0 + 41, spec.width - 3) };
  }));
  const extra = new Map();
  const place = makePlacer(top, caveWallCols(caves), extra);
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

  // 5 darkZone gua batu.
  const darkZones = caves.map((c) => buildCave(extra, top, c, spec.height));

  {
    const x = place.spot(130, 3, 10);
    entities.push({ type: 'checkpoint', x, y: groundY(x) });
  }
  // 6 spora tersembunyi di area gelap + 11 musuh (4 slime, 4 moth, 3 tumbuhan spora).
  for (const tx of [40, 74, 104, 142, 176, 214]) {
    const x = place.spot(tx, 3, 8);
    entities.push({ type: 'spore_hidden', x, y: top[x] - 2 });
  }
  for (const tx of [58, 120, 200, 232]) {
    const x = place.spot(tx, 4, 8);
    entities.push({ type: 'enemy_slime', x, y: groundY(x) });
  }
  for (const tx of [86, 158, 226, 44]) {
    const x = place.spot(tx, 3, 8);
    entities.push({ type: 'enemy_moth', x, y: top[x] - 5 });
  }
  for (const tx of [100, 176, 222]) {
    const x = place.spot(tx, 3, 8);
    entities.push({ type: 'enemy_plant', x, y: groundY(x) });
  }
  // 4 lucky box mengambang 2 tile di atas tanah.
  for (const tx of [34, 112, 190, 244]) {
    const x = place.boxSpot(tx, 6);
    entities.push({ type: 'lucky_box', x, y: top[x] - 3 });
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
  const arenaStart = spec.width - spec.tailFlat;
  // Tiga gua batu: dua di lintasan, satu membungkus arena boss.
  const caves = planCaves(top, [
    { x0: 28, x1: 63 },
    { x0: 118, x1: 157 },
    { x0: arenaStart - 8, x1: Math.min(arenaStart + 35, spec.width - 3) },
  ]);
  const extra = new Map();
  const place = makePlacer(top, caveWallCols(caves), extra);
  const entities = [];
  const groundY = (x) => top[x] - 1;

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

  const darkZones = caves.map((c) => buildCave(extra, top, c, spec.height));

  {
    const x = place.spot(240, 3, 10, 200, arenaStart - 4);
    entities.push({ type: 'checkpoint', x, y: groundY(x) });
  }
  for (const tx of [52, 100, 170]) {
    const x = place.spot(tx, 3, 8);
    entities.push({ type: 'spore', x, y: top[x] - 2 });
  }
  for (const tx of [70, 132, 190]) {
    const x = place.spot(tx, 3, 8);
    entities.push({ type: 'spore_hidden', x, y: top[x] - 2 });
  }
  // 12 musuh: 4 slime, 4 moth, 4 tumbuhan spora.
  for (const tx of [46, 112, 196, 150]) {
    const x = place.spot(tx, 4, 8);
    entities.push({ type: 'enemy_slime', x, y: groundY(x) });
  }
  for (const tx of [84, 146, 214, 176]) {
    const x = place.spot(tx, 3, 8);
    entities.push({ type: 'enemy_moth', x, y: top[x] - 5 });
  }
  for (const tx of [64, 132, 200, 228]) {
    const x = place.spot(tx, 3, 8);
    entities.push({ type: 'enemy_plant', x, y: groundY(x) });
  }
  // 4 lucky box mengambang 2 tile di atas tanah.
  for (const tx of [40, 104, 180, 222]) {
    const x = place.boxSpot(tx, 6);
    entities.push({ type: 'lucky_box', x, y: top[x] - 3 });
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
