// Verifikasi live: cahaya lentera tidak membekukan/menghentikan slime (hanya menerangi jalan).
import { chromium } from 'playwright';
import { existsSync } from 'node:fs';

const CANDIDATES = [
  '/root/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome',
  '/root/.cache/ms-playwright/chromium-1234/chrome-linux/chrome',
  '/usr/bin/chromium-browser',
  '/snap/bin/chromium',
];
const executablePath = CANDIDATES.find((p) => existsSync(p));
const URL = process.env.LUMINA_URL ?? 'https://lumina.ahlulfirdaus.cv/?debug=1';

const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'], ...(executablePath ? { executablePath } : {}) });
const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => {
  if (m.type() === 'error') errors.push(m.text());
});

await page.addInitScript(() => {
  window.localStorage.setItem('hutan-lumina.progress.v1', JSON.stringify({ unlocked: 3 }));
});
await page.goto(URL, { waitUntil: 'load' });
await page.waitForFunction(() => window.__hutan?.getState?.().sceneKey === 'Title', null, { timeout: 20000 });
await page.keyboard.press('Enter');
await page.waitForFunction(() => window.__hutan?.getState?.().sceneKey === 'Game', null, { timeout: 15000 });
await page.waitForTimeout(500);

const state = () => page.evaluate(() => window.__hutan.getState());
const slimes = () => page.evaluate(() => (window.__hutan.enemyPos?.() ?? []).filter((e) => e.kind === 'slime').sort((a, b) => b.x - a.x));
const s0 = await state();
const target = (await slimes())[0];
if (!target) throw new Error('tidak ada slime di level 1');
await page.evaluate(([x, y]) => window.__hutan.teleport(x - 80, y), [target.x, target.y]);
await page.waitForTimeout(450);
await page.keyboard.down('x');
await page.waitForTimeout(450);
const lit = await state();
const a = (await slimes())[0];
await page.waitForTimeout(600);
const b = (await slimes())[0];
await page.keyboard.up('x');

const out = {
  url: URL,
  glowOn: lit.glowOn,
  livesBefore: s0.lives,
  livesDuring: lit.lives,
  slimeMovedPx: Math.round((b.x - a.x) * 10) / 10,
  sameEnemyCount: lit.enemies === s0.enemies,
  errors,
};
console.log(JSON.stringify(out, null, 2));
const failed = !out.glowOn || Math.abs(out.slimeMovedPx) <= 4 || !out.sameEnemyCount || out.errors.length > 0;
try {
  await browser.close();
} catch {
  // abaikan error teardown Chromium
}
process.exit(failed ? 1 : 0);
