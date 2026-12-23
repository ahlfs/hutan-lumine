export const VOLUME_KEY = 'hutan-lumina.volume.v1';
export const VOLUME_STEPS = 10;
export const DEFAULT_VOLUME = 10;

/** Preferensi volume suara dalam langkah 0..VOLUME_STEPS (0 = bisu). */
export interface VolumePrefs {
  music: number;
  sfx: number;
}

/** Bulatkan dan jepit nilai ke rentang 0..VOLUME_STEPS; nilai rusak → fallback. */
export function clampStep(value: unknown, fallback: number = DEFAULT_VOLUME): number {
  const n = typeof value === 'number' && Number.isFinite(value) ? Math.round(value) : NaN;
  if (Number.isNaN(n)) return Math.min(VOLUME_STEPS, Math.max(0, Math.round(fallback)));
  return Math.min(VOLUME_STEPS, Math.max(0, n));
}

/** Langkah 0..10 → pengali volume 0..1. */
export function volumeScale(step: number): number {
  return clampStep(step) / VOLUME_STEPS;
}

/** Naik/turun satu langkah tanpa keluar rentang. */
export function stepVolume(current: number, delta: number): number {
  const d = typeof delta === 'number' && Number.isFinite(delta) ? Math.round(delta) : 0;
  return clampStep(clampStep(current) + d);
}

/** Muat preferensi volume dari localStorage; data hilang/rusak → default. */
export function loadVolume(storage: Storage | null): VolumePrefs {
  const fallback: VolumePrefs = { music: DEFAULT_VOLUME, sfx: DEFAULT_VOLUME };
  if (!storage) return fallback;
  try {
    const raw = storage.getItem(VOLUME_KEY);
    if (!raw) return fallback;
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return fallback;
    const obj = parsed as Record<string, unknown>;
    return {
      music: clampStep(obj.music, DEFAULT_VOLUME),
      sfx: clampStep(obj.sfx, DEFAULT_VOLUME),
    };
  } catch {
    return fallback;
  }
}

/** Simpan preferensi volume; storage penuh/diblokir bukan crash. */
export function saveVolume(storage: Storage | null, prefs: VolumePrefs): void {
  if (!storage) return;
  try {
    storage.setItem(
      VOLUME_KEY,
      JSON.stringify({ music: clampStep(prefs.music), sfx: clampStep(prefs.sfx) }),
    );
  } catch {
    // abaikan: preferensi tidak tersimpan, permainan tetap jalan
  }
}

/** localStorage browser bila tersedia (null di lingkungan tanpa window). */
export function browserStorage(): Storage | null {
  try {
    return typeof window !== 'undefined' ? (window.localStorage ?? null) : null;
  } catch {
    return null;
  }
}
