// Verifikasi Playwright Task 10: glow, energy, darkzone mask, reveal tiles.
// Pakai: node scripts/verify-glow.mjs [url]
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
page.on('console', (m) => {
  if (m.type() === 'error' && !m.location().url.endsWith('/favicon.ico')) {
    errors.push(`${m.text()} @ ${m.location().url}`);
  }
});
page.on('pageerror', (e) => errors.push(String(e)));

const getState = () => page.evaluate(() => (window.__hutan?.getState ? window.__hutan.getState() : null));

await page.goto(url, { waitUntil: 'load' });
await page.waitForFunction(() => window.__hutan?.getState?.().sceneKey === 'Title', null, { timeout: 15000 });
await page.keyboard.down('Enter');
await page.waitForTimeout(150);
await page.keyboard.up('Enter');
await page.waitForFunction(() => window.__hutan?.getState?.().sceneKey === 'Game', null, { timeout: 10000 });
await page.waitForTimeout(400);

const start = await getState();

// Jalan ke area darkZone (x tile 16..30 → px 256..496); target pemain x ~ 340.
await page.keyboard.down('ArrowRight');
await page.waitForTimeout(3200);
await page.keyboard.up('ArrowRight');
await page.waitForTimeout(400);
const near = await getState();

// Tahan X (glow) 500ms.
const beforeGlow = await getState();
await page.keyboard.down('x');
await page.waitForTimeout(500);
const duringGlow = await getState();
await page.keyboard.up('x');

// Lepas → regen.
await page.waitForTimeout(700);
const afterGlow = await getState();

// Tahan lagi untuk memastikan reveal tile jadi solid saat dekat.
await page.keyboard.down('x');
await page.waitForTimeout(400);
const revealState = await getState();
await page.keyboard.up('x');

const energyDrop = (beforeGlow.energy ?? 0) - (duringGlow.energy ?? 0);
const checks = {
  sceneGame: start?.sceneKey === 'Game',
  inDarkArea: !!near?.player && near.player.x >= 256 && near.player.x <= 500,
  glowOn: duringGlow.glowOn === true,
  energyDrains: energyDrop >= 8 && energyDrop <= 16,
  radiusGrew: (duringGlow.glowRadius ?? 0) >= 90,
  energyRegens: (afterGlow.energy ?? 0) > (duringGlow.energy ?? 0),
  revealsSolid: (revealState.revealsActive ?? 0) >= 1,
};
const ok = Object.values(checks).every(Boolean) && errors.length === 0;

console.log(
  JSON.stringify(
    {
      url,
      start,
      near,
      beforeGlow,
      duringGlow,
      afterGlow,
      revealState,
      energyDrop,
      checks,
      errors: errors.slice(0, 10),
      pass: ok,
    },
    null,
    2,
  ),
);

await browser.close();
process.exit(ok ? 0 : 1);
