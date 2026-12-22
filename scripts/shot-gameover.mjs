// Tangkapan layar Title + GameOver untuk review visual musik & ilustrasi kekalahan.
// Pakai: node scripts/shot-gameover.mjs [url] [outDir]
import { chromium } from '@playwright/test';
import { existsSync, mkdirSync } from 'node:fs';

const CANDIDATES = [
  '/root/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome',
  '/root/.cache/ms-playwright/chromium-1234/chrome-linux/chrome',
  '/usr/bin/chromium-browser',
  '/snap/bin/chromium',
];
const executablePath = CANDIDATES.find((p) => existsSync(p));
const url = process.argv[2] ?? 'http://127.0.0.1:4321/?debug=1';
const outDir = process.argv[3] ?? '/tmp/lumina-shots';
mkdirSync(outDir, { recursive: true });

const browser = await chromium.launch({ executablePath, args: ['--no-sandbox'] });
const errors = [];
const ctx = await browser.newContext({ viewport: { width: 960, height: 540 } });
await ctx.addInitScript(() => {
  window.localStorage.setItem('hutan-lumina.progress.v1', JSON.stringify({ unlocked: 3 }));
});
const page = await ctx.newPage();
page.on('console', (m) => {
  if (m.type() === 'error' && !m.location().url.endsWith('/favicon.ico')) {
    errors.push(`${m.text()} @ ${m.location().url}`);
  }
});
page.on('pageerror', (e) => errors.push(String(e)));

const state = () => page.evaluate(() => window.__hutan?.getState?.() ?? {});
const shot = (name) => page.screenshot({ path: `${outDir}/${name}.png` });
const tap = async (key, ms = 120) => {
  await page.keyboard.down(key);
  await page.waitForTimeout(ms);
  await page.keyboard.up(key);
};

await page.goto(url, { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => window.__hutan?.getState?.().sceneKey === 'Title', null, { timeout: 20_000 });
await page.waitForTimeout(1200);
await shot('g1-title');
console.log('title', JSON.stringify(await state()));

await tap('Enter');
await page.waitForFunction(() => window.__hutan?.getState?.().sceneKey === 'Game', null, { timeout: 12_000 });
await page.waitForTimeout(900);
console.log('game', JSON.stringify({ music: (await state()).music, volume: (await state()).musicVolume }));

const slime = (await page.evaluate(() => window.__hutan?.enemyPos?.() ?? [])).find((e) => e.kind === 'slime');
for (let i = 0; i < 5; i++) {
  if ((await state()).sceneKey === 'GameOver') break;
  await page.evaluate(([x, y]) => window.__hutan.teleport(x, y), [slime.x, slime.y]);
  await page.waitForTimeout(2300);
}
await page.waitForFunction(() => window.__hutan?.getState?.().sceneKey === 'GameOver', null, { timeout: 12_000 });
await page.waitForTimeout(1600);
await shot('g2-gameover');
console.log('gameover', JSON.stringify(await state()));

await browser.close();
console.log(errors.length ? `ERRORS: ${errors.join(' | ')}` : 'no console errors');
