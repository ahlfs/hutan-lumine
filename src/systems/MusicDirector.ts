import type Phaser from 'phaser';
import type { BgmName, SoundLike, SoundManagerLike } from './AudioBus';

export const MUSIC_VOLUME = 0.6;
export const MUSIC_FADE_IN_MS = 450;
export const MUSIC_FADE_OUT_MS = 700;

/** Event Phaser Game yang dipakai sebagai detak fade; string agar modul tetap bebas runtime Phaser. */
const PRE_STEP = 'prestep';

interface Channel {
  key: BgmName;
  snd: SoundLike;
  vol: number;
  /** Pengali volume yang diminta pemanggil (0..1). */
  peak: number;
}

function approach(current: number, target: number, maxDelta: number): number {
  if (current < target) return Math.min(target, current + maxDelta);
  if (current > target) return Math.max(target, current - maxDelta);
  return current;
}

function release(snd: SoundLike): void {
  snd.stop();
  const maybe = snd as unknown as { destroy?: () => void };
  if (typeof maybe.destroy === 'function') maybe.destroy();
}

/**
 * Pemutar BGM milik game (bukan milik scene), jadi musik terus berbunyi saat
 * scene berganti: mati → GameOver, level selesai → LevelClear, kembali ke Title.
 * Pergantian lagu memakai crossfade (yang lama memudar sambil yang baru masuk),
 * dan fade dimajukan oleh loop game lewat `update(dt)` sehingga tidak ikut
 * terhenti ketika scene dimatikan.
 */
export class MusicDirector {
  private current: Channel | null = null;
  private retiring: Channel[] = [];
  private key: BgmName | null = null;
  private muted = false;
  private duckScale = 1;
  private gainScale = 1;

  constructor(private readonly sound: SoundManagerLike) {}

  /** Lagu yang sedang diminta (null = sunyi). */
  get playing(): BgmName | null {
    return this.key;
  }

  /** Pengali volume sementara, mis. 0.4 saat jeda. */
  get duck(): number {
    return this.duckScale;
  }

  get isMuted(): boolean {
    return this.muted;
  }

  /** Pengali volume dari pengaturan pemain (1 = normal, 0.8 = 80%, 0 = bisu). */
  get gain(): number {
    return this.gainScale;
  }

  get activeVolume(): number {
    return this.current ? this.current.vol : 0;
  }

  /**
   * Ganti lagu (loop). Key sama → tidak membuat suara baru, hanya mengubah target
   * volume. `null` → lagu sekarang memudar lalu berhenti.
   */
  music(key: BgmName | null, peak = 1): void {
    const safePeak = Number.isFinite(peak) ? Math.min(1, Math.max(0, peak)) : 1;
    if (key === this.key) {
      if (this.current) this.current.peak = safePeak;
      return;
    }
    if (this.current) {
      this.retiring.push(this.current);
      this.current = null;
    }
    this.key = key;
    if (!key) return;

    const snd = this.sound.add(key, { loop: true, volume: 0 });
    if (!snd) {
      this.key = null;
      return;
    }
    snd.setVolume(0);
    snd.play();
    this.current = { key, snd, vol: 0, peak: safePeak };
  }

  /** Redam lagu tanpa menghentikannya (1 = normal, 0.4 = saat jeda). */
  setDuck(scale: number): void {
    const value = Number.isFinite(scale) ? Math.min(1, Math.max(0, scale)) : 1;
    this.duckScale = value;
  }

  setMuted(muted: boolean): void {
    this.muted = !!muted;
  }

  /** Gain dari pengaturan volume pemain (0..1); lagu aktif menyusul lewat fade. */
  setGain(scale: number): void {
    this.gainScale = Number.isFinite(scale) ? Math.min(1, Math.max(0, scale)) : 1;
  }

  /** Majukan fade berdasarkan delta waktu game (ms). */
  update(dtMs: number): void {
    const dt = Number.isFinite(dtMs) && dtMs > 0 ? dtMs : 0;
    const inStep = (dt / MUSIC_FADE_IN_MS) * MUSIC_VOLUME;
    const outStep = (dt / MUSIC_FADE_OUT_MS) * MUSIC_VOLUME;

    if (this.current) {
      const target = this.muted ? 0 : MUSIC_VOLUME * this.current.peak * this.duckScale * this.gainScale;
      this.current.vol = approach(this.current.vol, target, inStep);
      this.current.snd.setVolume(this.current.vol);
    }

    if (this.retiring.length > 0) {
      const still: Channel[] = [];
      for (const item of this.retiring) {
        item.vol = approach(item.vol, 0, outStep);
        item.snd.setVolume(item.vol);
        if (item.vol <= 0.0001) release(item.snd);
        else still.push(item);
      }
      this.retiring = still;
    }
  }

  /** Hentikan semuanya seketika (dipakai test; gameplay memakai `music(null)`). */
  stopAll(): void {
    if (this.current) {
      release(this.current.snd);
      this.current = null;
    }
    for (const item of this.retiring) release(item.snd);
    this.retiring = [];
    this.key = null;
  }
}

const directors = new WeakMap<object, MusicDirector>();
const ticking = new WeakSet<MusicDirector>();

/**
 * Satu MusicDirector per SoundManager (yaitu per game). Scene hanya meminjam
 * instance yang sama, jadi status lagu bertahan melintasi pergantian scene.
 * Fade didorong event `prestep` milik game agar tetap jalan meski scene pause.
 */
export function musicDirectorFor(scene: Phaser.Scene): MusicDirector {
  const sound = scene.sound as unknown as SoundManagerLike;
  let director = directors.get(sound as unknown as object);
  if (!director) {
    director = new MusicDirector(sound);
    directors.set(sound as unknown as object, director);
  }
  if (!ticking.has(director)) {
    ticking.add(director);
    const target = director;
    scene.game.events.on(PRE_STEP, (_time: number, delta: number) => target.update(delta));
  }
  return director;
}
