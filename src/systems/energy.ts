import { TUNING } from '../config';

export interface EnergyState {
  energy: number;
  on: boolean;
  locked: boolean;
}

const MAX_ENERGY = 100;

export function createEnergy(): EnergyState {
  return { energy: MAX_ENERGY, on: false, locked: false };
}

/**
 * Pure glow-energy step. `on` (glow emitted) is only possible when the glow
 * is wanted, not locked out by hysteresis, and there is energy left.
 * While locked, recharge tops out at the restart threshold and releases the lock.
 */
export function stepEnergy(s: EnergyState, dtMs: number, wantGlow: boolean): EnergyState {
  const dt = Math.max(0, dtMs) / 1000;
  let energy = s.energy;
  let locked = s.locked;

  if (locked && energy >= TUNING.glowRestartAt) locked = false;

  const active = wantGlow && !locked && energy > 0;

  if (active) {
    energy = Math.max(0, energy - TUNING.glowDrain * dt);
    if (energy <= 0) {
      energy = 0;
      locked = true;
    }
  } else {
    energy += TUNING.glowRegen * dt;
    if (locked) {
      if (energy >= TUNING.glowRestartAt) {
        energy = TUNING.glowRestartAt;
        locked = false;
      }
    } else if (energy > MAX_ENERGY) {
      energy = MAX_ENERGY;
    }
  }

  const on = active && !locked && energy > 0;
  return { energy, on, locked };
}
