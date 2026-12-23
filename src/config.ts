export const VIEW = { w: 480, h: 270 } as const;
export const TILE = 16;
export const HERO = 32;
/**
 * Offset pusat lentera dari pusat sprite hero (frame 32x32, menghadap kanan).
 * Harus cocok dengan LANTERN_FRAME_CENTRE di tools/asset_pipeline/gen_programmatic.py:
 * pusat lentera di frame (22.5, 6.0), pusat sprite di (16, 16).
 */
export const LANTERN = { x: 6.5, y: -10 } as const;
export const TUNING = {
  runAccel: 900, runMax: 110, drag: 1200, gravity: 620, jump: 235, jumpCut: 0.45,
  coyoteMs: 100, jumpBufferMs: 120,
  stompBounce: 160, hitbox: { w: 14, h: 26 },
  glowDrain: 25, glowRegen: 10, glowRadius: 96, glowOnMs: 200, glowOffMs: 150, glowRestartAt: 10, maxEnergy: 100,
  bossHits: 3, bossStompInvulnMs: 340, bossShotSpeed: 60, bossShotCooldownMs: 2500,
  maxLives: 3, invulnMs: 1500, respawnDelayMs: 600, gameOverDelayMs: 900, levelClearDelayMs: 800,
} as const;
export const SCORE = { spore: 100, stomp: 100, boss: 1000, lifeBonus: 500, heartFull: 300 } as const;
