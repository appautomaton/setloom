// SPDX-License-Identifier: AGPL-3.0-only
// `node vj.mjs show <id> --mix … --out …`: the public page of a finished song, with a picture of this library.
// The package makes the page, with its cover, its player and its tracks. We take its drawings out and put bridge.js in, which offers the
// same `createStage`, so the page stays the package's own and gets better with it. The picture comes along as a copy.
import {execFileSync} from 'node:child_process';
import {cpSync, existsSync, readFileSync, rmSync, statSync, writeFileSync} from 'node:fs';
import {join, relative, resolve} from 'node:path';
import {parseArgs} from 'node:util';
import vm from 'node:vm';
import {CLONE, find as fileOf, LIBRARY as HERE, spoken} from './room.mjs';

const USE = 'node vj.mjs show night-tokyo --mix song.mp3 --out FOLDER [--stems FOLDER] [--midi FILE_OR_FOLDER] [--title TEXT] [--cover SECOND] [--font NAME] [light=cold]';
const read = (...path) => readFileSync(join(...path), 'utf8');
const MEASURED = '// Everything below is measured from the song.';   // `setloom page` writes this line into song.js.

// How a picture is called and every file it needs, from this folder. A creation brings its plan and is played in a piece.
function pictureOf(piece, creation) {
  const address = creation ? `creation=${creation}` : `piece=${piece.id}`;
  const files = ['stage.html', 'room.js', 'stage.js', 'engines.js', ...creation ? ['plan.js', 'act.js'].map(file => `creations/${creation}/${file}`).filter(file => existsSync(fileOf(file))) : [], `pieces/${piece.id}.js`, ...piece.files];
  if (piece.source) files.push(piece.source);   // Two pieces load this one themselves, so it isn't in their `files`.
  // A licence that lies beside a file has to go where the file goes.
  const licences = files.map(file => file.replace(/\.js$/, '.LICENSE')).filter(file => file.endsWith('.LICENSE') && existsSync(fileOf(file)));
  return {address, files: [...new Set([...files, ...licences])]};
}

// The colour the page has until the picture is there: the upper half of the print from the nearest second.
function groundOf(id, second) {
  let prints;
  for (const file of new Set([join(HERE, 'prints.js'), fileOf('prints.js')])) {
    const box = vm.createContext({});
    vm.runInContext(read(file), box);
    prints = box.VJ_PRINTS[id]?.list ?? prints;
  }
  if (!prints) return [128, 128, 128];
  const nearest = prints.reduce((a, b) => Math.abs(b.t - second) < Math.abs(a.t - second) ? b : a);
  const half = Buffer.from(nearest.small, 'base64').subarray(0, 32 * 9 * 3), sum = [0, 0, 0];
  half.forEach((value, i) => { sum[i % 3] += value; });
  return sum.map(value => Math.round(value / (half.length / 3)));
}

// Our own typefaces, from delineate.appautomaton.com/type. They aren't in the repository. `type/<name>.woff2` in the room or here gives one to a Show, which carries the file, so it looks the same without the
// internet. Without the file the page takes a typeface of the system. `name` is the weight of the song's name on the picture.
const FONTS = {
  delineate: {family: 'Delineate', weights: '100 700', name: 400},
  renocrypt: {family: 'Renocrypt', weights: '100 900', name: 400},
  'appautomaton-serif': {family: 'AppAutomaton Serif', weights: '300 700', name: 400},
  'appautomaton-sans': {family: 'AppAutomaton Sans', weights: '300 700', name: 500},
};

// The package writes the name low on the picture, under a horizon that its own drawings share. Ours have none. What they have in common is
// calm air above and right of the middle, so the name stands there, and the play mark under it on the same edge.
const css = (ground, font, there) => `<style>${there ? `
  @font-face { font-family: "${FONTS[font].family}"; src: url("${font}.woff2") format("woff2"); font-weight: ${FONTS[font].weights}; font-display: block }` : ''}
  body, #cover, #top, #desk, button, input { font-family: "${FONTS[font].family}", "Helvetica Neue", Helvetica, Arial, sans-serif }
  #cover span { font-weight: ${FONTS[font].name}; letter-spacing: -.02em }
  body, #picture { background: rgb(${ground.join(' ')}) }
  #picture iframe { position: absolute; inset: 0; width: 100%; height: 100%; border: 0; opacity: 0; transition: opacity .4s }
  #picture iframe.shown { opacity: 1 }
  #picture p { position: absolute; left: 47vw; right: var(--edge); top: 58svh; margin: 0; font-size: 16px }
  body:not(.light-mid) :is(#cover, #picture) { --ink: #fff; --ground: 5 6 18 }
  .light-mid :is(#cover, #picture) { --ink: #17153f; --ground: 243 243 248 }
  #picture { color: var(--ink) }
  /* On the cover nothing lies over the picture. The veil behind the top line comes when the song begins. */
  #cover::before { display: none } #top { background: none }
  #top::before { content: ""; position: absolute; inset: 0; z-index: -1; background: linear-gradient(rgb(var(--ground) / .62) 40%, transparent) }
  #top::before { transition: opacity 1.2s } body:not(.on) #top::before { opacity: 0 }
  #cover span { left: 47vw; top: 38svh; translate: 0 -100%; max-width: calc(53vw - var(--edge)); font-size: min(13.5svh, 8.4vw) }
  #cover span { line-height: .98; text-align: left }
  #cover svg { left: 47.4vw; top: 43svh; translate: 0 0 }
  /* On a phone the lamp of Tokyo and the grass of Valley leave the same calm, only higher and wider. The sign of Setloom keeps clear of the lamp. */
  @media (max-aspect-ratio: 3/4) {
    #cover span { left: 28vw; top: 34svh; max-width: calc(72vw - var(--edge)); font-size: 16vw }
    #cover svg { left: 28.8vw; top: 37.5svh; width: 4svh }
    #picture p { left: 28vw } #top > a { translate: -9px 0 }
  }
</style>`;

export function makeShow(args, find, planOf, wrong) {
  const text = {type: 'string'}, options = {mix: text, stems: text, midi: text, title: text, out: text, cover: text, font: text};
  let given;
  try { given = parseArgs({args, allowPositionals: true, options}); } catch (e) { wrong(e.message); }
  const {positionals, values: {mix, stems, midi, title, out, cover = '0', font = 'delineate'}} = given, type = fileOf('type', `${font}.woff2`);
  if (!positionals.length || !mix || !out) wrong(`Say which picture, which song and where to:
  ${USE}`);
  if (!FONTS[font]) wrong(`There is no typeface "${font}". There are: ${Object.keys(FONTS).join(', ')}.`);
  if (given.values.font && !existsSync(type)) wrong(`${type} is missing. Put the file there, or leave --font out.`);
  // A creation is a piece with a name, a length and a song of its own.
  const [id, ...wishes] = positionals, plan = planOf(id), card = find(plan?.scene ?? id), piece = plan ? {...card, title: plan.title, loop: plan.duration, sound: plan.sound} : card;
  // Shown by itself such a scene would play the song of its example under the sound of another one.
  if (!plan && card.creation) wrong(`${card.title} needs a creation, which says what your song does there. Make one, and then a Show of it:
  node vj.mjs song night --mix ${mix} --midi FILE_OR_FOLDER --stems FOLDER
  node vj.mjs create night-${card.id} --scene ${card.id} --song night
  node vj.mjs show night-${card.id} --mix ${mix} --out ${out}`);
  const folder = resolve(out), picture = pictureOf(piece, plan && id), second = Number(cover);
  const choices = {...piece.options, ...plan?.options};
  for (const wish of wishes) {
    const [name, value] = wish.split('=');
    const all = Object.entries(choices).flatMap(([key, choice]) => Object.keys(choice.values).map(v => `${key}=${v}`));
    if (!choices[name]?.values[value]) wrong(`${piece.title} has no "${wish}". There is: ${all.join(', ') || 'no choice'}.`);
    picture.address += `&${wish}`;
  }
  if (!(second >= 0 && second < piece.loop)) wrong(`--cover is a second from 0 to ${piece.loop}.`);
  for (const file of picture.files) {
    if (!existsSync(fileOf(file))) wrong(`${file} is missing, and ${piece.title} needs it.`);
    if (relative(folder, join(folder, 'picture', file)).startsWith('..')) wrong(`${file} lies too far outside the library to be copied into a Show.`);
  }

  const setloom = resolve(HERE, '..');
  if (!existsSync(join(setloom, 'dist/browser/visuals.js'))) wrong('The package was never built. Run `node packages/setloom/scripts/build.mjs` first.');

  // The package makes a cover only for a song whose parts it knows. Without any, the mix counts as the one part and gets no track.
  const order = ['page', mix, '--layout', 'cover', '--out', folder];
  for (const [name, value] of Object.entries({midi, stems, title})) if (value) order.push(`--${name}`, value);
  if (!midi && !stems) order.push('--stems', mix, '--mix-only');
  try {
    execFileSync(process.execPath, [join(setloom, 'bin/setloom.mjs'), ...order], {stdio: 'pipe'});
  } catch (e) { wrong(String(e.stderr).trim()); }

  // Of the drawings the page still needs how loud each track is and the colours of the tracks. Both come from the package, and a creation may bring colours of its own.
  const visuals = read(setloom, 'dist/browser/visuals.js'), box = vm.createContext({atob});
  vm.runInContext(visuals, box);
  const {createSound, palettes: {prism}} = box.SetloomVisuals;
  const bridge = `${read(HERE, 'bridge.js')}Object.assign(SetloomVisuals, {palettes: ${JSON.stringify({prism: {...prism, ring: plan?.tracks ?? prism.ring}})}, createSound: ${createSound}});\n`;
  const ground = groundOf(plan ? id : piece.id, second), light = 0.3 * ground[0] + 0.59 * ground[1] + 0.11 * ground[2] > 150;
  const body = light ? '<body class="light-top light-mid light-foot">' : '<body>';
  let page = read(folder, 'index.html');
  for (const [was, now] of [[visuals, bridge], ['</head>', `${css(ground, font, existsSync(type))}\n</head>`], ['<body>', body]]) {
    if (page.split(was).length !== 2) wrong(`The page of the package has changed. show.mjs doesn't find this in it once: ${was.slice(0, 60)}`);
    page = page.replace(was, () => now);
  }
  const known = ['createStage', 'addSong', 'createSound', 'palettes'];
  const unknown = [...page.matchAll(/SetloomVisuals\.(\w+)/g)].find(([, name]) => !known.includes(name));
  if (unknown) wrong(`The page of the package now asks for ${unknown[0]}, which bridge.js doesn't have yet.`);

  const recipe = {stage: `picture/stage.html?${picture.address}`, loop: piece.loop, cover: second};
  const song = read(folder, 'song.js'), measured = song.slice(song.indexOf('\n', song.indexOf(MEASURED)) + 1);
  writeFileSync(join(folder, 'song.js'), `// The picture is ${piece.title}, in the folder picture/. \`node vj.mjs show\` made this page and can make it again in its place.
globalThis.SONG = (() => {
const recipe = ${JSON.stringify(recipe)};

${MEASURED}
${measured}`);
  writeFileSync(join(folder, 'index.html'), page);
  if (existsSync(type)) cpSync(type, join(folder, `${font}.woff2`));
  rmSync(join(folder, 'picture'), {recursive: true, force: true});
  for (const file of picture.files) cpSync(fileOf(file), join(folder, 'picture', file));

  const size = picture.files.reduce((sum, file) => sum + statSync(fileOf(file)).size, 0);
  console.log(`${join(folder, 'index.html')}\n  Open it from disk. Space plays. With ?t=60 behind the name it opens at that second.`);
  console.log(`${join(folder, 'picture')}\n  Its own copy of ${piece.title}: ${picture.files.length} files, ${(size / 1e6).toFixed(1)} MB. Later changes in the library don't reach it.`);
  if (!piece.sound) console.log(`${piece.title} plays notes of its own for ${piece.loop} s and then starts again. To make it play your song:\n  ${spoken(piece.song)}${CLONE}`);
}
