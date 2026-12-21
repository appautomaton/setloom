// SPDX-License-Identifier: AGPL-3.0-only
// Generate playable synthetic WAV previews from score.js (zero external dependencies).
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
if (args.length && (args.length !== 2 || !['--out', '--page'].includes(args[0]))) {
  throw new Error('Expected --out AUDIO_DIR or --page ROOM_DIR');
}
const room = args[0] === '--page' ? path.resolve(args[1]) : null;
if (room === HERE) throw new Error('Choose a separate room directory to preserve the example source.');
const outDir = room ? path.join(room, 'audio') : path.resolve(args[1] || path.join(HERE, 'audio'));

const scoreCtx = {};
scoreCtx.globalThis = scoreCtx;
vm.runInNewContext(fs.readFileSync(path.join(HERE, 'score.js'), 'utf8'), scoreCtx);
const {DURATION, renderPcm} = scoreCtx.ScorePlate;

const SAMPLE_RATE = 22050;

function writeChanged(file, bytes) {
  if (fs.existsSync(file) && fs.readFileSync(file).equals(bytes)) return;
  fs.mkdirSync(path.dirname(file), {recursive: true});
  // Replace the entry without modifying a hardlinked preview in another room.
  const pending = file + '.' + process.pid + '.tmp';
  fs.writeFileSync(pending, bytes, {flag: 'wx'});
  try { fs.renameSync(pending, file); }
  finally { fs.rmSync(pending, {force: true}); }
}

function inlineExample() {
  let html = fs.readFileSync(path.join(HERE, 'index.html'), 'utf8');
  for (const file of ['../../dist/browser/setloom.css', '../../dist/browser/layouts.css', 'style.css',
    '../../dist/browser/setloom.js', 'score.js', 'app.js']) {
    const style = file.endsWith('.css');
    const tag = style ? 'style' : 'script';
    const ref = style ? `<link rel="stylesheet" href="${file}">` : `<script src="${file}"></script>`;
    const source = fs.readFileSync(path.join(HERE, file), 'utf8');
    if (!html.includes(ref) || source.toLowerCase().includes(`</${tag}`)) {
      throw new Error(`Cannot inline ${file}`);
    }
    html = html.replace(ref, () => `<${tag}>\n${source}\n</${tag}>`);
  }
  return Buffer.from(html);
}

function writeMonoWav(filePath, id, durationSec) {
  const {samples} = renderPcm(id, SAMPLE_RATE, durationSec);
  const dataBytes = samples.length * 2;
  const buf = Buffer.alloc(44 + dataBytes);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + dataBytes, 4);
  buf.write('WAVE', 8);
  buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(SAMPLE_RATE, 24);
  buf.writeUInt32LE(SAMPLE_RATE * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(dataBytes, 40);

  for (let i = 0; i < samples.length; i++) {
    buf.writeInt16LE(Math.round(Math.max(-1, Math.min(1, samples[i])) * 32767), 44 + i * 2);
  }
  writeChanged(filePath, buf);
}

const page = room && inlineExample();
writeMonoWav(path.join(outDir, 'master-take.wav'), 'master-take', DURATION);
writeMonoWav(path.join(outDir, 'bass-pulse.wav'), 'bass-pulse', DURATION);
writeMonoWav(path.join(outDir, 'pad-stem.wav'), 'pad-stem', DURATION);
writeMonoWav(path.join(outDir, 'reed-solo.wav'), 'reed-solo', DURATION);
writeMonoWav(path.join(outDir, 'bridge-cut.wav'), 'bridge-cut', 3.0);

console.log(`Generated 5 synthetic WAV previews in ${outDir}`);
if (room) {
  writeChanged(path.join(room, 'index.html'), page);
  console.log(`Offline listening page: ${path.join(room, 'index.html')}`);
}
