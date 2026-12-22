// Verifikasi Playwright Task 14: bot memainkan level 1..3 sampai LevelClear.
// Pakai: node scripts/verify-levels.mjs [url] [level]
//
// Bot memakai aturan main terbaru: cahaya lentera tidak membunuh — musuh dibekukan
// (slime mengkeret) lalu diinjak dari atas; boss terpaku cahaya lalu diinjak 3x.
// Tiap level dicoba maksimal 3 kali (bot heuristik bisa kalah karena timing).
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
const LEVEL_ARG = Number(process.argv[3] ?? 0) || 0; // 0 = semua level
const MAX_ATTEMPTS = 3;

const browser = await chromium.launch({ executablePath, args: ['--no-sandbox'] });
const errors = [];

const context = await browser.newContext({ viewport: { width: 960, height: 540 } });
await context.addInitScript(() => {
  window.localStorage.setItem('hutan-lumina.progress.v1', JSON.stringify({ unlocked: 3 }));
});

async function runAttempt(level) {
  const page = await context.newPage();
  page.on('console', (m) => {
    if (m.type() === 'error' && !m.location().url.endsWith('/favicon.ico')) {
      errors.push(`${m.text()} @ ${m.location().url}`);
    }
  });
  page.on('pageerror', (e) => errors.push(String(e)));

  await page.goto(url, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__hutan?.getState?.().sceneKey === 'Title', null, { timeout: 15000 });
  for (let i = 1; i < level; i++) {
    await page.keyboard.down('ArrowRight');
    await page.waitForTimeout(100);
    await page.keyboard.up('ArrowRight');
    await page.waitForTimeout(80);
  }
  await page.keyboard.down('Enter');
  await page.waitForTimeout(150);
  await page.keyboard.up('Enter');
  await page.waitForFunction(() => window.__hutan?.getState?.().sceneKey === 'Game', null, { timeout: 10000 });
  await page.waitForTimeout(250);

  const terrain = await page.evaluate(() => window.__hutan.terrain());
  const keys = new Map();
  const setKey = async (key, down) => {
    const cur = keys.get(key) === true;
    if (cur === down) return;
    keys.set(key, down);
    if (down) await page.keyboard.down(key);
    else await page.keyboard.up(key);
  };

  let jumpUntil = 0;
  let enemies = [];
  let nextEnemyPoll = 0;
  const t0 = Date.now();
  let outcome = 'timeout';
  let last = null;
  const deaths = [];
  let prevLives = 3;
  let prevX = 0;
  let prevGround = true;
  let trail = [];
  let prevState = null;
  let glowWant = false;
  let lastProgressX = 0;
  let lastProgressAt = Date.now();

  while (Date.now() - t0 < 120000) {
    const s = await page.evaluate(() => window.__hutan.getState());
    last = s;
    if (s.sceneKey === 'LevelClear') {
      outcome = 'clear';
      break;
    }
    if (s.sceneKey === 'GameOver') {
      outcome = 'gameover';
      break;
    }
    if (s.sceneKey !== 'Game' || !s.player) {
      await page.waitForTimeout(40);
      continue;
    }

    const now = Date.now();
    if (now >= nextEnemyPoll) {
      enemies = await page.evaluate(() => window.__hutan.enemyPos());
      nextEnemyPoll = now + 160;
    }
    const boss = await page.evaluate(() => (window.__hutan.bossPos ? window.__hutan.bossPos() : null));

    const px = s.player.x;
    const tx = Math.floor(px / TILE());
    const top = terrain.top;
    const curTop = top[tx];
    const nextTop = top[tx + 1];
    const next2Top = top[tx + 2];

    if (s.lives < prevLives) {
      deaths.push({
        lives: s.lives,
        x: Math.round(prevX),
        tx: Math.floor(prevX / 16),
        top: top[Math.floor(prevX / 16)],
        topNext: top[Math.floor(prevX / 16) + 1],
        onGround: prevGround,
        log: prevState?.deaths?.slice(-2),
        bossHits: prevState?.bossHits,
        energy: prevState?.energy,
        glowOn: prevState?.glowOn,
        trail: trail.slice(-18),
      });
    }
    prevLives = s.lives;

    let wantJump = false;
    let wantRight = true;
    let wantLeft = false;
    let wantGlow = false;

    // Slime terdekat pada ketinggian yang sama: target injakan.
    const slimeTarget = enemies
      .filter((e) => e.kind === 'slime' && Math.abs(e.y - s.player.y) < 56)
      .sort((a, b) => Math.abs(a.x - px) - Math.abs(b.x - px))[0];
    const slimeNear = !!slimeTarget && Math.abs(slimeTarget.x - px) < 104;

    if (boss && s.bossAlive && Math.abs(boss.x - px) < 160) {
      // Arena boss: cahaya membuat boss terpaku (tidak menembak); kalahkan dengan
      // menginjak punggungnya 3x. Jaga jarak, lompat dari ~50-66 px, lalu kemudikan
      // ke atas punggung selama di udara dan tahan loncat untuk tinggi penuh.
      wantGlow = s.energy > 6;
      const bdx = boss.x - px;
      const adx = Math.abs(bdx);
      if (!s.onGround) {
        wantJump = true;
        if (adx > 10) {
          wantRight = bdx > 0;
          wantLeft = bdx < 0;
        } else {
          wantRight = false;
          wantLeft = false;
        }
      } else if (adx > 66) {
        wantRight = bdx > 0;
        wantLeft = bdx < 0;
      } else if (adx > 16) {
        wantRight = bdx > 0;
        wantLeft = bdx < 0;
        wantJump = true;
      } else {
        wantJump = true;
        wantRight = bdx < 0;
        wantLeft = bdx > 0;
      }
    } else if (slimeNear && slimeTarget) {
      // Slime di depan: bekukan dengan cahaya (mengkeret, berhenti) lalu injak dari atas.
      // Jarak lompat penuh ~84 px, jadi lompat saat jarak 74..86 px dan kemudikan di udara
      // supaya mendarat di punggungnya. Kupu-kupu tidak dikejar (melayang setinggi lompatan).
      wantGlow = glowWant && s.energy > 6;
      const sdx = slimeTarget.x - px;
      const sadx = Math.abs(sdx);
      if (!s.onGround) {
        wantJump = true;
        if (sadx > 8) {
          wantRight = sdx > 0;
          wantLeft = sdx < 0;
        } else {
          wantRight = false;
          wantLeft = false;
        }
      } else if (sadx > 86) {
        wantRight = sdx > 0;
        wantLeft = sdx < 0;
      } else if (sadx > 74 || nextTop === null || next2Top === null) {
        wantRight = sdx > 0;
        wantLeft = sdx < 0;
        wantJump = true;
      } else {
        // Terlalu dekat di tanah: jangan maju; lompat di tempat lalu mundur sedikit.
        wantJump = true;
        wantRight = sdx < 0;
        wantLeft = sdx > 0;
      }
    } else if (s.onGround && s.player.vy >= 0) {
      if (nextTop === null) wantJump = true;
      else if (next2Top === null && curTop !== null) wantJump = true;
      if (nextTop !== null && curTop !== null && nextTop < curTop) wantJump = true;
      if (Math.abs(s.player.vx) < 10) wantJump = true;
    }

    // Proyektil boss dekat → lompat (badan naik di atas lintasan proyektil).
    if (s.onGround && Array.isArray(s.shots)) {
      for (const shot of s.shots) {
        const dxs = shot.x - px;
        const dys = shot.y - s.player.y;
        if (dxs > -24 && dxs < 56 && Math.abs(dys) < 30) {
          wantJump = true;
          break;
        }
      }
    }

    // Histeresis glow: nyalakan saat energi > 25, matikan saat < 8 (hindari lockout).
    if (s.energy > 25) glowWant = true;
    else if (s.energy < 8) glowWant = false;

    // Watchdog: bila tidak ada kemajuan > 12 dtk, paksa maju + lompat.
    if (px > lastProgressX + 8) {
      lastProgressX = px;
      lastProgressAt = now;
    } else if (now - lastProgressAt > 12000) {
      wantRight = true;
      wantLeft = false;
      wantGlow = s.energy > 8;
      if (s.onGround) wantJump = true;
      if (px - lastProgressX > 40) lastProgressAt = now;
    }

    // Lompatan wajib karena jurang, tapi kupu-kupu melayang di atasnya: tunggu di tepi.
    const pitAhead = nextTop === null || (next2Top === null && curTop !== null);
    const mothAbove = enemies.some(
      (e) => e.kind === 'moth' && Math.abs(e.x - px) < 72 && e.y < s.player.y - 20,
    );
    if (pitAhead && mothAbove && s.onGround && px < (tx + 1) * 16 - 10) {
      wantJump = false;
      wantRight = false;
      wantLeft = false;
    }

    if (wantJump && now >= jumpUntil) jumpUntil = now + 380;
    const holdJump = now < jumpUntil;

    await setKey('ArrowRight', wantRight);
    await setKey('ArrowLeft', wantLeft);
    await setKey('Space', holdJump);
    await setKey('x', wantGlow);

    prevX = px;
    prevGround = s.onGround;
    prevState = s;
    trail.push({ x: Math.round(px), y: Math.round(s.player.y), og: s.onGround, sp: holdJump ? 1 : 0 });
    if (trail.length > 40) trail.shift();
    await page.waitForTimeout(34);
  }

  for (const k of ['ArrowRight', 'ArrowLeft', 'Space', 'x']) await setKey(k, false);
  const probe = outcome === 'timeout' ? await page.evaluate(() => (window.__hutan.probe ? window.__hutan.probe() : null)) : null;

  const result = {
    level,
    outcome,
    seconds: Math.round((Date.now() - t0) / 100) / 10,
    deaths,
    trailTail: trail.slice(-14),
    probe,
    last: last
      ? { sceneKey: last.sceneKey, levelName: last.levelName, x: last.player?.x, lives: last.lives, score: last.score, bossHits: last.bossHits }
      : null,
  };
  await page.close();
  return result;
}

const results = [];

for (const level of [1, 2, 3].filter((n) => LEVEL_ARG === 0 || n === LEVEL_ARG)) {
  let result = null;
  const attempts = [];
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    result = await runAttempt(level);
    attempts.push({ attempt, outcome: result.outcome, seconds: result.seconds, deaths: result.deaths.length });
    if (result.outcome === 'clear') break;
  }
  result.attempts = attempts;
  results.push(result);
}

const ok = results.every((r) => r.outcome === 'clear') && errors.length === 0;
console.log(JSON.stringify({ results, errors: errors.slice(0, 10), pass: ok }, null, 2));
await browser.close();
process.exit(ok ? 0 : 1);

function TILE() {
  return 16;
}
