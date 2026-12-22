// Verifikasi Playwright Task 9: Game scene, gerak pemain, kamera.
// Pakai: node scripts/verify-game.mjs [url]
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

const browser = await chromium.launch({ executablePath, args: ['--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
const errors = [];
const failedUrls = [];
page.on('console', (m) => {
  // favicon.ico 404 adalah bawaan index.html (tidak ada di Task 9); abaikan.
  if (m.type() === 'error' && !m.location().url.endsWith('/favicon.ico')) {
    errors.push(`${m.text()} @ ${m.location().url}`);
  }
});
page.on('pageerror', (e) => errors.push(String(e)));
page.on('response', (r) => {
  if (r.status() >= 400) failedUrls.push(`${r.status()} ${r.url()}`);
});

const getState = () => page.evaluate(() => (window.__hutan?.getState ? window.__hutan.getState() : null));

await page.goto(url, { waitUntil: 'load' });
await page.waitForFunction(() => window.__hutan?.getState?.().sceneKey === 'Title', null, { timeout: 15000 });

// Title -> Game: tahan Enter 150ms (InputMap polling per frame).
await page.keyboard.down('Enter');
await page.waitForTimeout(150);
await page.keyboard.up('Enter');
await page.waitForFunction(() => window.__hutan?.getState?.().sceneKey === 'Game', null, { timeout: 10000 });
await page.waitForTimeout(400);

const start = await getState();

// Kanan 300ms.
await page.keyboard.down('ArrowRight');
await page.waitForTimeout(300);
await page.keyboard.up('ArrowRight');
await page.waitForTimeout(150);
const afterRight = await getState();

// Lompat: tahan Space 200ms, catat puncak, lalu tunggu mendarat.
const groundY = afterRight.player?.y ?? 0;
await page.keyboard.down('Space');
let minY = groundY;
const jumpStart = Date.now();
while (Date.now() - jumpStart < 200) {
  await page.waitForTimeout(20);
  const s = await getState();
  if (s?.player && s.player.y < minY) minY = s.player.y;
}
await page.keyboard.up('Space');
let landed = null;
const deadline = Date.now() + 2500;
while (Date.now() < deadline) {
  await page.waitForTimeout(40);
  const s = await getState();
  if (s?.onGround && Math.abs(s.player.y - groundY) <= 2) {
    landed = s;
    break;
  }
}

// Kiri 300ms.
const beforeLeft = landed ?? (await getState());
await page.keyboard.down('ArrowLeft');
await page.waitForTimeout(300);
await page.keyboard.up('ArrowLeft');
await page.waitForTimeout(150);
const afterLeft = await getState();

// Kamera + parallax: lari kanan lebih jauh lalu cek scroll kamera dan tilePositionX.
await page.keyboard.down('ArrowRight');
await page.waitForTimeout(2000);
await page.keyboard.up('ArrowRight');
await page.waitForTimeout(150);
const afterRun = await getState();
const parallax = await page.evaluate(() => {
  const s = window.__hutan?.scene;
  return s
    ? {
        far: s.bgFar?.tilePositionX ?? null,
        mid: s.bgMid?.tilePositionX ?? null,
        near: s.bgNear?.tilePositionX ?? null,
      }
    : null;
});

const scrollX = afterRun?.camera?.scrollX ?? 0;
const checks = {
  sceneGame: start?.sceneKey === 'Game',
  right: !!afterRight?.player && afterRight.player.x - start.player.x >= 20,
  jump: groundY - minY >= 20 && !!landed,
  left: !!beforeLeft?.player && !!afterLeft?.player && beforeLeft.player.x - afterLeft.player.x >= 20,
  cameraFollow: scrollX > 0,
  parallax:
    !!parallax &&
    Math.abs((parallax.far ?? -99) - scrollX * 0.2) <= 2 &&
    Math.abs((parallax.mid ?? -99) - scrollX * 0.5) <= 2 &&
    Math.abs((parallax.near ?? -99) - scrollX * 0.8) <= 2,
};
const ok = Object.values(checks).every(Boolean) && errors.length === 0;


console.log(
  JSON.stringify(
    {
      url,
      start,
      afterRight,
      jump: { groundY, minY, rise: groundY - minY, landedY: landed?.player?.y ?? null },
      afterLeft,
      afterRun,
      parallax,
      checks,
      errors: errors.slice(0, 10),
      failedUrls: failedUrls.slice(0, 10),
      pass: ok,
    },
    null,
    2,
  ),
);

await browser.close();
process.exit(ok ? 0 : 1);
