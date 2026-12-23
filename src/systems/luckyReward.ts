import { SCORE, TUNING } from '../config';
import { addScore, type RunState } from './run';

export type LuckyReward = 'spore' | 'energy' | 'heart';

/**
 * Bobot hadiah lucky box saat disundul: spora paling sering, energi +30 sedang,
 * hati paling langka. Total 100 supaya bobotnya langsung terbaca sebagai persen.
 */
export const LUCKY_WEIGHTS: readonly { reward: LuckyReward; weight: number }[] = [
  { reward: 'spore', weight: 55 },
  { reward: 'energy', weight: 30 },
  { reward: 'heart', weight: 15 },
];

/** Energi yang diberikan hadiah 'energy'. */
export const LUCKY_ENERGY = 30;

/**
 * Pilih hadiah berbasis bobot. `rand` menghasilkan [0, 1) — dibatasi ke [0, 0.999999]
 * supaya nilai 1 yang aneh tetap jatuh ke hadiah terakhir, bukan undefined.
 */
export function pickLuckyReward(rand: () => number): LuckyReward {
  const total = LUCKY_WEIGHTS.reduce((sum, entry) => sum + entry.weight, 0);
  let roll = Math.min(Math.max(rand(), 0), 0.999999) * total;
  for (const entry of LUCKY_WEIGHTS) {
    roll -= entry.weight;
    if (roll < 0) return entry.reward;
  }
  return LUCKY_WEIGHTS[LUCKY_WEIGHTS.length - 1].reward;
}

export interface LuckyResult {
  run: RunState;
  energy: number;
  reward: LuckyReward;
  /** Teks melayang di atas kotak. */
  label: string;
}

/**
 * Terapkan hadiah ke state run/energi.
 * Nyawa sudah penuh → hati tidak terbuang, diganti skor `SCORE.heartFull`.
 */
export function applyLuckyReward(reward: LuckyReward, run: RunState, energy: number): LuckyResult {
  switch (reward) {
    case 'spore':
      return { run: addScore(run, SCORE.spore), energy, reward, label: `+${SCORE.spore}` };
    case 'energy': {
      // Energi sudah penuh → tidak ada yang bisa ditambah, jadi diganti skor (tidak terbuang).
      if (energy >= TUNING.maxEnergy) {
        return { run: addScore(run, SCORE.spore), energy, reward, label: `+${SCORE.spore}` };
      }
      const next = Math.min(TUNING.maxEnergy, Math.max(0, energy) + LUCKY_ENERGY);
      const gained = Math.round(next - energy);
      return { run, energy: next, reward, label: `+${gained} CAHAYA` };
    }
    case 'heart':
      if (run.lives < TUNING.maxLives) {
        return { run: { ...run, lives: run.lives + 1 }, energy, reward, label: '+1 NYAWA' };
      }
      return { run: addScore(run, SCORE.heartFull), energy, reward, label: `+${SCORE.heartFull}` };
  }
}
