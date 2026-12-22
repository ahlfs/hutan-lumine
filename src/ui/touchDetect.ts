export interface TouchEnv {
  matchMedia?: (query: string) => { matches: boolean };
  navigator?: { maxTouchPoints?: number };
}

/**
 * Deteksi perangkat sentuh: pointer kasar (HP/tablet) atau ada titik sentuh.
 * Menerima env kustom agar bisa diuji di vitest tanpa DOM nyata.
 */
export function isTouchDevice(env?: TouchEnv): boolean {
  const src: TouchEnv =
    env ?? (typeof window !== 'undefined' ? (window as unknown as TouchEnv) : {});
  try {
    const coarse = typeof src.matchMedia === 'function' && src.matchMedia('(pointer: coarse)').matches === true;
    const points = (src.navigator?.maxTouchPoints ?? 0) > 0;
    return coarse || points;
  } catch {
    return false;
  }
}
