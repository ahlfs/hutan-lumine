import type Phaser from 'phaser';

/** Semua file audio yang di-preload (key === nama file tanpa ekstensi). */
export const SFX_FILES = {
  jump: 'assets/audio/jump.wav',
  land: 'assets/audio/land.wav',
  glow_on: 'assets/audio/glow_on.wav',
  glow_off: 'assets/audio/glow_off.wav',
  spore: 'assets/audio/spore.wav',
  stomp: 'assets/audio/stomp.wav',
  hurt: 'assets/audio/hurt.wav',
  death: 'assets/audio/death.wav',
  boss_hit: 'assets/audio/boss_hit.wav',
  checkpoint: 'assets/audio/checkpoint.wav',
  portal: 'assets/audio/portal.wav',
  ui_move: 'assets/audio/ui_move.wav',
  ui_confirm: 'assets/audio/ui_confirm.wav',
} as const;

export const BGM_FILES = {
  bgm_forest: 'assets/audio/bgm_forest.wav',
  bgm_cave: 'assets/audio/bgm_cave.wav',
  bgm_boss: 'assets/audio/bgm_boss.wav',
} as const;

export const AUDIO_FILES: Readonly<Record<string, string>> = { ...SFX_FILES, ...BGM_FILES };

export type SfxName = keyof typeof SFX_FILES;
export type BgmName = keyof typeof BGM_FILES;

export const MUSIC_FADE_MS = 300;
export const MUSIC_VOLUME = 0.6;
export const SFX_VOLUME = 1;

/** Bentuk minimal BaseSound Phaser; cukup untuk di-fake di unit test. */
export interface SoundLike {
  play(): unknown;
  stop(): unknown;
  setVolume(volume: number): unknown;
}

export interface SoundManagerLike {
  add(key: string, config?: { loop?: boolean; volume?: number }): SoundLike;
}

/** Adaptor scene → AudioBus (tipe saja; tidak memuat Phaser saat runtime test). */
export function createAudioBus(scene: Phaser.Scene): AudioBus {
  return new AudioBus(scene.sound as unknown as SoundManagerLike);
}

interface Playing {
  key: string;
  snd: SoundLike;
  vol: number;
}

function approach(current: number, target: number, maxDelta: number): number {
  if (current < target) return Math.min(target, current + maxDelta);
  if (current > target) return Math.max(target, current - maxDelta);
  return current;
}

/**
 * Bus SFX + BGM. Satu instance per scene; panggil `update(dtMs)` tiap frame
 * agar fade 0.3 s (fade-in BGM baru, fade-out BGM lama) berjalan.
 */
export class AudioBus {
  private muted = false;
  private musicKey: BgmName | null = null;
  private current: Playing | null = null;
  private stopping: Playing[] = [];

  constructor(private readonly sound: SoundManagerLike) {}

  get isMuted(): boolean {
    return this.muted;
  }

  play(name: SfxName): void {
    if (this.muted) return;
    const snd = this.sound.add(name);
    if (!snd) return;
    snd.setVolume(SFX_VOLUME);
    snd.play();
  }

  /** Ganti BGM (loop). Key sama → tidak melakukan apa-apa; null → fade out saja. */
  music(key: BgmName | null): void {
    if (key === this.musicKey) return;
    if (this.current) {
      this.stopping.push(this.current);
      this.current = null;
    }
    this.musicKey = key;
    if (!key) return;
    const snd = this.sound.add(key, { loop: true, volume: 0 });
    if (!snd) {
      this.musicKey = null;
      return;
    }
    snd.setVolume(0);
    snd.play();
    this.current = { key, snd, vol: 0 };
  }

  /** Hening total tanpa mematikan BGM yang sedang berjalan (volume di-ramp 0). */
  setMuted(muted: boolean): void {
    this.muted = !!muted;
  }

  /** Majukan fade berdasarkan delta waktu (ms). */
  update(dtMs: number): void {
    const dt = Number.isFinite(dtMs) && dtMs > 0 ? dtMs : 0;
    const step = (dt / MUSIC_FADE_MS) * MUSIC_VOLUME;

    if (this.current) {
      const target = this.muted ? 0 : MUSIC_VOLUME;
      this.current.vol = approach(this.current.vol, target, step);
      this.current.snd.setVolume(this.current.vol);
    }

    if (this.stopping.length > 0) {
      const still: Playing[] = [];
      for (const item of this.stopping) {
        item.vol = approach(item.vol, 0, step);
        item.snd.setVolume(item.vol);
        if (item.vol <= 0.0001) {
          item.snd.stop();
        } else {
          still.push(item);
        }
      }
      this.stopping = still;
    }
  }

  /** Hentikan semua suara yang dikelola bus ini (dipanggil saat scene shutdown). */
  stopAll(): void {
    if (this.current) {
      this.current.snd.stop();
      this.current = null;
    }
    for (const item of this.stopping) item.snd.stop();
    this.stopping = [];
    this.musicKey = null;
  }
}
