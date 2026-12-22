import { describe, it, expect } from 'vitest';
import { VIEW } from '../src/config';
import { centerCamera, DEFAULT_DEADZONE, followCamera } from '../src/systems/cameraFollow';

const WORLD = { w: 2000, h: 800 };
const dz = DEFAULT_DEADZONE;
const halfW = Math.floor(VIEW.w / 2);
const halfH = Math.floor(VIEW.h / 2);

describe('kamera mengikuti pemain (murni)', () => {
  it('tidak bergeser selama target ada di dalam deadzone', () => {
    const scroll = { x: 400, y: 200 };
    const target = { x: 400 + halfW + 20, y: 200 + halfH + 40 };
    const next = followCamera(scroll, target, WORLD, true, dz);
    expect(next).toEqual(scroll);
  });

  it('mengikuti tepat saat target melewati tepi deadzone (posisi layar menempel tepi)', () => {
    const scroll = { x: 400, y: 200 };
    const edge = halfW + Math.floor(dz.w / 2);
    let s = { ...scroll };
    for (let px = 400; px <= 800; px += 1.37) {
      s = followCamera(s, { x: px, y: 200 + halfH }, WORLD, true, dz);
      const screenX = Math.floor(px) - s.x;
      expect(screenX).toBeLessThanOrEqual(edge);
      expect(screenX).toBeGreaterThanOrEqual(halfW - Math.floor(dz.w / 2));
    }
    // Setelah keluar deadzone, target menempel di tepi: tidak ada goyangan 1 px.
    const atEdge = followCamera(s, { x: 900.6, y: 200 + halfH }, WORLD, true, dz);
    const atEdge2 = followCamera(atEdge, { x: 901.4, y: 200 + halfH }, WORLD, true, dz);
    expect(Math.floor(900.6) - atEdge.x).toBe(edge);
    expect(Math.floor(901.4) - atEdge2.x).toBe(edge);
  });

  it('deadzone vertikal menyerap satu lompatan penuh (kamera diam)', () => {
    let s = { x: 600, y: 300 };
    const baseY = 300 + halfH;
    for (let dy = 0; dy >= -47; dy -= 0.5) {
      s = followCamera(s, { x: 600 + halfW, y: baseY + dy }, WORLD, true, dz);
      expect(s.y).toBe(300);
    }
  });

  it('saat melompat (belum menapak) kamera tidak pernah naik mengikuti pemain', () => {
    // Pemain berdiri di dekat tepi atas deadzone lalu melompat keluar dari deadzone.
    let s = { x: 600, y: 300 };
    const startY = 300 + halfH - Math.floor(dz.h / 2);
    s = followCamera(s, { x: 600 + halfW, y: startY - 30 }, WORLD, false, dz);
    expect(s.y).toBe(300);
    // Saat menapak lagi di ketinggian baru, kamera baru menyesuaikan.
    const landed = followCamera(s, { x: 600 + halfW, y: startY - 30 }, WORLD, true, dz);
    expect(landed.y).toBe(startY - 30 - (halfH - Math.floor(dz.h / 2)));
  });

  it('kamera ikut turun saat pemain jatuh melewati tepi bawah', () => {
    const s = followCamera({ x: 600, y: 300 }, { x: 600 + halfW, y: 300 + halfH + 120 }, WORLD, false, dz);
    expect(Math.floor(300 + halfH + 120) - s.y).toBe(halfH + Math.floor(dz.h / 2));
  });

  it('scroll selalu integer dan dijepit di batas dunia', () => {
    const kiriAtas = followCamera({ x: 0, y: 0 }, { x: 5.7, y: 3.2 }, WORLD, true, dz);
    expect(kiriAtas).toEqual({ x: 0, y: 0 });
    const kananBawah = followCamera({ x: 1500, y: 500 }, { x: 1999.3, y: 799.8 }, WORLD, true, dz);
    expect(kananBawah).toEqual({ x: WORLD.w - VIEW.w, y: WORLD.h - VIEW.h });
    expect(Number.isInteger(kananBawah.x)).toBe(true);
    expect(Number.isInteger(kananBawah.y)).toBe(true);
  });

  it('dunia lebih kecil dari layar → scroll 0', () => {
    expect(followCamera({ x: 10, y: 10 }, { x: 300, y: 300 }, { w: 200, h: 200 }, true, dz)).toEqual({ x: 0, y: 0 });
  });

  it('centerCamera menengahkan target lalu menjepit di tepi', () => {
    expect(centerCamera({ x: 1000, y: 500 }, WORLD)).toEqual({
      x: 1000 - halfW,
      y: 500 - halfH,
    });
    expect(centerCamera({ x: 40, y: 40 }, WORLD)).toEqual({ x: 0, y: 0 });
    expect(centerCamera({ x: 1990, y: 790 }, WORLD)).toEqual({
      x: WORLD.w - VIEW.w,
      y: WORLD.h - VIEW.h,
    });
  });
});
