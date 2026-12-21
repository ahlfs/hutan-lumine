export const VIEW = { w: 480, h: 270 } as const;
export const TILE = 16;
export const HERO = 32;
export const TUNING = {
  runAccel: 900, runMax: 110, drag: 1200, gravity: 620, jump: 235, jumpCut: 0.45,
  coyoteMs: 100, jumpBufferMs: 120,
  stompBounce: 160, hitbox: { w: 14, h: 26 },
  glowDrain: 25, glowRegen: 10, glowRadius: 96, glowOnMs: 200, glowOffMs: 150, glowRestartAt: 10, maxEnergy: 100,
  shadeKillMs: 350, bossHitMs: 800, bossHits: 3, bossShotSpeed: 60, bossShotCooldownMs: 2500,
  maxLives: 3, invulnMs: 1500, respawnDelayMs: 600, levelClearDelayMs: 800,
} as const;
export const SCORE = { spore: 100, stomp: 100, shade: 150, boss: 1000, lifeBonus: 500 } as const;
