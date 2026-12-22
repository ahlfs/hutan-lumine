import { describe, it, expect } from 'vitest';
import {
  AudioBus,
  AUDIO_FILES,
  SFX_FILES,
  BGM_FILES,
  SFX_VOLUME,
  MUSIC_VOLUME,
  type SoundLike,
  type SoundManagerLike,
} from '../src/systems/AudioBus';
import { MUSIC_FADE_IN_MS, MUSIC_FADE_OUT_MS, MusicDirector } from '../src/systems/MusicDirector';

class FakeSound implements SoundLike {
  plays = 0;
  stops = 0;
  destroys = 0;
  volume = 1;
  private complete: Array<() => void> = [];
  play(): void {
    this.plays++;
  }
  stop(): void {
    this.stops++;
  }
  setVolume(v: number): void {
    this.volume = v;
  }
  once(event: string, callback: () => void): void {
    if (event === 'complete') this.complete.push(callback);
  }
  destroy(): void {
    this.destroys++;
  }
  /** Simulasikan bunyi yang selesai diputar (Phaser memancarkan 'complete'). */
  finish(): void {
    for (const cb of this.complete) cb();
    this.complete = [];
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

describe('AudioBus — SFX', () => {
  it('semua file sfx + bgm terdaftar (13 sfx, 4 bgm)', () => {
    expect(Object.keys(SFX_FILES)).toHaveLength(13);
    expect(Object.keys(BGM_FILES)).toHaveLength(4);
    expect(Object.keys(AUDIO_FILES)).toHaveLength(17);
    expect(BGM_FILES.bgm_gameover).toBe('assets/audio/bgm_gameover.wav');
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
    expect(mgr.created[0].snd.volume).toBe(SFX_VOLUME);
  });

  it('sfx sekali pakai: setelah selesai instance-nya dihancurkan', () => {
    const mgr = new FakeManager();
    const bus = new AudioBus(mgr);
    bus.play('spore');
    const snd = mgr.created[0].snd;
    expect(snd.destroys).toBe(0);
    snd.finish();
    expect(snd.destroys).toBe(1);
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
});

describe('AudioBus — BGM lewat director bersama', () => {
  it('bgm() memakai director yang diberikan, bukan state per bus', () => {
    const mgr = new FakeManager();
    const director = new MusicDirector(mgr);
    const bus = new AudioBus(mgr, { director });
    bus.bgm('bgm_forest');
    expect(mgr.created).toHaveLength(1);
    expect(mgr.created[0].key).toBe('bgm_forest');
    expect(mgr.created[0].config?.loop).toBe(true);
    expect(director.playing).toBe('bgm_forest');

    // bus baru (scene baru) dengan director yang sama tidak me-restart lagu
    const nextSceneBus = new AudioBus(mgr, { director });
    nextSceneBus.bgm('bgm_forest');
    expect(mgr.created).toHaveLength(1);
  });

  it('tanpa director eksplisit, bus membuat director sendiri', () => {
    const mgr = new FakeManager();
    const bus = new AudioBus(mgr);
    bus.bgm('bgm_cave');
    expect(bus.musicDirector.playing).toBe('bgm_cave');
    bus.musicDirector.update(MUSIC_FADE_IN_MS);
    expect(mgr.created[0].snd.volume).toBeCloseTo(MUSIC_VOLUME, 5);
  });

  it('setMusicDuck merendam volume lagu aktif', () => {
    const mgr = new FakeManager();
    const bus = new AudioBus(mgr);
    bus.bgm('bgm_cave');
    bus.musicDirector.update(MUSIC_FADE_IN_MS);
    bus.setMusicDuck(0.35);
    bus.musicDirector.update(MUSIC_FADE_OUT_MS + MUSIC_FADE_IN_MS);
    expect(mgr.created[0].snd.volume).toBeCloseTo(MUSIC_VOLUME * 0.35, 4);
  });
});
