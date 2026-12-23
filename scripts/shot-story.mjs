// Potret layar cerita (Title dengan sinopsis, kartu pembuka, penutup level 3) untuk review visual.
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
const outDir = process.argv[3] ?? '/tmp/lumina-story';

const browser = await chromium.launch({ executablePath, args: ['--no-sandbox'] });
const ctx = await browser.newContext({ viewport: { width: 960, height: 540 } });
await ctx.addInitScript(() => {
  window.localStorage.setItem('hutan-lumina.progress.v1', JSON.stringify({ unlocked: 3 }));
});
async function tap(page, key, ms = 140) {
  await page.keyboard.down(key);
  await page.waitForTimeout(ms);
  await page.keyboard.up(key);
  await page.waitForTimeout(90);
}
const page = await ctx.newPage();
const errors = [];
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
page.on('pageerror', (e) => errors.push(String(e)));

await page.goto(url, { waitUntil: 'load' });
await page.waitForFunction(() => window.__hutan?.getState?.().sceneKey === 'Title', null, { timeout: 20000 });
await page.waitForTimeout(1500);
await page.screenshot({ path: `${outDir}/01-title.png` });

await tap(page, 'Enter');
await page.waitForFunction(() => window.__hutan?.getState?.().sceneKey === 'Intro', null, { timeout: 8000 });
await page.waitForTimeout(900);
await page.screenshot({ path: `${outDir}/02-intro-typing.png` });
await tap(page, 'Enter');
await page.waitForFunction(() => window.__hutan?.getState?.().typing === false, null, { timeout: 4000 });
await page.waitForTimeout(200);
await page.screenshot({ path: `${outDir}/03-intro-full.png` });
await tap(page, 'Enter');
await page.waitForFunction(() => window.__hutan?.getState?.().sceneKey === 'Game', null, { timeout: 8000 });
await page.waitForTimeout(400);

await page.evaluate(() => {
  const hook = window.__hutan;
  hook.scene.scene.start('LevelClear', { level: 3, score: 1200, bonus: 500, total: 1700, lives: 1 });
});
await page.waitForFunction(() => window.__hutan?.getState?.().sceneKey === 'LevelClear', null, { timeout: 8000 });
await page.waitForTimeout(2600);
await page.screenshot({ path: `${outDir}/04-finale.png` });

console.log('shots in', outDir, 'errors:', JSON.stringify(errors));
await browser.close();
