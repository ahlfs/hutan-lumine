export const PROGRESS_KEY = 'hutan-lumina.progress.v1';
export const MAX_LEVELS = 3;

/**
 * Jumlah level terbuka (1..maxLevel) dari localStorage.
 * Menerima `{ unlocked }`, `{ unlockedLevel }`, `{ level }`, atau angka langsung.
 */
export function getUnlocked(storage: Storage | null, maxLevel: number = MAX_LEVELS): number {
  if (!storage) return 1;
  let raw: string | null = null;
  try {
    raw = storage.getItem(PROGRESS_KEY);
  } catch {
    return 1;
  }
  if (!raw) return 1;
  try {
    const parsed: unknown = JSON.parse(raw);
    let value: unknown = parsed;
    if (parsed && typeof parsed === 'object') {
      const obj = parsed as Record<string, unknown>;
      value = obj.unlocked ?? obj.unlockedLevel ?? obj.level;
    }
    const n = typeof value === 'number' && Number.isFinite(value) ? Math.round(value) : 1;
    return Math.min(maxLevel, Math.max(1, n));
  } catch {
    return 1;
  }
}

/** Tandai level berikutnya terbuka setelah `clearedLevel` selesai. Mengembalikan nilai unlocked baru. */
export function unlockNext(storage: Storage | null, clearedLevel: number, maxLevel: number = MAX_LEVELS): number {
  const current = getUnlocked(storage, maxLevel);
  const target = Math.min(maxLevel, Math.max(current, Math.min(maxLevel, clearedLevel + 1)));
  if (storage) {
    try {
      storage.setItem(PROGRESS_KEY, JSON.stringify({ unlocked: target }));
    } catch {
      // storage penuh / diblokir: progres tidak tersimpan, bukan crash
    }
  }
  return target;
}
