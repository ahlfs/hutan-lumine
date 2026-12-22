// Diagnostik boss L3: teleport dekat boss, tahan glow, lihat bossHits.
import { chromium } from '@playwright/test';
import { existsSync } from 'node:fs';

const CANDIDATES = [
  '/root/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome',
  '/root/.cache/ms-playwright/chromium-1234/chrome-linux/chrome',
  '/usr/bin/chromium-browser',
  '/snap/bin/chromium',
];
const executablePath = CANDIDATES.find((p) => existsSync(p));
const url = process.argv[2] ?? 'http://127.0.0.1:5175/?debug=1';

const browser = await chromium.launch({ executablePath, args: ['--no-sandbox'] });
const ctx = await browser.newContext({ viewport: { width: 960, height: 540 } });
await ctx.addInitScript(() => window.localStorage.setItem('hutan-lumina.progress.v1', JSON.stringify({ unlocked: 3 })));
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
await page.goto(url, { waitUntil: 'load' });
await page.waitForFunction(() => window.__hutan?.getState?.().sceneKey === 'Title', null, { timeout: 15000 });
await page.keyboard.down('ArrowRight');
await page.waitForTimeout(100);
await page.keyboard.up('ArrowRight');
await page.waitForTimeout(60);
await page.keyboard.down('ArrowRight');
await page.waitForTimeout(100);
await page.keyboard.up('ArrowRight');
await page.waitForTimeout(60);
await page.keyboard.down('Enter');
await page.waitForTimeout(150);
await page.keyboard.up('Enter');
await page.waitForFunction(() => window.__hutan?.getState?.().sceneKey === 'Game', null, { timeout: 10000 });
await page.waitForTimeout(300);

const boss = await page.evaluate(() => window.__hutan.bossPos());
console.log('boss', boss);
await page.evaluate(([x, y]) => window.__hutan.teleport(x, y), [boss.x - 60, boss.y - 40]);
await page.waitForTimeout(300);
await page.keyboard.down('x');
for (let i = 0; i < 12; i++) {
  await page.waitForTimeout(300);
  const s = await page.evaluate(() => window.__hutan.getState());
  console.log(i, JSON.stringify({ x: Math.round(s.player?.x), y: Math.round(s.player?.y), onG: s.onGround, e: s.energy, glow: s.glowOn, hits: s.bossHits, alive: s.bossAlive, lives: s.lives, scene: s.sceneKey }));
  if (s.sceneKey !== 'Game') break;
}
await page.keyboard.up('x');
console.log('errors', errors.slice(0, 5));
await browser.close();
process.exit(0);
