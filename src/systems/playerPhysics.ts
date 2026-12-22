import { TUNING } from '../config';

export interface MotionInput {
  left: boolean;
  right: boolean;
  jumpPressed: boolean;
  jumpHeld: boolean;
}

/** Tembok di kiri/kanan badan (hasil probe tile); gerak ke arah itu ditahan. */
export interface MotionWalls {
  left: boolean;
  right: boolean;
}

export interface MotionState {
  vx: number;
  vy: number;
  onGround: boolean;
  coyoteMs: number;
  bufferMs: number;
  /** true selama lonjakan masih naik (agar jump cut hanya berlaku pada lompatan). */
  jumping: boolean;
}

export type MotionTuning = Pick<
  typeof TUNING,
  'runAccel' | 'runMax' | 'drag' | 'gravity' | 'jump' | 'jumpCut' | 'coyoteMs' | 'jumpBufferMs'
>;

export function createMotion(): MotionState {
  return { vx: 0, vy: 0, onGround: false, coyoteMs: 0, bufferMs: 0, jumping: false };
}

function moveToward(current: number, target: number, maxDelta: number): number {
  if (current < target) return Math.min(target, current + maxDelta);
  if (current > target) return Math.max(target, current - maxDelta);
  return current;
}

/**
 * Langkah gerak pemain yang murni (tanpa Phaser).
 * `onGround` adalah hasil kontak fisika frame ini; fungsi ini mengembalikan
 * state baru berisi vx/vy yang siap dipakai `body.setVelocity`.
 */
export function stepMotion(
  state: MotionState,
  input: MotionInput,
  dtMs: number,
  tuning: MotionTuning = TUNING,
  onGround = false,
  walls: MotionWalls = { left: false, right: false },
): MotionState {
  const dt = Math.min(Math.max(Number.isFinite(dtMs) ? dtMs : 0, 0), 100);
  const grounded = onGround;

  let coyote = grounded ? tuning.coyoteMs : Math.max(0, state.coyoteMs - dt);
  let buffer = input.jumpPressed ? tuning.jumpBufferMs : Math.max(0, state.bufferMs - dt);

  const dir = (input.right ? 1 : 0) - (input.left ? 1 : 0);
  let vx = state.vx;
  if (dir > 0 && walls.right) {
    vx = 0;
  } else if (dir < 0 && walls.left) {
    vx = 0;
  } else if (dir !== 0) {
    vx = moveToward(vx, dir * tuning.runMax, tuning.runAccel * (dt / 1000));
  } else {
    vx = moveToward(vx, 0, tuning.drag * (dt / 1000));
  }
  vx = Math.max(-tuning.runMax, Math.min(tuning.runMax, vx));

  let vy = state.vy;
  let jumping = state.jumping;
  let jumped = false;

  if (buffer > 0 && (grounded || coyote > 0)) {
    vy = -tuning.jump;
    buffer = 0;
    coyote = 0;
    jumping = true;
    jumped = true;
  } else {
    // Saat menapak, nolkan kecepatan jatuh lalu dorong sedikit ke bawah agar
    // badan tetap bersentuhan dengan lantai (blocked.down stabil tiap frame).
    if (grounded) {
      vy = 0;
      jumping = false;
    }
    vy += tuning.gravity * (dt / 1000);
    if (jumping) {
      if (vy >= 0) {
        jumping = false;
      } else if (!input.jumpHeld) {
        vy = Math.max(vy, -tuning.jump * tuning.jumpCut);
        jumping = false;
      }
    }
  }

  return {
    vx,
    vy,
    onGround: jumped ? false : grounded,
    coyoteMs: coyote,
    bufferMs: buffer,
    jumping,
  };
}
