import { describe, it, expect } from 'vitest';
import { MusicDirector, MUSIC_VOLUME, MUSIC_FADE_IN_MS, MUSIC_FADE_OUT_MS } from '../src/systems/MusicDirector';
import type { SoundLike, SoundManagerLike } from '../src/systems/AudioBus';

class FakeSound implements SoundLike {
  plays = 0;
  stops = 0;
  destroys = 0;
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
  destroy(): void {
    this.destroys++;
  }
}

class FakeManager implements SoundManagerLike {
  created: { key: string; snd: FakeSound }[] = [];
  add(key: string): SoundLike {
    const snd = new FakeSound();
    this.created.push({ key, snd });
    return snd;
  }
}

describe('MusicDirector — fade & crossfade', () => {
  it('lagu baru mulai dari volume 0 lalu fade-in', () => {
    const mgr = new FakeManager();
    const dir = new MusicDirector(mgr);
    dir.music('bgm_forest');
    const snd = mgr.created[0].snd;
    expect(snd.plays).toBe(1);
    expect(snd.volume).toBe(0);

    dir.update(MUSIC_FADE_IN_MS / 2);
    expect(snd.volume).toBeCloseTo(MUSIC_VOLUME / 2, 5);
    dir.update(MUSIC_FADE_IN_MS / 2);
    expect(snd.volume).toBeCloseTo(MUSIC_VOLUME, 5);
    dir.update(1000);
    expect(snd.volume).toBeCloseTo(MUSIC_VOLUME, 5);
  });

  it('key sama tidak membuat suara baru dan tidak me-restart lagu', () => {
    const mgr = new FakeManager();
    const dir = new MusicDirector(mgr);
    dir.music('bgm_cave');
    dir.update(MUSIC_FADE_IN_MS);
    const before = mgr.created[0].snd.volume;
    dir.music('bgm_cave');
    expect(mgr.created).toHaveLength(1);
    expect(mgr.created[0].snd.plays).toBe(1);
    expect(mgr.created[0].snd.volume).toBe(before);
  });

  it('crossfade: lagu lama TIDAK berhenti mendadak, memudar sambil lagu baru masuk', () => {
    const mgr = new FakeManager();
    const dir = new MusicDirector(mgr);
    dir.music('bgm_cave');
    dir.update(MUSIC_FADE_IN_MS);
    const old = mgr.created[0].snd;
    expect(old.volume).toBeCloseTo(MUSIC_VOLUME, 5);

    dir.music('bgm_gameover');
    const fresh = mgr.created[1].snd;
    expect(fresh.volume).toBe(0);
    // tepat setelah ganti lagu, lagu lama masih berbunyi pada volume penuh
    expect(old.stops).toBe(0);
    expect(old.volume).toBeCloseTo(MUSIC_VOLUME, 5);

    // seperempat fade-out: sudah mengecil tapi belum mati
    dir.update(MUSIC_FADE_OUT_MS / 4);
    expect(old.volume).toBeGreaterThan(0);
    expect(old.stops).toBe(0);
    expect(fresh.volume).toBeGreaterThan(0);

    dir.update(MUSIC_FADE_OUT_MS);
    expect(old.volume).toBeCloseTo(0, 5);
    expect(old.stops).toBe(1);
    expect(old.destroys).toBe(1);
    expect(fresh.volume).toBeCloseTo(MUSIC_VOLUME, 5);

    // tidak memanggil stop lagi setelah selesai
    dir.update(MUSIC_FADE_OUT_MS);
    expect(old.stops).toBe(1);
  });

  it('lagu lama tidak hilang walau update datang sebagai delta besar/beruntun', () => {
    const mgr = new FakeManager();
    const dir = new MusicDirector(mgr);
    dir.music('bgm_forest');
    dir.update(MUSIC_FADE_IN_MS);
    dir.music('bgm_boss');
    dir.update(16);
    dir.update(16);
    expect(mgr.created[0].snd.stops).toBe(0);
    expect(mgr.created[0].snd.volume).toBeGreaterThan(0);
  });

  it('music(null) memudarkan lalu menghentikan lagu tanpa membuat suara baru', () => {
    const mgr = new FakeManager();
    const dir = new MusicDirector(mgr);
    dir.music('bgm_forest');
    dir.update(MUSIC_FADE_IN_MS);
    const snd = mgr.created[0].snd;
    dir.music(null);
    expect(mgr.created).toHaveLength(1);
    expect(dir.playing).toBeNull();
    dir.update(MUSIC_FADE_OUT_MS / 2);
    expect(snd.stops).toBe(0);
    expect(snd.volume).toBeCloseTo(MUSIC_VOLUME / 2, 5);
    dir.update(MUSIC_FADE_OUT_MS);
    expect(snd.stops).toBe(1);
  });

  it('duck merendam lagu aktif tanpa menghentikannya lalu pulih', () => {
    const mgr = new FakeManager();
    const dir = new MusicDirector(mgr);
    dir.music('bgm_forest');
    dir.update(MUSIC_FADE_IN_MS);
    const snd = mgr.created[0].snd;

    dir.setDuck(0.35);
    expect(dir.duck).toBe(0.35);
    dir.update(MUSIC_FADE_IN_MS);
    expect(snd.volume).toBeCloseTo(MUSIC_VOLUME * 0.35, 5);
    expect(snd.stops).toBe(0);

    dir.setDuck(1);
    dir.update(MUSIC_FADE_OUT_MS);
    expect(snd.volume).toBeCloseTo(MUSIC_VOLUME, 5);
  });

  it('setMuted(true) mem-fade music ke 0 tanpa stop; unmute mem-fade naik lagi', () => {
    const mgr = new FakeManager();
    const dir = new MusicDirector(mgr);
    dir.music('bgm_forest');
    dir.update(MUSIC_FADE_IN_MS);
    const snd = mgr.created[0].snd;

    dir.setMuted(true);
    dir.update(MUSIC_FADE_OUT_MS);
    expect(snd.volume).toBeCloseTo(0, 5);
    expect(snd.stops).toBe(0);

    dir.setMuted(false);
    dir.update(MUSIC_FADE_OUT_MS);
    expect(snd.volume).toBeCloseTo(MUSIC_VOLUME, 5);
  });

  it('peak volume per lagu dihormati (mis. tema kekalahan lebih lirih)', () => {
    const mgr = new FakeManager();
    const dir = new MusicDirector(mgr);
    dir.music('bgm_gameover', 0.5);
    dir.update(MUSIC_FADE_IN_MS);
    expect(mgr.created[0].snd.volume).toBeCloseTo(MUSIC_VOLUME * 0.5, 5);

    // mengganti peak untuk lagu yang sama hanya mengubah target volume
    dir.music('bgm_gameover', 1);
    dir.update(MUSIC_FADE_IN_MS);
    expect(mgr.created).toHaveLength(1);
    expect(mgr.created[0].snd.volume).toBeCloseTo(MUSIC_VOLUME, 5);
  });

  it('stopAll menghentikan lagu aktif dan yang sedang fade-out', () => {
    const mgr = new FakeManager();
    const dir = new MusicDirector(mgr);
    dir.music('bgm_forest');
    dir.update(MUSIC_FADE_IN_MS);
    dir.music('bgm_cave');
    dir.stopAll();
    expect(mgr.created[0].snd.stops).toBe(1);
    expect(mgr.created[1].snd.stops).toBe(1);
    expect(dir.playing).toBeNull();
    dir.update(MUSIC_FADE_OUT_MS);
    expect(mgr.created[0].snd.stops).toBe(1);

    dir.music('bgm_cave');
    expect(mgr.created).toHaveLength(3);
  });

  it('update menerima delta tidak valid tanpa crash', () => {
    const mgr = new FakeManager();
    const dir = new MusicDirector(mgr);
    dir.music('bgm_forest');
    dir.update(NaN);
    dir.update(-50);
    expect(mgr.created[0].snd.volume).toBe(0);
    dir.update(Number.POSITIVE_INFINITY);
    expect(mgr.created[0].snd.volume).toBe(0);
  });

  it('director yang sama dipakai ulang lintas scene (state tidak reset)', () => {
    const mgr = new FakeManager();
    const dir = new MusicDirector(mgr);
    dir.music('bgm_boss');
    dir.update(MUSIC_FADE_IN_MS);
    // "scene berikutnya" memanggil music() dengan key yang sama
    dir.music('bgm_boss');
    expect(mgr.created).toHaveLength(1);
    expect(dir.playing).toBe('bgm_boss');
    expect(dir.activeVolume).toBeCloseTo(MUSIC_VOLUME, 5);
  });
});
