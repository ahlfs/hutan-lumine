import { describe, it, expect, beforeEach } from 'vitest';
import { loadRecords, saveScore, bestScore, RECORDS_KEY } from '../src/systems/records';

// Node 26 memasang global localStorage eksperimental yang menimpa localStorage
// jsdom (undefined tanpa flag --localstorage-file), jadi test memakai Storage
// in-memory yang memenuhi kontrak Web Storage.
class MemoryStorage implements Storage {
  private map = new Map<string, string>();
  get length(): number {
    return this.map.size;
  }
  clear(): void {
    this.map.clear();
  }
  getItem(key: string): string | null {
    return this.map.has(key) ? this.map.get(key)! : null;
  }
  key(index: number): string | null {
    return [...this.map.keys()][index] ?? null;
  }
  removeItem(key: string): void {
    this.map.delete(key);
  }
  setItem(key: string, value: string): void {
    this.map.set(key, String(value));
  }
}

let storage: Storage;

describe('records', () => {
  beforeEach(() => {
    storage = new MemoryStorage();
  });

  it('loadRecords kosong mengembalikan objek kosong', () => {
    expect(loadRecords(storage)).toEqual({});
  });

  it('menyimpan 12 skor → urut desc, maks 10, skor terendah terbuang', () => {
    for (let i = 1; i <= 12; i++) saveScore(storage, '1-1', `P${i}`, i * 100);
    const list = loadRecords(storage)['1-1'];
    expect(list).toHaveLength(10);
    expect(list.map((e) => e.score)).toEqual([1200, 1100, 1000, 900, 800, 700, 600, 500, 400, 300]);
    expect(list.some((e) => e.score === 100 || e.score === 200)).toBe(false);
    expect(list[0].name).toBe('P12');
  });

  it('saveScore mengembalikan daftar level yang sudah diurutkan dan dipotong', () => {
    const returned = saveScore(storage, '1-1', 'A', 50);
    expect(returned).toHaveLength(1);
    expect(returned[0]).toMatchObject({ name: 'A', score: 50, level: '1-1' });
    expect(typeof returned[0].at).toBe('number');
  });

  it('JSON rusak → {} tanpa throw', () => {
    storage.setItem(RECORDS_KEY, '{this is not json');
    expect(() => loadRecords(storage)).not.toThrow();
    expect(loadRecords(storage)).toEqual({});
  });

  it('JSON bukan objek (array/null) → {} tanpa throw', () => {
    storage.setItem(RECORDS_KEY, 'null');
    expect(loadRecords(storage)).toEqual({});
    storage.setItem(RECORDS_KEY, '[1,2,3]');
    expect(loadRecords(storage)).toEqual({});
  });

  it('nama di-trim, dipotong 12 char, kosong → ANON', () => {
    const trimmed = saveScore(storage, '1-1', '  Budi  ', 10);
    expect(trimmed[0].name).toBe('Budi');

    const long = saveScore(storage, '1-2', 'abcdefghijklmnop', 10);
    expect(long[0].name).toBe('abcdefghijkl');
    expect(long[0].name).toHaveLength(12);

    const empty = saveScore(storage, '1-3', '   ', 10);
    expect(empty[0].name).toBe('ANON');

    const blank = saveScore(storage, '1-4', '', 10);
    expect(blank[0].name).toBe('ANON');
  });

  it('level terpisah dan bestScore mengembalikan skor tertinggi', () => {
    saveScore(storage, '1-1', 'A', 300);
    saveScore(storage, '1-1', 'B', 500);
    saveScore(storage, '1-2', 'C', 900);
    expect(bestScore(storage, '1-1')).toBe(500);
    expect(bestScore(storage, '1-2')).toBe(900);
    expect(bestScore(storage, '9-9')).toBe(0);
  });

  it('bestScore pada storage kosong / rusak → 0', () => {
    expect(bestScore(storage, '1-1')).toBe(0);
    storage.setItem(RECORDS_KEY, '{{{');
    expect(bestScore(storage, '1-1')).toBe(0);
  });

  it('skor sama tetap tersimpan dan urutan stabil', () => {
    saveScore(storage, '2-1', 'A', 100);
    saveScore(storage, '2-1', 'B', 100);
    saveScore(storage, '2-1', 'C', 100);
    const list = loadRecords(storage)['2-1'];
    expect(list).toHaveLength(3);
    expect(list.map((e) => e.score)).toEqual([100, 100, 100]);
  });
});
