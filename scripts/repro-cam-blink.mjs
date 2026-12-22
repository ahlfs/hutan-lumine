// Cari frame di mana kamera bergerak vertikal saat pemain tidak menapak (blink ke atas).
// Pakai: node scripts/repro-cam-blink.mjs [url]
import { chromium } from '@playwright/test';
import { existsSync } from 'node:fs';

const CANDIDATES = [
  '/root/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome',
  '/root/.cache/ms-playwright/chromium-1234/chrome-linux64/chrome',
  '/usr/bin/chromium-browser',
  '/snap/bin/chromium',
];
const executablePath = CANDIDATES.find((p) => existsSync(p));
const url = process.argv[2] ?? 'http://127.0.0.1:4321/?debug=1';

const browser = await chromium.launch({ executablePath, args: ['--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));

await page.addInitScript(() => {
  window.localStorage.setItem('hutan-lumina.progress.v1', JSON.stringify({ unlocked: 3 }));
});
await page.goto(url, { waitUntil: 'load' });
await page.waitForFunction(() => window.__hutan?.getState?.().sceneKey === 'Title', null, { timeout: 20000 });

async function tap(key, ms = 120) {
  await page.keyboard.down(key);
  await page.waitForTimeout(ms);
  await page.keyboard.up(key);
  await page.waitForTimeout(60);
}

const level = Number(process.argv[3] ?? 1);
for (let i = 1; i < level; i++) await tap('ArrowRight', 90);
await tap('Enter');
await page.waitForFunction(() => window.__hutan?.getState?.().sceneKey === 'Game', null, { timeout: 15000 });
await page.waitForTimeout(300);

await page.evaluate(() => {
  window.__rec = [];
  const scene = window.__hutan.scene;
  scene.events.on('postupdate', () => {
    const s = window.__hutan.getState();
    if (!s.player) return;
    window.__rec.push({
      t: Math.round(performance.now()),
      y: s.player.y,
      x: s.player.x,
      vy: s.player.vy,
      g: s.onGround,
      camY: s.camera.scrollY,
      camX: s.camera.scrollX,
    });
  });
});

// Bot: lari kanan sambil lompat berulang, sesekali berhenti & lompat di tempat.
const actions = [
  ['ArrowRight', 420, 'Space'],
  ['ArrowRight', 380, 'Space'],
  ['ArrowRight', 520, 'Space'],
  [null, 0, 'Space'],
  ['ArrowRight', 300, 'Space'],
  ['ArrowRight', 450, 'Space'],
  ['ArrowRight', 350, 'Space'],
  ['ArrowRight', 600, 'Space'],
  [null, 0, 'Space'],
  ['ArrowRight', 500, 'Space'],
  ['ArrowRight', 400, 'Space'],
  ['ArrowRight', 800, 'Space'],
];
for (const [dir, dirMs, jump] of actions) {
  if (dir) await page.keyboard.down(dir);
  await page.keyboard.down(jump);
  await page.waitForTimeout(240);
  await page.keyboard.up(jump);
  if (dir) {
    await page.waitForTimeout(Math.max(0, dirMs - 240));
    await page.keyboard.up(dir);
  } else {
    await page.waitForTimeout(300);
  }
  await page.waitForTimeout(120);
}

const rec = await page.evaluate(() => window.__rec ?? []);
await browser.close();

let anomalies = 0;
const report = [];
for (let i = 1; i < rec.length; i++) {
  const a = rec[i - 1];
  const b = rec[i];
  const dy = b.camY - a.camY;
  if (dy === 0) continue;
  const airborne = !a.g || !b.g;
  // Kamera naik saat melompat/mendarat = blink. Turun saat jatuh (mengikuti pemain) wajar.
  const badUp = dy < 0;
  // Saat menapak, penyesuaian vertikal tidak boleh lebih dari 1 langkah (2 px)/frame.
  const badJump = !airborne && Math.abs(dy) > 2;
  if (badUp || badJump) {
    anomalies++;
    report.push({ i, dy, from: a, to: b });
  }
}
const ctx = Number(process.argv[4] ?? 0);
const windows = ctx > 0 ? report.slice(0, 4).map((r) => rec.slice(Math.max(0, r.i - ctx), r.i + 4)) : undefined;
console.log(JSON.stringify({ frames: rec.length, anomalies, first: report.slice(0, 12), windows, errors }, null, 2));
