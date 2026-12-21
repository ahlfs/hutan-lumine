import { describe, it, expect } from 'vitest';
import { parseLevel, type LevelData } from '../src/levels/schema';

const base: LevelData = {
  name: 't', width: 5, height: 3, tile: 16, music: 'bgm_forest',
  rows: ['.....', '..R..', '##^#='],
  entities: [{ type: 'player_start', x: 1, y: 1 }, { type: 'spore', x: 3, y: 1 }],
  darkZones: [],
};

describe('parseLevel', () => {
  it('memetakan karakter ke TileKind dan menemukan spawn', () => {
    const p = parseLevel(base);
    expect(p.tiles[1][2]).toBe('reveal');
    expect(p.tiles[2][0]).toBe('solid');
    expect(p.tiles[2][2]).toBe('thorn');
    expect(p.tiles[2][4]).toBe('oneway');
    expect(p.spawn).toEqual({ x: 1, y: 1 });
  });
  it('menolak lebar baris salah', () => {
    expect(() => parseLevel({ ...base, rows: ['....', '.....', '#####'] })).toThrow(/width/);
  });
  it('menolak entity di luar batas', () => {
    expect(() => parseLevel({ ...base, entities: [{ type: 'spore', x: 9, y: 1 }] })).toThrow(/entity/);
  });
  it('menolak tanpa player_start', () => {
    expect(() => parseLevel({ ...base, entities: [{ type: 'spore', x: 1, y: 1 }] })).toThrow(/player_start/);
  });
});
