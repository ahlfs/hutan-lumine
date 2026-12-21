export const PALETTE = [
  '#0b0a14', '#161029', '#241a3d', '#3a2a5c',
  '#0d2b22', '#17553d', '#2f8a54', '#7fd66b',
  '#35c7c0', '#8ff5e0', '#d6fbf2', '#5c1f4f',
  '#b83a8f', '#ff7ad9', '#f2c14e', '#fff3c4',
] as const;

/** Konversi hex palet (#rrggbb) ke angka 0xrrggbb untuk API Phaser (tint, fill). */
export function colorOf(hex: string): number {
  return parseInt(hex.replace('#', ''), 16);
}
