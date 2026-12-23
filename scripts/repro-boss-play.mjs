// Diagnostik: apakah boss bisa dikalahkan lewat input nyata (tanpa teleport ke atas boss)?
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
await page.goto(url, { waitUntil: 'load' });
await page.waitForFunction(() => window.__hutan?.getState?.().sceneKey === 'Title', null, { timeout: 15000 });
for (let i = 0; i < 2; i++) {
  await page.keyboard.down('ArrowRight');
  await page.waitForTimeout(100);
  await page.keyboard.up('ArrowRight');
  await page.waitForTimeout(60);
}
await page.keyboard.down('Enter');
await page.waitForTimeout(150);
await page.keyboard.up('Enter');
await page.waitForFunction(() => window.__hutan?.getState?.().sceneKey === 'Game', null, { timeout: 10000 });
await page.waitForTimeout(400);

const boss = await page.evaluate(() => window.__hutan.bossPos());
console.log('boss', boss);
// Berdiri di lantai arena, 64 px di kiri boss.
await page.evaluate(([x, y]) => window.__hutan.teleport(x, y), [boss.x - 64, boss.y + 8]);
await page.waitForTimeout(300);

let lives = await page.evaluate(() => window.__hutan.getState().lives);
for (let attempt = 0; attempt < 8; attempt++) {
  const s0 = await page.evaluate(() => window.__hutan.getState());
  console.log('before', attempt, JSON.stringify({ hits: s0.bossHits, alive: s0.bossAlive, lives: s0.lives, x: Math.round(s0.player?.x), y: Math.round(s0.player?.y), onG: s0.onGround }));
  if (s0.bossAlive === false) break;
  if (s0.lives < lives) {
    // mati: kembali ke checkpoint, ulangi
    lives = s0.lives;
    await page.waitForFunction(() => window.__hutan?.getState?.().dead === false, null, { timeout: 5000 }).catch(() => {});
    await page.evaluate(([x, y]) => window.__hutan.teleport(x, y), [boss.x - 64, boss.y + 8]);
    await page.waitForTimeout(250);
  }
  const b = await page.evaluate(() => window.__hutan.bossPos());
  if (!b) break;
  const me = await page.evaluate(() => window.__hutan.getState().player);
  // lari ke kanan lalu lompat saat dekat boss
  await page.keyboard.down('ArrowRight');
  await page.waitForTimeout(120);
  if (me.x < b.x - 34) await page.keyboard.down('Space');
  await page.waitForTimeout(150);
  await page.keyboard.up('Space');
  await page.waitForTimeout(500);
  await page.keyboard.up('ArrowRight');
  const s1 = await page.evaluate(() => window.__hutan.getState());
  console.log('after ', attempt, JSON.stringify({ hits: s1.bossHits, alive: s1.bossAlive, lives: s1.lives, x: Math.round(s1.player?.x), y: Math.round(s1.player?.y), onG: s1.onGround }));
  if (s1.bossAlive === false) break;
  await page.waitForTimeout(200);
}
const end = await page.evaluate(() => window.__hutan.getState());
console.log('END', JSON.stringify({ hits: end.bossHits, alive: end.bossAlive, lives: end.lives, deaths: end.deaths }));
await browser.close();
process.exit(0);
