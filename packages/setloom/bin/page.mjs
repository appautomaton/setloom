// SPDX-License-Identifier: AGPL-3.0-only
// One finished song in, one page out that opens from disk. It needs Node, FFmpeg and ffprobe, and the listener only a browser.
import {execFile, execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {chmodSync, closeSync, existsSync, mkdirSync, mkdtempSync, openSync, readFileSync, readSync, readdirSync, renameSync, rmSync, rmdirSync, statSync, writeFileSync} from 'node:fs';
import {availableParallelism} from 'node:os';
import {basename, dirname, extname, join, resolve} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {parseArgs, promisify} from 'node:util';
import {changes, draftRecipe, looks, makeScore, palette, palettes, readMidi} from '../dist/esm/visuals.js';

const {positionals, values} = parseArgs({allowPositionals: true, options: {
  midi: {type: 'string'}, stems: {type: 'string'}, out: {type: 'string'}, title: {type: 'string'},
  look: {type: 'string'}, palette: {type: 'string'}, layout: {type: 'string'}, shuffle: {type: 'string'}, 'mix-only': {type: 'boolean'},
}});
if (positionals.length !== 1 || !values.out) throw new Error('Say which recording and where to: page MIX --out NEW_FOLDER [--midi FILE_OR_FOLDER] [--stems FOLDER] [--title TITLE]');
const drawn = !!(values.midi || values.stems), layouts = drawn ? ['cover', 'bare'] : ['aperture', 'folio'], layout = values.layout ?? layouts[0];
if (!layouts.includes(layout)) throw new Error(`--layout is ${layouts.join(' or ')} for ${drawn ? 'a page with a picture' : 'a mix alone. With --midi or --stems it is cover or bare'}.`);
if (values.look && values.look !== 'cloth' && !looks[values.look]) throw new Error(`Unknown look "${values.look}". There are: cloth, ${Object.keys(looks).join(', ')}`);
if (values.palette && !palette(values.palette)) throw new Error(`Unknown palette "${values.palette}". There are: ${Object.keys(palettes).join(', ')}, mix-<number>`);
if (values.shuffle && !/^\d{1,9}$/.test(values.shuffle)) throw new Error('--shuffle is a whole number, such as 7. Every number gives other scenes.');
const input = resolve(positionals[0]), out = resolve(values.out);
if (!statSync(input, {throwIfNoEntry: false})?.isFile()) throw new Error(`There is no recording at ${input}`);
// A page that this command made can be made again in its place. What someone wrote in its song.js stays, down to this line.
const MEASURED = '// Everything below is measured from the song.', written = existsSync(join(out, 'song.js')) ? readFileSync(join(out, 'song.js'), 'utf8') : '';
const before = written.includes(MEASURED) ? written.slice(0, written.indexOf(MEASURED)) : null;
if (existsSync(out) && before === null) throw new Error(`${out} is there already. Choose a new folder, so nothing of yours is overwritten.`);
if (before !== null && !/^.*\nconst score = .*\nconst waveform = .*\n(?:const tracks = .*\nconst begins = .*\n)?return \{score, waveform, (?:tracks, begins, )?recipe: SetloomVisuals\.addSong\(.*, recipe\)\};\n\}\)\(\);\s*$/.test(written.slice(before.length))) throw new Error(`Someone changed the measured half of ${join(out, 'song.js')}, which would be lost. Move those changes above the line "${MEASURED}" and run this again.`);
if (before !== null && values.shuffle) throw new Error(`The recipe in ${out} stays as it is, so there is nothing to shuffle. Choose a new folder for --shuffle.`);
if (before !== null && !values.midi && !values.stems) throw new Error(`${out} shows a picture, so say again where its --midi or --stems are.`);

// Previous measurements and tracks, so unchanged audio files stay untouched on in-place rebuilds.
const digest = file => {   // In pieces, because a long recording can be larger than Node reads at once.
  const hash = createHash('sha256'), piece = Buffer.allocUnsafe(1 << 20), open = openSync(file);
  try { for (let n; (n = readSync(open, piece));) hash.update(piece.subarray(0, n)); } finally { closeSync(open); }
  return hash.digest('hex').slice(0, 16);
};
const after = before !== null ? written.slice(before.length) : '';
const prevScore = before !== null ? JSON.parse(/^const score = (.*);$/m.exec(after)?.[1] ?? 'null') : null;
const prevWaveform = before !== null ? JSON.parse(/^const waveform = (.*);$/m.exec(after)?.[1] ?? 'null') : null;
const had = JSON.parse(/^const tracks = (.*);$/m.exec(after)?.[1] ?? '[]');
const prevMix = before !== null ? /^const begins = (\[[^\]]*\]);(?: \/\/ ([0-9a-f]{16}))?$/m.exec(after) : null;
const read = file => readFileSync(fileURLToPath(new URL(file, import.meta.url)), 'utf8');
const escaped = text => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;'), json = value => JSON.stringify(value).replaceAll('<', '\\u003c');
const called = before !== null && /addSong\(("(?:[^"\\]|\\.)*"), recipe\)/.exec(written)?.[1];
const title = values.title?.trim() || (called ? JSON.parse(called) : basename(input, extname(input)));
const run = (tool, args) => {
  try { return execFileSync(tool, args, {encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe']}); } catch (e) {
    throw new Error(e.code === 'ENOENT' ? `This command needs ${tool}. Install FFmpeg, which brings it along.` : `${tool} could not read this recording:\n${e.stderr}`);
  }
};
const FFMPEG = ['-nostdin', '-v', 'error', '-protocol_whitelist', 'file,pipe', '-i'];
// How loud a recording is in each block of samples, at 24000 samples a second. FFmpeg measures it, so no audio reaches Node.
const MEASURE = block => ['-map', '0:a:0', '-af', `aresample=24000,asetnsamples=n=${block}:p=0,astats=metadata=1:reset=1:measure_perchannel=none:measure_overall=RMS_level,ametadata=print:key=lavfi.astats.Overall.RMS_level:file=-`, '-f', 'null', '-'];
const loudness = printed => Array.from(printed.matchAll(/RMS_level=(\S+)/g), m => 10 ** (Number(m[1]) / 20) || 0);
// Preserve MP3 frames and strip inherited artwork, metadata and extra streams.
const asMp3 = (file, to, quality) => ['-map', '0:a:0', '-map_metadata', '-1', ...(extname(file).toLowerCase() === '.mp3' ? ['-c:a', 'copy'] : ['-c:a', 'libmp3lame', '-q:a', String(quality)]), to];
// Where the sound begins in an MP3 file, in bytes and in seconds. With both the player can jump to any second on a server that only sends whole files.
const begin = file => { const {packets: [first], streams: [stream]} = JSON.parse(run('ffprobe', ['-v', 'error', '-select_streams', 'a:0', '-read_intervals', '%+#1', '-show_entries', 'packet=pos:stream=start_time', '-of', 'json', file])); return [Number(first.pos), Number(stream.start_time)]; };
// Several recordings at once, but never so many that the computer has nothing left for its owner.
async function eachOf(list, work) {
  const waiting = list.entries(), done = [];
  await Promise.all(Array.from({length: Math.max(1, Math.min(4, availableParallelism() >> 1))}, async () => { for (const [i, item] of waiting) done[i] = await work(item, i); }));
  return done;
}

// ---- The parts of the song

const inside = (path, types) => {
  const found = statSync(resolve(path), {throwIfNoEntry: false});
  if (!found) throw new Error(`There is nothing at ${resolve(path)}`);
  const files = found.isFile() ? [resolve(path)] : readdirSync(resolve(path)).filter(f => types.test(f) && !f.startsWith('.')).sort((a, b) => a.localeCompare(b, 'en', {numeric: true})).map(f => join(resolve(path), f));
  if (!files.length) throw new Error(`There are no ${types.source.includes('mid') ? 'MIDI files' : 'recordings'} in ${resolve(path)}`);
  return files;
};
const named = file => basename(file, extname(file)).replace(/^\d+[\s_.-]+/, '').replace(/[_-]+/g, ' ').trim() || basename(file);

// With `keep` every stem is also put there as an MP3 file, for a page that plays them.
async function partsOf(keep) {
  const parts = [];
  let bpm = 120;
  if (values.midi) {
    const songs = inside(values.midi, /\.midi?$/i).map(file => ({file, ...readMidi(readFileSync(file))})), key = note => `${note[0].toFixed(2)}|${note[2]}`;
    // A folder of parts often holds the whole arrangement once more. Everything in that file would then be drawn twice.
    const kept = songs.filter(song => {
      if (songs.length < 3 || song.parts.length < 2) return true;
      const others = new Set(songs.filter(o => o !== song && o.parts.length < song.parts.length).flatMap(o => o.parts.flatMap(p => p.notes.map(key)))), notes = song.parts.flatMap(p => p.notes);
      const double = notes.filter(n => others.has(key(n))).length > 0.95 * notes.length;
      if (double) console.log(`Left out ${basename(song.file)}, because the other files hold the same notes.`);
      return !double;
    });
    bpm = kept.reduce((most, song) => song.parts.length > most.parts.length ? song : most).bpm;
    // Beside other files each file is one part, also when its only track uses several channels.
    for (const song of kept) if (kept.length > 1 && song.parts.length > 1 && song.parts.every(p => /(^| )Channel \d+$/.test(p.name))) song.parts = [{...song.parts[0], notes: song.parts.flatMap(p => p.notes).sort((a, b) => a[0] - b[0])}];
    for (const {file, parts: tracks} of kept) for (const track of tracks) {
      const {name, notes} = track, whole = kept.length < 2 || !notes.length || tracks.filter(p => p.notes.length).length > 1;
      parts.push({...track, name: whole ? name : named(file)});
    }
  }
  if (values.stems) {
    const files = inside(values.stems, /\.(wav|wave|flac|aiff?|caf|mp3|m4a|aac|ogg|opus)$/i), ffmpeg = promisify(execFile);
    const rows = await eachOf(files, async (file, i) => {
      const fileName = `${String(i + 1).padStart(2, '0')}-${named(file).toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'track'}.mp3`;
      const relPath = `tracks/${fileName}`;
      const srcFrom = keep ? digest(file) : null;
      const oldTrack = keep && before !== null && had.find(t => t.path === relPath && t.from === srcFrom && Array.isArray(t.begins));
      const reused = !!(oldTrack && existsSync(join(out, relPath)));
      const track = keep && (reused ? join(out, relPath) : join(keep, fileName));
      try {
        if (reused) {
          const {stdout} = await ffmpeg('ffmpeg', [...FFMPEG, file, ...MEASURE(768)], {maxBuffer: 64 * 1024 * 1024});   // 768 samples are 1/31.25 s, the pace of a score.
          return {row: loudness(stdout), track, reused: true, begins: oldTrack.begins, from: srcFrom};
        }
        if (keep) mkdirSync(keep, {recursive: true});
        const {stdout} = await ffmpeg('ffmpeg', [...FFMPEG, file, ...MEASURE(768), ...(keep ? asMp3(file, track, 3) : [])], {maxBuffer: 64 * 1024 * 1024});   // 768 samples are 1/31.25 s, the pace of a score.
        return {row: loudness(stdout), track, reused: false, from: srcFrom};
      } catch (e) { throw new Error(`ffmpeg could not read ${file}:\n${e.stderr}`); }
    });
    files.forEach((file, i) => {
      const {row, track, reused, begins, from} = rows[i], loud = [...row].sort((a, b) => a - b)[Math.floor(row.length * 0.98)];
      if (!(loud > 1e-4)) { if (track && !reused) rmSync(track, {force: true}); return; }   // Silence from beginning to end.
      const measured = {levels: row.map(v => Math.min(1, v / loud) ** 0.7), ...(track && {track, reused, begins, from})}, same = parts.find(p => p.name.toLowerCase() === named(file).toLowerCase() && !p.levels);
      if (same) Object.assign(same, measured); else parts.push({name: named(file), ...measured});
    });
  }
  // Parts are called by their names in the recipe, so each needs one of its own.
  const seen = new Map();
  return {bpm, parts: parts.map(p => { const count = (seen.get(p.name) || 0) + 1; seen.set(p.name, count); return {...p, id: count > 1 ? `${p.name} ${count}` : p.name}; })};
}

// ---- The pages

const MARK = read('../examples/score-plate/index.html').match(/<svg\b[^>]*viewBox="0 0 50 38"[\s\S]*?<\/svg>/)?.[0] || '';
const SOURCE = `<a href="https://github.com/appautomaton/setloom" aria-label="Setloom source">${MARK}<span>setloom</span></a>`;
// The recommended page: the first moment of the film as a cover with one play mark, the title on the water, and the tracks below.
const film = () => read('film.html').replaceAll(/<!-- put (\w+) -->/g, (_, name) => ({title: () => escaped(title), css: () => `<style>${read('../dist/browser/setloom.css')}</style>`, source: () => SOURCE, setloom: () => read('../dist/browser/setloom.js'), visuals: () => read('../dist/browser/visuals.js')})[name]());
const page = ({css, body}) => `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escaped(title)}</title>
<style>${css}</style></head>
<body>${body}</body></html>
`;

// The picture fills the window and the player lies on it. While the song plays and nobody touches anything, only the picture is left.
const picture = () => page({
  css: `${read('../dist/browser/setloom.css')}
html, body { margin: 0; height: 100%; background: #000; overflow: hidden }
#picture { position: fixed; inset: 0 }
#desk { position: fixed; inset: auto 0 0; padding: 72px clamp(18px, 4vw, 56px) clamp(16px, 3vh, 34px); background: linear-gradient(transparent, rgb(0 0 0 / .62)); color: #fff; transition: opacity .5s }
#desk header { display: flex; align-items: baseline; justify-content: space-between; gap: 24px; margin-bottom: 12px }
#desk h1 { margin: 0; font: 500 clamp(20px, 2.4vw, 32px)/1.1 var(--sl-display-font, system-ui, sans-serif); letter-spacing: -.02em; text-wrap: balance }
#desk header a { display: inline-flex; gap: 6px; align-items: center; color: inherit; opacity: .7; text-decoration: none; font: 600 14px/1 system-ui; letter-spacing: -.04em }
#desk header svg { width: 20px }
#desk .sl-player { --sl-surface: transparent; --sl-muted: rgb(255 255 255 / .74); --sl-line: rgb(255 255 255 / .28); padding: 0; border: 0; background: none }
#note { margin: 0 0 12px; font: 15px/1.4 system-ui } #note:empty { display: none }
.still #desk { opacity: 0 } .still { cursor: none }
#desk:focus-within { opacity: 1 }`,
  body: `
<div id="picture"></div>
<section id="desk"><header><h1>${escaped(title)}</h1>${SOURCE}</header><p id="note" role="status"></p><div id="player"></div></section>
<script>${read('../dist/browser/setloom.js')}</script>
<script>${read('../dist/browser/visuals.js')}</script>
<script src="song.js"></script>
<script>
// index.html?t=118 opens the page at that second.
const {score, recipe, waveform} = SONG, page = document.body, from = Number(new URLSearchParams(location.search).get('t'));
const player = SetloomAudition.mountPlayer(document.getElementById('player'), {
  title: score.title, default: 'mix', options: [{id: 'mix', label: 'Full mix', path: 'mix.mp3', duration: score.duration}],
}, {showTitle: false, theme: 'dark', keyboardTarget: window, waveforms: {mix: waveform}});
try {
  const stage = SetloomVisuals.createStage(document.getElementById('picture'), score, recipe);
  stage.follow(player.transport);
} catch (error) {
  console.error(error);
  document.getElementById('note').textContent = "This browser can't draw the picture. The song still plays.";
}
if (from > 0) player.transport.seek(Math.min(from, score.duration));
let rest;
function wake() {
  page.classList.remove('still');
  clearTimeout(rest);
  rest = setTimeout(() => { if (player.transport.state().playing && !document.querySelector('#desk :focus-visible')) page.classList.add('still'); }, 2600);
}
for (const type of ['pointermove', 'pointerdown', 'keydown', 'focusin']) addEventListener(type, wake);
let playing = null;
player.transport.subscribe(state => { if (state.playing !== playing) { playing = state.playing; wake(); } });
</script>`,
});

const listening = data => page({
  css: `${read('../dist/browser/setloom.css')}\n${read('../dist/browser/layouts.css')}
body {margin:0}
.sl-masthead a {display:flex;gap:7px;align-items:center;color:inherit;text-decoration:none;font:600 18px/1 system-ui;letter-spacing:-.05em}
.sl-masthead svg {width:26px}
@media(max-width:670px){.sl-masthead a span{display:none}.sl-masthead h1{grid-column:2/-1;word-break:keep-all}}
`,
  body: `<main class="sl-listening" data-sl-layout="${layout}">
<header class="sl-masthead">${SOURCE}
<h1>${escaped(title)}</h1></header>
<div class="sl-stage"></div><section class="sl-desk"></section>
</main><script id="setloom-audition-data" type="application/json">${json(data)}</script>
<script>${read('../dist/browser/setloom.js')}</script>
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
</script>`,
});

// What the page knows about the song, as one script. The recipe comes first, because that is what someone will change.
function songScript(score, recipe, {waveform, tracks, begins, mixFrom}, before) {
  const show = value => Array.isArray(value) ? `[${value.map(show).join(', ')}]` : value && typeof value === 'object' ? `{${Object.entries(value).map(([k, v]) => `${k}: ${show(v)}`).join(', ')}}` : json(value);
  const list = items => `[\n${items.map(item => `    ${show(item)},`).join('\n')}\n  ]`, line = text => text.replaceAll(/[\r\n\u2028\u2029]+/g, ' ');
  const strong = changes(score).slice(1).sort((a, b) => b.size - a.size).slice(0, 12).sort((a, b) => a.bar - b.bar);
  const about = `// ${line(`Parts: ${score.parts.map(p => p.id).join(', ')}`)}
// The music changes most at these seconds:
${strong.map(c => line(`//   ${String(c.at).padEnd(8)}bar ${String(c.bar).padEnd(5)}${c.enter.length ? `enter: ${c.enter.join(', ')}  ` : ''}${c.leave.length ? `leave: ${c.leave.join(', ')}` : ''}`).trimEnd()).join('\n')}
`;
  const draft = () => line(`// ${title}. Change the recipe, save this file and reload the page.`) + `
${about}// \`npx @appautomaton/setloom catalog\` lists every form, backdrop, look and palette.
globalThis.SONG = (() => {
// A form of your own can go here, as SetloomVisuals.forms.lantern = {...}. In the package, guides/visuals.md says how.
const recipe = {
  look: ${show(recipe.look)},
  palette: ${show(recipe.palette)},
  groups: {
    low: ${show(recipe.groups.low)},      // What the picture feels as the beat. The kick drum is best.
    voice: ${show(recipe.groups.voice)},   // Who carries the tune.
    ${recipe.groups.air ? `air: ${show(recipe.groups.air)},     // What hangs in the background, such as pads. Mist and glow follow it.` : '// air: {parts: []},   What hangs in the background, such as pads. Mist and glow follow it, or the voice while it is left out.'}
  },
  // What is on screen from which second. One form turns into the next, or the picture cuts with \`over: 0\`.
  // A scene may bring a \`look\` and a \`palette\` of its own, which stay until another scene brings one.
  forms: ${list(recipe.forms)},
  // When the colours move on, and how many seconds they take.
  chapters: ${list(recipe.chapters)},
};

`;
  // The list of parts and changes at the top is measured as well. It is brought up to date where it still stands.
  return (before?.replace(/^\/\/ Parts: [^]*?\n(?=\/\/ `npx )/m, () => about) ?? draft()) + `${MEASURED} When the song changes, run \`page\` again with the same folder, and all above stays as it is.
const score = ${json(score)};
const waveform = ${json(waveform)};
const tracks = ${json(tracks)};
const begins = ${json(begins)};${mixFrom ? ` // ${mixFrom}` : ''}
return {score, waveform, tracks, begins, recipe: SetloomVisuals.addSong(${json(title)}, recipe)};
})();
`;
}

mkdirSync(dirname(out), {recursive: true});
const temp = mkdtempSync(join(dirname(out), '.setloom-'));
try {
  const mixFrom = digest(input);
  let duration, envelope, mixBegins;
  if (prevMix?.[2] === mixFrom && prevScore?.duration > 0 && Array.isArray(prevWaveform) && prevWaveform.length && existsSync(join(out, 'mix.mp3'))) {
    duration = prevScore.duration;
    envelope = prevWaveform;
    mixBegins = JSON.parse(prevMix[1]);
  } else {
    const audio = join(temp, 'mix.mp3');
    const bins = loudness(run('ffmpeg', [...FFMPEG, input, ...MEASURE(960), ...asMp3(input, audio, 2)]));
    duration = Number(run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=nw=1:nk=1', audio]));
    if (!Number.isFinite(duration) || duration <= 0) throw new Error('No playable audio');
    const peak = bins.reduce((a, b) => Math.max(a, b), 1e-8);
    envelope = bins.map(v => Math.round(v / peak * 1000) / 1000);
    if (!bins.length) throw new Error('FFmpeg returned no waveform values');
    mixBegins = drawn ? begin(audio) : null;
  }
  const say = [`${join(out, 'index.html')}\n  Open it from disk. Space plays.${drawn ? ' With ?t=60 behind the name it opens at that second.' : ''}`];
  let tracks = [];
  if (drawn) {
    const {bpm, parts} = await partsOf(values.stems && layout === 'cover' && !values['mix-only'] && join(temp, 'tracks'));
    tracks = parts.filter(p => p.track).map(({id, track, reused, begins, from}) => ({id, path: `tracks/${basename(track)}`, begins: reused ? begins : begin(track), from}));
    const score = makeScore({title, duration, bpm, parts: parts.map(({track, reused, begins, from, ...part}) => part)}), drafted = draftRecipe(score, values.shuffle && {shuffle: Number(values.shuffle)});
    // What someone asks for by name holds for every scene, also when the rest is dealt by chance.
    for (const key of ['look', 'palette']) if (values[key]) { drafted[key] = values[key]; for (const scene of drafted.forms) delete scene[key]; }
    writeFileSync(join(temp, 'song.js'), songScript(score, drafted, {waveform: envelope, tracks, begins: mixBegins, mixFrom}, before));
    writeFileSync(join(temp, 'index.html'), layout === 'cover' ? film() : picture());
    if (tracks.length) say.push(`${join(out, 'tracks')}\n  ${tracks.length} tracks to hear one by one. Whoever opens the page can also save them. \`--mix-only\` leaves them out.`);
    const live = pathToFileURL(fileURLToPath(new URL('../examples/visuals/live.html', import.meta.url))), song = join(out, 'song.js');
    live.search = new URLSearchParams({song: pathToFileURL(song).pathname, audio: pathToFileURL(join(out, 'mix.mp3')).pathname});
    say.push(before === null ? `${song}\n  The recipe is a first draft made from the notes of ${score.parts.length} parts. Look at the picture, then change it to suit the song.` : `${song}\n  Measured again. The recipe and all you wrote above the measurements stayed as they were.`,
      `${live}\n  The same song with a menu for every form, backdrop, look and palette.`, `npx @appautomaton/setloom catalog ${JSON.stringify(song)} --check\n  Goes through the recipe after you have changed it.`);
  } else {
    writeFileSync(join(temp, 'index.html'), listening({controller_version: 2, session: {title, default: 'mix', options: [{id: 'mix', label: 'Full mix', path: 'mix.mp3', duration}]}, presentation: {envelope}, exports: {}}));
    say.push('With --midi or --stems the page shows a picture that moves with the notes.');
  }
  chmodSync(temp, 0o755);   // A temporary folder belongs to one user, and this one may go on a server.
  if (before === null) renameSync(temp, out);
  else {
    const keptPaths = new Set(tracks.map(t => t.path));
    for (const {path} of had) if (!keptPaths.has(path) && /^tracks\/[\w-]+\.mp3$/.test(path)) rmSync(join(out, path), {force: true});
    if (existsSync(join(temp, 'tracks'))) {
      const fresh = readdirSync(join(temp, 'tracks'));
      if (fresh.length) {
        mkdirSync(join(out, 'tracks'), {recursive: true});
        for (const file of fresh) renameSync(join(temp, 'tracks', file), join(out, 'tracks', file));
      }
      rmSync(join(temp, 'tracks'), {recursive: true, force: true});
    }
    if (!tracks.length && existsSync(join(out, 'tracks')) && !readdirSync(join(out, 'tracks')).length) rmdirSync(join(out, 'tracks'));
    for (const file of readdirSync(temp)) renameSync(join(temp, file), join(out, file));
  }
  console.log(say.join('\n\n'));
} finally {
  rmSync(temp, {recursive: true, force: true});
}
