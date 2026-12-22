// Ambil screenshot terpotong di sekitar hero & mulut gua untuk inspeksi visual.
// Pakai: node scripts/shot-detail.mjs [url]
import { chromium } from '@playwright/test';
import { existsSync, mkdirSync } from 'node:fs';

const CANDIDATES = [
  '/root/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome',
  '/root/.cache/ms-playwright/chromium-1234/chrome-linux/chrome',
];
const executablePath = CANDIDATES.find((p) => existsSync(p));
const url = process.argv[2] ?? 'http://localhost:5181/?debug=1';
const OUT = '/tmp/lumina-shots';
mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({ executablePath, args: ['--no-sandbox'] });
const context = await browser.newContext({ viewport: { width: 960, height: 540 } });
await context.addInitScript(() => {
  window.localStorage.setItem('hutan-lumina.progress.v1', JSON.stringify({ unlocked: 3 }));
});
const page = await context.newPage();
const waitScene = (key, timeout = 15000) =>
  page.waitForFunction((k) => window.__hutan?.getState?.().sceneKey === k, key, { timeout });

await page.goto(url, { waitUntil: 'load' });
await waitScene('Title', 20000);
await page.keyboard.down('Enter');
await page.waitForTimeout(120);
await page.keyboard.up('Enter');
await waitScene('Game');
await page.waitForTimeout(600);

const view = async () => page.evaluate(() => {
  const c = document.querySelector('canvas');
  const r = c.getBoundingClientRect();
  const s = window.__hutan.getState();
  return { rect: { x: r.x, y: r.y, w: r.width, h: r.height }, scale: r.width / 480, state: s };
});

/** clip di sekitar titik world (wx, wy) */
async function clipAround(wx, wy, halfW, halfH, path) {
  const { rect, scale, state } = await view();
  const sx = rect.x + (wx - state.camera.scrollX) * scale;
  const sy = rect.y + (wy - state.camera.scrollY) * scale;
  const clip = {
    x: Math.max(0, Math.round(sx - halfW)),
    y: Math.max(0, Math.round(sy - halfH)),
    width: Math.round(halfW * 2),
    height: Math.round(halfH * 2),
  };
  await page.screenshot({ path, clip });
}

// 1. hero di awal level 1
let { state } = await view();
await clipAround(state.player.x, state.player.y, 120, 80, `${OUT}/d1-hero.png`);

// 2. hero di dalam gua L2, glow menyala (dekat dinding batu)
await page.evaluate(() => window.__hutan.startLevel(2));
await waitScene('Game');
await page.waitForTimeout(400);
const terrain = await page.evaluate(() => window.__hutan.terrain());
const gy = terrain.top[32];
await page.evaluate(([x, y]) => window.__hutan.teleport(x, y), [32 * 16, gy * 16 - 30]);
await page.waitForTimeout(500);
await page.keyboard.down('x');
await page.waitForTimeout(450);
({ state } = await view());
await clipAround(state.player.lantern.x, state.player.lantern.y, 200, 130, `${OUT}/d2-cave-glow.png`);
await page.keyboard.up('x');
await page.waitForTimeout(700);
({ state } = await view());
await clipAround(state.player.lantern.x, state.player.lantern.y, 200, 130, `${OUT}/d3-cave-ambient.png`);

// 3. mulut gua L1 dari luar
await page.evaluate(() => window.__hutan.startLevel(1));
await waitScene('Game');
await page.waitForTimeout(400);
const t1 = await page.evaluate(() => window.__hutan.terrain());
await page.evaluate(([x, y]) => window.__hutan.teleport(x, y), [50 * 16, t1.top[50] * 16 - 30]);
await page.waitForTimeout(700);
({ state } = await view());
await clipAround(state.player.x + 100, state.player.y - 40, 240, 140, `${OUT}/d4-cave-mouth.png`);

console.log(JSON.stringify({ scale: (await view()).scale, player: state.player, camera: state.camera }));
await browser.close();
process.exit(0);
