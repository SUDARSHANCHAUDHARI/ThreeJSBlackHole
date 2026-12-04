// Measures the sky cube map in linear light and checks SKY_GAIN against it.
//
// SKY_GAIN was set without measuring, and a reviewer suspected the photo was near-black behind the
// hole, which would make the lensing invisible. The mean luminance of a star field is low by nature --
// most of it is empty space -- so a mean on its own settles nothing. What matters is where the stars
// land after the page's exposure and tone mapping, and whether they clear the bloom threshold.
//
// Decoding a JPEG needs a decoder, and there is none here, so this uses macOS `sips` to write each
// face out as a small 24-bit BMP, which is trivial to parse. The sRGB bytes are converted to linear
// here rather than averaged as-is, because averaging gamma-encoded values is not a luminance.
//
// Usage, from checks/: node sky-gain-check.mjs [../index.html] [--control]
// --control pretends the gain is 32, which pushes the brightest stars far past clipping, and must fail.
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';

const pageArg = process.argv.slice(2).find((a) => !a.startsWith('--'));
const pagePath = pageArg ? pageArg : new URL('../index.html', import.meta.url).pathname;
const src = readFileSync(pagePath, 'utf8');
const control = process.argv.includes('--control');

const gain = control ? 32 : Number(src.match(/const float SKY_GAIN = ([\d.]+);/)[1]);
const exposure = Number(src.match(/toneMappingExposure = ([\d.]+)/)[1]);
// SKY_FACES is built from a template in the page, so read both halves rather than guessing filenames.
const facesM = src.match(/const SKY_FACES = \[([^\]]+)\]\.map\(\(f\) => `([^`]+)`\);/);
assert.ok(facesM, 'SKY_FACES not found in the page in the form this check reads');
const faceKeys = [...facesM[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
const faceFiles = faceKeys.map((k) => facesM[2].replace('${f}', k));
assert.equal(faceFiles.length, 6, `expected six cube faces named in the page, found ${faceFiles.length}`);
const bloomThreshold = Number(src.match(/new UnrealBloomPass\(new THREE\.Vector2\(\d+, \d+\), [\d.]+, [\d.]+, ([\d.]+)\)/)[1]);
assert.ok(src.includes('THREE.ACESFilmicToneMapping'), 'the page is no longer ACES tone mapped; re-derive the figures below');

const srgbToLinear = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
// three.js's ACESFilmicToneMapping, the RRTAndODTFit curve it uses, on a single channel.
const aces = (v) => {
  const a = v * (v + 0.0245786) - 0.000090537;
  const b = v * (0.983729 * v + 0.432951) + 0.238081;
  return Math.max(0, Math.min(1, a / b));
};

const texDir = join(dirname(pagePath), 'textures');
const work = mkdtempSync(join(tmpdir(), 'skygain-'));
let meanLo = Infinity, meanHi = -Infinity, peak = 0;
try {
  for (const file of faceFiles) {
    const bmp = join(work, `${file}.bmp`);
    execFileSync('/usr/bin/sips', ['-s', 'format', 'bmp', '-z', '64', '64', join(texDir, file), '--out', bmp], { stdio: 'ignore' });
    const b = readFileSync(bmp);
    assert.equal(b.toString('latin1', 0, 2), 'BM', `${file}: sips did not write a BMP`);
    const off = b.readUInt32LE(10);
    assert.equal(b.readUInt16LE(28), 24, `${file}: expected a 24-bit BMP`);
    const w = b.readInt32LE(18), h = Math.abs(b.readInt32LE(22));
    const rowBytes = Math.ceil((w * 3) / 4) * 4;
    let sum = 0, facePeak = 0;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = off + y * rowBytes + x * 3;      // BGR
        const lum = 0.2126 * srgbToLinear(b[i + 2] / 255) + 0.7152 * srgbToLinear(b[i + 1] / 255) + 0.0722 * srgbToLinear(b[i] / 255);
        sum += lum;
        facePeak = Math.max(facePeak, lum);
      }
    }
    const mean = sum / (w * h);
    meanLo = Math.min(meanLo, mean);
    meanHi = Math.max(meanHi, mean);
    peak = Math.max(peak, facePeak);
    console.log(`${file}  mean ${mean.toExponential(3)}  brightest ${facePeak.toExponential(3)}`);
  }
} finally {
  rmSync(work, { recursive: true, force: true });
}

const shown = (lin) => aces(lin * gain * exposure);
const eightBit = (lin) => Math.round(shown(lin) ** (1 / 2.2) * 255);
console.log(`\nSKY_GAIN ${gain}, exposure ${exposure}, ACES, bloom threshold ${bloomThreshold}`);
console.log(`  emptiest face mean ${meanLo.toExponential(3)} -> ${eightBit(meanLo)}/255`);
console.log(`  brightest face mean ${meanHi.toExponential(3)} -> ${eightBit(meanHi)}/255`);
console.log(`  brightest star ${peak.toExponential(3)} -> ${eightBit(peak)}/255, linear ${(peak * gain * exposure).toFixed(3)}${peak * gain * exposure > bloomThreshold ? ', clears the bloom threshold' : ', does NOT bloom'}`);

// The premise of the finding: is the sky actually uniformly near-black?
assert.ok(meanHi / meanLo > 10, `the faces differ by only ${(meanHi / meanLo).toFixed(1)}x; this check assumes a star field with a bright band`);
// The stars must read, which is what makes the lensing visible at all.
assert.ok(eightBit(peak) > 120, `the brightest star shows as only ${eightBit(peak)}/255, so the sky really is too dark: raise SKY_GAIN`);
assert.ok(peak * gain * exposure > bloomThreshold, `the brightest star reaches ${(peak * gain * exposure).toFixed(3)}, under the bloom threshold ${bloomThreshold}, so no star glows`);
// And they must not be driven into clipping, which would flatten the star field to white blobs.
assert.ok(peak * gain * exposure < 1.5, `the brightest star reaches ${(peak * gain * exposure).toFixed(3)} before tone mapping, which clips the star field: lower SKY_GAIN`);
console.log(`\nsky gain ok: the brightest stars read ${eightBit(peak)}/255 and bloom, without clipping; the low face means are an empty star field, not a dark photo`);
console.log('blackhole sky-gain-check: all passed');
