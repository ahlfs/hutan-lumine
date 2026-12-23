import { describe, it, expect } from 'vitest';
import {
  VOLUME_KEY,
  VOLUME_STEPS,
  DEFAULT_VOLUME,
  clampStep,
  volumeScale,
  stepVolume,
  loadVolume,
  saveVolume,
} from '../src/systems/settings';
import { AudioBus, SFX_VOLUME, type SoundLike, type SoundManagerLike } from '../src/systems/AudioBus';
import { MusicDirector, MUSIC_VOLUME, MUSIC_FADE_IN_MS, MUSIC_FADE_OUT_MS } from '../src/systems/MusicDirector';

class FakeStorage {
  private map = new Map<string, string>();
  getItem(key: string): string | null {
    return this.map.has(key) ? this.map.get(key)! : null;
  }
  setItem(key: string, value: string): void {
    this.map.set(key, value);
  }
}

class FakeSound implements SoundLike {
  plays = 0;
  stops = 0;
  volume = 1;
  play(): void {
    this.plays++;
  }
  stop(): void {
    this.stops++;
  }
  setVolume(v: number): void {
    this.volume = v;
  }
  destroy(): void {}
}

class FakeManager implements SoundManagerLike {
  created: { key: string; config?: { loop?: boolean; volume?: number }; snd: FakeSound }[] = [];
  add(key: string, config?: { loop?: boolean; volume?: number }): SoundLike {
    const snd = new FakeSound();
    this.created.push({ key, config, snd });
    return snd;
  }
}

const store = (s: FakeStorage): Storage => s as unknown as Storage;

describe('settings — langkah volume', () => {
  it('clampStep membulatkan dan menjepit ke 0..10; nilai rusak → fallback', () => {
    expect(clampStep(5)).toBe(5);
    expect(clampStep(-3)).toBe(0);
    expect(clampStep(99)).toBe(VOLUME_STEPS);
    expect(clampStep(4.6)).toBe(5);
    expect(clampStep(undefined)).toBe(DEFAULT_VOLUME);
    expect(clampStep('x')).toBe(DEFAULT_VOLUME);
    expect(clampStep(NaN, 3)).toBe(3);
  });

  it('volumeScale memetakan langkah ke 0..1', () => {
    expect(volumeScale(0)).toBe(0);
    expect(volumeScale(5)).toBe(0.5);
    expect(volumeScale(10)).toBe(1);
    expect(volumeScale(50)).toBe(1);
  });

  it('stepVolume naik/turun satu langkah tanpa keluar rentang', () => {
    expect(stepVolume(5, 1)).toBe(6);
    expect(stepVolume(5, -1)).toBe(4);
    expect(stepVolume(10, 1)).toBe(10);
    expect(stepVolume(0, -1)).toBe(0);
  });
});

describe('settings — penyimpanan localStorage', () => {
  it('tanpa storage/data → default penuh (10/10)', () => {
    expect(loadVolume(null)).toEqual({ music: DEFAULT_VOLUME, sfx: DEFAULT_VOLUME });
    expect(loadVolume(store(new FakeStorage()))).toEqual({ music: DEFAULT_VOLUME, sfx: DEFAULT_VOLUME });
  });

  it('saveVolume lalu loadVolume mengembalikan nilai yang sama', () => {
    const s = new FakeStorage();
    saveVolume(store(s), { music: 4, sfx: 9 });
    expect(loadVolume(store(s))).toEqual({ music: 4, sfx: 9 });
  });

  it('data rusak atau di luar rentang tidak membuat crash dan dijepit ke 0..10', () => {
    const s = new FakeStorage();
    s.setItem(VOLUME_KEY, '{bukan json');
    expect(loadVolume(store(s))).toEqual({ music: DEFAULT_VOLUME, sfx: DEFAULT_VOLUME });

    s.setItem(VOLUME_KEY, JSON.stringify({ music: 99, sfx: -5 }));
    expect(loadVolume(store(s))).toEqual({ music: VOLUME_STEPS, sfx: 0 });

    s.setItem(VOLUME_KEY, JSON.stringify({ music: 'abc', sfx: 3 }));
    expect(loadVolume(store(s))).toEqual({ music: DEFAULT_VOLUME, sfx: 3 });
  });

  it('storage yang melempar error saat menulis tidak menggagalkan permainan', () => {
    const broken = {
      getItem: () => null,
      setItem: () => {
        throw new Error('quota');
      },
    } as unknown as Storage;
    expect(() => saveVolume(broken, { music: 2, sfx: 2 })).not.toThrow();
    expect(loadVolume(broken)).toEqual({ music: DEFAULT_VOLUME, sfx: DEFAULT_VOLUME });
  });
});

describe('MusicDirector — gain dari pengaturan', () => {
  it('setGain(0.5) membuat fade lagu ke MUSIC_VOLUME * 0.5 tanpa menghentikan lagu', () => {
    const mgr = new FakeManager();
    const dir = new MusicDirector(mgr);
    dir.music('bgm_forest');
    dir.update(MUSIC_FADE_IN_MS);
    const snd = mgr.created[0].snd;
    expect(snd.volume).toBeCloseTo(MUSIC_VOLUME, 5);

    dir.setGain(0.5);
    expect(dir.gain).toBe(0.5);
    dir.update(MUSIC_FADE_OUT_MS);
    expect(snd.volume).toBeCloseTo(MUSIC_VOLUME * 0.5, 5);
    expect(snd.stops).toBe(0);
  });

  it('gain 0 membungkam musik tanpa stop (lagu tetap berjalan)', () => {
    const mgr = new FakeManager();
    const dir = new MusicDirector(mgr);
    dir.music('bgm_cave');
    dir.update(MUSIC_FADE_IN_MS);
    const snd = mgr.created[0].snd;

    dir.setGain(0);
    dir.update(MUSIC_FADE_OUT_MS);
    expect(snd.volume).toBeCloseTo(0, 5);
    expect(snd.stops).toBe(0);
    expect(dir.playing).toBe('bgm_cave');

    dir.setGain(1);
    dir.update(MUSIC_FADE_IN_MS);
    expect(snd.volume).toBeCloseTo(MUSIC_VOLUME, 5);
  });

  it('gain dikalikan dengan duck dan peak, dan dijepit 0..1', () => {
    const mgr = new FakeManager();
    const dir = new MusicDirector(mgr);
    dir.music('bgm_boss', 0.5);
    dir.setDuck(0.35);
    dir.setGain(0.8);
    dir.update(MUSIC_FADE_IN_MS);
    expect(mgr.created[0].snd.volume).toBeCloseTo(MUSIC_VOLUME * 0.5 * 0.35 * 0.8, 5);

    dir.setGain(5);
    expect(dir.gain).toBe(1);
    dir.setGain(-2);
    expect(dir.gain).toBe(0);
    dir.setGain(NaN);
    expect(dir.gain).toBe(1);
  });
});

describe('AudioBus — volume SFX dari pengaturan', () => {
  it('setSfxGain menskalakan volume bunyi yang diputar', () => {
    const mgr = new FakeManager();
    const bus = new AudioBus(mgr);
    bus.setSfxGain(0.5);
    expect(bus.sfxGain).toBe(0.5);
    bus.play('jump');
    expect(mgr.created).toHaveLength(1);
    expect(mgr.created[0].snd.volume).toBeCloseTo(SFX_VOLUME * 0.5, 5);
  });

  it('SFX volume 0 tidak memutar apa pun (hemat, bukan suara senyap)', () => {
    const mgr = new FakeManager();
    const bus = new AudioBus(mgr);
    bus.setSfxGain(0);
    bus.play('spore');
    expect(mgr.created).toHaveLength(0);
  });

  it('applyVolume menerapkan gain musik ke director bersama dan gain SFX ke bus', () => {
    const mgr = new FakeManager();
    const director = new MusicDirector(mgr);
    director.music('bgm_forest');
    const bus = new AudioBus(mgr, { director });
    bus.applyVolume({ music: 6, sfx: 4 });
    expect(director.gain).toBeCloseTo(0.6, 5);
    expect(bus.sfxGain).toBeCloseTo(0.4, 5);

    director.update(MUSIC_FADE_IN_MS);
    const musicSnd = mgr.created[0].snd;
    expect(musicSnd.volume).toBeCloseTo(MUSIC_VOLUME * 0.6, 5);

    // bus scene berikutnya dengan director yang sama melihat gain yang sama
    const nextBus = new AudioBus(mgr, { director });
    expect(nextBus.musicDirector.gain).toBeCloseTo(0.6, 5);
    expect(nextBus.sfxGain).toBeCloseTo(0.4, 5);
  });

  it('gain SFX dipakai bersama semua bus dengan director yang sama (scene yang di-pause ikut berubah)', () => {
    const mgr = new FakeManager();
    const director = new MusicDirector(mgr);
    const playingBus = new AudioBus(mgr, { director });
    const settingsBus = new AudioBus(mgr, { director });
    playingBus.setSfxGain(1);
    settingsBus.setSfxGain(0.3);
    expect(playingBus.sfxGain).toBeCloseTo(0.3, 5);
    playingBus.play('hurt');
    expect(mgr.created[0].snd.volume).toBeCloseTo(SFX_VOLUME * 0.3, 5);
  });
});
