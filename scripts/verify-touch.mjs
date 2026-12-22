// Verifikasi Playwright Task 13: kontrol sentuh + layout responsif.
// Pakai: node scripts/verify-touch.mjs [url]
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

async function openGame(contextOptions) {
  const context = await browser.newContext(contextOptions);
  const page = await context.newPage();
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
  return { context, page };
}

// Mobile: sentuh aktif.
const mobile = await openGame({
  viewport: { width: 390, height: 844 },
  hasTouch: true,
  isMobile: true,
  deviceScaleFactor: 2,
});
const mPage = mobile.page;
const touchButtons = await mPage.locator('#touch button').count();
const x0 = (await mPage.evaluate(() => window.__hutan.getState().player.x));
await mPage.locator('[data-touch="right"]').dispatchEvent('pointerdown');
await mPage.waitForTimeout(400);
await mPage.locator('[data-touch="right"]').dispatchEvent('pointerup');
await mPage.waitForTimeout(100);
const afterRight = await mPage.evaluate(() => window.__hutan.getState().player.x);

await mPage.locator('[data-touch="jump"]').dispatchEvent('pointerdown');
await mPage.waitForTimeout(150);
await mPage.locator('[data-touch="jump"]').dispatchEvent('pointerup');
await mPage.waitForTimeout(150);
const afterJump = await mPage.evaluate(() => window.__hutan.getState());

const layout = await mPage.evaluate(() => {
  const de = document.documentElement;
  const canvas = document.querySelector('canvas');
  const rect = canvas?.getBoundingClientRect();
  return {
    scrollW: de.scrollWidth,
    scrollH: de.scrollHeight,
    innerW: window.innerWidth,
    innerH: window.innerHeight,
    canvas: rect ? { x: rect.x, y: rect.y, w: rect.width, h: rect.height } : null,
  };
});
await mobile.context.close();

// Desktop: tidak ada tombol sentuh.
const desktop = await openGame({ viewport: { width: 1280, height: 720 } });
const desktopTouch = await desktop.page.locator('#touch button').count();
await desktop.context.close();

const checks = {
  touchButtonsPresent: touchButtons === 4,
  touchRightMoves: afterRight - x0 >= 20,
  touchJumpWorks: afterJump.player.y < 208 || !afterJump.onGround,
  layoutNoOverflow: layout.scrollW <= layout.innerW && layout.scrollH <= layout.innerH,
  canvasFitsPortrait: !!layout.canvas && layout.canvas.w <= layout.innerW + 1 && layout.canvas.h <= layout.innerH + 1,
  desktopNoTouchButtons: desktopTouch === 0,
};
const ok = Object.values(checks).every(Boolean) && errors.length === 0;

console.log(JSON.stringify({ touchButtons, x0, afterRight, afterJump, layout, desktopTouch, checks, errors: errors.slice(0, 10), pass: ok }, null, 2));

await browser.close();
process.exit(ok ? 0 : 1);
