import Phaser from 'phaser';
import { PALETTE } from '../palette';
import { addShadowText } from './bitmapText';

export interface StatRowOpts {
  /** Titik tengah layar horizontal (biasanya VIEW.w / 2). */
  centerX: number;
  /** Setengah lebar area teks: label rata kiri di -half, nilai rata kanan di +half. */
  halfWidth: number;
  y: number;
  label: string;
  value: string;
  valueColor?: string;
  labelColor?: string;
  depth?: number;
}

export interface StatRow {
  label: Phaser.GameObjects.Container;
  value: Phaser.GameObjects.Container;
  valueText: Phaser.GameObjects.BitmapText;
}

/**
 * Satu baris rincian di dalam panel: label di tepi kiri dan nilai di tepi kanan
 * pada sumbu y yang sama, supaya kolom angka rapi tanpa spasi manual.
 */
export function addStatRow(scene: Phaser.Scene, opts: StatRowOpts): StatRow {
  const depth = opts.depth ?? 12;
  const l = addShadowText(scene, opts.centerX - opts.halfWidth, opts.y, opts.label, 8, {
    origin: [0, 0],
    dx: 1,
    dy: 1,
    color: opts.labelColor ?? PALETTE[9],
    shadow: PALETTE[0],
    depth,
  });
  const v = addShadowText(scene, opts.centerX + opts.halfWidth, opts.y, opts.value, 8, {
    origin: [1, 0],
    dx: 1,
    dy: 1,
    color: opts.valueColor ?? PALETTE[10],
    shadow: PALETTE[0],
    depth,
  });
  return { label: l.root, value: v.root, valueText: v.text };
}
