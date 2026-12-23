import { test, expect, type Page } from '@playwright/test';

declare global {
  interface Window {
    __hutan?: {
      getState: () => Record<string, any>;
      teleport?: (x: number, y: number) => void;
      enemyPos?: () => Array<{ kind: string; x: number; y: number }>;
      enemyBody?: () => Array<{
        kind: string;
        frame: { w: number; h: number };
        local: { x: number; y: number; w: number; h: number };
      }>;
      enemyOverlap?: (kind: 'slime' | 'moth' | 'plant') => boolean;
      sporePos?: () => Array<{ x: number; y: number }>;
      bossPos?: () => { x: number; y: number } | null;
      terrain?: () => { width: number; height: number; top: Array<number | null> };
      checkpointLabels?: () => Array<{ text: string; x: number; y: number; alpha: number; visible: boolean }>;
      probe?: () => {
        sprite: { x: number; y: number };
        body: { x: number; y: number; w: number; h: number; bottom: number; blocked: { up: boolean; down: boolean; left: boolean; right: boolean } };
      };
      scene?: { registry: { get: (key: string) => any } };
      player?: { sprite?: { frame?: { name?: string } } };
    };
  }
}

const state = (page: Page): Promise<Record<string, any>> =>
  page.evaluate(() => (window.__hutan?.getState?.() ?? {}) as Record<string, any>);
const waitScene = (page: Page, key: string, timeout = 12_000) =>
  page.waitForFunction((k) => window.__hutan?.getState?.().sceneKey === k, key, { timeout });

async function tap(page: Page, key: string, ms = 140): Promise<void> {
  await page.keyboard.down(key);
  await page.waitForTimeout(ms);
  await page.keyboard.up(key);
  // InputMap membaca isDown per frame; beri 1 frame agar pelepasan tombol terbaca
  // sebelum tap berikutnya (mis. dua ArrowRight berurutan memilih level 3).
  await page.waitForTimeout(80);
}

async function openGame(page: Page, level = 1): Promise<void> {
  await page.addInitScript(() => {
    window.localStorage.setItem('hutan-lumina.progress.v1', JSON.stringify({ unlocked: 3 }));
  });
  await page.goto('/?debug=1');
  await waitScene(page, 'Title', 20_000);
  for (let i = 1; i < level; i++) await tap(page, 'ArrowRight', 100);
  await tap(page, 'Enter');
  // Level 1 pertama kali di sesi ini memunculkan kartu pembuka cerita; lewati.
  await page.waitForFunction(
    () => {
      const k = window.__hutan?.getState?.().sceneKey;
      return k === 'Game' || k === 'Intro';
    },
    null,
    { timeout: 8000 },
  );
  if ((await state(page)).sceneKey === 'Intro') {
    await page.waitForTimeout(240);
    await tap(page, 'Escape');
    await waitScene(page, 'Game');
  }
  await page.waitForTimeout(300);
}

test('title → mulai → bergerak dan meloncat', async ({ page }) => {
  await openGame(page, 1);
  const start = await state(page);
  expect(start.sceneKey).toBe('Game');

  await page.keyboard.down('ArrowRight');
  await page.waitForTimeout(300);
  await page.keyboard.up('ArrowRight');
  const right = await state(page);
  expect(right.player.x - start.player.x).toBeGreaterThan(20);

  const groundY = right.player.y;
  await page.keyboard.down('Space');
  await page.waitForTimeout(200);
  await page.keyboard.up('Space');
  let minY = groundY;
  for (let i = 0; i < 15; i++) {
    await page.waitForTimeout(30);
    const s = await state(page);
    if (s.player.y < minY) minY = s.player.y;
  }
  expect(groundY - minY).toBeGreaterThan(20);
});

test('lompat mulus: kamera tidak ikut naik dan posisi layar tidak bergetar', async ({ page }) => {
  await openGame(page, 1);
  await page.keyboard.down('Space');
  const frames = await page.evaluate(async () => {
    const out: Array<{ y: number; vy: number; sy: number; camY: number }> = [];
    const t0 = performance.now();
    while (performance.now() - t0 < 700) {
      await new Promise((r) => requestAnimationFrame(r));
      const s = window.__hutan!.getState();
      out.push({
        y: s.player.y,
        vy: s.player.vy,
        sy: Math.floor(s.player.y) - s.camera.scrollY,
        camY: s.camera.scrollY,
      });
    }
    return out;
  });
  await page.keyboard.up('Space');

  // 1. Kamera tidak bergerak vertikal selama lompatan.
  expect(new Set(frames.map((f) => f.camY)).size).toBe(1);
  // 2. Selama naik (vy < 0) posisi pemain di layar tidak pernah bergerak turun
  //    (dulu kamera lerp menyusul di puncak lompatan → goyang 1 px).
  let prev: number | null = null;
  let prevVy = 0;
  for (const f of frames) {
    if (prev !== null && prevVy < 0 && f.vy < 0) expect(f.sy).toBeLessThanOrEqual(prev);
    prev = f.sy;
    prevVy = f.vy;
  }
  // 3. Lompatan penuh terjadi (tidak tertahan).
  const groundY = frames[0].y;
  expect(groundY - Math.min(...frames.map((f) => f.y))).toBeGreaterThan(40);
});

test('kamera tidak naik saat lompat berulang di dekat tepi atas deadzone', async ({ page }) => {
  await openGame(page, 3);
  // Cari tanah datar yang cukup tinggi di level 3 supaya kamera bisa diposisikan
  // sehingga pemain berdiri 88 px dari atas layar (tepi atas deadzone = 87 px),
  // yaitu kondisi yang dulu membuat kamera melompat saat mendarat.
  const spot = await page.evaluate(() => {
    const h = window.__hutan!;
    const t = h.terrain!();
    const worldH = t.height * 16;
    const enemies = h.enemyPos!();
    const tops = t.top;
    for (let x = 4; x < t.width - 8; x++) {
      const top = tops[x];
      if (top === null || top < 20) continue;
      let flat = true;
      for (let d = 1; d <= 6; d++) if (tops[x + d] !== top) flat = false;
      if (!flat) continue;
      const px = x * 16 + 8;
      if (enemies.some((e) => Math.abs(e.x - px) < 160)) continue;
      const standY = top * 16 - 16;
      const camY = Math.floor(standY) - 88;
      if (camY < 0 || camY > worldH - 270) continue;
      return { x: px, standY, camY };
    }
    return null;
  });
  expect(spot).not.toBeNull();

  await page.evaluate((s) => window.__hutan!.teleport!(s.x, s.standY), spot!);
  await page.waitForFunction(() => window.__hutan?.getState?.().onGround === true, null, { timeout: 4000 });
  await page.waitForTimeout(200);

  await page.evaluate((camY) => {
    const anyWin = window as any;
    const scene = anyWin.__hutan.scene;
    scene.cameras.main.scrollY = camY;
    anyWin.__camRec = [];
    anyWin.__camListener = () => {
      const s = anyWin.__hutan.getState();
      if (!s.player || s.dead) return;
      anyWin.__camRec.push({ y: s.player.y, vy: s.player.vy, g: s.onGround, camY: s.camera.scrollY });
    };
    scene.events.on('postupdate', anyWin.__camListener);
  }, spot!.camY);

  for (let i = 0; i < 6; i++) {
    await page.keyboard.down('Space');
    await page.waitForTimeout(140);
    await page.keyboard.up('Space');
    await page.waitForTimeout(520);
  }

  const frames = await page.evaluate(() => {
    const anyWin = window as any;
    anyWin.__hutan.scene.events.off('postupdate', anyWin.__camListener);
    return anyWin.__camRec as Array<{ y: number; vy: number; g: boolean; camY: number }>;
  });

  expect(frames.length).toBeGreaterThan(120);
  // Kamera tidak pernah bergerak vertikal: tidak saat lompat, tidak saat mendarat.
  expect(new Set(frames.map((f) => f.camY)).size).toBe(1);
  // Lompatan benar-benar terjadi (tap 140 ms memotong lompatan, puncak ~38 px).
  expect(Math.max(...frames.map((f) => f.y)) - Math.min(...frames.map((f) => f.y))).toBeGreaterThan(30);
});

test('jatuh ke jurang mengurangi nyawa lalu respawn di titik awal', async ({ page }) => {
  await openGame(page, 1);
  const before = await state(page);
  expect(before.lives).toBe(3);

  // Jurang tanpa dasar di kolom 34-35 level 1.
  await page.evaluate(() => window.__hutan!.teleport!(35 * 16, 26 * 16));
  await page.waitForFunction((lives) => (window.__hutan?.getState?.().lives ?? 99) < lives, before.lives, {
    timeout: 8_000,
  });
  await page.waitForFunction(() => window.__hutan?.getState?.().dead === false, null, { timeout: 5_000 });
  await page.waitForFunction(() => window.__hutan?.getState?.().onGround === true, null, { timeout: 3_000 });

  const after = await state(page);
  expect(after.lives).toBe(2);
  expect(after.player.x).toBeLessThan(120);
});

test('respawn tidak menenggelamkan pemain ke tanah (spawn dan checkpoint)', async ({ page }) => {
  await openGame(page, 1);
  await page.waitForTimeout(300);

  const sinkAt = () =>
    page.evaluate(() => {
      const p = window.__hutan!.probe!();
      const t = window.__hutan!.terrain!();
      const col = Math.floor(p.sprite.x / 16);
      const gt = t.top[col];
      return {
        spriteX: p.sprite.x,
        bottom: p.body.bottom,
        groundTop: gt === null ? null : (gt as number) * 16,
        blockedDown: p.body.blocked.down,
      };
    });

  /** Kena slime sampai satu nyawa berkurang (mengulang karena kebal sesaat setelah respawn). */
  const hitBySlime = async (): Promise<void> => {
    const before = (await state(page)).lives;
    for (let i = 0; i < 10; i++) {
      const slime = (await page.evaluate(() => window.__hutan!.enemyPos!())).find((e) => e.kind === 'slime');
      if (slime) await page.evaluate(([x, y]) => window.__hutan!.teleport!(x, y), [slime.x, slime.y]);
      try {
        await page.waitForFunction((l) => (window.__hutan?.getState?.().lives ?? 99) < l, before, {
          timeout: 600,
        });
        return;
      } catch {
        // kebal sesaat setelah respawn: coba lagi
      }
    }
    throw new Error('pemain tidak pernah terkena slime');
  };

  // 1) Respawn di titik awal: badan harus duduk di permukaan, sprite tidak tergeser offset badan.
  await hitBySlime();
  await page.waitForFunction(() => window.__hutan?.getState?.().dead === false, null, { timeout: 4000 });
  await page.waitForTimeout(400);
  const atSpawn = await sinkAt();
  expect(atSpawn.groundTop).not.toBeNull();
  expect(Math.abs(atSpawn.spriteX - 56)).toBeLessThanOrEqual(2);
  expect(atSpawn.bottom).toBeLessThanOrEqual(atSpawn.groundTop!);
  expect(atSpawn.bottom).toBeGreaterThanOrEqual(atSpawn.groundTop! - 2);
  expect(atSpawn.blockedDown).toBe(true);

  // 2) Respawn di checkpoint (kolom 110, permukaan baris 25).
  const cpX = 110 * 16 + 8;
  await page.evaluate(([x]) => {
    const t = window.__hutan!.terrain!();
    window.__hutan!.teleport!(x, (t.top[110] as number) * 16 - 16);
  }, [cpX]);
  await page.waitForFunction(() => window.__hutan?.getState?.().hasCheckpoint === true, null, { timeout: 4000 });
  await page.waitForTimeout(300);

  await hitBySlime();
  await page.waitForFunction(() => window.__hutan?.getState?.().dead === false, null, { timeout: 4000 });
  await page.waitForTimeout(500);
  const atCp = await sinkAt();
  expect(atCp.groundTop).not.toBeNull();
  expect(Math.abs(atCp.spriteX - cpX)).toBeLessThanOrEqual(2);
  expect(atCp.bottom).toBeLessThanOrEqual(atCp.groundTop!);
  expect(atCp.bottom).toBeGreaterThanOrEqual(atCp.groundTop! - 2);
  expect(atCp.blockedDown).toBe(true);
});

test('lompat menempel tembok tidak tertahan plafon dan bisa naik ke atasnya', async ({ page }) => {
  await openGame(page, 1);
  // Tembok 2 tile di kolom 29; berdirikan pemain tepat di depan sisi kirinya.
  await page.evaluate(() => window.__hutan!.teleport!(29 * 16 - 7, 28 * 16 - 16));
  await page.waitForTimeout(200);

  await page.keyboard.down('ArrowRight');
  await page.keyboard.down('Space');
  const res = await page.evaluate(async () => {
    let upFrames = 0;
    let minY = Number.POSITIVE_INFINITY;
    const t0 = performance.now();
    while (performance.now() - t0 < 800) {
      await new Promise((r) => requestAnimationFrame(r));
      const s = window.__hutan!.getState();
      if (window.__hutan!.probe!().body.blocked.up) upFrames++;
      if (s.player.y < minY) minY = s.player.y;
    }
    return { upFrames, minY };
  });
  await page.keyboard.up('Space');
  await page.keyboard.up('ArrowRight');

  expect(res.upFrames).toBe(0);
  expect(res.minY).toBeLessThan(400);
  await page.waitForTimeout(200);
  const end = await state(page);
  expect(end.player.y).toBeLessThanOrEqual(401); // mendarat di puncak tembok (baris 26 → y 400)
  expect(end.player.x).toBeGreaterThan(464);
});

test('glow: energi turun saat ditahan, regen saat dilepas (level 2 gelap)', async ({ page }) => {
  await openGame(page, 2);
  const before = await state(page);
  await page.keyboard.down('x');
  await page.waitForTimeout(500);
  const during = await state(page);
  await page.keyboard.up('x');
  await page.waitForTimeout(700);
  const after = await state(page);

  expect(before.energy).toBeGreaterThan(95);
  expect(during.glowOn).toBe(true);
  expect(before.energy - during.energy).toBeGreaterThanOrEqual(8);
  expect(before.energy - during.energy).toBeLessThanOrEqual(16);
  expect(during.glowRadius).toBeGreaterThanOrEqual(90);
  expect(after.energy).toBeGreaterThan(during.energy);
});

test('spora menambah skor, musuh mengurangi nyawa, respawn di checkpoint', async ({ page }) => {
  await openGame(page, 1);
  const spore = (await page.evaluate(() => window.__hutan!.sporePos?.() ?? []))[0];
  expect(spore).toBeTruthy();
  await page.evaluate(([x, y]) => window.__hutan!.teleport!(x, y), [spore.x, spore.y]);
  await page.waitForTimeout(300);
  expect((await state(page)).score).toBeGreaterThanOrEqual(100);
  const before = await state(page);
  const slime = (await page.evaluate(() => window.__hutan!.enemyPos?.() ?? [])).find((e) => e.kind === 'slime');
  expect(slime).toBeTruthy();
  await page.evaluate(([x, y]) => window.__hutan!.teleport!(x, y), [slime!.x, slime!.y]);
  await page.waitForFunction((lives) => (window.__hutan?.getState?.().lives ?? 99) < lives, before.lives, {
    timeout: 6_000,
  });
  const hit = await state(page);
  expect(hit.lives).toBe(before.lives - 1);
  await page.waitForFunction(() => window.__hutan?.getState?.().dead === false, null, { timeout: 4_000 });
});

test('pause ESC membuka JEDA lalu ESC lagi kembali ke Game', async ({ page }) => {
  await openGame(page, 1);
  await tap(page, 'Escape');
  await waitScene(page, 'Pause');
  await page.waitForTimeout(260);
  await tap(page, 'Escape');
  await waitScene(page, 'Game');
  const s = await state(page);
  expect(s.lives).toBe(3);
});

test('level clear: portal membuka level berikutnya dan menyimpan rekor', async ({ page }) => {
  await openGame(page, 1);
  // Mulai dari progres bersih agar pengujian unlock bermakna.
  await page.evaluate(() => window.localStorage.setItem('hutan-lumina.progress.v1', JSON.stringify({ unlocked: 1 })));
  const portal = await page.evaluate(() => window.__hutan!.terrain!());
  expect(portal).toBeTruthy();
  // Portal level 1 ada di kolom lebar-5; posisinya diambil dari entity lewat teleport ke ujung level.
  const width = portal!.width;
  const top = portal!.top;
  const px = (width - 5) * 16 + 8;
  let groundRow = top[width - 5];
  // turunkan sedikit agar overlap dengan portal yang berdiri di atas tanah
  await page.evaluate(([x, y]) => window.__hutan!.teleport!(x, y), [px, (groundRow as number) * 16 - 24]);
  await waitScene(page, 'LevelClear', 8_000);
  const clear = await state(page);
  expect(clear.level).toBe(1);
  expect(clear.bonus).toBe(1500);
  const progress = await page.evaluate(() => window.localStorage.getItem('hutan-lumina.progress.v1'));
  expect(JSON.parse(progress ?? '{}').unlocked).toBe(2);
  const records = await page.evaluate(() => window.localStorage.getItem('hutan-lumina.records.v1'));
  expect(records).toContain('1500');
});

test('game over: tiga kali kena lalu retry mengembalikan 3 nyawa', async ({ page }) => {
  await openGame(page, 1);
  for (let i = 0; i < 6; i++) {
    const s = await state(page);
    if (s.sceneKey === 'GameOver') break;
    // posisi slime dibaca ulang tiap percobaan: slime terus berpatroli, koordinat lama bisa meleset
    const target = (await page.evaluate(() => window.__hutan!.enemyPos?.() ?? [])).find((e) => e.kind === 'slime');
    expect(target).toBeTruthy();
    await page.evaluate(([x, y]) => window.__hutan!.teleport!(x, y), [target!.x, target!.y]);
    await page.waitForTimeout(2300);
  }
  await waitScene(page, 'GameOver', 8_000);
  await tap(page, 'Enter');
  await waitScene(page, 'Game');
  expect((await state(page)).lives).toBe(3);
});

test.describe('hero lentera & gua', () => {
  test('sumber cahaya glow ada di lentera ujung tongkat dan terbalik saat menghadap kiri', async ({ page }) => {
    await openGame(page, 1);
    const right = await state(page);
    expect(right.player.lantern.x - right.player.x).toBeGreaterThan(4);
    expect(right.player.lantern.y - right.player.y).toBeLessThan(-4);

    await page.keyboard.down('ArrowLeft');
    await page.waitForTimeout(300);
    await page.keyboard.up('ArrowLeft');
    await page.waitForTimeout(120);
    const left = await state(page);
    expect(left.player.lantern.x - left.player.x).toBeLessThan(-4);

    // saat glow ditahan, lubang cahaya mengikuti lentera (bukan pusat badan)
    const before = await state(page);
    await page.keyboard.down('x');
    await page.waitForTimeout(350);
    const glowing = await state(page);
    await page.keyboard.up('x');
    expect(glowing.glowOn).toBe(true);
    expect(glowing.glowRadius).toBeGreaterThanOrEqual(90);
    expect(Math.abs(glowing.player.lantern.x - glowing.player.x)).toBeGreaterThan(4);
    expect(before.glowRadius).toBeLessThan(20);
  });

  test('checkpoint: label CHECKPOINT + panah di atasnya, memudar setelah diaktifkan', async ({ page }) => {
    await openGame(page, 1);
    // checkpoint level 1 ada di tile x=110; berhenti 56 px sebelumnya
    await page.evaluate(() => window.__hutan!.teleport!(110 * 16 - 56, 24 * 16));
    await page.waitForTimeout(500);
    const labels = await page.evaluate(() => window.__hutan!.checkpointLabels?.() ?? []);
    expect(labels).toHaveLength(1);
    expect(labels[0].text).toBe('CHECKPOINT');
    expect(labels[0].visible).toBe(true);
    expect(labels[0].alpha).toBeGreaterThan(0.9);

    await page.evaluate(() => window.__hutan!.teleport!(110 * 16 + 8, 24 * 16));
    await page.waitForTimeout(1600);
    const after = await page.evaluate(() => window.__hutan!.checkpointLabels?.() ?? []);
    expect(after.every((l) => !l.visible || l.alpha < 0.2)).toBe(true);
    expect((await state(page)).hasCheckpoint).toBe(true);
  });
});

test.describe('musik lintas scene & ilustrasi kekalahan', () => {
  test('BGM terus berbunyi saat pindah scene dan berganti ke tema kekalahan lewat crossfade', async ({ page }) => {
    await openGame(page, 1);
    await page.waitForTimeout(400);
    const inGame = await state(page);
    expect(inGame.music).toBe('bgm_forest');
    expect(inGame.musicVolume).toBeGreaterThan(0.3);

    const slime = (await page.evaluate(() => window.__hutan!.enemyPos?.() ?? [])).find((e) => e.kind === 'slime');
    expect(slime).toBeTruthy();
    for (let i = 0; i < 5; i++) {
      const s = await state(page);
      if (s.sceneKey === 'GameOver') break;
      await page.evaluate(([x, y]) => window.__hutan!.teleport!(x, y), [slime!.x, slime!.y]);
      await page.waitForTimeout(2300);
    }
    await waitScene(page, 'GameOver', 8_000);

    // Ilustrasi kekalahan tampil (hero terkapar pada frame die_1).
    const over = await state(page);
    expect(over.illustration).toBe(true);
    expect(over.heroFrame).toBe('die_1');
    // Lagu tema kekalahan dipilih, bukan hening mendadak.
    expect(over.music).toBe('bgm_gameover');
    await page.waitForTimeout(700);
    const faded = await state(page);
    expect(faded.musicVolume).toBeGreaterThan(0.3);

    // Ulang level: lagu kembali ke tema level tanpa jeda sunyi.
    await tap(page, 'Enter');
    await waitScene(page, 'Game');
    await page.waitForTimeout(900);
    const again = await state(page);
    expect(again.music).toBe('bgm_forest');
    expect(again.musicVolume).toBeGreaterThan(0.3);
  });

  test('jeda merendam musik lalu memulihkannya saat lanjut', async ({ page }) => {
    await openGame(page, 1);
    await page.waitForTimeout(700);
    const normal = await state(page);
    expect(normal.musicVolume).toBeGreaterThan(0.5);

    await tap(page, 'Escape');
    await waitScene(page, 'Pause');
    await page.waitForTimeout(700);
    const paused = await state(page);
    expect(paused.music).toBe('bgm_forest');
    expect(paused.musicDuck).toBeCloseTo(0.35, 2);
    expect(paused.musicVolume).toBeLessThan(normal.musicVolume - 0.15);

    await tap(page, 'Escape');
    await waitScene(page, 'Game');
    await page.waitForTimeout(900);
    const resumed = await state(page);
    expect(resumed.musicVolume).toBeGreaterThan(paused.musicVolume + 0.15);
  });
});

test.describe('mobile', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });

  test('tombol sentuh muncul dan menggerakkan pemain di layar potret', async ({ page }) => {
    await openGame(page, 1);
    await expect(page.locator('#touch button')).toHaveCount(4);
    const x0 = (await state(page)).player.x;
    await page.locator('[data-touch="right"]').dispatchEvent('pointerdown');
    await page.waitForTimeout(400);
    await page.locator('[data-touch="right"]').dispatchEvent('pointerup');
    await page.waitForTimeout(100);
    expect((await state(page)).player.x - x0).toBeGreaterThan(20);

    const layout = await page.evaluate(() => ({
      sw: document.documentElement.scrollWidth,
      sh: document.documentElement.scrollHeight,
      iw: window.innerWidth,
      ih: window.innerHeight,
    }));
    expect(layout.sw).toBeLessThanOrEqual(layout.iw);
    expect(layout.sh).toBeLessThanOrEqual(layout.ih);
  });
});

test('desktop: tidak ada tombol sentuh', async ({ page }) => {
  await openGame(page, 1);
  await expect(page.locator('#touch button')).toHaveCount(0);
});

test.describe('nyawa, cahaya, & animasi mati', () => {
  const rightmostSlime = async (page: Page) => {
    const list = (await page.evaluate(() => window.__hutan!.enemyPos?.() ?? [])).filter((e) => e.kind === 'slime');
    return list.sort((a, b) => b.x - a.x)[0];
  };

  test('HUD: nyawa tampil sebagai hati, berubah kosong saat kena', async ({ page }) => {
    await openGame(page, 1);
    await page.waitForTimeout(200);
    const hearts = () => page.evaluate(() => window.__hutan!.scene!.registry.get('hudHearts'));
    expect(await hearts()).toEqual(['full', 'full', 'full']);

    const slime = await rightmostSlime(page);
    expect(slime).toBeTruthy();
    await page.evaluate(([x, y]) => window.__hutan!.teleport!(x, y), [slime!.x, slime!.y]);
    await page.waitForFunction(() => (window.__hutan?.getState?.().lives ?? 3) < 3, null, { timeout: 5000 });
    await page.waitForFunction(
      () => JSON.stringify(window.__hutan!.scene!.registry.get('hudHearts')) === JSON.stringify(['full', 'full', 'empty']),
      null,
      { timeout: 3000 },
    );
    expect(await hearts()).toEqual(['full', 'full', 'empty']);
  });

  test('cahaya hanya menerangi jalan: slime tetap berpatroli dan tetap hidup', async ({ page }) => {
    await openGame(page, 1);
    const before = await state(page);
    const slime = await rightmostSlime(page);
    expect(slime).toBeTruthy();

    await page.evaluate(([x, y]) => window.__hutan!.teleport!(x - 80, y), [slime!.x, slime!.y]);
    await page.waitForTimeout(450);
    await page.keyboard.down('x');
    await page.waitForTimeout(450);
    const lit = await state(page);
    const movingA = await rightmostSlime(page);
    await page.waitForTimeout(600);
    const movingB = await rightmostSlime(page);
    await page.keyboard.up('x');

    expect(lit.glowOn).toBe(true);
    expect(lit.enemies).toBe(before.enemies);
    expect(lit.lives).toBe(before.lives);
    // Tidak membeku: posisi slime terus berubah selama tersinari.
    expect(Math.abs(movingB!.x - movingA!.x)).toBeGreaterThan(4);
  });

  test('stomp slime: skor +100, animasi mati berjalan lalu sprite hilang', async ({ page }) => {
    await openGame(page, 1);
    const before = await state(page);
    const slime = await rightmostSlime(page);
    await page.evaluate(([x, y]) => window.__hutan!.teleport!(x, y - 52), [slime!.x, slime!.y]);
    await page.waitForFunction(() => (window.__hutan?.getState?.().dying ?? 0) > 0, null, { timeout: 4000 });
    const dying = await state(page);

    expect(dying.deaths).toContain('slime');
    expect(dying.enemies).toBe(before.enemies - 1);
    expect(dying.score).toBeGreaterThanOrEqual(before.score + 100);
    await page.waitForFunction(() => window.__hutan?.getState?.().dying === 0, null, { timeout: 2500 });
  });

  test('kematian pemain memakai frame die_* lalu kembali idle setelah respawn', async ({ page }) => {
    await openGame(page, 1);
    await page.waitForTimeout(300);
    const slime = await rightmostSlime(page);
    await page.evaluate(([x, y]) => window.__hutan!.teleport!(x, y), [slime!.x, slime!.y]);
    await page.waitForFunction(() => window.__hutan?.getState?.().dead === true, null, { timeout: 4000 });
    const frame = await page.evaluate(() => window.__hutan!.player?.sprite?.frame?.name);
    expect(['die_0', 'die_1']).toContain(frame);
    await page.waitForFunction(() => window.__hutan?.getState?.().dead === false, null, { timeout: 4000 });
    const after = await page.evaluate(() => window.__hutan!.player?.sprite?.frame?.name);
    expect(String(after)).toMatch(/^idle_/);
  });

  test('boss: cahaya tidak memengaruhi boss; tiga injakan mengalahkannya', async ({ page }) => {
    await openGame(page, 3);
    await page.waitForTimeout(400);
    const boss = await page.evaluate(() => window.__hutan!.bossPos?.());
    expect(boss).toBeTruthy();

    await page.evaluate(([x, y]) => window.__hutan!.teleport!(x - 70, y), [boss!.x, boss!.y]);
    await page.waitForTimeout(400);
    await page.keyboard.down('x');
    await page.waitForTimeout(900);
    const litState = await state(page);
    await page.keyboard.up('x');
    // Cahaya hanya menerangi jalan: boss tidak terpaku dan tidak terluka.
    expect(litState.bossStunned).toBeUndefined();
    expect(litState.bossHits).toBe(0);
    expect(litState.bossAlive).toBe(true);

    for (let i = 1; i <= 4; i++) {
      const cur = await state(page);
      if (cur.bossAlive === false) break;
      const b = await page.evaluate(() => window.__hutan!.bossPos?.());
      if (!b) break;
      await page.evaluate(([x, y]) => window.__hutan!.teleport!(x, y - 56), [b.x, b.y]);
      await page.waitForFunction(
        (n) => {
          const s = window.__hutan?.getState?.();
          return (s?.bossHits ?? 0) >= n || s?.bossAlive === false;
        },
        i,
        { timeout: 4000 },
      );
      await page.waitForTimeout(420);
    }
    const end = await state(page);
    expect(end.bossAlive).toBe(false);
    expect(end.deaths).toContain('boss');
  });
});

test('GameOver tanpa input nama: huruf tidak disimpan, Enter langsung mengulang level', async ({ page }) => {
  await openGame(page, 1);
  for (let i = 0; i < 6; i++) {
    const s = await state(page);
    if (s.sceneKey === 'GameOver') break;
    const target = (await page.evaluate(() => window.__hutan!.enemyPos?.() ?? [])).find((e) => e.kind === 'slime');
    expect(target).toBeTruthy();
    await page.evaluate(([x, y]) => window.__hutan!.teleport!(x, y), [target!.x, target!.y]);
    await page.waitForTimeout(2300);
  }
  await waitScene(page, 'GameOver', 8_000);

  const before = await state(page);
  expect(before.name).toBeUndefined();
  for (const k of ['b', 'u', 'd', 'x', 'Escape']) {
    if (k === 'Escape') break;
    await tap(page, k);
  }
  const afterType = await state(page);
  expect(afterType.sceneKey).toBe('GameOver');
  expect(afterType.name).toBeUndefined();

  await tap(page, 'Enter');
  await waitScene(page, 'Game');
  const again = await state(page);
  expect(again.lives).toBe(3);
});

test.describe('lucky box & tumbuhan spora', () => {
  /** Baris tanah (tile) di kolom x, dari data terrain debug. */
  async function groundRowAt(page: Page, x: number): Promise<number> {
    const terr = await page.evaluate(() => window.__hutan!.terrain!());
    return terr.top[Math.floor(x / 16)]!;
  }

  test('lucky box: disundul dari bawah memberi hadiah, lalu jadi bekas dan tidak bisa disundul lagi', async ({ page }) => {
    await openGame(page, 1);
    const before = await state(page);
    expect(before.boxes.length).toBeGreaterThan(0);
    const box = before.boxes[0];
    const groundRow = await groundRowAt(page, box.x);
    // Berdiri tepat di bawah kotak lalu lompat: kepala menumbuk sisi bawah kotak.
    await page.evaluate(([x, y]) => window.__hutan!.teleport!(x, y), [box.x, groundRow * 16 - 16]);
    await page.waitForTimeout(250);
    await page.keyboard.down('Space');
    await page.waitForFunction(() => (window.__hutan?.getState?.().boxRewards ?? []).length > 0, null, { timeout: 4000 });
    await page.keyboard.up('Space');
    const after = await state(page);

    expect(after.boxes[0].used).toBe(true);
    expect(after.boxRewards).toHaveLength(1);
    expect(['spore', 'energy', 'heart']).toContain(after.boxRewards[0]);
    expect(after.deaths).toContain(`box:${after.boxRewards[0]}`);
    // Di level baru (energi & nyawa penuh) semua hadiah menaikkan skor: spora 100, energi→100, hati→300.
    expect(after.score).toBeGreaterThan(before.score);
    expect(after.score - before.score).toBeGreaterThanOrEqual(100);

    // Sundulan kedua: kotak sudah bekas → tidak ada hadiah tambahan.
    await page.waitForTimeout(600);
    await page.keyboard.down('Space');
    await page.waitForTimeout(450);
    await page.keyboard.up('Space');
    await page.waitForTimeout(500);
    const again = await state(page);
    expect(again.boxRewards).toHaveLength(1);
  });

  test('tumbuhan spora menembakkan spora ke arah pemain dan tembakan bisa mengenai', async ({ page }) => {
    await openGame(page, 1);
    const plants = (await page.evaluate(() => window.__hutan!.enemyPos?.() ?? [])).filter((e) => e.kind === 'plant');
    expect(plants.length).toBeGreaterThan(0);
    const plant = plants[0];
    const standX = plant.x - 64;
    const groundRow = await groundRowAt(page, standX);
    await page.evaluate(([x, y]) => window.__hutan!.teleport!(x, y), [standX, groundRow * 16 - 16]);
    await page.waitForTimeout(200);
    const before = await state(page);

    await page.waitForFunction(() => (window.__hutan?.getState?.().plantShots ?? []).length > 0, null, { timeout: 3000 });
    const firing = await state(page);
    expect(firing.plantShots.length).toBeGreaterThan(0);

    // Tetap berdiri diam: spora melengkung ke posisi pemain lalu mengenai (nyawa berkurang).
    await page.waitForFunction((n) => (window.__hutan?.getState?.().lives ?? n) < n, before.lives, { timeout: 3500 });
    const hit = await state(page);
    expect(hit.lives).toBe(before.lives - 1);
  });

  test('tumbuhan spora bisa dikalahkan dengan injakan: animasi mati layu lalu sprite hilang', async ({ page }) => {
    await openGame(page, 1);
    const before = await state(page);
    const plant = (await page.evaluate(() => window.__hutan!.enemyPos?.() ?? [])).find((e) => e.kind === 'plant');
    expect(plant).toBeTruthy();
    await page.evaluate(([x, y]) => window.__hutan!.teleport!(x, y - 52), [plant!.x, plant!.y]);
    await page.waitForFunction(() => (window.__hutan?.getState?.().deaths ?? []).includes('plant'), null, { timeout: 4000 });
    const dying = await state(page);
    expect(dying.enemies).toBe(before.enemies - 1);
    expect(dying.score).toBeGreaterThanOrEqual(before.score + 100);
    await page.waitForFunction(() => window.__hutan?.getState?.().dying === 0, null, { timeout: 2500 });
  });

  test('level lebih padat: total musuh dan lucky box bertambah di tiap level', async ({ page }) => {
    const counts = [];
    for (const level of [1, 2, 3]) {
      await openGame(page, level);
      const s = await state(page);
      counts.push({ enemies: s.enemies, boxes: s.boxes.length });
    }
    expect(counts[0]).toEqual({ enemies: 7, boxes: 3 });
    expect(counts[1]).toEqual({ enemies: 11, boxes: 4 });
    expect(counts[2]).toEqual({ enemies: 12, boxes: 4 });
  });
});

test.describe('cerita: kartu pembuka & penutup', () => {
  test('kartu pembuka muncul sebelum level 1, teks diketik, ENTER lanjut ke Game', async ({ page }) => {
    await page.goto('/?debug=1');
    await waitScene(page, 'Title', 20_000);
    await tap(page, 'Enter');
    await waitScene(page, 'Intro', 8_000);
    const s = await state(page);
    expect(s.lines).toBe(3);
    expect(s.totalChars).toBeGreaterThan(100);
    expect(s.typing).toBe(true);

    // ENTER pertama menyelesaikan ketikan
    await tap(page, 'Enter');
    await page.waitForFunction(() => window.__hutan?.getState?.().typing === false, null, { timeout: 4000 });
    const mid = await state(page);
    expect(mid.revealed).toBe(mid.totalChars);

    // ENTER kedua masuk ke Game level 1
    await tap(page, 'Enter');
    await waitScene(page, 'Game', 8_000);
    const game = await state(page);
    expect(game.level).toBe(1);
    expect(game.lives).toBe(3);

    // Kembali ke judul lewat pause, lalu mulai level 1 lagi: kartu tidak muncul dua kali
    await tap(page, 'Escape');
    await waitScene(page, 'Pause');
    await page.waitForTimeout(240);
    // Opsi jeda sekarang: LANJUT, SETELAN, ULANG LEVEL, TITLE → turun 3 kali ke TITLE.
    await tap(page, 'ArrowDown', 90);
    await tap(page, 'ArrowDown', 90);
    await tap(page, 'ArrowDown', 90);
    await tap(page, 'Enter');
    await waitScene(page, 'Title', 8_000);
    await page.waitForTimeout(1000);
    await tap(page, 'Enter');
    await waitScene(page, 'Game', 8_000);
    expect((await state(page)).level).toBe(1);
  });

  test('kartu pembuka bisa dilewati dengan ESC', async ({ page }) => {
    await page.goto('/?debug=1');
    await waitScene(page, 'Title', 20_000);
    await tap(page, 'Enter');
    await waitScene(page, 'Intro', 8_000);
    await page.waitForTimeout(260);
    await tap(page, 'Escape');
    await waitScene(page, 'Game', 8_000);
    expect((await state(page)).level).toBe(1);
  });

  test('layar penutup level 3: epilog penyelamatan dan tombol TITLE', async ({ page }) => {
    await openGame(page, 3);
    await page.evaluate(() => {
      const hook = (window as any).__hutan;
      hook.scene.scene.start('LevelClear', { level: 3, score: 1200, bonus: 500, total: 1700, lives: 1 });
    });
    await waitScene(page, 'LevelClear', 8_000);
    const clear = await state(page);
    expect(clear.level).toBe(3);
    expect(clear.finale).toBe(true);
    expect(clear.endingLines).toBe(3);
    await page.waitForTimeout(2300);
    await tap(page, 'Enter');
    await waitScene(page, 'Title', 8_000);
  });
});

test.describe('hitbox mengikuti siluet sprite', () => {
  type Sil = { minx: number; maxx: number; miny: number; maxy: number; empty: number; total: number };

  /** Baca frame atlas di browser, hitung siluet piksel opak + piksel kosong di dalam `box`. */
  const silhouettes = (
    page: Page,
    sheet: 'hero' | 'slime' | 'moth' | 'plant',
    frameRe: string,
    box: { x: number; y: number; w: number; h: number },
  ) =>
    page.evaluate(
      async ({ sheet, frameRe, box }) => {
        const atlas = await (await fetch('/assets/sprites/atlas.json')).json();
        const info = atlas.images[sheet];
        const img = new Image();
        img.src = `/assets/sprites/${info.file}`;
        await img.decode();
        const c = document.createElement('canvas');
        c.width = img.width;
        c.height = img.height;
        const g = c.getContext('2d')!;
        g.drawImage(img, 0, 0);
        const re = new RegExp(frameRe);
        const out: Record<string, Sil> = {};
        for (const [name, fr] of Object.entries<any>(info.frames)) {
          if (!re.test(name)) continue;
          const d = g.getImageData(fr.x, fr.y, fr.w, fr.h).data;
          let minx = 99;
          let maxx = -1;
          let miny = 99;
          let maxy = -1;
          let empty = 0;
          let total = 0;
          for (let y = 0; y < fr.h; y++) {
            for (let x = 0; x < fr.w; x++) {
              const on = d[(y * fr.w + x) * 4 + 3] > 8;
              if (on) {
                minx = Math.min(minx, x);
                maxx = Math.max(maxx, x);
                miny = Math.min(miny, y);
                maxy = Math.max(maxy, y);
              }
              if (x >= box.x && x < box.x + box.w && y >= box.y && y < box.y + box.h) {
                total++;
                if (!on) empty++;
              }
            }
          }
          out[name] = { minx, maxx, miny, maxy, empty, total };
        }
        return out;
      },
      { sheet, frameRe, box },
    );

  test('kotak badan pemain muat di dalam siluet hero, tidak memuat ruang kosong, dan menapak di sol', async ({ page }) => {
    await openGame(page, 1);
    const p = await page.evaluate(() => window.__hutan!.probe!());
    const box = {
      x: Math.round(p.body.x - (p.sprite.x - 16)),
      y: Math.round(p.body.y - (p.sprite.y - 16)),
      w: p.body.w,
      h: p.body.h,
    };
    expect(box).toEqual({ x: 10, y: 7, w: 12, h: 24 });

    const sil = await silhouettes(page, 'hero', '^(idle|run|jump|fall)_[0-9]+$', box);
    const names = Object.keys(sil);
    expect(names.length).toBeGreaterThanOrEqual(13);

    // Kotak berada di dalam siluet gabungan frame gerak (termasuk tongkat, jadi lebih longgar).
    const minx = Math.min(...names.map((n) => sil[n].minx));
    const maxx = Math.max(...names.map((n) => sil[n].maxx));
    const miny = Math.min(...names.map((n) => sil[n].miny));
    const maxy = Math.max(...names.map((n) => sil[n].maxy));
    expect(box.x).toBeGreaterThanOrEqual(minx);
    expect(box.x + box.w - 1).toBeLessThanOrEqual(maxx);
    expect(box.y).toBeGreaterThanOrEqual(miny);
    expect(box.y + box.h - 1).toBeLessThanOrEqual(maxy);

    // Kaki menempel: batas bawah kotak tepat di baris sol sepatu idle_0.
    expect(box.y + box.h - 1).toBe(sil['idle_0'].maxy);

    // Tidak ada frame gerak yang kotak badannya kebanyakan ruang kosong.
    for (const n of names) {
      expect(sil[n].empty / sil[n].total, n).toBeLessThan(0.2);
    }
  });

  test('kotak badan slime, moth, dan tumbuhan sama dengan siluet frame-nya', async ({ page }) => {
    await openGame(page, 1);
    const bodies = await page.evaluate(() => window.__hutan!.enemyBody!());
    const frames: Record<string, string> = {
      slime: '^walk_[0-9]+$',
      moth: '^fly_[0-9]+$',
      plant: '^(idle|shoot)_[0-9]+$',
    };
    for (const kind of ['slime', 'moth', 'plant'] as const) {
      const e = bodies.find((b) => b.kind === kind);
      expect(e, kind).toBeTruthy();
      expect(e!.frame).toEqual({ w: 24, h: 24 });
      const sil = await silhouettes(page, kind, frames[kind], e!.local);
      const names = Object.keys(sil);
      const minx = Math.min(...names.map((n) => sil[n].minx));
      const maxx = Math.max(...names.map((n) => sil[n].maxx));
      const miny = Math.min(...names.map((n) => sil[n].miny));
      const maxy = Math.max(...names.map((n) => sil[n].maxy));
      expect({ l: e!.local.x, t: e!.local.y, r: e!.local.x + e!.local.w - 1, b: e!.local.y + e!.local.h - 1 }, kind).toEqual({
        l: minx,
        t: miny,
        r: maxx,
        b: maxy,
      });
    }
  });

  test('kaki 4 px di atas kepala slime tidak dihitung kena; menempel dihitung kena', async ({ page }) => {
    await openGame(page, 1);
    const slime = (await page.evaluate(() => window.__hutan!.enemyPos!())).find((e) => e.kind === 'slime')!;
    expect(slime).toBeTruthy();
    // Badan hero: atas 7, tinggi 24 → batas bawah 15 px di bawah pusat sprite.
    // Kepala slime: baris 8 pada frame 24 → 4 px di atas pusat sprite (slime.y - 4).
    const clear = await page.evaluate(
      ([x, y]) => {
        window.__hutan!.teleport!(x, y);
        return window.__hutan!.enemyOverlap!('slime');
      },
      [slime.x, slime.y - 4 - 15 - 4] as const,
    );
    expect(clear).toBe(false);

    const touch = await page.evaluate(
      ([x, y]) => {
        window.__hutan!.teleport!(x, y);
        return window.__hutan!.enemyOverlap!('slime');
      },
      [slime.x, slime.y - 4 - 15 + 2] as const,
    );
    expect(touch).toBe(true);
  });
});
