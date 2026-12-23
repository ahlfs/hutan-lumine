// Reproduksi: apakah pemain tenggelam ke tanah setelah respawn (spawn / checkpoint / jatuh jurang).
// Pakai: node scripts/repro-respawn-sink.mjs [url]
import { chromium } from '@playwright/test';
import { existsSync, mkdirSync } from 'node:fs';

const CANDIDATES = [
  '/root/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome',
  '/root/.cache/ms-playwright/chromium-1234/chrome-linux/chrome',
  '/usr/bin/chromium-browser',
];
const executablePath = CANDIDATES.find((p) => existsSync(p));
const url = process.argv[2] ?? 'http://127.0.0.1:4321/?debug=1';
const outDir = '/tmp/lumina-respawn';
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
await page.waitForFunction(
  () => ['Intro', 'Game'].includes(window.__hutan?.getState?.().sceneKey),
  null,
  { timeout: 8000 },
);
if ((await page.evaluate(() => window.__hutan?.getState?.().sceneKey)) === 'Intro') {
  await page.keyboard.press('Escape');
}
await page.waitForFunction(() => window.__hutan?.getState?.().sceneKey === 'Game', null, { timeout: 15000 });
await page.waitForTimeout(500);

const snapshot = () =>
  page.evaluate(() => {
    const d = window.__hutan;
    const p = d.probe();
    const t = d.terrain();
    const col = Math.floor(p.sprite.x / 16);
    return {
      sprite: { x: +p.sprite.x.toFixed(2), y: +p.sprite.y.toFixed(2) },
      body: {
        x: +p.body.x.toFixed(2),
        y: +p.body.y.toFixed(2),
        w: p.body.w,
        h: p.body.h,
        bottom: +p.body.bottom.toFixed(2),
        blocked: p.body.blocked,
        v: p.body.velocity,
      },
      groundTop: t.top[col] === null ? null : t.top[col] * 16,
      col,
      onGround: d.getState().onGround,
      dead: d.getState().dead,
      lives: d.getState().lives,
      hasCheckpoint: d.getState().hasCheckpoint,
    };
  });

const log = async (label) => {
  const s = await snapshot();
  const pen = s.groundTop === null ? 'n/a' : (s.body.bottom - s.groundTop).toFixed(2);
  console.log(
    `${label} sprite=(${s.sprite.x},${s.sprite.y}) bodyBottom=${s.body.bottom} groundTop=${s.groundTop} ` +
      `bottom-ground=${pen} blockedDown=${s.body.blocked.down} onGround=${s.onGround} dead=${s.dead} lives=${s.lives} cp=${s.hasCheckpoint} v=${JSON.stringify(s.body.v)}`,
  );
  return s;
};

// 0. Kondisi awal.
await log('awal      ');

// 1. Respawn di spawn point (mati kena slime tanpa checkpoint).
const slime0 = (await page.evaluate(() => window.__hutan.enemyPos())).find((e) => e.kind === 'slime');
await page.evaluate(([x, y]) => window.__hutan.teleport(x, y), [slime0.x, slime0.y]);
await page.waitForFunction(() => window.__hutan.getState().lives < 3, null, { timeout: 5000 });
console.log('--- kena slime (tanpa checkpoint) ---');
await page.waitForTimeout(250);
await page.screenshot({ path: `${outDir}/01-dying.png` });
await page.waitForFunction(() => window.__hutan.getState().dead === false, null, { timeout: 4000 });
for (let i = 0; i < 8; i++) {
  await log(`respawn#1 +${(i * 80).toString().padStart(3)}ms`);
  if (i === 0) await page.screenshot({ path: `${outDir}/02-respawn1.png` });
  await page.waitForTimeout(80);
}
await page.screenshot({ path: `${outDir}/03-respawn1-settled.png` });

// 2. Aktifkan checkpoint, lalu mati lagi → respawn di checkpoint.
await page.evaluate(() => {
  const t = window.__hutan.terrain();
  const x = 110;
  window.__hutan.teleport(x * 16 + 8, t.top[x] * 16 - 16);
});
await page.waitForFunction(() => window.__hutan.getState().hasCheckpoint === true, null, { timeout: 4000 });
console.log('--- checkpoint aktif ---');
await log('cp        ');
const slime1 = (await page.evaluate(() => window.__hutan.enemyPos())).find((e) => e.kind === 'slime');
await page.evaluate(([x, y]) => window.__hutan.teleport(x, y), [slime1.x, slime1.y]);
await page.waitForFunction(() => window.__hutan.getState().lives < 2, null, { timeout: 5000 });
await page.waitForFunction(() => window.__hutan.getState().dead === false, null, { timeout: 4000 });
for (let i = 0; i < 8; i++) {
  await log(`cp-respawn +${(i * 80).toString().padStart(3)}ms`);
  if (i === 0) await page.screenshot({ path: `${outDir}/04-cp-respawn.png` });
  await page.waitForTimeout(80);
}
await page.screenshot({ path: `${outDir}/05-cp-respawn-settled.png` });

console.log('errors:', errors.length ? errors : 'tidak ada');
await browser.close();
