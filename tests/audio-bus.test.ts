import { describe, it, expect } from 'vitest';
import {
  AudioBus,
  AUDIO_FILES,
  SFX_FILES,
  BGM_FILES,
  MUSIC_FADE_MS,
  MUSIC_VOLUME,
  type SoundLike,
  type SoundManagerLike,
} from '../src/systems/AudioBus';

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
}

class FakeManager implements SoundManagerLike {
  created: { key: string; config?: { loop?: boolean; volume?: number }; snd: FakeSound }[] = [];
  add(key: string, config?: { loop?: boolean; volume?: number }): SoundLike {
    const snd = new FakeSound();
    this.created.push({ key, config, snd });
    return snd;
  }
}

describe('AudioBus', () => {
  it('semua file sfx + bgm terdaftar (16 file)', () => {
    expect(Object.keys(SFX_FILES)).toHaveLength(13);
    expect(Object.keys(BGM_FILES)).toHaveLength(3);
    expect(Object.keys(AUDIO_FILES)).toHaveLength(16);
    for (const path of Object.values(AUDIO_FILES)) {
      expect(path).toMatch(/^assets\/audio\/[a-z_]+\.wav$/);
    }
  });

  it('play(sfx) memutar suara dengan volume penuh', () => {
    const mgr = new FakeManager();
    const bus = new AudioBus(mgr);
    bus.play('jump');
    expect(mgr.created).toHaveLength(1);
    expect(mgr.created[0].key).toBe('jump');
    expect(mgr.created[0].snd.plays).toBe(1);
    expect(mgr.created[0].snd.volume).toBe(1);
  });

  it('play saat muted tidak memutar apa pun', () => {
    const mgr = new FakeManager();
    const bus = new AudioBus(mgr);
    bus.setMuted(true);
    expect(bus.isMuted).toBe(true);
    bus.play('jump');
    expect(mgr.created).toHaveLength(0);
    bus.setMuted(false);
    bus.play('jump');
    expect(mgr.created).toHaveLength(1);
  });

  it('music: loop, mulai dari volume 0, fade-in 0.3 s', () => {
    const mgr = new FakeManager();
    const bus = new AudioBus(mgr);
    bus.music('bgm_forest');
    expect(mgr.created).toHaveLength(1);
    expect(mgr.created[0].key).toBe('bgm_forest');
    expect(mgr.created[0].config?.loop).toBe(true);
    const snd = mgr.created[0].snd;
    expect(snd.plays).toBe(1);
    expect(snd.volume).toBe(0);

    bus.update(MUSIC_FADE_MS / 2);
    expect(snd.volume).toBeCloseTo(MUSIC_VOLUME / 2, 5);
    bus.update(MUSIC_FADE_MS / 2);
    expect(snd.volume).toBeCloseTo(MUSIC_VOLUME, 5);
    bus.update(1000);
    expect(snd.volume).toBeCloseTo(MUSIC_VOLUME, 5);
  });

  it('music dengan key sama tidak menambah suara baru', () => {
    const mgr = new FakeManager();
    const bus = new AudioBus(mgr);
    bus.music('bgm_cave');
    bus.music('bgm_cave');
    bus.update(MUSIC_FADE_MS);
    bus.music('bgm_cave');
    expect(mgr.created).toHaveLength(1);
  });

  it('ganti music: yang lama fade-out lalu stop, yang baru fade-in', () => {
    const mgr = new FakeManager();
    const bus = new AudioBus(mgr);
    bus.music('bgm_forest');
    bus.update(MUSIC_FADE_MS);
    const first = mgr.created[0].snd;

    bus.music('bgm_boss');
    expect(mgr.created).toHaveLength(2);
    const second = mgr.created[1].snd;
    expect(second.volume).toBe(0);

    bus.update(MUSIC_FADE_MS / 2);
    expect(first.volume).toBeCloseTo(MUSIC_VOLUME / 2, 5);
    expect(first.stops).toBe(0);
    expect(second.volume).toBeCloseTo(MUSIC_VOLUME / 2, 5);

    bus.update(MUSIC_FADE_MS / 2);
    expect(first.volume).toBeCloseTo(0, 5);
    expect(first.stops).toBe(1);
    expect(second.volume).toBeCloseTo(MUSIC_VOLUME, 5);

    // setelah fade-out selesai, update berikutnya tidak memanggil stop lagi
    bus.update(MUSIC_FADE_MS);
    expect(first.stops).toBe(1);
  });

  it('music(null) fade-out lalu stop tanpa membuat suara baru', () => {
    const mgr = new FakeManager();
    const bus = new AudioBus(mgr);
    bus.music('bgm_forest');
    bus.update(MUSIC_FADE_MS);
    const snd = mgr.created[0].snd;
    bus.music(null);
    expect(mgr.created).toHaveLength(1);
    bus.update(MUSIC_FADE_MS);
    expect(snd.stops).toBe(1);
    expect(snd.volume).toBeCloseTo(0, 5);
  });

  it('setMuted(true) mem-fade music ke 0; unmute mem-fade naik lagi', () => {
    const mgr = new FakeManager();
    const bus = new AudioBus(mgr);
    bus.music('bgm_forest');
    bus.update(MUSIC_FADE_MS);
    const snd = mgr.created[0].snd;
    expect(snd.volume).toBeCloseTo(MUSIC_VOLUME, 5);

    bus.setMuted(true);
    bus.update(MUSIC_FADE_MS);
    expect(snd.volume).toBeCloseTo(0, 5);
    expect(snd.stops).toBe(0);

    bus.setMuted(false);
    bus.update(MUSIC_FADE_MS);
    expect(snd.volume).toBeCloseTo(MUSIC_VOLUME, 5);
  });

  it('stopAll menghentikan music aktif dan yang sedang fade-out', () => {
    const mgr = new FakeManager();
    const bus = new AudioBus(mgr);
    bus.music('bgm_forest');
    bus.update(MUSIC_FADE_MS);
    bus.music('bgm_cave');
    bus.stopAll();
    expect(mgr.created[0].snd.stops).toBe(1);
    expect(mgr.created[1].snd.stops).toBe(1);
    bus.update(MUSIC_FADE_MS);
    expect(mgr.created[0].snd.stops).toBe(1);
    expect(mgr.created[1].snd.stops).toBe(1);

    // setelah stopAll, music key yang sama boleh dimulai lagi
    bus.music('bgm_cave');
    expect(mgr.created).toHaveLength(3);
  });

  it('update menerima delta tidak valid tanpa crash', () => {
    const mgr = new FakeManager();
    const bus = new AudioBus(mgr);
    bus.music('bgm_forest');
    bus.update(NaN);
    bus.update(-50);
    expect(mgr.created[0].snd.volume).toBe(0);
    bus.update(Number.POSITIVE_INFINITY);
    expect(mgr.created[0].snd.volume).toBe(0);
  });
});
