// Ukur kotak fisika hero vs slime setelah perbaikan + tangkapan layar overlay.
// Pakai: node scripts/probe-hitbox3.mjs [url]
import { chromium } from '@playwright/test';
import { existsSync, mkdirSync } from 'node:fs';

const CANDIDATES = [
  '/root/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome',
  '/root/.cache/ms-playwright/chromium-1234/chrome-linux/chrome',
  '/usr/bin/chromium-browser',
];
const executablePath = CANDIDATES.find((p) => existsSync(p));
const url = process.argv[2] ?? 'http://localhost:5174/?debug=1';
const outDir = '/tmp/lumina-hitbox';
mkdirSync(outDir, { recursive: true });

const browser = await chromium.launch({ executablePath, args: ['--no-sandbox'] });
const ctx = await browser.newContext({ viewport: { width: 960, height: 540 } });
await ctx.addInitScript(() => {
  window.localStorage.setItem('hutan-lumina.progress.v1', JSON.stringify({ unlocked: 3 }));
});
const page = await ctx.newPage();
const errors = [];
page.on('console', (m) => {
  if (m.type() === 'error' && !m.location().url.endsWith('/favicon.ico')) errors.push(m.text());
});
page.on('pageerror', (e) => errors.push(String(e)));
await page.goto(url, { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => window.__hutan?.getState?.().sceneKey === 'Title', null, { timeout: 15000 });
await page.keyboard.press('Enter');
await page.waitForFunction(() => window.__hutan?.getState?.().sceneKey === 'Intro', null, { timeout: 8000 });
await page.keyboard.press('Escape');
await page.waitForFunction(() => window.__hutan?.getState?.().sceneKey === 'Game', null, { timeout: 15000 });
await page.waitForTimeout(600);

// Pilih slime yang berdiri di tanah datar dan punya tanah datar 30 px di kirinya.
const spot = await page.evaluate(() => {
  const list = window.__hutan.enemyPos().filter((e) => e.kind === 'slime');
  const t = window.__hutan.terrain();
  const groundAt = (x, y) => {
    const col = Math.floor(x / 16);
    const top = t.top[col];
    return top !== null && Math.abs(top * 16 - y) <= 1;
  };
  for (const s of list) {
    const ground = s.y + 12; // dasar frame 24 = permukaan tanah
    if (groundAt(s.x, ground) && groundAt(s.x - 24, ground) && groundAt(s.x - 40, ground)) return s;
  }
  return list[0];
});
await page.evaluate(([x, y]) => window.__hutan.teleport(x, y), [spot.x - 30, spot.y]);
await page.waitForTimeout(350);

const info = await page.evaluate(() => {
  const s = window.__hutan.getState();
  const p = window.__hutan.probe();
  return { player: s.player, body: p.body, sprite: p.sprite };
});
console.log('player', JSON.stringify(info));

// Gambar kotak hero (merah) + slime (kuning) di layar, lalu tangkap layar.
await page.evaluate(() => {
  const scene = window.__hutan.scene;
  const cam = scene.cameras.main;
  const g = scene.add.graphics().setDepth(9999).setScrollFactor(0);
  const draw = (color, body) => {
    g.lineStyle(1, color, 1).strokeRect(body.x - cam.scrollX, body.y - cam.scrollY, body.width, body.height);
  };
  draw(0xff2b2b, scene.player.sprite.body);
  for (const s of scene.slimes) if (s.alive) draw(0xffd83b, s.sprite.body);
});
const shot = await page.screenshot({ path: `${outDir}/boxes-fixed.png` });

// Posisi relatif badan hero & slime untuk laporan.
const rel = await page.evaluate(() => {
  const scene = window.__hutan.scene;
  const p = scene.player.sprite;
  const pb = scene.player.sprite.body;
  const sl = scene.slimes.find((s) => s.alive).sprite;
  const sb = sl.body;
  return {
    heroSprite: { x: p.x, y: p.y },
    heroBody: { l: pb.x, t: pb.y, r: pb.right, b: pb.bottom, w: pb.width, h: pb.height },
    slimeSprite: { x: sl.x, y: sl.y },
    slimeBody: { l: sb.x, t: sb.y, r: sb.right, b: sb.bottom, w: sb.width, h: sb.height },
  };
});
console.log('rel', JSON.stringify(rel));
console.log('errors', errors.slice(0, 5));
await browser.close();
