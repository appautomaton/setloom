// SPDX-License-Identifier: AGPL-3.0-only
// One prepared mix, no server. The only authoring tools are Node and FFmpeg.
import {execFileSync} from 'node:child_process';
import {existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, statSync, writeFileSync} from 'node:fs';
import {basename, dirname, extname, join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {parseArgs} from 'node:util';

const {positionals, values} = parseArgs({allowPositionals: true, options: {
  title: {type: 'string'}, out: {type: 'string'}, layout: {type: 'string', default: 'aperture'},
}});
if (positionals.length !== 1 || !values.out || !['aperture', 'folio'].includes(values.layout)) {
  throw new Error('Use node examples/listen.mjs MIX --out NEW_DIRECTORY [--title TITLE] [--layout aperture|folio]');
}
const input = resolve(positionals[0]);
const out = resolve(values.out);
if (!statSync(input).isFile() || existsSync(out)) throw new Error('Choose a local audio file and a new output directory.');
const title = values.title?.trim() || basename(input, extname(input));
const text = title.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
const read = file => readFileSync(fileURLToPath(new URL(file, import.meta.url)), 'utf8');
const css = read('../dist/browser/setloom.css') + '\n' + read('../dist/browser/layouts.css');
const bundle = read('../dist/browser/setloom.js');
const mark = read('score-plate/index.html').match(/<svg\b[^>]*viewBox="0 0 50 38"[\s\S]*?<\/svg>/)?.[0] || '';
mkdirSync(dirname(out), {recursive: true});
const temp = mkdtempSync(join(dirname(out), '.setloom-'));
try {
  const audio = join(temp, 'mix.mp3');
  const codec = extname(input).toLowerCase() === '.mp3' ? ['-c:a','copy'] : ['-c:a','libmp3lame','-q:a','2'];
  // Preserve MP3 frames and strip inherited artwork, metadata and extra streams.
  const args = ['-nostdin','-v','error','-protocol_whitelist','file,pipe','-i'];
  execFileSync('ffmpeg', [...args, input, '-map','0:a:0','-map_metadata','-1', ...codec, audio]);
  const duration = Number(execFileSync('ffprobe', ['-v','error','-show_entries','format=duration',
    '-of','default=nw=1:nk=1', audio], {encoding:'utf8'}));
  if (!Number.isFinite(duration) || duration <= 0) throw new Error('No playable audio');
  // Analyse 40 ms blocks in FFmpeg. Only compact RMS levels reach Node.
  const filter = 'aresample=24000,asetnsamples=n=960:p=0,astats=metadata=1:reset=1:measure_perchannel=none:measure_overall=RMS_level,ametadata=print:key=lavfi.astats.Overall.RMS_level:file=-';
  const levels = execFileSync('ffmpeg', [...args, audio, '-af',filter,'-f','null','-'],
    {encoding:'utf8',maxBuffer:32*1024*1024});
  const bins = Array.from(levels.matchAll(/RMS_level=(\S+)/g), m => 10 ** (Number(m[1]) / 20) || 0);
  if (!bins.length) throw new Error('FFmpeg returned no waveform values');
  const peak = bins.reduce((a,b) => Math.max(a,b), 1e-8);
  const data = {controller_version: 2, session: {title, default:'mix', options:[
    {id:'mix', label:'Full mix', path:'mix.mp3', duration},
  ]}, presentation: {envelope: bins.map(v => Math.round(v/peak*1000)/1000)}, exports:{}};
  const payload = JSON.stringify(data).replaceAll('<','\\u003c');
  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${text} — Setloom</title>
<style>${css}
body {margin:0}
.sl-masthead a {display:flex;gap:7px;align-items:center;color:inherit;text-decoration:none;font:600 18px/1 system-ui;letter-spacing:-.05em}
.sl-masthead svg {width:26px}
@media(max-width:670px){.sl-masthead a span{display:none}.sl-masthead h1{grid-column:2/-1;word-break:keep-all}}
</style></head>
<body><main class="sl-listening" data-sl-layout="${values.layout}">
<header class="sl-masthead"><a href="https://github.com/appautomaton/setloom" aria-label="Setloom source">${mark}<span>setloom</span></a>
<h1>${text}</h1></header>
<div class="sl-stage"></div><section class="sl-desk"></section>
</main><script id="setloom-audition-data" type="application/json">${payload}</script>
<script>${bundle}</script>
<script>
const {session, presentation: {envelope}} = SetloomAudition.read();
const room = document.querySelector('main');
const player = SetloomAudition.mountPlayer(room.querySelector('.sl-desk'), session, {
  showTitle:false, keyboardTarget:window, waveforms:{mix:envelope},
});
SetloomAudition.mountScene(room.querySelector('.sl-stage'), player.transport, {
  scene:room.dataset.slLayout,
  cues({position}) {
    const i = Math.min(envelope.length - 1, Math.floor(position * 25));
    const recent = envelope.slice(Math.max(0, i - 12), i + 1);
    const sustain = recent.reduce((a,b) => a + b, 0) / recent.length;
    return {sustain, pulse:Math.max(0, envelope[i] - sustain) * 2};
  },
});
</script></body></html>`;
  writeFileSync(join(temp, 'index.html'), html);
  renameSync(temp, out);
  console.log(join(out, 'index.html'));
} finally {
  rmSync(temp, {recursive:true,force:true});
}
