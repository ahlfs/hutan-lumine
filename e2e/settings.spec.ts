import { test, expect, type Page } from '@playwright/test';

const state = (page: Page): Promise<Record<string, any>> =>
  page.evaluate(() => (window.__hutan?.getState?.() ?? {}) as Record<string, any>);
const waitScene = (page: Page, key: string, timeout = 12_000) =>
  page.waitForFunction((k) => window.__hutan?.getState?.().sceneKey === k, key, { timeout });

async function tap(page: Page, key: string, ms = 120): Promise<void> {
  await page.keyboard.down(key);
  await page.waitForTimeout(ms);
  await page.keyboard.up(key);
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

/** Klik koordinat dalam ruang tampilan logis 480x270 (canvas di-scale FIT). */
async function viewClick(page: Page, x: number, y: number): Promise<void> {
  const rect = await page.evaluate(() => {
    const c = document.querySelector('canvas');
    if (!c) return null;
    const r = c.getBoundingClientRect();
    return { x: r.x, y: r.y, w: r.width, h: r.height };
  });
  if (!rect) throw new Error('canvas tidak ditemukan');
  await page.mouse.click(rect.x + (x / 480) * rect.w, rect.y + (y / 270) * rect.h);
  await page.waitForTimeout(120);
}

test('judul → SETELAN: atur volume musik & sfx, berlaku langsung, tersimpan setelah reload', async ({ page }) => {
  await page.goto('/?debug=1');
  await waitScene(page, 'Title', 20_000);
  const before = await state(page);
  expect(before.musicGain).toBe(1);
  expect(before.sfxGain).toBe(1);

  await tap(page, 's');
  await waitScene(page, 'Settings');
  await page.waitForTimeout(260);
  const start = await state(page);
  expect(start.from).toBe('Title');
  expect(start.selectedRow).toBe(0);
  expect(start.prefs).toEqual({ music: 10, sfx: 10 });

  await tap(page, 'ArrowLeft');
  const afterMusic = await state(page);
  expect(afterMusic.prefs.music).toBe(9);
  expect(afterMusic.musicGain).toBeCloseTo(0.9, 2);

  await tap(page, 'ArrowDown');
  expect((await state(page)).selectedRow).toBe(1);
  await tap(page, 'ArrowLeft');
  await tap(page, 'ArrowLeft');
  const afterSfx = await state(page);
  expect(afterSfx.prefs).toEqual({ music: 9, sfx: 8 });
  expect(afterSfx.sfxGain).toBeCloseTo(0.8, 2);

  // Musik yang sedang berbunyi menyusul lewat fade ke 0.6 * 0.9 = 0.54.
  await page.waitForFunction(
    () => {
      const v = window.__hutan?.getState?.().musicVolume ?? 0;
      return Math.abs(v - 0.54) < 0.02;
    },
    null,
    { timeout: 4000 },
  );

  const stored = await page.evaluate(() => window.localStorage.getItem('hutan-lumina.volume.v1'));
  expect(JSON.parse(stored ?? '{}')).toEqual({ music: 9, sfx: 8 });

  await tap(page, 'Escape');
  await waitScene(page, 'Title');
  const title = await state(page);
  expect(title.musicGain).toBeCloseTo(0.9, 2);
  expect(title.sfxGain).toBeCloseTo(0.8, 2);

  // Reload: preferensi tetap terpakai, bukan kembali ke default.
  await page.reload();
  await waitScene(page, 'Title', 20_000);
  const reloaded = await state(page);
  expect(reloaded.musicGain).toBeCloseTo(0.9, 2);
  expect(reloaded.sfxGain).toBeCloseTo(0.8, 2);
});

test('jeda → SETELAN: volume diatur saat jeda lalu kembali ke menu jeda', async ({ page }) => {
  await openGame(page, 1);
  await tap(page, 'Escape');
  await waitScene(page, 'Pause');
  await page.waitForTimeout(300);
  expect((await state(page)).musicDuck).toBeCloseTo(0.35, 2);

  await tap(page, 'ArrowDown');
  await tap(page, 'Enter');
  await waitScene(page, 'Settings');
  await page.waitForTimeout(260);
  const opened = await state(page);
  expect(opened.from).toBe('Pause');
  expect(opened.musicDuck).toBeCloseTo(0.35, 2);

  for (let i = 0; i < 4; i++) await tap(page, 'ArrowLeft');
  const adjusted = await state(page);
  expect(adjusted.prefs.music).toBe(6);
  expect(adjusted.musicGain).toBeCloseTo(0.6, 2);
  expect(adjusted.music).toBe('bgm_forest');

  await tap(page, 'Escape');
  await waitScene(page, 'Pause');
  expect((await state(page)).musicGain).toBeCloseTo(0.6, 2);

  await page.waitForTimeout(320);
  await tap(page, 'Escape');
  await waitScene(page, 'Game');
  const game = await state(page);
  expect(game.lives).toBe(3);
  expect(game.musicGain).toBeCloseTo(0.6, 2);
});

test('sentuh/klik: tombol SETELAN di judul, segmen bar, dan tombol KEMBALI', async ({ page }) => {
  await page.goto('/?debug=1');
  await waitScene(page, 'Title', 20_000);
  // Tunggu animasi masuk footer (tombol SETELAN mulai aktif setelah terlihat).
  await page.waitForTimeout(1400);

  await viewClick(page, 420, 244);
  await waitScene(page, 'Settings');
  await page.waitForTimeout(260);

  // Klik label baris EFEK SUARA → pilih baris tanpa mengubah nilai.
  await viewClick(page, 150, 138);
  const rowSel = await state(page);
  expect(rowSel.selectedRow).toBe(1);
  expect(rowSel.prefs).toEqual({ music: 10, sfx: 10 });

  // Klik segmen ketiga bar SFX (x = 212 + 2*13 + 5) → langkah 3.
  await viewClick(page, 243, 138);
  const picked = await state(page);
  expect(picked.prefs).toEqual({ music: 10, sfx: 3 });
  expect(picked.sfxGain).toBeCloseTo(0.3, 2);

  // Tombol KEMBALI.
  await viewClick(page, 240, 206);
  await waitScene(page, 'Title');
});
