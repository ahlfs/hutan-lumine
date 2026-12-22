#!/usr/bin/env node
// Procedural audio synth for Hutan Lumina.
// Pure Node stdlib (fs/path/url). Deterministic: fixed-seed LCG, no Date/Math.random.
// Writes mono 16-bit 44100 Hz WAV files into public/assets/audio/.
//
// Usage: node tools/audio_synth/synth.mjs [--out <dir>]
import { writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const SR = 44100;
const SEED = 0x5eed1a7e;
const TABLE_SIZE = 2048;
const HERE = path.dirname(fileURLToPath(import.meta.url));
export const OUT_DIR = path.resolve(HERE, '../../public/assets/audio');

// ---------------------------------------------------------------------------
// Deterministic RNG (numerical recipes LCG) — reset at the start of each synth run
// ---------------------------------------------------------------------------
function makeRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}
let rng = makeRng(SEED);

// ---------------------------------------------------------------------------
// Band-limited single-cycle wavetable oscillators
// ---------------------------------------------------------------------------
const tableCache = new Map();

function makeTable(kind, freq, duty) {
  const key = `${kind}|${freq.toFixed(3)}|${duty}`;
  const hit = tableCache.get(key);
  if (hit) return hit;
  const out = new Float64Array(TABLE_SIZE);
  const kMax = Math.max(1, Math.min(24, Math.floor(18000 / Math.max(freq, 1))));
  for (let i = 0; i < TABLE_SIZE; i++) {
    const u = i / TABLE_SIZE;
    const th = 2 * Math.PI * u;
    let v = 0;
    if (kind === 'sine') {
      v = Math.sin(th);
    } else if (kind === 'triangle') {
      const km = Math.min(kMax, 15) | 1;
      for (let k = 1; k <= km; k += 2) {
        v += (((k - 1) / 2) % 2 === 0 ? 1 : -1) * Math.sin(k * th) / (k * k);
      }
      v *= 8 / (Math.PI * Math.PI);
    } else if (kind === 'pulse') {
      // AC-coupled pulse: the c0 = 2*duty-1 term is omitted, matching the DC-blocked
      // output of a hardware 2A03/PSG channel (avoids DC build-up in loops).
      for (let k = 1; k <= kMax; k++) {
        v += (2 / (k * Math.PI)) * Math.sin(2 * Math.PI * k * duty) * Math.cos(k * th);
      }
    } else if (kind === 'saw') {
      for (let k = 1; k <= kMax; k++) v += (2 / (k * Math.PI)) * (k % 2 ? 1 : -1) * Math.sin(k * th);
    } else {
      throw new Error(`unknown table kind: ${kind}`);
    }
    out[i] = v;
  }
  tableCache.set(key, out);
  return out;
}

function sampleTable(table, phase) {
  const x = phase * TABLE_SIZE;
  const i0 = x | 0;
  const frac = x - i0;
  const mask = TABLE_SIZE - 1;
  return table[i0 & mask] * (1 - frac) + table[(i0 + 1) & mask] * frac;
}

// ---------------------------------------------------------------------------
// Envelopes and voice rendering
// ---------------------------------------------------------------------------
function envAt(tt, dur, a, d, s, r) {
  let e;
  if (tt < a) e = tt / a;
  else if (tt < a + d) e = 1 - (1 - s) * ((tt - a) / d);
  else e = s;
  const relStart = dur - r;
  if (tt > relStart) e *= 1 - (tt - relStart) / r;
  return e > 0 ? e : 0;
}

// Add a single tone (pulse/square/saw/triangle/sine) with a linear ADSR and optional
// exponential decay, pitch slide (f0 -> f1), vibrato. On loop buffers writes wrap modulo N
// so tails fold into the loop head (seamless without fades).
function addTone(buf, o) {
  const { t, dur, f0, f1 = f0, kind = 'pulse', duty = 0.5, gain = 0.2 } = o;
  const a = Math.min(o.a ?? 0.004, dur);
  const d = Math.max(o.d ?? 0.04, 1e-6);
  const s = o.s ?? 0.7;
  const r = Math.min(Math.max(o.r ?? 0.04, 1e-6), dur);
  const vibRate = o.vibRate ?? 0;
  const vibDepth = o.vibDepth ?? 0;
  const decay = o.decay ?? 0;
  const slide = o.slide ?? 'exp';
  const table = makeTable(kind, Math.max(f0, f1), duty);
  const start = Math.round(t * SR);
  const total = Math.max(1, Math.round(dur * SR));
  const N = buf.data.length;
  const wrap = buf.wrap === true;
  let idx = start % N;
  if (idx < 0) idx += N;
  let phase = 0;
  for (let i = 0; i < total; i++) {
    const tt = i / SR;
    const u = i / total;
    let f;
    if (f1 === f0) f = f0;
    else if (slide === 'lin') f = f0 + (f1 - f0) * u;
    else f = f0 * Math.pow(f1 / f0, u);
    if (vibDepth !== 0) f *= 1 + vibDepth * Math.sin(2 * Math.PI * vibRate * tt);
    phase += f / SR;
    phase -= Math.floor(phase);
    let e = envAt(tt, dur, a, d, s, r);
    if (decay > 0) e *= Math.exp(-tt / decay);
    if (!wrap && idx >= N) break;
    buf.data[idx] += sampleTable(table, phase) * gain * e;
    idx++;
    if (idx === N) {
      if (wrap) idx = 0;
      else break;
    }
  }
}

// Noise burst (white, optionally differentiated = brighter). Exponential decay and/or
// attack ramp; rng is the module-level LCG.
function addNoise(buf, o) {
  const { t, dur, gain = 0.2, decay = 0, a = 0.001, r = 0, hi = false } = o;
  const start = Math.round(t * SR);
  const total = Math.max(1, Math.round(dur * SR));
  const N = buf.data.length;
  const wrap = buf.wrap === true;
  let idx = start % N;
  if (idx < 0) idx += N;
  let prev = 0;
  for (let i = 0; i < total; i++) {
    const tt = i / SR;
    const n = rng() * 2 - 1;
    const v = hi ? (n - prev) * 0.5 : n;
    prev = n;
    let e = decay > 0 ? Math.exp(-tt / decay) : 1;
    if (tt < a) e *= tt / a;
    if (r > 0 && tt > dur - r) e *= Math.max(0, (dur - tt) / r);
    if (!wrap && idx >= N) break;
    buf.data[idx] += v * gain * e;
    idx++;
    if (idx === N) {
      if (wrap) idx = 0;
      else break;
    }
  }
}

// One-pole low-pass applied over a loop. Runs `passes` sequential passes over the raw input
// and keeps the last output: with a periodic input the filter state converges to periodic
// steady state, so the result is still seamless across the loop seam.
function circularLowpass(data, fc, passes = 3) {
  const a = 1 - Math.exp(-2 * Math.PI * fc / SR);
  let y = 0;
  let out = null;
  for (let p = 0; p < passes; p++) {
    out = new Float64Array(data.length);
    for (let i = 0; i < data.length; i++) {
      y += a * (data[i] - y);
      out[i] = y;
    }
  }
  return out;
}

// Continuous oscillator spanning the whole loop. Frequency is quantized to an integer
// number of cycles per loop (f = round(f*T)/T) so the phase returns exactly to 0 at the end.
// LFO uses an integer number of cycles per loop as well.
function addDrone(buf, o) {
  const { freq, kind = 'sine', gain = 0.1, lfoCycles = 0, lfoPhase = 0, lfoDepth = 0 } = o;
  const N = buf.data.length;
  const T = N / SR;
  const f = Math.round(freq * T) / T;
  const table = makeTable(kind, f, 0.5);
  let phase = 0;
  for (let i = 0; i < N; i++) {
    phase += f / SR;
    phase -= Math.floor(phase);
    let g = 1;
    if (lfoDepth > 0) g = 1 - lfoDepth * (0.5 - 0.5 * Math.cos((2 * Math.PI * lfoCycles * i) / N + lfoPhase));
    buf.data[i] += sampleTable(table, phase) * gain * g;
  }
}

// Full-loop noise wash cross-faded circularly (equal power) so the seam is continuous.
function addNoiseWash(buf, { gain = 0.05, fade = 2, lowpass = 0, hi = false }) {
  const N = buf.data.length;
  const F = Math.min(Math.round(fade * SR), N >> 1);
  const raw = new Float64Array(N + F);
  let prev = 0;
  for (let i = 0; i < N + F; i++) {
    const n = rng() * 2 - 1;
    raw[i] = hi ? (n - prev) * 0.5 : n;
    prev = n;
  }
  const wash = new Float64Array(N);
  for (let i = 0; i < N; i++) {
    if (i < F) {
      const w = (Math.PI / 2) * (i / F);
      wash[i] = raw[N + i] * Math.cos(w) + raw[i] * Math.sin(w);
    } else {
      wash[i] = raw[i];
    }
  }
  const out = lowpass > 0 ? circularLowpass(wash, lowpass, 3) : wash;
  for (let i = 0; i < N; i++) buf.data[i] += out[i] * gain;
}

// First-order DC blocker for one-shot SFX (fc ~20 Hz). Preserves the zero start/end of
// the envelopes while removing the DC offset inherent to narrow pulse waves.
function dcBlock(data, fc = 20) {
  const R = Math.exp((-2 * Math.PI * fc) / SR);
  const out = new Float64Array(data.length);
  let prevX = 0;
  let prevY = 0;
  for (let i = 0; i < data.length; i++) {
    const y = data[i] - prevX + R * prevY;
    prevX = data[i];
    prevY = y;
    out[i] = y;
  }
  return out;
}

function newBuf(seconds) {
  return { data: new Float64Array(Math.round(seconds * SR)), wrap: false };
}
function newLoop(seconds) {
  return { data: new Float64Array(Math.round(seconds * SR)), wrap: true };
}

// ---------------------------------------------------------------------------
// SFX (0.08 - 0.5 s, chiptune pulse/triangle + envelopes)
// ---------------------------------------------------------------------------
const SFX_BUILDERS = {
  jump(b) {
    addTone(b, { t: 0, dur: 0.16, f0: 300, f1: 760, kind: 'pulse', duty: 0.25, gain: 0.5, a: 0.004, d: 0.05, s: 0.65, r: 0.06 });
    addTone(b, { t: 0, dur: 0.16, f0: 150, f1: 380, kind: 'triangle', gain: 0.3, a: 0.004, d: 0.06, s: 0.6, r: 0.06 });
  },
  land(b) {
    addTone(b, { t: 0, dur: 0.12, f0: 190, f1: 70, kind: 'triangle', gain: 0.8, a: 0.002, d: 0.06, s: 0.22, r: 0.04, decay: 0.07 });
    addNoise(b, { t: 0, dur: 0.07, gain: 0.3, decay: 0.013, a: 0.001 });
  },
  glow_on(b) {
    for (const [i, f] of [660, 880, 1320].entries()) {
      const t = i * 0.055;
      const last = i === 2;
      const dur = last ? 0.11 : 0.12;
      addTone(b, { t, dur, f0: f, kind: 'pulse', duty: 0.25, gain: 0.34, a: 0.004, d: 0.04, s: 0.5, r: 0.05, decay: 0.06 });
      addTone(b, { t, dur, f0: f * 2, kind: 'sine', gain: 0.1, a: 0.004, d: 0.04, s: 0.4, r: 0.05, decay: 0.04 });
    }
  },
  glow_off(b) {
    for (const [i, f] of [990, 660, 495].entries()) {
      addTone(b, { t: i * 0.045, dur: 0.09, f0: f, f1: f * 0.8, kind: 'triangle', gain: 0.4, a: 0.004, d: 0.04, s: 0.45, r: 0.04, decay: 0.06 });
    }
    addTone(b, { t: 0, dur: 0.18, f0: 660, f1: 330, kind: 'pulse', duty: 0.25, gain: 0.22, a: 0.004, d: 0.05, s: 0.5, r: 0.06 });
  },
  spore(b) {
    addTone(b, { t: 0, dur: 0.07, f0: 1318.51, kind: 'triangle', gain: 0.35, a: 0.002, d: 0.03, s: 0.4, r: 0.03, decay: 0.04 });
    addTone(b, { t: 0.045, dur: 0.095, f0: 1975.53, kind: 'sine', gain: 0.4, a: 0.002, d: 0.04, s: 0.3, r: 0.04, decay: 0.045 });
    addNoise(b, { t: 0, dur: 0.06, gain: 0.08, hi: true, decay: 0.015, a: 0.002 });
  },
  stomp(b) {
    addTone(b, { t: 0, dur: 0.14, f0: 165, f1: 50, kind: 'pulse', duty: 0.5, gain: 0.55, a: 0.002, d: 0.05, s: 0.35, r: 0.03, decay: 0.075 });
    addTone(b, { t: 0, dur: 0.14, f0: 110, f1: 45, kind: 'triangle', gain: 0.45, a: 0.002, d: 0.05, s: 0.3, r: 0.03, decay: 0.07 });
    addNoise(b, { t: 0, dur: 0.07, gain: 0.32, decay: 0.012, a: 0.001 });
  },
  hurt(b) {
    addTone(b, { t: 0, dur: 0.26, f0: 560, f1: 190, kind: 'pulse', duty: 0.5, gain: 0.42, a: 0.003, d: 0.08, s: 0.5, r: 0.09, vibRate: 32, vibDepth: 0.05 });
    addTone(b, { t: 0, dur: 0.26, f0: 280, f1: 95, kind: 'saw', gain: 0.16, a: 0.003, d: 0.08, s: 0.4, r: 0.09 });
  },
  death(b) {
    const notes = [440, 392, 329.63, 293.66, 220];
    notes.forEach((f, i) => {
      const t = i * 0.09;
      const dur = i === notes.length - 1 ? 0.14 : 0.13;
      addTone(b, { t, dur, f0: f, f1: f * 0.94, kind: 'pulse', duty: 0.25, gain: 0.36, a: 0.004, d: 0.05, s: 0.5, r: 0.05, decay: 0.09 });
      addTone(b, { t, dur, f0: f / 2, kind: 'triangle', gain: 0.22, a: 0.004, d: 0.06, s: 0.5, r: 0.05, decay: 0.11 });
    });
  },
  checkpoint(b) {
    const notes = [523.25, 587.33, 659.25, 783.99, 1046.5];
    notes.forEach((f, i) => {
      const t = i * 0.07;
      const dur = i === notes.length - 1 ? 0.17 : 0.18;
      addTone(b, { t, dur, f0: f, kind: 'triangle', gain: 0.32, a: 0.004, d: 0.08, s: 0.45, r: 0.1, decay: 0.16 });
      addTone(b, { t, dur, f0: f * 2, kind: 'sine', gain: 0.12, a: 0.004, d: 0.06, s: 0.3, r: 0.1, decay: 0.09 });
    });
  },
  portal(b) {
    addTone(b, { t: 0, dur: 0.5, f0: 180, f1: 720, kind: 'pulse', duty: 0.25, gain: 0.3, a: 0.03, d: 0.1, s: 0.7, r: 0.15, vibRate: 7, vibDepth: 0.05 });
    addTone(b, { t: 0, dur: 0.5, f0: 240, f1: 960, kind: 'pulse', duty: 0.125, gain: 0.14, a: 0.05, d: 0.1, s: 0.6, r: 0.15, vibRate: 11, vibDepth: 0.04 });
    addTone(b, { t: 0, dur: 0.5, f0: 90, f1: 180, kind: 'triangle', gain: 0.3, a: 0.02, d: 0.1, s: 0.7, r: 0.15 });
  },
  boss_hit(b) {
    addTone(b, { t: 0, dur: 0.2, f0: 120, f1: 48, kind: 'pulse', duty: 0.5, gain: 0.55, a: 0.002, d: 0.06, s: 0.35, r: 0.04, decay: 0.085 });
    addNoise(b, { t: 0, dur: 0.1, gain: 0.36, decay: 0.02, a: 0.001 });
    addTone(b, { t: 0, dur: 0.06, f0: 780, f1: 520, kind: 'pulse', duty: 0.25, gain: 0.2, a: 0.001, d: 0.02, s: 0.4, r: 0.02 });
  },
  ui_move(b) {
    addTone(b, { t: 0, dur: 0.08, f0: 987.77, kind: 'pulse', duty: 0.25, gain: 0.3, a: 0.002, d: 0.03, s: 0.4, r: 0.03, decay: 0.04 });
    addTone(b, { t: 0, dur: 0.08, f0: 493.88, kind: 'triangle', gain: 0.15, a: 0.002, d: 0.03, s: 0.4, r: 0.03 });
  },
  ui_confirm(b) {
    addTone(b, { t: 0, dur: 0.075, f0: 880, kind: 'triangle', gain: 0.35, a: 0.002, d: 0.03, s: 0.5, r: 0.03, decay: 0.05 });
    addTone(b, { t: 0.06, dur: 0.1, f0: 1318.51, kind: 'triangle', gain: 0.4, a: 0.002, d: 0.04, s: 0.45, r: 0.04, decay: 0.06 });
    addTone(b, { t: 0.06, dur: 0.1, f0: 659.25, kind: 'pulse', duty: 0.25, gain: 0.12, a: 0.002, d: 0.04, s: 0.45, r: 0.04 });
  },
};

// ---------------------------------------------------------------------------
// BGM 1: forest — 32 s, 120 bpm (beat 0.5 s, bar 2 s, 16 bars), A minor pentatonic
// arpeggio + triangle bass + pad + sparse bell melody, 3rd/4th, 7th/8th, 11th/12th,
// 15th/16th bar melody phrases.
// ---------------------------------------------------------------------------
const FOREST_CHORDS = {
  A: { bass: 110.0, arp: [220.0, 261.63, 329.63, 261.63] },
  C: { bass: 130.81, arp: [261.63, 329.63, 392.0, 329.63] },
  D: { bass: 146.83, arp: [293.66, 392.0, 440.0, 392.0] },
  E: { bass: 164.81, arp: [329.63, 440.0, 523.25, 440.0] },
  G: { bass: 98.0, arp: [196.0, 293.66, 392.0, 293.66] },
};

function buildForest() {
  const b = newLoop(32);
  const beat = 0.5;
  const barLen = 2.0;
  const roots = ['A', 'A', 'C', 'C', 'D', 'D', 'G', 'G', 'A', 'A', 'C', 'C', 'D', 'D', 'E', 'E'];
  const arpIdx = [0, 1, 2, 3, 2, 1, 2, 1];

  roots.forEach((root, bar) => {
    const chord = FOREST_CHORDS[root];
    const t0 = bar * barLen;

    // pad: root + fifth held through the bar (soft attack/release)
    addTone(b, { t: t0, dur: barLen * 0.97, f0: chord.arp[0], kind: 'triangle', gain: 0.07, a: 0.3, d: 0.5, s: 0.7, r: 0.45 });
    addTone(b, { t: t0, dur: barLen * 0.97, f0: chord.arp[2], kind: 'triangle', gain: 0.05, a: 0.3, d: 0.5, s: 0.7, r: 0.45 });

    // bass: triangle on beats 1 and 3
    addTone(b, { t: t0, dur: 0.95, f0: chord.bass, kind: 'triangle', gain: 0.26, a: 0.012, d: 0.18, s: 0.6, r: 0.22 });
    addTone(b, { t: t0 + 2 * beat, dur: 0.95, f0: chord.bass, kind: 'triangle', gain: 0.21, a: 0.012, d: 0.18, s: 0.6, r: 0.22 });

    // arpeggio: 8th notes, pulse 25%, accent on beats 1 and 3
    for (let k = 0; k < 8; k++) {
      const t = t0 + k * 0.25;
      const f = chord.arp[arpIdx[k]];
      addTone(b, { t, dur: 0.23, f0: f, kind: 'pulse', duty: 0.25, gain: k % 4 === 0 ? 0.33 : 0.25, a: 0.005, d: 0.07, s: 0.55, r: 0.09 });
      // soft shaker on the offbeat eighth
      addNoise(b, { t: t + 0.125, dur: 0.05, gain: 0.03, hi: true, decay: 0.012, a: 0.002 });
    }
  });

  // bell melody: 4-bar phrase at bars 5-8 and 13-16 (0-indexed 4, 12)
  const melody = [
    [0, 1, 440.0, 0.8], [0, 2.5, 523.25, 0.5], [0, 3.5, 587.33, 0.4],
    [1, 1, 659.25, 1.0], [1, 2.5, 587.33, 0.5], [1, 3.5, 523.25, 0.4],
    [2, 1, 440.0, 0.9], [2, 3, 392.0, 0.5],
    [3, 1, 329.63, 0.8], [3, 2, 392.0, 0.5], [3, 3, 440.0, 0.9],
  ];
  for (const startBar of [4, 12]) {
    for (const [db, dbBeat, f, dBeats] of melody) {
      const t = (startBar + db) * barLen + dbBeat * beat;
      const dur = dBeats * beat;
      addTone(b, { t, dur, f0: f, kind: 'triangle', gain: 0.24, a: 0.01, d: 0.22, s: 0.35, r: 0.28 });
      addTone(b, { t, dur, f0: f, kind: 'sine', gain: 0.12, a: 0.01, d: 0.22, s: 0.3, r: 0.28 });
    }
  }

  b.data = circularLowpass(b.data, 4200, 3);
  return b;
}

// ---------------------------------------------------------------------------
// BGM 2: cave — 36 s, 90 bpm in 3/4 (beat 2/3 s, bar 2 s, 18 bars), low drone on A
// with slow integer-cycle LFOs, low-passed noise wash and sparse bell notes with echo.
// ---------------------------------------------------------------------------
function buildCave() {
  const b = newLoop(36);
  const T = 36;
  const beat = 2 / 3;
  const barLen = 2.0;

  // Low drone: A1 55 Hz + detuned twin (1 extra cycle per loop -> 1 slow beat per loop),
  // E2 fifth, and a quiet A2. All frequencies are integer cycles over the 36 s loop.
  addDrone(b, { freq: 55, kind: 'sine', gain: 0.2, lfoCycles: 3, lfoDepth: 0.35 });
  addDrone(b, { freq: 55 + 1 / T, kind: 'sine', gain: 0.085, lfoCycles: 5, lfoDepth: 0.4 });
  addDrone(b, { freq: 82.41, kind: 'triangle', gain: 0.115, lfoCycles: 4, lfoDepth: 0.35, lfoPhase: 1.0 });
  addDrone(b, { freq: 82.41 + 1 / T, kind: 'sine', gain: 0.05, lfoCycles: 7, lfoDepth: 0.3 });
  addDrone(b, { freq: 110, kind: 'triangle', gain: 0.05, lfoCycles: 2, lfoDepth: 0.5, lfoPhase: 2.0 });

  // air: quiet low-passed noise wash with circular crossfade
  addNoiseWash(b, { gain: 0.04, fade: 3, lowpass: 380 });

  // sparse bells: 6-bar motif (12 s) x 3 blocks; A minor pentatonic
  const motif = [
    [0, 0, 440.0], [0, 2, 659.25],
    [1, 1, 587.33], [1, 2.5, 523.25],
    [3, 0.5, 392.0], [3, 2, 440.0],
    [4, 1, 523.25], [4, 2.5, 587.33],
    [5, 0, 329.63], [5, 1.5, 440.0],
  ];
  for (let block = 0; block < 3; block++) {
    const base = block * 6 * barLen;
    for (const [mBar, mBeat, f] of motif) {
      const t = base + mBar * barLen + mBeat * beat;
      const voices = [[0, 1], [1 / 3, 0.35], [2 / 3, 0.12]];
      for (const [dt, mul] of voices) {
        addTone(b, { t: t + dt, dur: 1.5, f0: f, kind: 'sine', gain: 0.3 * mul, a: 0.008, d: 0.5, s: 0.25, r: 0.6, decay: 0.9 });
        addTone(b, { t: t + dt, dur: 1.5, f0: f, kind: 'triangle', gain: 0.09 * mul, a: 0.008, d: 0.5, s: 0.25, r: 0.6, decay: 0.9 });
      }
      // quiet octave shadow on blocks 2 and 3
      if (block > 0) {
        addTone(b, { t: t + 0.02, dur: 1.2, f0: f * 2, kind: 'sine', gain: 0.08, a: 0.01, d: 0.4, s: 0.2, r: 0.5, decay: 0.6 });
      }
    }
  }

  b.data = circularLowpass(b.data, 3400, 3);
  return b;
}

// ---------------------------------------------------------------------------
// BGM 3: boss — 40 s, 96 beats (beat 0.4167 s, bar 1.6667 s, 24 bars).
// 16th-note minor-pentatonic ostinato, sub triangle, kick/snare/hat and a 4-bar lead riff.
// ---------------------------------------------------------------------------
const BOSS_ROOT = { D: 146.83, C: 130.81, G: 98.0, A: 110.0 };
const BOSS_SUB = { D: 73.42, C: 65.41, G: 98.0, A: 110.0 };
const BOSS_PAD = {
  D: [293.66, 349.23, 440.0],
  C: [261.63, 349.23, 392.0],
  G: [196.0, 233.08, 293.66],
  A: [220.0, 261.63, 329.63],
};
const BOSS_OSTINATO = [0, 0, 12, 7, 0, 0, 10, 7, 0, 0, 12, 7, 0, 5, 7, 12];

function buildBoss() {
  const b = newLoop(40);
  const beatsTotal = 96;
  const beat = 40 / beatsTotal;
  const step = beat / 4;
  const barLen = 4 * beat;
  const plan = ['D', 'D', 'C', 'C', 'D', 'D', 'G', 'A'];
  const bars = 24;

  for (let bar = 0; bar < bars; bar++) {
    const root = plan[bar % plan.length];
    const freq = BOSS_ROOT[root];
    const t0 = bar * barLen;

    // sub bass
    addTone(b, { t: t0, dur: barLen * 0.97, f0: BOSS_SUB[root], kind: 'triangle', gain: 0.13, a: 0.02, d: 0.12, s: 0.8, r: 0.08 });

    // pad chord
    for (const f of BOSS_PAD[root]) {
      addTone(b, { t: t0, dur: barLen * 0.95, f0: f, kind: 'triangle', gain: 0.06, a: 0.06, d: 0.2, s: 0.7, r: 0.15 });
    }

    // 16th ostinato
    for (let s = 0; s < 16; s++) {
      const f = freq * Math.pow(2, BOSS_OSTINATO[s] / 12);
      addTone(b, {
        t: t0 + s * step, dur: step * 0.92, f0: f, kind: 'pulse', duty: 0.25,
        gain: s % 4 === 0 ? 0.4 : 0.27, a: 0.003, d: 0.03, s: 0.5, r: 0.03,
      });
    }

    // drums: kick beats 1 & 3, snare beats 2 & 4, hats on 8ths
    for (const kb of [0, 2]) {
      const t = t0 + kb * beat;
      addTone(b, { t, dur: 0.12, f0: 150, f1: 45, kind: 'sine', gain: 0.3, a: 0.002, d: 0.015, s: 0.85, r: 0.05, decay: 0.06 });
      addNoise(b, { t, dur: 0.02, gain: 0.1, decay: 0.006, a: 0.001 });
    }
    for (const sb of [1, 3]) {
      const t = t0 + sb * beat;
      addNoise(b, { t, dur: 0.1, gain: 0.4, hi: true, decay: 0.03, a: 0.001 });
      addTone(b, { t, dur: 0.06, f0: 190, kind: 'pulse', duty: 0.5, gain: 0.14, a: 0.001, d: 0.02, s: 0.5, r: 0.02, decay: 0.02 });
    }
    for (let e = 0; e < 8; e++) {
      const t = t0 + (e * beat) / 2;
      const open = bar % 4 === 3 && e === 7;
      addNoise(b, { t, dur: open ? 0.09 : 0.04, gain: open ? 0.08 : e % 2 === 1 ? 0.11 : 0.08, hi: true, decay: open ? 0.03 : 0.01, a: 0.001 });
    }
  }

  // lead riff: 4-bar phrase at bars 5-8, 13-16 and 21-24 (0-indexed 4, 12, 20)
  const riff = [
    [0, 587.33, 0.5], [0.75, 523.25, 0.25], [1.0, 440.0, 0.5], [1.75, 587.33, 0.25], [2.5, 698.46, 0.5], [3.0, 659.25, 0.75],
    [4.0, 587.33, 1.0], [5.25, 440.0, 0.5], [5.75, 523.25, 0.5], [6.5, 440.0, 0.75], [7.25, 392.0, 0.5],
    [8.0, 349.23, 0.75], [8.75, 392.0, 0.5], [9.25, 440.0, 0.75], [10.0, 587.33, 1.0], [11.0, 523.25, 0.75],
    [12.0, 440.0, 1.25], [13.5, 392.0, 0.5], [14.0, 329.63, 0.75], [14.75, 293.66, 1.25],
  ];
  for (const startBar of [4, 12, 20]) {
    for (const [bOff, f, dBeats] of riff) {
      addTone(b, {
        t: startBar * barLen + bOff * beat, dur: dBeats * beat * 0.95, f0: f, kind: 'pulse', duty: 0.5,
        gain: 0.24, a: 0.01, d: 0.08, s: 0.55, r: 0.07, vibRate: 5.5, vibDepth: 0.006,
      });
    }
  }

  b.data = circularLowpass(b.data, 4600, 3);
  return b;
}

// ---------------------------------------------------------------------------
// BGM 4: game over — 24 s, 12 bars of 2 s (60 bpm 4/4), slow A-minor descent.
// Low drone, wide sine pads and a falling bell motif with echoes: sparse and still.
// ---------------------------------------------------------------------------
const GAMEOVER_CHORDS = {
  Am: { bass: 55.0, pad: [220.0, 261.63, 329.63] },
  F: { bass: 43.65, pad: [174.61, 220.0, 261.63] },
  C: { bass: 65.41, pad: [261.63, 329.63, 392.0] },
  Em: { bass: 82.41, pad: [164.81, 196.0, 246.94] },
};

function buildGameOver() {
  const b = newLoop(24);
  const T = 24;
  const barLen = 2.0;
  const beat = 0.5;

  addDrone(b, { freq: 55, kind: 'sine', gain: 0.17, lfoCycles: 2, lfoDepth: 0.3 });
  addDrone(b, { freq: 55 + 1 / T, kind: 'sine', gain: 0.06, lfoCycles: 3, lfoDepth: 0.35 });
  addNoiseWash(b, { gain: 0.035, fade: 3, lowpass: 320 });

  const bars = ['Am', 'Am', 'F', 'F', 'C', 'C', 'Em', 'Em', 'F', 'F', 'Am', 'Am'];
  bars.forEach((name, i) => {
    const chord = GAMEOVER_CHORDS[name];
    const t0 = i * barLen;
    addTone(b, { t: t0, dur: barLen * 0.98, f0: chord.bass, kind: 'triangle', gain: 0.2, a: 0.25, d: 0.5, s: 0.65, r: 0.55 });
    for (const f of chord.pad) {
      addTone(b, { t: t0, dur: barLen * 0.98, f0: f, kind: 'sine', gain: 0.075, a: 0.4, d: 0.6, s: 0.6, r: 0.7 });
      addTone(b, { t: t0, dur: barLen * 0.98, f0: f * 0.5, kind: 'triangle', gain: 0.04, a: 0.4, d: 0.6, s: 0.6, r: 0.7 });
    }
  });

  // falling bell line: one note every bar and a half, stepping down the scale
  const melody = [
    [0, 1, 659.25], [0, 2.5, 587.33],
    [2, 1, 523.25], [2, 2.5, 440.0],
    [4, 1, 392.0], [4, 2.5, 440.0],
    [6, 1, 329.63], [6, 2.5, 493.88],
    [8, 1, 440.0], [8, 2.5, 349.23],
    [10, 1, 329.63], [10, 2.5, 261.63],
  ];
  for (const [mBar, mBeat, f] of melody) {
    const t = mBar * barLen + mBeat * beat;
    const voices = [[0, 1], [0.25, 0.3], [0.5, 0.12]];
    for (const [dt, mul] of voices) {
      addTone(b, { t: t + dt, dur: 1.6, f0: f, kind: 'sine', gain: 0.3 * mul, a: 0.01, d: 0.55, s: 0.22, r: 0.7, decay: 0.9 });
      addTone(b, { t: t + dt, dur: 1.4, f0: f, kind: 'triangle', gain: 0.08 * mul, a: 0.01, d: 0.45, s: 0.2, r: 0.6, decay: 0.7 });
    }
  }

  b.data = circularLowpass(b.data, 2600, 3);
  return b;
}

// ---------------------------------------------------------------------------
// Sound specs (contract with test_synth.mjs and Task 8)
// ---------------------------------------------------------------------------
const SFX_SPECS = [
  ['jump', 0.16], ['land', 0.12], ['glow_on', 0.22], ['glow_off', 0.18], ['spore', 0.14],
  ['stomp', 0.14], ['hurt', 0.26], ['death', 0.5], ['checkpoint', 0.45], ['portal', 0.5],
  ['boss_hit', 0.2], ['ui_move', 0.08], ['ui_confirm', 0.16],
];

export const SOUND_SPECS = [
  ...SFX_SPECS.map(([name, dur]) => ({ name, dur, loop: false })),
  { name: 'bgm_forest', dur: 32, loop: true },
  { name: 'bgm_cave', dur: 36, loop: true },
  { name: 'bgm_boss', dur: 40, loop: true },
  { name: 'bgm_gameover', dur: 24, loop: true },
];

// ---------------------------------------------------------------------------
// WAV encoding + synthesis entry point
// ---------------------------------------------------------------------------
function encodeWav(data, peakTarget) {
  let peak = 0;
  for (let i = 0; i < data.length; i++) {
    const v = Math.abs(data[i]);
    if (v > peak) peak = v;
  }
  const scale = peak > 0 ? peakTarget / peak : 1;
  const n = data.length;
  const buf = Buffer.alloc(44 + n * 2);
  buf.write('RIFF', 0, 'ascii');
  buf.writeUInt32LE(36 + n * 2, 4);
  buf.write('WAVE', 8, 'ascii');
  buf.write('fmt ', 12, 'ascii');
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20); // PCM
  buf.writeUInt16LE(1, 22); // mono
  buf.writeUInt32LE(SR, 24);
  buf.writeUInt32LE(SR * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36, 'ascii');
  buf.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) {
    let v = data[i] * scale;
    if (v > 1) v = 1;
    else if (v < -1) v = -1;
    buf.writeInt16LE(Math.round(v * 32767), 44 + i * 2);
  }
  return buf;
}

/**
 * Synthesize every sound into `outDir` (created if missing).
 * Returns [{ name, dur, loop, samples, bytes, rms, peak }].
 */
export function synthesizeAll(outDir = OUT_DIR) {
  rng = makeRng(SEED); // same stream on every run -> byte-identical output
  mkdirSync(outDir, { recursive: true });
  const results = [];
  for (const spec of SOUND_SPECS) {
    let data;
    if (spec.loop) {
      const b = spec.name === 'bgm_forest' ? buildForest() : spec.name === 'bgm_cave' ? buildCave() : spec.name === 'bgm_boss' ? buildBoss() : buildGameOver();
      data = b.data;
      // exact mean removal: a constant shift keeps the loop seam continuous
      let mean = 0;
      for (let i = 0; i < data.length; i++) mean += data[i];
      mean /= data.length;
      for (let i = 0; i < data.length; i++) data[i] -= mean;
    } else {
      const b = newBuf(spec.dur);
      SFX_BUILDERS[spec.name](b);
      data = dcBlock(b.data, 20);
    }
    const wav = encodeWav(data, 0.85);
    writeFileSync(path.join(outDir, `${spec.name}.wav`), wav);

    // stats over the quantized 16-bit data
    const n = data.length;
    let sumSq = 0;
    let peak = 0;
    for (let i = 0; i < n; i++) {
      const v = wav.readInt16LE(44 + i * 2) / 32767;
      sumSq += v * v;
      if (Math.abs(v) > peak) peak = Math.abs(v);
    }
    results.push({
      name: spec.name,
      dur: spec.dur,
      loop: spec.loop,
      samples: n,
      bytes: wav.length,
      rms: Math.sqrt(sumSq / n),
      peak,
    });
  }
  return results;
}

function main() {
  const outArgIdx = process.argv.indexOf('--out');
  const outDir = outArgIdx >= 0 ? path.resolve(process.argv[outArgIdx + 1]) : OUT_DIR;
  const t0 = process.hrtime.bigint();
  const results = synthesizeAll(outDir);
  const ms = Number(process.hrtime.bigint() - t0) / 1e6;
  let total = 0;
  for (const r of results) {
    total += r.bytes;
    console.log(
      `${r.name.padEnd(12)} ${r.loop ? 'loop' : 'sfx '} ${r.dur.toFixed(2).padStart(5)} s  ` +
        `${String(r.samples).padStart(8)} smp  ${String(r.bytes).padStart(8)} B  rms ${r.rms.toFixed(3)}`,
    );
  }
  console.log(`total ${results.length} files, ${total} bytes (${(total / 1048576).toFixed(2)} MiB) in ${ms.toFixed(0)} ms`);
  console.log(`out: ${outDir}`);
}

const invokedDirectly =
  process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;
if (invokedDirectly) main();
