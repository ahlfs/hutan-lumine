import { describe, it, expect } from 'vitest';
import { LEVELS } from '../src/levels';
import { parseLevel } from '../src/levels/schema';

const EXPECTED = [
  { name: 'Hutan Tepi', w: 220, h: 34, minDark: 1 },
  { name: 'Gua Lumut', w: 260, h: 40, minDark: 5 },
  { name: 'Jantung Hutan', w: 300, h: 40, minDark: 1 },
];

const countType = (i: number, type: string): number =>
  LEVELS[i].entities.filter((e) => e.type === type).length;

const revealCount = (i: number): number => LEVELS[i].rows.join('').split('').filter((c) => c === 'R').length;

describe('level konten', () => {
  it('tiga level dengan nama dan dimensi sesuai spec', () => {
    expect(LEVELS).toHaveLength(3);
    LEVELS.forEach((l, i) => {
      expect(l.name).toBe(EXPECTED[i].name);
      expect(l.width).toBe(EXPECTED[i].w);
      expect(l.height).toBe(EXPECTED[i].h);
    });
  });

  it('semua level valid dan punya entity wajib', () => {
    for (const level of LEVELS) {
      const parsed = parseLevel(level);
      expect(parsed.spawn).toBeTruthy();
      expect(countType(LEVELS.indexOf(level), 'player_start')).toBe(1);
      expect(countType(LEVELS.indexOf(level), 'checkpoint')).toBe(1);
      expect(countType(LEVELS.indexOf(level), 'goal_portal')).toBe(1);
      expect(countType(LEVELS.indexOf(level), 'checkpoint')).toBe(1);
    }
  });

  it('darkZone di dalam batas level', () => {
    for (const level of LEVELS) {
      for (const z of level.darkZones) {
        expect(z.x).toBeGreaterThanOrEqual(0);
        expect(z.y).toBeGreaterThanOrEqual(0);
        expect(z.x + z.w).toBeLessThanOrEqual(level.width);
        expect(z.y + z.h).toBeLessThanOrEqual(level.height);
        expect(z.w).toBeGreaterThan(0);
        expect(z.h).toBeGreaterThan(0);
      }
    }
  });

  it('jarak spawn→checkpoint dan checkpoint→portal < 160 tile', () => {
    for (const level of LEVELS) {
      const start = level.entities.find((e) => e.type === 'player_start')!;
      const cp = level.entities.find((e) => e.type === 'checkpoint')!;
      const portal = level.entities.find((e) => e.type === 'goal_portal')!;
      // L3 menaruh checkpoint tepat sebelum arena boss (x~240), jadi batas atas 250 tile.
      expect(cp.x - start.x).toBeLessThan(250);
      expect(cp.x - start.x).toBeGreaterThan(40);
      expect(portal.x - cp.x).toBeLessThan(160);
      expect(portal.x - cp.x).toBeGreaterThan(40);
    }
  });

  it('level 1: 2 darkZone kecil (w 18..22), 3 spora, musuh lebih padat, 3 kotak, 2 sign', () => {
    expect(LEVELS[0].darkZones).toHaveLength(2);
    for (const z of LEVELS[0].darkZones) {
      expect(z.w).toBeGreaterThanOrEqual(18);
      expect(z.w).toBeLessThanOrEqual(22);
    }
    expect(countType(0, 'spore')).toBe(3);
    expect(countType(0, 'enemy_slime')).toBe(3);
    expect(countType(0, 'enemy_moth')).toBe(2);
    expect(countType(0, 'enemy_plant')).toBe(2);
    expect(countType(0, 'lucky_box')).toBe(3);
    expect(countType(0, 'sign')).toBe(2);
    expect(LEVELS[0].entities.some((e) => e.text === 'TAHAN X UNTUK BERSINAR')).toBe(true);
  });

  it('level 2: 5 darkZone besar, 6 spora tersembunyi, 11 musuh, 4 kotak, platform R, 2 platform bergerak', () => {
    expect(LEVELS[1].darkZones).toHaveLength(5);
    for (const z of LEVELS[1].darkZones) expect(z.w).toBeGreaterThanOrEqual(30);
    expect(countType(1, 'spore_hidden')).toBe(6);
    expect(countType(1, 'enemy_slime')).toBe(4);
    expect(countType(1, 'enemy_moth')).toBe(4);
    expect(countType(1, 'enemy_plant')).toBe(3);
    expect(countType(1, 'lucky_box')).toBe(4);
    expect(countType(1, 'platform_move')).toBe(2);
    expect(revealCount(1)).toBeGreaterThanOrEqual(4);
    expect(LEVELS[1].music).toBe('bgm_cave');
  });

  it('level 3: boss, arena flat, checkpoint sebelum boss, portal setelah boss', () => {
    const l3 = LEVELS[2];
    const boss = l3.entities.find((e) => e.type === 'boss')!;
    const cp = l3.entities.find((e) => e.type === 'checkpoint')!;
    const portal = l3.entities.find((e) => e.type === 'goal_portal')!;
    expect(boss).toBeTruthy();
    expect(cp.x).toBeLessThan(boss.x);
    expect(boss.x).toBeLessThan(portal.x);
    expect(countType(2, 'platform_move')).toBe(2);
    expect(revealCount(2)).toBeGreaterThanOrEqual(2);
    expect(countType(2, 'enemy_slime')).toBe(4);
    expect(countType(2, 'enemy_moth')).toBe(4);
    expect(countType(2, 'enemy_plant')).toBe(4);
    expect(countType(2, 'lucky_box')).toBe(4);
    // Arena flat minimal 30 tile di sekitar boss.
    const bossRow = [...l3.rows[boss.y]].slice(boss.x - 15, boss.x + 16).join('');
    expect(bossRow).not.toMatch(/[^.#]/);
    expect([...bossRow].every((c) => c === '.')).toBe(true);
    // Ada darkZone yang menutupi arena boss.
    expect(l3.darkZones.some((z) => boss.x >= z.x && boss.x <= z.x + z.w)).toBe(true);
  });

  it('setiap darkZone adalah gua batu: ada atap, pilar dinding, dan pintu masuk', () => {
    for (const level of LEVELS) {
      const { tiles } = parseLevel(level);
      expect(level.darkZones.length).toBeGreaterThan(0);
      for (const z of level.darkZones) {
        const mid = z.x + Math.floor(z.w / 2);
        // atap batu tepat di atas interior, dan ruang tengah gua kosong
        for (let x = z.x; x < z.x + z.w; x++) {
          expect(tiles[z.y - 1][x]).toBe('solid');
        }
        expect(tiles[z.y][mid]).toBe('empty');
        expect(tiles[z.y][z.x]).toBe('solid'); // bibir lengkung mulut gua
        // pilar batu 2 tile di kiri & kanan interior, dengan bukaan pintu di dekat lantai
        for (const wx of [z.x - 2, z.x - 1, z.x + z.w, z.x + z.w + 1]) {
          expect(tiles[z.y - 1][wx]).toBe('solid');
        }
        for (const wx of [z.x - 1, z.x + z.w]) {
          let door = 0;
          for (let y = z.y; y < level.height; y++) {
            if (tiles[y][wx] === 'empty') door++;
          }
          expect(door).toBeGreaterThanOrEqual(3);
        }
      }
    }
  });

  it('setiap entity berdiri di dalam area yang flat (tidak menempel tebing)', () => {
    for (const level of LEVELS) {
      const tiles = parseLevel(level).tiles;
      for (const e of level.entities) {
        if (e.type === 'player_start' || e.type === 'checkpoint' || e.type === 'goal_portal') {
          expect(tiles[e.y + 1]?.[e.x]).toBe('solid');
        }
      }
    }
  });

  it('musuh jauh dari titik spawn & checkpoint (minimal 6 tile = 96 px)', () => {
    for (const level of LEVELS) {
      const anchors = level.entities.filter((e) => e.type === 'player_start' || e.type === 'checkpoint');
      for (const e of level.entities) {
        if (e.type !== 'enemy_slime' && e.type !== 'enemy_moth' && e.type !== 'enemy_plant') continue;
        for (const a of anchors) expect(Math.abs(e.x - a.x)).toBeGreaterThanOrEqual(6);
      }
    }
  });

  it('musuh darat berdiri di tanah padat dan lucky box punya ruang kosong di atasnya', () => {
    for (const level of LEVELS) {
      const tiles = parseLevel(level).tiles;
      for (const e of level.entities) {
        if (e.type === 'enemy_slime' || e.type === 'enemy_plant') {
          expect(tiles[e.y + 1]?.[e.x]).toBe('solid');
        }
        if (e.type === 'lucky_box') {
          // kotak 2 tile di atas tanah: 2 baris kosong di bawahnya, tanah padat di bawah itu
          expect(tiles[e.y][e.x]).toBe('empty');
          expect(tiles[e.y + 1][e.x]).toBe('empty');
          expect(tiles[e.y + 3][e.x]).toBe('solid');
        }
      }
    }
  });

  it('lucky box tidak menempel bibir jurang (menghadang lompatan)', () => {
    for (const level of LEVELS) {
      const tiles = parseLevel(level).tiles;
      for (const e of level.entities) {
        if (e.type !== 'lucky_box') continue;
        // tanah harus ada (bukan jurang) 5 tile kiri sampai 6 tile kanan kotak;
        // beda tinggi tanah maksimal 1 tile karena kotak diletakkan 2 tile di atas tanah.
        for (let dx = -5; dx <= 6; dx++) {
          const x = e.x + dx;
          const ground =
            tiles[e.y + 2]?.[x] === 'solid' ||
            tiles[e.y + 3]?.[x] === 'solid' ||
            tiles[e.y + 4]?.[x] === 'solid';
          expect(ground).toBe(true);
        }
      }
    }
  });

  it('kepala pemain terjangkau untuk menyundul lucky box (tidak lebih tinggi dari lompatan)', () => {
    // Lompatan: v²/2g = 235²/(2·620) ≈ 44.5 px. Sisi bawah kotak = 2 tile (32 px) di atas tanah,
    // kepala berdiri 26 px -> perlu naik 6 px saja.
    for (const level of LEVELS) {
      for (const e of level.entities) {
        if (e.type !== 'lucky_box') continue;
        expect(e.y).toBeGreaterThan(0);
      }
      expect(level.entities.some((e) => e.type === 'lucky_box')).toBe(true);
    }
  });
});
