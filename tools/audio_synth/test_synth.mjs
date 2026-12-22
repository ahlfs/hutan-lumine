#!/usr/bin/env node
// Verifies the procedural audio set written by synth.mjs into public/assets/audio/.
// Checks per file: exists, RIFF/WAVE header + 16-bit mono 44.1 kHz PCM layout, sample
// count matches the declared duration, audible (not silent, RMS < 0.5, no clipping),
// seamless loop seam for BGM and bar alignment. Also re-renders into a temp dir and
// asserts every file is byte-identical (deterministic synthesis).
//
// Usage: node tools/audio_synth/test_synth.mjs
import { existsSync, readFileSync, readdirSync, mkdtempSync, rmSync } from 'node:fs';
import { createHash } from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SOUND_SPECS, synthesizeAll, SR, OUT_DIR } from './synth.mjs';

// Bars/samples contract for the loops (see synth.mjs): forest 16 bars, cave 18 bars (3/4),
// boss 24 bars on a 96-beat/40 s grid.
const LOOP_BARS = {
  bgm_forest: { bars: 16, barSamples: 2 * SR },
  bgm_cave: { bars: 18, barSamples: 2 * SR },
  bgm_boss: { bars: 24, barSamples: Math.round((40 / 24) * SR) },
  bgm_gameover: { bars: 12, barSamples: 2 * SR },
};

const failures = [];
let passed = 0;

function fail(name, msg) {
  failures.push(`${name}: ${msg}`);
  console.error(`FAIL ${name} — ${msg}`);
}

function parseHeader(name, buf) {
  if (buf.length < 44) throw new Error(`file too small (${buf.length} B)`);
  const h = {
    riff: buf.toString('ascii', 0, 4),
    riffSize: buf.readUInt32LE(4),
    wave: buf.toString('ascii', 8, 12),
    fmt: buf.toString('ascii', 12, 16),
    fmtSize: buf.readUInt32LE(16),
    audioFormat: buf.readUInt16LE(20),
    channels: buf.readUInt16LE(22),
    sampleRate: buf.readUInt32LE(24),
    byteRate: buf.readUInt32LE(28),
    blockAlign: buf.readUInt16LE(32),
    bits: buf.readUInt16LE(34),
    data: buf.toString('ascii', 36, 40),
    dataSize: buf.readUInt32LE(40),
  };
  if (h.riff !== 'RIFF' || h.wave !== 'WAVE') throw new Error(`bad RIFF/WAVE magic (${h.riff}/${h.wave})`);
  if (h.riffSize !== buf.length - 8) throw new Error(`RIFF size ${h.riffSize} != file size - 8 (${buf.length - 8})`);
  if (h.fmt !== 'fmt ' || h.fmtSize !== 16) throw new Error(`bad fmt chunk (${h.fmt}, ${h.fmtSize})`);
  if (h.audioFormat !== 1) throw new Error(`not PCM (format ${h.audioFormat})`);
  if (h.channels !== 1) throw new Error(`not mono (${h.channels} channels)`);
  if (h.sampleRate !== SR) throw new Error(`sample rate ${h.sampleRate} != ${SR}`);
  if (h.byteRate !== SR * 2) throw new Error(`byte rate ${h.byteRate} != ${SR * 2}`);
  if (h.blockAlign !== 2 || h.bits !== 16) throw new Error(`not 16-bit (blockAlign ${h.blockAlign}, bits ${h.bits})`);
  if (h.data !== 'data') throw new Error(`data chunk not at offset 36 (${h.data})`);
  if (h.dataSize !== buf.length - 44) throw new Error(`data size ${h.dataSize} != file size - 44 (${buf.length - 44})`);
  if (h.dataSize % 2 !== 0) throw new Error('odd data size for 16-bit PCM');
  return h;
}

function checkFile(spec) {
  const file = path.join(OUT_DIR, `${spec.name}.wav`);
  if (!existsSync(file)) {
    fail(spec.name, 'file does not exist');
    return null;
  }
  const buf = readFileSync(file);
  let h;
  try {
    h = parseHeader(spec.name, buf);
  } catch (e) {
    fail(spec.name, e.message);
    return null;
  }

  const samples = h.dataSize / 2;
  const expectedSamples = Math.round(spec.dur * SR);
  try {
    if (samples !== expectedSamples) throw new Error(`sample count ${samples} != expected ${expectedSamples}`);
    const dur = samples / SR;
    if (Math.abs(dur - spec.dur) > 1 / SR + 1e-9) throw new Error(`duration ${dur}s != expected ${spec.dur}s`);

    // stats on the 16-bit samples
    let sumSq = 0;
    let peak = 0;
    let clipped = 0;
    let nonZero = 0;
    let prev = 0;
    const absSteps = new Float64Array(samples);
    for (let i = 0; i < samples; i++) {
      const v = buf.readInt16LE(44 + i * 2) / 32768;
      sumSq += v * v;
      const a = Math.abs(v);
      if (a > peak) peak = a;
      if (a >= 0.999) clipped++;
      if (v !== 0) nonZero++;
      absSteps[i] = Math.abs(v - prev);
      prev = v;
    }
    const rms = Math.sqrt(sumSq / samples);
    const first = buf.readInt16LE(44) / 32768;
    const last = buf.readInt16LE(44 + (samples - 1) * 2) / 32768;

    if (nonZero < samples * 0.25) throw new Error(`mostly silent (${nonZero}/${samples} non-zero samples)`);
    if (rms <= 0.01) throw new Error(`RMS too low (${rms.toFixed(4)}) — effectively silent`);
    if (!(rms < 0.5)) throw new Error(`RMS ${rms.toFixed(4)} >= 0.5`);
    if (clipped > 0) throw new Error(`${clipped} clipped samples`);
    if (peak > 1) throw new Error(`peak ${peak} > 1`);

    const details = [];
    if (!spec.loop) {
      if (spec.dur < 0.08 || spec.dur > 0.5) throw new Error(`SFX duration ${spec.dur}s outside 0.08-0.5s`);
      // one-shots must not click at the cut: start near zero and end near zero
      if (Math.abs(first) > 0.01) throw new Error(`SFX starts at ${first.toFixed(4)} (click risk)`);
      if (Math.abs(last) > 0.02) throw new Error(`SFX ends at ${last.toFixed(4)} (click risk)`);
    } else {
      // seamless loop: sample step across the seam must be no larger than ordinary
      // sample-to-sample steps inside the loop
      absSteps.sort();
      const p999 = absSteps[Math.min(samples - 1, Math.floor(samples * 0.999))];
      const seam = Math.abs(first - last);
      if (seam > 0.02) throw new Error(`loop seam step ${seam.toFixed(5)} > 0.02`);
      if (seam > p999) throw new Error(`loop seam step ${seam.toFixed(5)} larger than in-loop p99.9 step ${p999.toFixed(5)}`);
      const bar = LOOP_BARS[spec.name];
      if (!bar) throw new Error('no bar contract for loop');
      if (samples % bar.barSamples !== 0) throw new Error(`loop length ${samples} samples is not a multiple of bar length ${bar.barSamples}`);
      if (samples / bar.barSamples !== bar.bars) throw new Error(`loop has ${samples / bar.barSamples} bars, expected ${bar.bars}`);
      details.push(`seam ${seam.toFixed(5)} (p99.9 step ${p999.toFixed(5)}), ${bar.bars} bars`);
    }

    passed++;
    console.log(
      `PASS ${spec.name}.wav — ${samples} samples, ${(samples / SR).toFixed(3)} s, rms ${rms.toFixed(3)}, ` +
        `peak ${peak.toFixed(3)}, ${buf.length} B${details.length ? ', ' + details.join(', ') : ''}`,
    );
    return { name: spec.name, samples, bytes: buf.length };
  } catch (e) {
    fail(spec.name, e.message);
    return null;
  }
}

function main() {
  const expectedNames = SOUND_SPECS.map((s) => `${s.name}.wav`).sort();
  console.log(`checking ${SOUND_SPECS.length} files in ${OUT_DIR}`);

  // directory must contain exactly the contracted set
  const actualNames = readdirSync(OUT_DIR).filter((f) => f.endsWith('.wav')).sort();
  const missing = expectedNames.filter((n) => !actualNames.includes(n));
  const extra = actualNames.filter((n) => !expectedNames.includes(n));
  if (missing.length) fail('directory', `missing files: ${missing.join(', ')}`);
  if (extra.length) fail('directory', `unexpected .wav files: ${extra.join(', ')}`);

  const files = [];
  for (const spec of SOUND_SPECS) files.push(checkFile(spec));
  const ok = files.filter(Boolean);

  // determinism: re-render into a temp dir and compare bytes with the committed output
  const tmp = mkdtempSync(path.join(os.tmpdir(), 'hutan-audio-test-'));
  try {
    synthesizeAll(tmp);
    let identical = 0;
    for (const spec of SOUND_SPECS) {
      const a = readFileSync(path.join(OUT_DIR, `${spec.name}.wav`));
      const b = readFileSync(path.join(tmp, `${spec.name}.wav`));
      if (a.equals(b)) identical++;
      else fail(`determinism:${spec.name}`, 're-render differs from committed file');
    }
    if (identical === SOUND_SPECS.length) {
      passed++;
      console.log(`PASS determinism — ${identical}/${SOUND_SPECS.length} files byte-identical on re-render`);
    }
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }

  // sizes: header 44 B + 2 B per sample. The exact byte total is a hard invariant; the
  // plan's "< 4 MB" goal is reported for visibility (16-bit/44.1 kHz mono for the 108 s of
  // BGM alone is 9,525,600 B, so < 4 MB is not reachable under the format/duration contract).
  if (ok.length === SOUND_SPECS.length) {
    const totalSamples = ok.reduce((a, f) => a + f.samples, 0);
    const totalBytes = ok.reduce((a, f) => a + f.bytes, 0);
    const expectedBytes = 44 * ok.length + 2 * totalSamples;
    const minBgmBytes = (32 + 36 + 40) * SR * 2;
    if (totalBytes === expectedBytes) {
      passed++;
      console.log(
        `PASS total size — ${totalBytes} B (${(totalBytes / 1048576).toFixed(2)} MiB, ` +
          `${(totalBytes / 1e6).toFixed(2)} MB) = 44 B header + 2 B/sample for ${totalSamples} samples`,
      );
      console.log(
        `INFO plan < 4 MB budget: infeasible with 16-bit 44.1 kHz mono — BGM PCM alone is ${minBgmBytes} B ` +
          `(${(minBgmBytes / 1048576).toFixed(2)} MiB) for 108 s; see task-7-report.md`,
      );
      if (totalBytes >= 4 * 1024 * 1024) {
        console.log('INFO total exceeds 4 MiB as arithmetic requires; format/durations kept per contract');
      }
    } else {
      fail('total', `byte total ${totalBytes} != header + sample bytes ${expectedBytes}`);
    }
  }

  const total = passed + failures.length;
  if (failures.length) {
    console.error(`\nFAILED — ${failures.length} failure(s), ${passed} passed`);
    for (const f of failures) console.error(`  - ${f}`);
    process.exitCode = 1;
  } else {
    console.log(`\nPASS — ${passed} checks, 0 failures (${SOUND_SPECS.length} wav files)`);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
