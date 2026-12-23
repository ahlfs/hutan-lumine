/**
 * Cek tepi pijakan untuk musuh darat (murni): apakah langkah berikutnya akan
 * keluar dari tanah? Dipakai Slime supaya berbalik di bibir jurang/tebing,
 * bukan melangkah ke udara.
 */
export function ledgeAhead(
  dir: number,
  x: number,
  footY: number,
  stepPx: number,
  groundAt: (x: number, y: number) => boolean,
): boolean {
  return !groundAt(x + dir * stepPx, footY + 2);
}
