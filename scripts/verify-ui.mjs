// Verifikasi Playwright Task 12: pause, gameover, retry, level clear, progress.
// Pakai: node scripts/verify-ui.mjs [url]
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
const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
const errors = [];
page.on('console', (m) => {
  if (m.type() === 'error' && !m.location().url.endsWith('/favicon.ico')) {
    errors.push(`${m.text()} @ ${m.location().url}`);
  }
});
page.on('pageerror', (e) => errors.push(String(e)));

const getState = () => page.evaluate(() => (window.__hutan?.getState ? window.__hutan.getState() : null));
const waitScene = (key, timeout = 8000) =>
  page.waitForFunction((k) => window.__hutan?.getState?.().sceneKey === k, key, { timeout });
const tap = async (key, ms = 120) => {
  await page.keyboard.down(key);
  await page.waitForTimeout(ms);
  await page.keyboard.up(key);
};

await page.goto(url, { waitUntil: 'load' });
await waitScene('Title', 15000);
await tap('Enter');
await waitScene('Game');
await page.waitForTimeout(400);

// 1) Pause via ESC, lalu resume via ESC.
await tap('Escape');
await waitScene('Pause');
const pauseState = await getState();
await page.waitForTimeout(260);
await tap('Escape');
await waitScene('Game');
const resumed = await getState();

// 2) Pause → pilih ULANG LEVEL (ArrowDown + Enter) → Game lagi lives 3.
await tap('Escape');
await waitScene('Pause');
await page.waitForTimeout(260);
await tap('ArrowDown');
await tap('Enter');
await waitScene('Game');
await page.waitForTimeout(400);
const restarted = await getState();

// 3) Tiga kali kontak musuh → GameOver.
const slime = (await page.evaluate(() => window.__hutan.enemyPos())).find((e) => e.kind === 'slime');
for (let i = 0; i < 3; i++) {
  const s = await getState();
  if (s.sceneKey === 'GameOver') break;
  await page.evaluate(([x, y]) => window.__hutan.teleport(x, y), [slime.x, slime.y]);
  await page.waitForTimeout(2300);
}
await waitScene('GameOver', 6000);
const gameOverState = await getState();

// Ketik nama lalu Enter → retry.
await tap('KeyB');
await tap('KeyU');
await tap('KeyD');
const typed = await getState();
await tap('Enter');
await waitScene('Game');
await page.waitForTimeout(400);
const afterRetry = await getState();

// 4) LevelClear: teleport ke portal.
await page.evaluate(() => window.__hutan.teleport(712, 200));
await waitScene('LevelClear', 6000);
const clearState = await getState();
const progress = await page.evaluate(() => window.localStorage.getItem('hutan-lumina.progress.v1'));
const records = await page.evaluate(() => window.localStorage.getItem('hutan-lumina.records.v1'));

const checks = {
  pauseOpens: pauseState?.sceneKey === 'Pause',
  pauseResumes: resumed?.sceneKey === 'Game' && resumed?.lives === 3,
  pauseRestart: restarted?.sceneKey === 'Game' && restarted?.lives === 3 && Math.abs(restarted.player.x - 56) < 4,
  gameOverReached: gameOverState?.sceneKey === 'GameOver' && gameOverState?.score >= 0,
  nameTyped: typed?.name === 'BUD',
  retryFresh: afterRetry?.sceneKey === 'Game' && afterRetry?.lives === 3,
  levelClear: clearState?.sceneKey === 'LevelClear' && clearState?.bonus === 1500,
  progressUnlocked: typeof progress === 'string' && JSON.parse(progress).unlocked === 2,
  recordSaved: typeof records === 'string' && records.includes('1500'),
};
const ok = Object.values(checks).every(Boolean) && errors.length === 0;

console.log(
  JSON.stringify(
    { checks, gameOverState, typed, afterRetry, clearState, progress, records: records?.slice(0, 200), errors: errors.slice(0, 10), pass: ok },
    null,
    2,
  ),
);

await browser.close();
process.exit(ok ? 0 : 1);
