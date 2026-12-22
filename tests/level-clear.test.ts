import { describe, it, expect } from 'vitest';
import { getUnlocked, PROGRESS_KEY, unlockNext, MAX_LEVELS } from '../src/systems/progress';

function memStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear: () => map.clear(),
    getItem: (k: string) => (map.has(k) ? (map.get(k) as string) : null),
    key: (i: number) => [...map.keys()][i] ?? null,
    removeItem: (k: string) => void map.delete(k),
    setItem: (k: string, v: string) => void map.set(k, String(v)),
  } as Storage;
}

describe('progress', () => {
  it('default level 1', () => {
    expect(getUnlocked(memStorage())).toBe(1);
    expect(getUnlocked(null)).toBe(1);
  });

  it('unlockNext membuka level berikutnya', () => {
    const s = memStorage();
    expect(unlockNext(s, 1)).toBe(2);
    expect(getUnlocked(s)).toBe(2);
    expect(unlockNext(s, 2)).toBe(3);
  });

  it('unlockNext tidak menurunkan progres dan clamp ke maxLevel', () => {
    const s = memStorage();
    unlockNext(s, 2);
    expect(unlockNext(s, 1)).toBe(3);
    expect(unlockNext(s, 3)).toBe(MAX_LEVELS);
    expect(getUnlocked(s)).toBe(MAX_LEVELS);
  });

  it('menerima format angka dan objek lama', () => {
    const s = memStorage();
    s.setItem(PROGRESS_KEY, '2');
    expect(getUnlocked(s)).toBe(2);
    s.setItem(PROGRESS_KEY, JSON.stringify({ unlockedLevel: 3 }));
    expect(getUnlocked(s)).toBe(3);
    s.setItem(PROGRESS_KEY, JSON.stringify({ unlocked: 99 }));
    expect(getUnlocked(s)).toBe(MAX_LEVELS);
  });

  it('data rusak jatuh ke 1', () => {
    const s = memStorage();
    s.setItem(PROGRESS_KEY, '{bukan json');
    expect(getUnlocked(s)).toBe(1);
  });
});
