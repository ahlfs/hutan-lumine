// Verifikasi cepat di browser: buka halaman preview, tunggu scene tertentu, cetak state.
// Pakai: node scripts/verify-page.mjs <url> [sceneKey] [timeoutMs]
import { chromium } from '@playwright/test';
import { existsSync } from 'node:fs';

const CANDIDATES = [
  '/root/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome',
  '/root/.cache/ms-playwright/chromium-1234/chrome-linux/chrome',
  '/usr/bin/chromium-browser',
  '/snap/bin/chromium',
];
const executablePath = CANDIDATES.find((p) => existsSync(p));

const url = process.argv[2] ?? 'http://127.0.0.1:5174/?debug=1';
const wantScene = process.argv[3] ?? 'Title';
const timeoutMs = Number(process.argv[4] ?? 15000);

const browser = await chromium.launch({ executablePath, args: ['--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', (e) => errors.push(String(e)));
await page.goto(url, { waitUntil: 'load' });
let state = null;
try {
  await page.waitForFunction(
    (key) => window.__hutan && window.__hutan.getState && window.__hutan.getState().sceneKey === key,
    wantScene,
    { timeout: timeoutMs },
  );
} catch { /* dicetak di bawah */ }
state = await page.evaluate(() => (window.__hutan ? window.__hutan.getState() : null));
const title = await page.title();
const canvas = await page.evaluate(() => {
  const c = document.querySelector('canvas');
  return c ? { w: c.width, h: c.height } : null;
});
console.log(JSON.stringify({ title, canvas, state, errors: errors.slice(0, 10) }, null, 2));

if (process.argv.includes('--screenshot')) {
  await page.screenshot({ path: 'docs/asset-review/title.png' });
}
if (process.argv.includes('--start-game')) {
  await page.keyboard.press('Enter');
  await page.waitForTimeout(1500);
  const after = await page.evaluate(() => (window.__hutan ? window.__hutan.getState() : null));
  console.log('AFTER_ENTER', JSON.stringify(after));
}
await browser.close();
