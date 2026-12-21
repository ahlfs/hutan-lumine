export interface HutanDebugState {
  sceneKey: string;
  [key: string]: unknown;
}

export interface HutanDebug {
  getState: () => object;
  [key: string]: unknown;
}

declare global {
  interface Window {
    __hutan?: HutanDebug;
  }
}

/** Debug aktif di dev server atau bila URL memuat `?debug=1` / `?debug`. */
export function isDebugMode(): boolean {
  if (import.meta.env?.DEV) return true;
  if (typeof window === 'undefined') return false;
  try {
    return new URLSearchParams(window.location.search).has('debug');
  } catch {
    return false;
  }
}

/**
 * Pasang hook verifikasi `window.__hutan = { getState, ...extra }`.
 * `extra` (mis. `scene`, `player`) digabung dengan isi sebelumnya supaya scene
 * berikutnya tidak menghapus referensi yang sudah diekspos scene lain.
 */
export function exposeDebug(getState: () => object, extra: Record<string, unknown> = {}): void {
  if (typeof window === 'undefined') return;
  if (!isDebugMode()) return;
  window.__hutan = { ...(window.__hutan ?? {}), ...extra, getState };
}
