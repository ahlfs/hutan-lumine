import { describe, it, expect, beforeEach } from 'vitest';
import {
  STORY,
  STORY_MAX_LINE_CHARS,
  shouldShowIntro,
  markIntroSeen,
  resetIntroSeen,
  revealCount,
} from '../src/story';

describe('cerita Hutan Lumina', () => {
  beforeEach(() => resetIntroSeen());

  it('semua baris muat di panel 420 px (maks 68 huruf pada ukuran 8)', () => {
    const lines = [STORY.synopsis, ...STORY.intro, ...STORY.ending];
    for (const line of lines) {
      expect(line.length).toBeLessThanOrEqual(STORY_MAX_LINE_CHARS);
      expect(line).toBe(line.toUpperCase());
    }
    expect(STORY.intro).toHaveLength(3);
    expect(STORY.ending).toHaveLength(3);
  });

  it('kartu pembuka hanya untuk level 1 dan hanya sekali per sesi', () => {
    expect(shouldShowIntro(1)).toBe(true);
    expect(shouldShowIntro(2)).toBe(false);
    expect(shouldShowIntro(3)).toBe(false);

    markIntroSeen();
    expect(shouldShowIntro(1)).toBe(false);
    resetIntroSeen();
    expect(shouldShowIntro(1)).toBe(true);
  });

  it('teks ditulis bertahap lalu berhenti di jumlah total huruf', () => {
    const total = 30;
    expect(revealCount(0, total)).toBe(0);
    expect(revealCount(100, total)).toBe(3);
    expect(revealCount(10_000, total)).toBe(total);
    expect(revealCount(500, 0)).toBe(0);
  });
});
