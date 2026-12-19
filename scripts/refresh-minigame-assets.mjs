import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { execFileSync } from 'node:child_process';
import { baseAssets, validateAsset } from './factory/assets.mjs';

// Authoring only. A failed renderer or encoder must leave the versioned masters intact.
export function refreshAssets() {
  const chrome = [
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
  ].find(file => fs.existsSync(file));
  assert(chrome && fs.existsSync('/usr/bin/afconvert'), 'Asset refresh requires Chrome or Chromium and macOS afconvert');
  fs.mkdirSync('.factory', { recursive: true });
  const stage = fs.mkdtempSync(path.resolve('.factory', '.assets-'));
  try {
    fs.mkdirSync(path.join(stage, 'assets/art'), { recursive: true });
    fs.mkdirSync(path.join(stage, 'assets/audio'));
    renderSprite(chrome, stage, 'public/icon.svg', 'icon-512.png', 512);
    for (const file of baseAssets) {
      if (file.endsWith('.png')) {
        const size = file.endsWith('/mob_boss.png') ? 288 : file.includes('/equip_') ? 128 : 192;
        renderSprite(chrome, stage, 'public/' + file.replace(/\.png$/, '.svg'), file, size);
      } else if (file.endsWith('.jpg')) {
        fs.copyFileSync('public/' + file, path.join(stage, file));
      }
    }
    generateAudio(stage);
    const updated = [...baseAssets, 'icon-512.png'];
    for (const file of updated) validateAsset(file, fs.readFileSync(path.join(stage, file)));
    for (const file of updated) {
      const target = path.join('minigame', file);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.renameSync(path.join(stage, file), target);
    }
  } finally {
    fs.rmSync(stage, { recursive: true, maxRetries: 3 });
  }
}

function renderSprite(chrome, stage, source, file, size) {
  const svg = fs.readFileSync(source, 'utf8');
  const html = path.join(stage, 'sprite.html');
  const png = path.join(stage, file);
  fs.writeFileSync(html, `<!doctype html><style>body{margin:0;overflow:hidden}svg{display:block;width:${size}px;height:${size}px}</style>${svg}`);
  execFileSync(chrome, [
    '--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run', '--disable-background-networking',
    '--default-background-color=00000000', '--force-device-scale-factor=1',
    '--user-data-dir=' + path.join(stage, 'chrome'), '--window-size=' + size + ',' + size,
    '--screenshot=' + png, pathToFileURL(html).href,
  ], { stdio: 'pipe', timeout: 30000 });
  const image = fs.readFileSync(png);
  assert(image.readUInt32BE(16) === size && image.readUInt32BE(20) === size, file + ' has incorrect dimensions');
}

function writePcmWav(filePath, samples, sampleRate = 44100) {
  const numSamples = samples.length;
  const dataBytes = numSamples * 2;
  const buf = Buffer.alloc(44 + dataBytes);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + dataBytes, 4);
  buf.write('WAVE', 8);
  buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16); // PCM fmt chunk size
  buf.writeUInt16LE(1, 20); // PCM format
  buf.writeUInt16LE(1, 22); // Mono
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 2, 28); // ByteRate
  buf.writeUInt16LE(2, 32); // BlockAlign
  buf.writeUInt16LE(16, 34); // BitsPerSample
  buf.write('data', 36);
  buf.writeUInt32LE(dataBytes, 40);
  for (let i = 0; i < numSamples; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    buf.writeInt16LE(Math.round(clamped * 32767), 44 + i * 2);
  }
  fs.writeFileSync(filePath, buf);
}

function triWave(phase) {
  const p = phase - Math.floor(phase);
  return 4 * Math.abs(p - 0.5) - 1;
}

function sawWave(phase) {
  const p = phase - Math.floor(phase);
  return 2 * p - 1;
}

function addSweptNote(buf, sampleRate, startSec, durSec, f0, f1, waveType, peakGain) {
  const startIdx = Math.max(0, Math.floor(startSec * sampleRate));
  const len = Math.floor(durSec * sampleRate);
  const atk = Math.max(1, Math.floor(Math.min(0.006, durSec * 0.15) * sampleRate));
  let phase = 0;
  for (let i = 0; i < len; i++) {
    const idx = startIdx + i;
    if (idx >= buf.length) break;
    const t = i / len;
    const freq = f0 === f1 ? f0 : f0 * Math.pow(f1 / f0, t);
    phase += freq / sampleRate;
    const env = i < atk ? i / atk : Math.pow(1 - (i - atk) / Math.max(1, len - atk), 1.6);
    let sample = 0;
    if (waveType === 'triangle') sample = triWave(phase);
    else if (waveType === 'sawtooth') sample = sawWave(phase);
    else sample = Math.sin(phase * Math.PI * 2);
    buf[idx] += sample * env * peakGain;
  }
}

function normalizeTarget(buf, targetPeak = 0.85) {
  let maxAbs = 0;
  for (let i = 0; i < buf.length; i++) {
    const a = Math.abs(buf[i]);
    if (a > maxAbs) maxAbs = a;
  }
  if (maxAbs > 1e-6) {
    const scale = targetPeak / maxAbs;
    for (let i = 0; i < buf.length; i++) buf[i] *= scale;
  }
  return buf;
}

function generateAudio(stage) {
  const audioOutDir = path.join(stage, 'assets/audio');
  const SR = 44100;
  const bgmSec = 16;
  const bgmBuf = new Float32Array(SR * bgmSec);
  const chords = [
    [261.63, 329.63, 392.0, 493.88, 523.25], // Cmaj7
    [220.0, 261.63, 329.63, 392.0, 440.0],   // Am7
    [174.61, 220.0, 261.63, 329.63, 392.0],  // Fmaj9
    [196.0, 246.94, 293.66, 329.63, 392.0],  // G6
  ];
  const bassNotes = [130.81, 110.0, 87.31, 98.0];
  const arpPattern = [0, 1, 2, 4, 3, 2, 1, 2];
  const stepDur = 0.25; // 8 steps per 2s chord = 16s for 8 bars
  const totalSteps = Math.floor(bgmSec / stepDur);

  // Deterministic PRNG for soft hi-hat texture
  let seed = 1337;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return (seed / 0xffffffff) * 2 - 1;
  };

  for (let s = 0; s < totalSteps; s++) {
    const chordIdx = Math.floor(s / 8) % chords.length;
    const arpFreq = chords[chordIdx][arpPattern[s % arpPattern.length]];
    const tStart = s * stepDur;
    addSweptNote(bgmBuf, SR, tStart, 0.23, arpFreq, arpFreq, 'triangle', 0.22);

    // Warm sub-bass on quarter notes
    if (s % 2 === 0) {
      const bFreq = bassNotes[chordIdx];
      addSweptNote(bgmBuf, SR, tStart, 0.44, bFreq, bFreq, 'sine', 0.28);
    }

    // Soft off-beat filtered noise hi-hat pulse
    if (s % 2 === 1) {
      const hatStart = Math.floor(tStart * SR);
      const hatLen = Math.floor(0.055 * SR);
      let lp = 0;
      let prev = 0;
      for (let i = 0; i < hatLen; i++) {
        const idx = hatStart + i;
        if (idx >= bgmBuf.length) break;
        const n = rand();
        const hp = n - prev * 0.85;
        prev = n;
        lp = lp * 0.4 + hp * 0.6;
        const env = Math.pow(1 - i / hatLen, 2.8);
        bgmBuf[idx] += lp * env * 0.06;
      }
    }
  }

  // Smooth tiny 8ms fade at seam so loop boundaries are strictly zero-crossing
  const seamSamples = Math.floor(0.008 * SR);
  for (let i = 0; i < seamSamples; i++) {
    const k = i / seamSamples;
    bgmBuf[i] *= k;
    bgmBuf[bgmBuf.length - 1 - i] *= k;
  }
  normalizeTarget(bgmBuf, 0.501); // -6 dB peak

  const tmpWav = path.join(stage, 'bgm.wav');
  writePcmWav(tmpWav, bgmBuf, SR);
  execFileSync('/usr/bin/afconvert', ['-f', 'm4af', '-d', 'aac', '-b', '64000',
    tmpWav, path.join(audioOutDir, 'bgm.m4a')], { timeout: 30000 });

  // 1) sfx_click.wav (0.05s triangle chirp 760 -> 1120 Hz, 22.05 kHz compact fallback)
  const SFX_SR = 22050;
  {
    const buf = new Float32Array(Math.floor(SFX_SR * 0.05));
    addSweptNote(buf, SFX_SR, 0, 0.048, 760, 1120, 'triangle', 0.75);
    writePcmWav(path.join(audioOutDir, 'sfx_click.wav'), normalizeTarget(buf, 0.8), SFX_SR);
  }

  // 2-4) sfx_hit_1..3.wav (0.08s C5 / E5 / A5 chimes)
  for (const [fname, freq] of [
    ['sfx_hit_1.wav', 523.25],
    ['sfx_hit_2.wav', 659.25],
    ['sfx_hit_3.wav', 880.0],
  ]) {
    const buf = new Float32Array(Math.floor(SFX_SR * 0.08));
    addSweptNote(buf, SFX_SR, 0, 0.078, freq, freq * 1.01, 'triangle', 0.65);
    addSweptNote(buf, SFX_SR, 0, 0.072, freq * 2, freq * 2, 'sine', 0.25);
    writePcmWav(path.join(audioOutDir, fname), normalizeTarget(buf, 0.82), SFX_SR);
  }

  // 5) sfx_destroy.wav (0.14s pop + bright triad harmonic chime)
  {
    const buf = new Float32Array(Math.floor(SFX_SR * 0.14));
    addSweptNote(buf, SFX_SR, 0, 0.12, 587.33, 620, 'triangle', 0.6);
    addSweptNote(buf, SFX_SR, 0.012, 0.12, 880.0, 880.0, 'sine', 0.45);
    addSweptNote(buf, SFX_SR, 0.025, 0.11, 1174.66, 1174.66, 'sine', 0.4);
    writePcmWav(path.join(audioOutDir, 'sfx_destroy.wav'), normalizeTarget(buf, 0.85), SFX_SR);
  }

  // 6) sfx_bomb.wav (0.28s sub-bass 130 -> 32 Hz + bandpassed noise burst)
  {
    const buf = new Float32Array(Math.floor(SFX_SR * 0.28));
    addSweptNote(buf, SFX_SR, 0, 0.27, 130, 32, 'sine', 0.85);
    let lp = 0;
    let bp = 0;
    for (let i = 0; i < buf.length; i++) {
      const n = rand();
      const t = i / buf.length;
      const alpha = 0.25 - 0.18 * t;
      lp += alpha * (n - lp);
      bp += 0.55 * (lp - bp);
      const env = Math.pow(1 - t, 1.8);
      buf[i] += (lp - bp * 0.4) * env * 0.7;
    }
    writePcmWav(path.join(audioOutDir, 'sfx_bomb.wav'), normalizeTarget(buf, 0.9), SFX_SR);
  }

  // 7) sfx_laser.wav (0.15s sawtooth downward zap 1100 -> 240 Hz)
  {
    const buf = new Float32Array(Math.floor(SFX_SR * 0.15));
    addSweptNote(buf, SFX_SR, 0, 0.145, 1100, 240, 'sawtooth', 0.55);
    addSweptNote(buf, SFX_SR, 0, 0.14, 1100, 240, 'sine', 0.45);
    writePcmWav(path.join(audioOutDir, 'sfx_laser.wav'), normalizeTarget(buf, 0.84), SFX_SR);
  }

  // 8) sfx_pickup.wav (0.16s E5 -> A5 rising two-note chime)
  {
    const buf = new Float32Array(Math.floor(SFX_SR * 0.16));
    addSweptNote(buf, SFX_SR, 0, 0.085, 659.25, 659.25, 'sine', 0.65);
    addSweptNote(buf, SFX_SR, 0.055, 0.10, 880.0, 885.0, 'triangle', 0.75);
    writePcmWav(path.join(audioOutDir, 'sfx_pickup.wav'), normalizeTarget(buf, 0.85), SFX_SR);
  }

  // 9) sfx_overdrive.wav (0.42s shimmering C5-E5-G5-C6 arpeggio swell)
  {
    const buf = new Float32Array(Math.floor(SFX_SR * 0.42));
    const notes = [523.25, 659.25, 783.99, 1046.5];
    for (let i = 0; i < notes.length; i++) {
      const start = i * 0.045;
      addSweptNote(buf, SFX_SR, start, 0.36 - start * 0.5, notes[i], notes[i] * 1.005, 'triangle', 0.5);
      addSweptNote(buf, SFX_SR, start + 0.01, 0.32 - start * 0.5, notes[i] * 2, notes[i] * 2, 'sine', 0.25);
    }
    writePcmWav(path.join(audioOutDir, 'sfx_overdrive.wav'), normalizeTarget(buf, 0.88), SFX_SR);
  }
}
