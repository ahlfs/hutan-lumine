import type Phaser from 'phaser';
import { MUSIC_FADE_IN_MS, MUSIC_FADE_OUT_MS, MUSIC_VOLUME, MusicDirector, musicDirectorFor } from './MusicDirector';
import { browserStorage, loadVolume, volumeScale, type VolumePrefs } from './settings';

export { MUSIC_FADE_IN_MS, MUSIC_FADE_OUT_MS, MUSIC_VOLUME };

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
  bgm_gameover: 'assets/audio/bgm_gameover.wav',
} as const;

export const AUDIO_FILES: Readonly<Record<string, string>> = { ...SFX_FILES, ...BGM_FILES };

export type SfxName = keyof typeof SFX_FILES;
export type BgmName = keyof typeof BGM_FILES;

export const SFX_VOLUME = 1;

/** Gain SFX milik satu MusicDirector (dipakai bersama semua AudioBus-nya). */
const sfxGains = new WeakMap<MusicDirector, { scale: number }>();

function sfxGainSlot(director: MusicDirector): { scale: number } {
  let slot = sfxGains.get(director);
  if (!slot) {
    slot = { scale: 1 };
    sfxGains.set(director, slot);
  }
  return slot;
}

/** Bentuk minimal BaseSound Phaser; cukup untuk di-fake di unit test. */
export interface SoundLike {
  play(): unknown;
  stop(): unknown;
  setVolume(volume: number): unknown;
  once?(event: string, callback: () => void): unknown;
  destroy?(): unknown;
}

export interface SoundManagerLike {
  add(key: string, config?: { loop?: boolean; volume?: number }): SoundLike;
}

export interface AudioBusOptions {
  /** Director bersama; default-nya instance milik bus ini (mode unit test). */
  director?: MusicDirector;
}

/**
 * Adaptor scene → AudioBus (tipe saja; tidak memuat Phaser saat runtime test).
 * BGM memakai MusicDirector milik game supaya tidak ikut mati saat scene berganti.
 */
export function createAudioBus(scene: Phaser.Scene): AudioBus {
  const bus = new AudioBus(scene.sound as unknown as SoundManagerLike, {
    director: musicDirectorFor(scene),
  });
  // Preferensi volume dari halaman pengaturan langsung berlaku untuk scene ini;
  // gain musik diteruskan ke MusicDirector bersama (satu per game).
  bus.applyVolume(loadVolume(browserStorage()));
  return bus;
}

/**
 * Bus SFX per scene + pintu masuk ke BGM milik game. SFX dibuat sekali pakai:
 * setelah bunyi selesai, instance-nya dihancurkan agar tidak menumpuk di SoundManager.
 */
export class AudioBus {
  private muted = false;
  private readonly sfxSlot: { scale: number };
  private readonly director: MusicDirector;

  constructor(
    private readonly sound: SoundManagerLike,
    opts: AudioBusOptions = {},
  ) {
    this.director = opts.director ?? new MusicDirector(sound);
    // Gain SFX ikut pemilik director: scene yang masih hidup (mis. Game yang
    // di-pause) langsung memakai volume baru setelah pengaturan diubah.
    this.sfxSlot = sfxGainSlot(this.director);
  }

  get isMuted(): boolean {
    return this.muted;
  }

  /** Pengali volume SFX dari pengaturan pemain (1 = normal, 0 = bisu). */
  get sfxGain(): number {
    return this.sfxSlot.scale;
  }

  /** Director yang dipakai bus ini (untuk test atau pengaturan duck). */
  get musicDirector(): MusicDirector {
    return this.director;
  }

  play(name: SfxName): void {
    const volume = SFX_VOLUME * this.sfxSlot.scale;
    if (this.muted || volume <= 0) return;
    const snd = this.sound.add(name, { volume });
    if (!snd) return;
    snd.setVolume(volume);
    snd.play();
    if (typeof snd.once === 'function' && typeof snd.destroy === 'function') {
      snd.once('complete', () => snd.destroy?.());
    }
  }

  /**
   * Ganti BGM (loop, crossfade). Lagu terus berbunyi walau scene ini berakhir;
   * pemanggilan dengan key sama tidak me-restart lagu.
   */
  bgm(key: BgmName | null, peak = 1): void {
    this.director.music(key, peak);
  }

  /** Redam BGM tanpa menghentikannya (1 = normal). */
  setMusicDuck(scale: number): void {
    this.director.setDuck(scale);
  }

  setMuted(muted: boolean): void {
    this.muted = !!muted;
    this.director.setMuted(this.muted);
  }

  /** Volume SFX 0..1 (langsung berlaku untuk bunyi berikutnya di semua scene). */
  setSfxGain(scale: number): void {
    this.sfxSlot.scale = Number.isFinite(scale) ? Math.min(1, Math.max(0, scale)) : 1;
  }

  /** Volume BGM 0..1 (MusicDirector bersama, menyusul lewat fade). */
  setMusicGain(scale: number): void {
    this.director.setGain(scale);
  }

  /** Terapkan preferensi volume tersimpan ke SFX dan BGM. */
  applyVolume(prefs: VolumePrefs): void {
    this.setMusicGain(volumeScale(prefs.music));
    this.setSfxGain(volumeScale(prefs.sfx));
  }
}
