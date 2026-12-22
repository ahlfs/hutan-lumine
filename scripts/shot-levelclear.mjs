// Potret layar LevelClear dari build lokal untuk review visual.
import { chromium } from '@playwright/test';
import { existsSync } from 'node:fs';

const CANDIDATES = [
  '/root/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome',
  '/root/.cache/ms-playwright/chromium-1234/chrome-linux/chrome',
  '/usr/bin/chromium-browser',
  '/snap/bin/chromium',
];
const executablePath = CANDIDATES.find((p) => existsSync(p));
const url = process.argv[2] ?? 'http://127.0.0.1:4321/?debug=1';
const out = process.argv[3] ?? '/tmp/lumina-shots/levelclear.png';

const browser = await chromium.launch({ executablePath, args: ['--no-sandbox'] });
const ctx = await browser.newContext({ viewport: { width: 960, height: 540 } });
await ctx.addInitScript(() => {
  window.localStorage.setItem('hutan-lumina.progress.v1', JSON.stringify({ unlocked: 3 }));
});
const page = await ctx.newPage();
const errors = [];
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
page.on('pageerror', (e) => errors.push(String(e)));

await page.goto(url, { waitUntil: 'load' });
await page.waitForFunction(() => window.__hutan?.getState?.().sceneKey === 'Title', null, { timeout: 20000 });
await page.keyboard.press('Enter');
await page.waitForFunction(() => window.__hutan?.getState?.().sceneKey === 'Game', null, { timeout: 10000 });
await page.waitForTimeout(500);
const terrain = await page.evaluate(() => window.__hutan.terrain());
const width = terrain.width;
const px = (width - 5) * 16 + 8;
const row = terrain.top[width - 5];
await page.evaluate(([x, y]) => window.__hutan.teleport(x, y), [px, row * 16 - 24]);
await page.waitForFunction(() => window.__hutan?.getState?.().sceneKey === 'LevelClear', null, { timeout: 8000 });
await page.waitForTimeout(1200);
await page.screenshot({ path: out });
console.log('shot:', out, 'errors:', JSON.stringify(errors));
await browser.close();
