// Verifikasi Playwright Task 11: musuh, stomp, nyawa, respawn, spora.
// Pakai: node scripts/verify-encounter.mjs [url]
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
const errors = [];

async function newGamePage() {
  const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
  page.on('console', (m) => {
    if (m.type() === 'error' && !m.location().url.endsWith('/favicon.ico')) {
      errors.push(`${m.text()} @ ${m.location().url}`);
    }
  });
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__hutan?.getState?.().sceneKey === 'Title', null, { timeout: 15000 });
  await page.keyboard.down('Enter');
  await page.waitForTimeout(150);
  await page.keyboard.up('Enter');
  await page.waitForFunction(() => window.__hutan?.getState?.().sceneKey === 'Game', null, { timeout: 10000 });
  await page.waitForTimeout(300);
  return page;
}

const getState = (page) => page.evaluate(() => window.__hutan.getState());

// Skenario A: kontak samping musuh → nyawa turun, respawn di spawn.
const pageA = await newGamePage();
const a0 = await getState(pageA);
const enemiesA = await pageA.evaluate(() => window.__hutan.enemyPos());
const slimeA = enemiesA.find((e) => e.kind === 'slime');
await pageA.evaluate(([x, y]) => window.__hutan.teleport(x, y), [slimeA.x - 64, 208]);
let hitSeen = null;
const deadlineA = Date.now() + 9000;
while (Date.now() < deadlineA) {
  await pageA.waitForTimeout(100);
  const s = await getState(pageA);
  if (s.lives < a0.lives) {
    hitSeen = s;
    break;
  }
}
let afterRespawn = null;
const deadlineR = Date.now() + 4000;
while (Date.now() < deadlineR) {
  await pageA.waitForTimeout(100);
  const s = await getState(pageA);
  if (!s.dead && s.lives === 2) {
    afterRespawn = s;
    break;
  }
}
await pageA.close();

// Skenario B: stomp dari atas → +100, musuh hilang; lalu spora → +100.
const pageB = await newGamePage();
const b0 = await getState(pageB);
const enemies0 = await pageB.evaluate(() => window.__hutan.enemyPos());
const slime = enemies0.find((e) => e.kind === 'slime');
await pageB.evaluate(([x, y]) => window.__hutan.teleport(x, y), [slime.x, slime.y - 44]);
let stomped = null;
const deadlineS = Date.now() + 4000;
while (Date.now() < deadlineS) {
  await pageB.waitForTimeout(100);
  const s = await getState(pageB);
  if (s.enemies === 0) {
    stomped = s;
    break;
  }
}
const spore = (await pageB.evaluate(() => window.__hutan.sporePos()))[0];
await pageB.evaluate(([x, y]) => window.__hutan.teleport(x, y), [spore.x, spore.y]);
await pageB.waitForTimeout(300);
const afterSpore = await getState(pageB);
await pageB.close();

const checks = {
  lostLifeOnContact: !!hitSeen && hitSeen.lives === 2,
  respawnedAtCheckpointDefault: !!afterRespawn && Math.abs(afterRespawn.player.x - a0.player.x) < 12,
  stompKilledEnemy: !!stomped && stomped.enemies === 0,
  stompScored: !!stomped && stomped.score >= 100,
  stompKeptLives: !!stomped && stomped.lives === 3,
  sporeCollected: afterSpore.score >= (stomped?.score ?? 100) + 100,
};
const ok = Object.values(checks).every(Boolean) && errors.length === 0;

console.log(
  JSON.stringify(
    { b0, enemies0, stomped, afterSpore, hitSeen, afterRespawn, checks, errors: errors.slice(0, 10), pass: ok },
    null,
    2,
  ),
);

await browser.close();
process.exit(ok ? 0 : 1);
