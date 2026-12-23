// Verifikasi live: lucky box tidak lagi menghadang lompatan menyeberangi jurang di level 1.
// Pakai: node scripts/verify-box-pit.mjs [url]
import { chromium } from '@playwright/test';
import { existsSync } from 'node:fs';

const CANDIDATES = [
  '/root/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome',
  '/root/.cache/ms-playwright/chromium-1234/chrome-linux/chrome',
  '/usr/bin/chromium-browser',
  '/snap/bin/chromium',
];
const executablePath = CANDIDATES.find((p) => existsSync(p));
const url = process.argv[2] ?? 'https://lumina.ahlulfirdaus.cv/?debug=1';

const browser = await chromium.launch({ executablePath, args: ['--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
const errors = [];
page.on('console', (m) => {
  if (m.type() === 'error' && !m.location().url.endsWith('/favicon.ico')) {
    errors.push(`${m.text()} @ ${m.location().url}`);
  }
});
page.on('pageerror', (e) => errors.push(String(e)));

const state = () => page.evaluate(() => window.__hutan?.getState?.() ?? null);
const tap = async (key, ms = 80) => {
  await page.keyboard.down(key);
  await page.waitForTimeout(ms);
  await page.keyboard.up(key);
};

await page.goto(url, { waitUntil: 'load' });
await page.waitForFunction(() => window.__hutan?.getState?.().sceneKey === 'Title', null, { timeout: 20000 });
await tap('Enter');
await page.waitForFunction(() => ['Intro', 'Game'].includes(window.__hutan?.getState?.().sceneKey), null, { timeout: 15000 });
// kartu pembuka (sekali per sesi) dilewati
if ((await state())?.sceneKey === 'Intro') {
  await page.waitForTimeout(300);
  await tap('Escape');
}
await page.waitForFunction(() => window.__hutan?.getState?.().sceneKey === 'Game', null, { timeout: 10000 });
await page.waitForTimeout(400);

// Jurang level 1: kolom 98..100. Kotak dulu di x=101 (1 kolom dari bibir jurang), sekarang pindah.
const boxBefore = (await state()).boxes.map((b) => Math.round(b.x / 16));
console.log('lucky box (tile x):', boxBefore.join(', '));

// Berdiri di bibir kiri jurang (kolom 96), lalu lari + lompat menyeberang.
const results = [];
for (let attempt = 0; attempt < 3; attempt++) {
  await page.evaluate(() => window.__hutan.teleport(96 * 16 + 8, 24 * 16));
  await page.waitForTimeout(500);
  const s0 = await state();
  await page.keyboard.down('ArrowRight');
  await page.waitForTimeout(140);
  await tap('Space', 220);
  await page.waitForTimeout(900);
  await page.keyboard.up('ArrowRight');
  await page.waitForTimeout(250);
  const s1 = await state();
  results.push({
    from: Math.round(s0.player.x / 16),
    to: Math.round(s1.player.x / 16),
    crossed: s1.player.x > 103 * 16,
    lives: s1.lives,
    onGround: s1.onGround,
  });
  if (attempt === 0) await page.screenshot({ path: 'scripts/out-box-pit-l1.png' });
}

console.log('hasil lompat menyeberang:', JSON.stringify(results, null, 0));
console.log('console errors:', errors.length ? errors : 'none');
await browser.close();

const ok = results.every((r) => r.crossed && r.lives === 3) && errors.length === 0;
console.log(ok ? 'OK: semua percobaan menyeberang tanpa kehilangan nyawa' : 'GAGAL: ada percobaan gagal');
process.exit(ok ? 0 : 1);
