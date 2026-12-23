// Potret semua layar menu (judul, intro, jeda, setelan, level selesai, penutup, kalah)
// untuk review tata letak teks. Pakai: node scripts/shot-screens.mjs [url] [outDir]
import { chromium } from '@playwright/test';
import { existsSync, mkdirSync } from 'node:fs';

const CANDIDATES = [
  '/root/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome',
  '/root/.cache/ms-playwright/chromium-1234/chrome-linux/chrome',
  '/usr/bin/chromium-browser',
  '/snap/bin/chromium',
];
const executablePath = CANDIDATES.find((p) => existsSync(p));
const url = process.argv[2] ?? 'http://localhost:4321/?debug=1';
const outDir = process.argv[3] ?? '/tmp/lumina-screens';
mkdirSync(outDir, { recursive: true });

const browser = await chromium.launch({ executablePath, args: ['--no-sandbox'] });
const ctx = await browser.newContext({ viewport: { width: 960, height: 540 } });
await ctx.addInitScript(() => {
  window.localStorage.setItem('hutan-lumina.progress.v1', JSON.stringify({ unlocked: 3 }));
});
const page = await ctx.newPage();
const errors = [];
page.on('console', (m) => m.type() === 'error' && !m.location().url.endsWith('/favicon.ico') && errors.push(m.text()));
page.on('pageerror', (e) => errors.push(String(e)));

const state = () => page.evaluate(() => window.__hutan?.getState?.() ?? {});
const shot = (name) => page.screenshot({ path: `${outDir}/${name}.png` });
const tap = async (key, ms = 120) => {
  await page.keyboard.down(key);
  await page.waitForTimeout(ms);
  await page.keyboard.up(key);
  await page.waitForTimeout(90);
};
const waitScene = (key, timeout = 12000) =>
  page.waitForFunction((k) => window.__hutan?.getState?.().sceneKey === k, key, { timeout });
/** Hentikan semua scene aktif lalu mulai satu scene (meniru alur scene.start dari dalam game). */
const go = (key, data = {}) =>
  page.evaluate(
    ([k, d]) => {
      const mgr = window.__hutan.scene.scene.manager;
      for (const sc of mgr.getScenes(true)) mgr.stop(sc.scene.key);
      mgr.start(k, d);
    },
    [key, data],
  );

await page.goto(url, { waitUntil: 'domcontentloaded' });
await waitScene('Title', 20000);
await page.waitForTimeout(1300);
await shot('01-title');

// Kartu pembuka
await tap('Enter');
await waitScene('Intro');
await page.waitForTimeout(700);
await tap('Enter');
await page.waitForFunction(() => window.__hutan?.getState?.().typing === false, null, { timeout: 6000 });
await page.waitForTimeout(250);
await shot('02-intro');
await tap('Enter');
await waitScene('Game');
await page.waitForTimeout(500);

// Jeda
await tap('Escape');
await waitScene('Pause');
await page.waitForTimeout(500);
await shot('03-pause');
await tap('Escape');
await waitScene('Game');

// Setelan dari judul
await go('Title');
await waitScene('Title');
await page.waitForTimeout(700);
await tap('s');
await waitScene('Settings');
await page.waitForTimeout(500);
await shot('04-settings');
await tap('Escape');
await waitScene('Title');

// Level selesai (level 1)
await go('LevelClear', { level: 1, score: 800, bonus: 1500, total: 2300, lives: 3 });
await waitScene('LevelClear');
await page.waitForTimeout(1700);
await shot('05-levelclear');

// Penutup level 3
await go('LevelClear', { level: 3, score: 1200, bonus: 500, total: 1700, lives: 1 });
await waitScene('LevelClear');
await page.waitForTimeout(2600);
await shot('06-finale');

// Kalah
await go('GameOver', { level: 1, score: 640 });
await waitScene('GameOver');
await page.waitForTimeout(1900);
await shot('07-gameover');

console.log('shots in', outDir, 'errors:', JSON.stringify(errors), 'last:', JSON.stringify(await state()));
await browser.close();
process.exit(0);
