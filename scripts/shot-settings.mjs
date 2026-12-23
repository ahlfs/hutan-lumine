// Potret halaman PENGATURAN (dari judul dan dari menu jeda) untuk review visual.
import { chromium } from '@playwright/test';
import { existsSync, mkdirSync } from 'node:fs';

const CANDIDATES = [
  '/root/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome',
  '/root/.cache/ms-playwright/chromium-1234/chrome-linux/chrome',
  '/usr/bin/chromium-browser',
  '/snap/bin/chromium',
];
const executablePath = CANDIDATES.find((p) => existsSync(p));
const url = process.argv[2] ?? 'http://127.0.0.1:4322/?debug=1';
const dir = process.argv[3] ?? '/tmp/lumina-shots';
mkdirSync(dir, { recursive: true });

const browser = await chromium.launch({ executablePath, args: ['--no-sandbox'] });
const ctx = await browser.newContext({ viewport: { width: 960, height: 540 } });
const page = await ctx.newPage();
const errors = [];
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
page.on('pageerror', (e) => errors.push(String(e)));
const state = () => page.evaluate(() => window.__hutan?.getState?.() ?? {});

async function tap(page, key, ms = 110) {
  await page.keyboard.down(key);
  await page.waitForTimeout(ms);
  await page.keyboard.up(key);
  await page.waitForTimeout(80);
}


await page.goto(url, { waitUntil: 'load' });
await page.waitForFunction(() => window.__hutan?.getState?.().sceneKey === 'Title', null, { timeout: 20000 });
await page.waitForTimeout(1400);
await page.screenshot({ path: `${dir}/settings-title-button.png` });

await tap(page, 's');
await page.waitForFunction(() => window.__hutan?.getState?.().sceneKey === 'Settings', null, { timeout: 8000 });
await page.waitForTimeout(450);
await page.screenshot({ path: `${dir}/settings-default.png` });

for (let i = 0; i < 3; i++) {
  await page.keyboard.down('ArrowLeft');
  await page.waitForTimeout(70);
  await page.keyboard.up('ArrowLeft');
  await page.waitForTimeout(90);
}
await page.keyboard.down('ArrowDown');
await page.waitForTimeout(70);
await page.keyboard.up('ArrowDown');
await page.waitForTimeout(90);
for (let i = 0; i < 5; i++) {
  await page.keyboard.down('ArrowLeft');
  await page.waitForTimeout(70);
  await page.keyboard.up('ArrowLeft');
  await page.waitForTimeout(90);
}
await page.waitForTimeout(300);
await page.screenshot({ path: `${dir}/settings-adjusted.png` });
console.log('settings state:', JSON.stringify(await state()));

await tap(page, 'Escape');
await page.waitForFunction(() => window.__hutan?.getState?.().sceneKey === 'Title', null, { timeout: 8000 });
await page.waitForTimeout(400);
await tap(page, 'Enter');
await page.waitForFunction(
  () => ['Intro', 'Game'].includes(window.__hutan?.getState?.().sceneKey ?? ''),
  null,
  { timeout: 10000 },
);
if ((await state()).sceneKey === 'Intro') {
  await page.waitForTimeout(300);
  await tap(page, 'Escape');
  await page.waitForFunction(() => window.__hutan?.getState?.().sceneKey === 'Game', null, { timeout: 8000 });
}
await page.waitForTimeout(500);
await tap(page, 'Escape');
await page.waitForFunction(() => window.__hutan?.getState?.().sceneKey === 'Pause', null, { timeout: 8000 });
await page.waitForTimeout(700);
await page.screenshot({ path: `${dir}/pause-four-options.png` });

console.log('errors:', JSON.stringify(errors));
await browser.close();
