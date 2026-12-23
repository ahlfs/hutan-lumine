/**
 * Teks cerita Hutan Lumina (keputusan 21–22 di decisions.md).
 *
 * Varian "Jantung yang sakit": Jantung Hutan memanggil anak desa dengan cahaya
 * lalu menyimpannya di dalam akar; penjaga bertanduk hanyalah bonekanya, jadi
 * lentera tidak melukainya. Semua teks huruf besar agar cocok dengan bitmap font
 * 5x7 (advance 6 px per huruf pada ukuran 8).
 */
export const STORY = {
  synopsis: 'JANTUNG HUTAN MEMANGGIL DENGAN CAHAYA.',
  introTitle: 'HUTAN LUMINA',
  intro: [
    'SEORANG ANAK DESA TAK PULANG DARI HUTAN LUMINA.',
    'JANTUNG HUTAN MEMANGGILNYA DENGAN CAHAYA, LALU MENYIMPANNYA DI AKAR.',
    'SEORANG PENJELAJAH TURUN MEMBAWA LENTERA WARISAN.',
  ],
  endingTitle: 'ANAK ITU PULANG',
  ending: [
    'PENJAGANYA TUMBANG. AKAR ITU TERBUKA - SEORANG ANAK DI DALAMNYA.',
    'LENTERANYA TIDAK MEMBAKAR - HANYA MENYINARI, DAN AKAR ITU MELEPAS.',
    'CAHAYA YANG MEMIKAT BELUM TENTU PERTOLONGAN.',
  ],
  introHint: 'ENTER: LANJUT   -   ESC: LEWATI',
} as const;

/** Lebar maksimum satu baris teks pada ukuran 8 (advance 6 px per huruf). */
export const STORY_MAX_LINE_CHARS = 68;

let introSeen = false;

/**
 * Kartu pembuka hanya muncul untuk level 1 dan hanya sekali per sesi browser;
 * memuat ulang halaman mengosongkannya lagi (modul dievaluasi ulang).
 */
export function shouldShowIntro(level: number, seen: boolean = introSeen): boolean {
  return level === 1 && !seen;
}

/** Tandai kartu pembuka sudah ditampilkan pada sesi ini. */
export function markIntroSeen(): void {
  introSeen = true;
}

/** Hanya untuk pengujian. */
export function resetIntroSeen(): void {
  introSeen = false;
}

/** Berapa banyak baris cerita yang sudah tampil penuh saat `elapsedMs` lewat. */
export function revealCount(elapsedMs: number, totalChars: number, charsPerSecond = 34): number {
  if (totalChars <= 0) return 0;
  const shown = Math.floor((Math.max(0, elapsedMs) * charsPerSecond) / 1000);
  return Math.min(totalChars, Math.max(0, shown));
}
