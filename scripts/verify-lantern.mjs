// Verifikasi Playwright: hero Penjelajah Lentera, label checkpoint, glow lentera
// dan gua batu. Mengambil screenshot ke /tmp/lumina-shots untuk dianalisis.
// Pakai: node scripts/verify-lantern.mjs [url]
import { chromium } from '@playwright/test';
import { existsSync, mkdirSync } from 'node:fs';

const CANDIDATES = [
  '/root/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome',
  '/root/.cache/ms-playwright/chromium-1234/chrome-linux/chrome',
  '/usr/bin/chromium-browser',
  '/snap/bin/chromium',
];
const executablePath = CANDIDATES.find((p) => existsSync(p));
const url = process.argv[2] ?? 'http://localhost:5181/?debug=1';
const OUT = '/tmp/lumina-shots';
mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({ executablePath, args: ['--no-sandbox'] });
const context = await browser.newContext({ viewport: { width: 960, height: 540 } });
await context.addInitScript(() => {
  window.localStorage.setItem('hutan-lumina.progress.v1', JSON.stringify({ unlocked: 3 }));
});
const page = await context.newPage();
const errors = [];
page.on('console', (m) => {
  if (m.type() === 'error' && !m.location().url.endsWith('/favicon.ico')) errors.push(m.text());
});
page.on('pageerror', (e) => errors.push(String(e)));

const getState = () => page.evaluate(() => window.__hutan.getState());
const waitScene = (key, timeout = 15000) =>
  page.waitForFunction((k) => window.__hutan?.getState?.().sceneKey === k, key, { timeout });

await page.goto(url, { waitUntil: 'load' });
await waitScene('Title', 20000);
await page.waitForTimeout(600);
await page.screenshot({ path: `${OUT}/01-title.png` });

await page.keyboard.down('Enter');
await page.waitForTimeout(150);
await page.keyboard.up('Enter');
await waitScene('Game');
await page.waitForTimeout(500);
await page.screenshot({ path: `${OUT}/02-l1-start.png` });

const start = await getState();
const lanternFacingRight = start.player.lantern;

// menghadap kiri: tahan ArrowLeft
await page.keyboard.down('ArrowLeft');
await page.waitForTimeout(350);
await page.keyboard.up('ArrowLeft');
await page.waitForTimeout(200);
const leftState = await getState();
await page.screenshot({ path: `${OUT}/03-l1-left.png` });

// ke checkpoint L1 (tile 110, y 24) - berhenti 56 px sebelum checkpoint
await page.evaluate(() => window.__hutan.teleport(110 * 16 - 56, 24 * 16));
await page.waitForTimeout(700);
const nearCp = await getState();
await page.screenshot({ path: `${OUT}/04-checkpoint.png` });
const labelsBefore = await page.evaluate(() => window.__hutan.checkpointLabels());

// lewati checkpoint → label memudar
await page.evaluate(() => window.__hutan.teleport(110 * 16 + 8, 24 * 16));
await page.waitForTimeout(500);
const labelsActive = await page.evaluate(() => window.__hutan.checkpointLabels());
await page.waitForTimeout(1400);
const labelsAfter = await page.evaluate(() => window.__hutan.checkpointLabels());

// Level 1: lihat mulut gua dari luar (gua pertama mulai tile 56)
const t1 = await page.evaluate(() => window.__hutan.terrain());
await page.evaluate(([x, y]) => window.__hutan.teleport(x, y), [48 * 16, t1.top[48] * 16 - 30]);
await page.waitForTimeout(700);
await page.screenshot({ path: `${OUT}/04b-cave-entrance.png` });

// Level 2: masuk gua pertama (tile 30)
await page.evaluate(() => window.__hutan.startLevel(2));
await waitScene('Game');
await page.waitForTimeout(500);
const terrain = await page.evaluate(() => window.__hutan.terrain());
const gy = terrain.top[30];
await page.evaluate(([x, y]) => window.__hutan.teleport(x, y), [30 * 16, gy * 16 - 30]);
await page.waitForTimeout(800);
const caveOff = await getState();
await page.screenshot({ path: `${OUT}/05-cave-dark.png` });

await page.keyboard.down('x');
await page.waitForTimeout(450);
const caveOn = await getState();
await page.screenshot({ path: `${OUT}/06-cave-glow.png` });

// jalan ke kanan di dalam gua sambil glow untuk lihat dinding batu
await page.evaluate(() => window.__hutan.teleport(34 * 16, 0));
await page.waitForTimeout(50);
await page.evaluate(([x, y]) => window.__hutan.teleport(x, y), [34 * 16, gy * 16 - 30]);
await page.waitForTimeout(500);
await page.screenshot({ path: `${OUT}/07-cave-glow-right.png` });
await page.keyboard.up('x');

const checks = {
  lanternIsRightOfHero: lanternFacingRight.x > start.player.x + 4,
  lanternAboveHero: lanternFacingRight.y < start.player.y - 4,
  lanternFlipsOnLeft: leftState.player.lantern.x < leftState.player.x - 4,
  checkpointLabelShown: labelsBefore.length === 1 && labelsBefore[0].text === 'CHECKPOINT' && labelsBefore[0].visible,
  checkpointLabelFadesAfterUse: labelsAfter.length === 0 || labelsAfter.every((l) => l.alpha < 0.2 || !l.visible),
  caveGlowOn: caveOn.glowOn === true && caveOn.glowRadius >= 90,
  caveInDark: caveOff.sceneKey === 'Game' && caveOff.level === 2,
  noConsoleErrors: errors.length === 0,
};

const summary = { checks, nearCp: nearCp.player, labelsBefore, labelsActive, labelsAfter, caveOff: { energy: caveOff.energy, x: caveOff.player.x, y: caveOff.player.y, camera: caveOff.camera }, caveOn: { energy: caveOn.energy, glowRadius: caveOn.glowRadius, lantern: caveOn.player.lantern, camera: caveOn.camera }, errors };
console.log(JSON.stringify(summary, null, 2));
await browser.close();
process.exit(Object.values(checks).every(Boolean) ? 0 : 1);
