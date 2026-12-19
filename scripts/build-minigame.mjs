import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { build, buildSync } from 'esbuild';
import { createRequire } from 'node:module';

const rootDir = process.cwd();
const outDir = path.join(rootDir, 'minigame');
const artSrcDir = path.join(rootDir, 'public', 'assets', 'art');
const artOutDir = path.join(outDir, 'assets', 'art');

fs.mkdirSync(artOutDir, { recursive: true });

const CHROME_CANDIDATES = [
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Chromium.app/Contents/MacOS/Chromium',
];

function findChrome() {
  return CHROME_CANDIDATES.find((p) => fs.existsSync(p)) ?? null;
}

function renderHtmlWithChrome(chromePath, html, pngPath, width, height) {
  const tmpHtml = `/tmp/nb_svg_render_${process.pid}.html`;
  fs.writeFileSync(tmpHtml, html);
  execFileSync(
    chromePath,
    [
      '--headless=new',
      '--disable-gpu',
      '--hide-scrollbars',
      '--default-background-color=00000000',
      `--window-size=${width},${height}`,
      '--force-device-scale-factor=1',
      `--screenshot=${pngPath}`,
      `file://${tmpHtml}`,
    ],
    { stdio: 'ignore' },
  );
  try {
    fs.unlinkSync(tmpHtml);
  } catch {
    // ignore cleanup error
  }
}

function renderSvgWithChrome(chromePath, svgPath, pngPath, size) {
  const svg = fs.readFileSync(svgPath, 'utf8');
  const html = `<!doctype html><html><body style="margin:0;padding:0;background:transparent;overflow:hidden;width:${size}px;height:${size}px;display:flex;align-items:center;justify-content:center">${svg.replace(
    '<svg',
    `<svg style="width:${size}px;height:${size}px;display:block"`,
  )}</body></html>`;
  renderHtmlWithChrome(chromePath, html, pngPath, size, size);
}

function buildEmblemAtlas(chromePath, force) {
  const emblemSrc = path.join(rootDir, 'src', 'render', 'emblems.ts');
  const atlasOut = path.join(artOutDir, 'emblem_atlas.png');
  if (!chromePath || !fs.existsSync(emblemSrc) || !needsRebuild(emblemSrc, atlasOut, force)) {
    return;
  }
  const compiled = buildSync({
    entryPoints: [emblemSrc],
    bundle: true,
    write: false,
    format: 'cjs',
    platform: 'node',
  });
  const mod = { exports: {} };
  const fn = new Function('exports', 'require', 'module', compiled.outputFiles[0].text);
  fn(mod.exports, createRequire(import.meta.url), mod);
  const { EMBLEM_IDS, EMBLEM_ATLAS_COLS, EMBLEM_ATLAS_CELL, getEmblemSvgBody } = mod.exports;
  const rows = Math.ceil(EMBLEM_IDS.length / EMBLEM_ATLAS_COLS);
  const width = EMBLEM_ATLAS_COLS * EMBLEM_ATLAS_CELL;
  const height = rows * EMBLEM_ATLAS_CELL;
  const cells = EMBLEM_IDS.map((id, i) => {
    const col = i % EMBLEM_ATLAS_COLS;
    const row = Math.floor(i / EMBLEM_ATLAS_COLS);
    const scale = EMBLEM_ATLAS_CELL / 64;
    return `<g transform="translate(${col * EMBLEM_ATLAS_CELL} ${row * EMBLEM_ATLAS_CELL}) scale(${scale})">${getEmblemSvgBody(id)}</g>`;
  }).join('');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" stroke-linejoin="round" stroke-linecap="round">${cells}</svg>`;
  const html = `<!doctype html><html><body style="margin:0;padding:0;background:transparent;overflow:hidden;width:${width}px;height:${height}px">${svg}</body></html>`;
  renderHtmlWithChrome(chromePath, html, atlasOut, width, height);
}

function needsRebuild(src, dst, force) {
  if (force || !fs.existsSync(dst)) return true;
  return fs.statSync(src).mtimeMs > fs.statSync(dst).mtimeMs;
}

// 1. Export 512x512 PNG avatar & transparent RGBA PNG art sprites
function ensurePngAssets() {
  const force = process.argv.includes('--force-assets');
  const chrome = findChrome();

  const iconSvg = path.join(rootDir, 'public', 'icon.svg');
  const iconOut = path.join(outDir, 'icon-512.png');
  const pubIconOut = path.join(rootDir, 'public', 'icon-512.png');

  if (chrome && fs.existsSync(iconSvg) && needsRebuild(iconSvg, iconOut, force)) {
    renderSvgWithChrome(chrome, iconSvg, iconOut, 512);
    fs.copyFileSync(iconOut, pubIconOut);
  }

  const bgSrc = path.join(artSrcDir, 'arena_court.jpg');
  if (fs.existsSync(bgSrc)) {
    fs.copyFileSync(bgSrc, path.join(artOutDir, 'arena_court.jpg'));
  }

  if (chrome && fs.existsSync(artSrcDir)) {
    const svgs = fs.readdirSync(artSrcDir).filter((f) => f.endsWith('.svg'));
    for (const f of svgs) {
      const dst = path.join(artOutDir, f.replace(/\.svg$/, '.png'));
      // WeChat paints animated hero portraits directly in heroArt.ts; skip redundant hero bitmaps.
      if (f.startsWith('hero_')) {
        if (fs.existsSync(dst)) fs.unlinkSync(dst);
        continue;
      }
      const src = path.join(artSrcDir, f);
      if (needsRebuild(src, dst, force)) {
        const size = f === 'mob_boss.svg' ? 288 : f.startsWith('equip_') ? 128 : 192;
        renderSvgWithChrome(chrome, src, dst, size);
      }
    }
  }
}

const cohesionBuild = process.argv.includes('--cohesion-preview') && !process.argv.includes('--trial');
const socialBuild = process.argv.includes('--wechat-social');
const siegeBuild = process.argv.includes('--protocol-siege');
if (siegeBuild && !cohesionBuild) throw new Error('--protocol-siege requires --cohesion-preview.');
if (socialBuild && !cohesionBuild) throw new Error('--wechat-social requires --cohesion-preview (no trial or live migration).');
if (!cohesionBuild) ensurePngAssets();

const audioOutDir = path.join(outDir, 'assets', 'audio');
fs.mkdirSync(audioOutDir, { recursive: true });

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

// 1b. Synthesize 44.1 kHz BGM (m4a via afconvert) & 9 crisp 44.1 kHz PCM WAV SFX
function ensureAudioAssets(force) {
  const SR = 44100;
  const selfScript = path.join(rootDir, 'scripts', 'build-minigame.mjs');
  const afconvertBin = '/usr/bin/afconvert';
  const hasAfconvert = fs.existsSync(afconvertBin);
  const bgmDst = path.join(audioOutDir, hasAfconvert ? 'bgm.m4a' : 'bgm.wav');

  const sfxFiles = [
    'sfx_click.wav',
    'sfx_hit_1.wav',
    'sfx_hit_2.wav',
    'sfx_hit_3.wav',
    'sfx_destroy.wav',
    'sfx_bomb.wav',
    'sfx_laser.wav',
    'sfx_pickup.wav',
    'sfx_overdrive.wav',
  ];

  const allExist = [bgmDst, ...sfxFiles.map((f) => path.join(audioOutDir, f))].every(
    (dst) => !needsRebuild(selfScript, dst, force),
  );
  if (allExist) return;

  // BGM: 16s seamless 120 BPM neon pentatonic synth-pop loop (or 8s WAV fallback)
  const bgmSec = hasAfconvert ? 16 : 8;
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

  if (hasAfconvert) {
    const tmpWav = `/tmp/nb_bgm_${process.pid}.wav`;
    writePcmWav(tmpWav, bgmBuf, SR);
    try {
      execFileSync(afconvertBin, ['-f', 'm4af', '-d', 'aac', '-b', '64000', tmpWav, bgmDst], {
        stdio: 'ignore',
      });
    } finally {
      try {
        fs.unlinkSync(tmpWav);
      } catch {
        // ignore cleanup error
      }
    }
  } else {
    writePcmWav(bgmDst, bgmBuf, SR);
  }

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

if (!cohesionBuild) ensureAudioAssets(process.argv.includes('--force-assets'));
if (cohesionBuild) {
  // Don't build a playtest that silently omits one of the original songs.
  for(let n=1;n<=10;n++){
    const file=path.join(audioOutDir,'nb-'+String(n).padStart(2,'0')+'.m4a');
    if(!fs.existsSync(file)||fs.statSync(file).size<30_000)
      throw new Error('Missing original game score asset: '+path.basename(file));
  }
}


// 2. Bundle src/minigame/main.ts -> minigame/game.js (ES2018 IIFE, zero DOM/eval)
await build({
  entryPoints: [path.join(rootDir, 'src', 'minigame', 'main.ts')],
  outfile: path.join(outDir, 'game.js'),
  bundle: true,
  format: 'iife',
  target: ['es2018'],
  platform: 'browser',
  minify: true,
  sourcemap: false,
  define: {
    __WX_TRIAL__: JSON.stringify(process.argv.includes('--trial')),
    __WX_COHESION__: JSON.stringify(cohesionBuild),
    __WX_SOCIAL__: JSON.stringify(socialBuild),
    __WX_SIEGE__: JSON.stringify(siegeBuild),
    'process.env.NODE_ENV': '"production"',
  },
});

// 3. Copy WeChat openDataContext friend leaderboard script
const openDataSrc = path.join(rootDir, 'src', 'minigame', 'openDataContext.js');
const openDataOutDir = path.join(outDir, 'openDataContext');
if (socialBuild) {
  await build({entryPoints:[path.join(rootDir,'src','minigame','openDataFriends.ts')],
    outfile:path.join(openDataOutDir,'index.js'),bundle:true,format:'iife',target:['es2018'],platform:'browser',minify:true});
} else if (fs.existsSync(openDataSrc)) {
  fs.mkdirSync(openDataOutDir, { recursive: true });
  fs.copyFileSync(openDataSrc, path.join(openDataOutDir, 'index.js'));
}

// 4. Write game.json & project.config.json (preserve user's bound appid if already edited)
const gameJson = {
  deviceOrientation: 'portrait',
  showStatusBar: false,
  resizable: true,
  openDataContext: 'openDataContext',
};
fs.writeFileSync(path.join(outDir, 'game.json'), JSON.stringify(gameJson, null, 2) + '\n');

const projPath = path.join(outDir, 'project.config.json');
let existingAppId = 'touristappid';
if (fs.existsSync(projPath)) {
  try {
    const parsed = JSON.parse(fs.readFileSync(projPath, 'utf8'));
    if (typeof parsed.appid === 'string' && parsed.appid.trim()) {
      existingAppId = parsed.appid.trim();
    }
  } catch {
    // Keep default touristappid
  }
}

const projectConfig = {
  description: '霓虹爆裂 微信小游戏工程',
  setting: {
    urlCheck: true,
    es6: true,
    enhance: true,
    postcss: false,
    minified: true,
    newFeature: true,
    babelSetting: {
      ignore: [],
      disablePlugins: [],
      outputPath: '',
    },
  },
  compileType: 'game',
  libVersion: '3.4.0',
  appid: existingAppId,
  projectname: 'neon-burst-minigame',
  packOptions: {
    ignore: [
      { value: '.weixin-minigame-helper', type: 'folder' },
      { value: 'icon-512.png', type: 'file' },
    ],
  },
  condition: {},
};
fs.writeFileSync(projPath, JSON.stringify(projectConfig, null, 2) + '\n');

const stat = fs.statSync(path.join(outDir, 'game.js'));
console.log(
  `Built WeChat Minigame package -> ${outDir} (game.js: ${(stat.size / 1024).toFixed(1)} KB)`,
);
