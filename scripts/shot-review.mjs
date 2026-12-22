// Tangkapan layar + cek error konsol untuk review visual semua scene.
// Pakai: node scripts/shot-review.mjs [url] [outDir]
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

async function newPage(delayedSprites = false) {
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
  if (delayedSprites) {
    await page.route('**/assets/sprites/**', async (route) => {
      await new Promise((r) => setTimeout(r, 1500));
      await route.continue();
    });
  }
  return page;
}

const state = (page) => page.evaluate(() => window.__hutan?.getState?.() ?? {});
const shot = (page, name) => page.screenshot({ path: `${outDir}/${name}.png` });
const tap = async (page, key, ms = 120) => {
  await page.keyboard.down(key);
  await page.waitForTimeout(ms);
  await page.keyboard.up(key);
};

// ---------------------------------------------------------------- Preload
{
  const page = await newPage(true);
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(500);
  await shot(page, '01a-preload-phase1');
  await page.waitForFunction(
    () => {
      const s = window.__hutan?.getState?.();
      return s?.sceneKey === 'Preload' && s?.phase === 2;
    },
    null,
    { timeout: 15000 },
  );
  await page.waitForTimeout(250);
  await shot(page, '01b-preload-phase2');
  await page.context().close();
}

// ---------------------------------------------------------------- Title
const page = await newPage();
await page.goto(url, { waitUntil: 'load' });
await page.waitForFunction(() => window.__hutan?.getState?.().sceneKey === 'Title', null, { timeout: 20000 });
await page.waitForTimeout(1200);
await shot(page, '02-title');

// ---------------------------------------------------------------- Level 1
await tap(page, 'Enter');
await page.waitForFunction(() => window.__hutan?.getState?.().sceneKey === 'Game', null, { timeout: 10000 });
await page.waitForTimeout(900);
await shot(page, '03-game');

// Glow + slime (cahaya hanya menerangi jalan, slime tetap patroli)
let enemies = await page.evaluate(() => window.__hutan.enemyPos());
// Level 1: zona gelap di tile 56-77 dan 139-160; slime di tile 132 ada di area terang.
let slime = enemies.filter((e) => e.kind === 'slime').sort((a, b) => b.x - a.x)[0];
if (slime) {
  await page.evaluate(([x, y]) => window.__hutan.teleport(x - 44, y), [slime.x, slime.y]);
  await page.waitForTimeout(260);
  await page.keyboard.down('x');
  await page.waitForTimeout(520);
  await shot(page, '04-glow');
  const frozen = await page.evaluate(() => window.__hutan.enemyPos());
  console.log('enemies before/after glow:', enemies.length, frozen.length);
  await page.keyboard.up('x');
  await page.waitForTimeout(320);

  // Injak slime: tunggu dying > 0 lalu potret
  enemies = await page.evaluate(() => window.__hutan.enemyPos());
  slime = enemies.filter((e) => e.kind === 'slime').sort((a, b) => b.x - a.x)[0];
  if (slime) {
    await page.evaluate(([x, y]) => window.__hutan.teleport(x, y - 52), [slime.x, slime.y]);
    await page.waitForFunction(() => (window.__hutan?.getState?.().dying ?? 0) > 0, null, { timeout: 4000 });
    await page.waitForTimeout(50);
    await shot(page, '05a-slime-death');
    await page.waitForTimeout(130);
    await shot(page, '05b-slime-death-late');
    const s = await state(page);
    console.log('stomp -> enemies', s.enemies, 'dying', s.dying, 'deaths', JSON.stringify(s.deaths), 'score', s.score);
  }
  await page.waitForTimeout(900);
}

// Kena musuh → animasi mati pemain
{
  const before = await state(page);
  const list = await page.evaluate(() => window.__hutan.enemyPos());
  const target = list.filter((e) => e.kind === 'slime').sort((a, b) => b.x - a.x)[0];
  if (target) {
    await page.evaluate(([x, y]) => window.__hutan.teleport(x, y), [target.x, target.y]);
    await page.waitForFunction((l) => (window.__hutan?.getState?.().lives ?? 9) < l, before.lives, { timeout: 5000 });
    await page.waitForTimeout(70);
    await shot(page, '06-player-death');
    console.log('hit -> lives', before.lives, '->', (await state(page)).lives);
  }
  await page.waitForTimeout(1000);
}

// Pause
await tap(page, 'Escape');
await page.waitForTimeout(420);
await shot(page, '07-pause');
await tap(page, 'Escape');
await page.waitForTimeout(350);

// GameOver
{
  let capturedDeath = false;
  for (let i = 0; i < 8; i++) {
    const s = await state(page);
    if (s.sceneKey === 'GameOver') break;
    const list = await page.evaluate(() => window.__hutan.enemyPos());
    const sl = list.filter((e) => e.kind === 'slime').sort((a, b) => b.x - a.x)[0];
    if (!sl) break;
    await page.evaluate(([x, y]) => window.__hutan.teleport(x, y), [sl.x, sl.y]);
    await page.waitForTimeout(200);
    if (s.lives === 1 && !capturedDeath) {
      capturedDeath = true;
      await shot(page, '08-gameover-death-anim');
    }
    await page.waitForTimeout(1500);
  }
  await page.waitForFunction(() => window.__hutan?.getState?.().sceneKey === 'GameOver', null, { timeout: 12000 });
  await page.waitForTimeout(900);
  await shot(page, '09-gameover');
}
await page.context().close();

// ---------------------------------------------------------------- LevelClear
{
  const p = await newPage();
  await p.goto(url, { waitUntil: 'load' });
  await p.waitForFunction(() => window.__hutan?.getState?.().sceneKey === 'Title', null, { timeout: 20000 });
  await tap(p, 'Enter');
  await p.waitForFunction(() => window.__hutan?.getState?.().sceneKey === 'Game', null, { timeout: 10000 });
  await p.waitForTimeout(500);
  const terrain = await p.evaluate(() => window.__hutan.terrain());
  const width = terrain.width;
  const px = (width - 5) * 16 + 8;
  const row = terrain.top[width - 5];
  await p.evaluate(([x, y]) => window.__hutan.teleport(x, y), [px, row * 16 - 24]);
  await p.waitForFunction(() => window.__hutan?.getState?.().sceneKey === 'LevelClear', null, { timeout: 8000 });
  await p.waitForTimeout(900);
  await shot(p, '10-levelclear');
  await p.context().close();
}

// ---------------------------------------------------------------- Boss (L3)
{
  const p = await newPage();
  await p.goto(url, { waitUntil: 'load' });
  await p.waitForFunction(() => window.__hutan?.getState?.().sceneKey === 'Title', null, { timeout: 20000 });
  await tap(p, 'ArrowRight', 100);
  await p.waitForTimeout(150);
  await tap(p, 'ArrowRight', 100);
  await p.waitForTimeout(150);
  console.log('title selected', (await state(p)).selected);
  await tap(p, 'Enter');
  await p.waitForFunction(() => window.__hutan?.getState?.().sceneKey === 'Game', null, { timeout: 10000 });
  await p.waitForTimeout(900);
  await p.evaluate(() => {
    const b = window.__hutan.bossPos?.();
    if (b) window.__hutan.teleport(b.x - 70, b.y);
  });
  await p.waitForTimeout(200);
  await p.keyboard.down('x');
  await p.waitForTimeout(600);
  await shot(p, '11-boss-lit');
  await p.keyboard.up('x');
  await p.context().close();
}

console.log('errors:', JSON.stringify(errors));
await browser.close();
