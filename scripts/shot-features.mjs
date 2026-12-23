// Tangkapan layar fitur baru: lucky box (utuh/bekas/pop-up) dan tumbuhan spora (tembak/mati).
// Pakai: node scripts/shot-features.mjs [url] [outDir]
import { chromium } from '@playwright/test';
import { existsSync, mkdirSync } from 'node:fs';

const CANDIDATES = [
  '/root/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome',
  '/root/.cache/ms-playwright/chromium-1234/chrome-linux/chrome',
];
const executablePath = CANDIDATES.find((p) => existsSync(p));
const url = process.argv[2] ?? 'http://127.0.0.1:4321/?debug=1';
const outDir = process.argv[3] ?? '/tmp/lumina-shots';
mkdirSync(outDir, { recursive: true });

const browser = await chromium.launch({ executablePath, args: ['--no-sandbox'] });
const ctx = await browser.newContext({ viewport: { width: 960, height: 540 } });
await ctx.addInitScript(() => {
  window.localStorage.setItem('hutan-lumina.progress.v1', JSON.stringify({ unlocked: 3 }));
});
const page = await ctx.newPage();
const errors = [];
page.on('console', (m) => {
  if (m.type() === 'error') errors.push(m.text());
});
page.on('pageerror', (e) => errors.push(String(e)));

const state = () => page.evaluate(() => window.__hutan.getState());
const shot = (name) => page.screenshot({ path: `${outDir}/${name}.png` });

await page.goto(url, { waitUntil: 'load' });
await page.waitForFunction(() => window.__hutan?.getState?.().sceneKey === 'Title', null, { timeout: 20000 });
await page.keyboard.press('Enter');
await page.waitForFunction(() => window.__hutan?.getState?.().sceneKey === 'Game', null, { timeout: 15000 });
await page.waitForTimeout(400);

const terrain = await page.evaluate(() => window.__hutan.terrain());
const groundYAt = (x) => terrain.top[Math.floor(x / 16)] * 16 - 16;

// 1. Lucky box utuh + musuh di sekitarnya
const box = (await state()).boxes[0];
await page.evaluate(([x, y]) => window.__hutan.teleport(x, y), [box.x - 90, groundYAt(box.x - 90)]);
await page.waitForTimeout(350);
await shot('30-box-idle');

// 2. Sundul kotak → pop-up hadiah
await page.evaluate(([x, y]) => window.__hutan.teleport(x, y), [box.x, groundYAt(box.x)]);
await page.waitForTimeout(200);
await page.keyboard.down('Space');
await page.waitForFunction(() => (window.__hutan.getState().boxRewards ?? []).length > 0, null, { timeout: 4000 });
await page.waitForTimeout(180);
await shot('31-box-popup');
await page.keyboard.up('Space');
await page.waitForTimeout(500);
await shot('32-box-used');

// 3. Tumbuhan spora menembak
const plants = (await page.evaluate(() => window.__hutan.enemyPos())).filter((e) => e.kind === 'plant');
const plant = plants[0];
const standX = plant.x - 64;
await page.evaluate(([x, y]) => window.__hutan.teleport(x, y), [standX, groundYAt(standX)]);
await page.waitForFunction(() => (window.__hutan.getState().plantShots ?? []).length > 0, null, { timeout: 3000 });
await page.waitForTimeout(220);
await shot('33-plant-shoot');

// 4. Injak tumbuhan → animasi layu
const p2 = (await page.evaluate(() => window.__hutan.enemyPos())).filter((e) => e.kind === 'plant')[0];
await page.evaluate(([x, y]) => window.__hutan.teleport(x, y - 52), [p2.x, p2.y]);
await page.waitForFunction(() => (window.__hutan.getState().deaths ?? []).includes('plant'), null, { timeout: 4000 });
await page.waitForTimeout(160);
await shot('34-plant-death');

console.log(JSON.stringify({ errors, shots: ['30-box-idle', '31-box-popup', '32-box-used', '33-plant-shoot', '34-plant-death'] }, null, 2));
try {
  await browser.close();
} catch {}
