import Phaser from 'phaser';

export const FONT_KEY = 'lumina_font';
export const FONT_JSON_KEY = 'lumina_font_json';
export const FONT_DEFAULT_SIZE = 8;

export interface LuminaFontMeta {
  file: string;
  cellW: number;
  cellH: number;
  glyphW: number;
  glyphH: number;
  first: number;
  last: number;
  count: number;
  cols: number;
  rows: number;
  color: string;
}

const FALLBACK_META = { cellW: 6, cellH: 8, first: 32, last: 126, cols: 16 };

/**
 * Daftarkan bitmap font dari PNG `lumina_font` + JSON metanya.
 * Sel glyph berukuran cellW x cellH (glyph 5x7 + 1px jarak); RetroFont memakai
 * seluruh sel sebagai glyph sehingga advance 6 px konsisten.
 */
export function registerBitmapFont(scene: Phaser.Scene, meta: LuminaFontMeta): void {
  if (scene.cache.bitmapFont.exists(FONT_KEY)) return;
  let chars = '';
  for (let code = meta.first; code <= meta.last; code++) chars += String.fromCharCode(code);
  const data = Phaser.GameObjects.RetroFont.Parse(scene, {
    image: FONT_KEY,
    width: meta.cellW,
    height: meta.cellH,
    chars,
    charsPerRow: meta.cols,
    'spacing.x': 0,
    'spacing.y': 0,
    'offset.x': 0,
    'offset.y': 0,
    lineSpacing: 0,
  });
  scene.cache.bitmapFont.add(FONT_KEY, data);
}

/**
 * Buat BitmapText dengan font lumina_font.
 * `size` = tinggi huruf dalam piksel logis (default 8 = ukuran asli).
 * Disarankan kelipatan 8 (8, 16, 24) agar skalanya bulat dan tetap tajam.
 */
export function addBitmapText(
  scene: Phaser.Scene,
  x: number,
  y: number,
  text: string,
  size: number = FONT_DEFAULT_SIZE,
): Phaser.GameObjects.BitmapText {
  const meta = scene.cache.json.get(FONT_JSON_KEY) as Partial<LuminaFontMeta> | undefined;
  const cellW = meta?.cellW ?? FALLBACK_META.cellW;
  const cellH = meta?.cellH ?? FALLBACK_META.cellH;
  // BitmapText menskalakan glyphDengan fontSize / fontData.size, dan fontData.size = cellW.
  const fontSize = (size * cellW) / cellH;
  return scene.add.bitmapText(x, y, FONT_KEY, text, fontSize);
}
