// SPDX-License-Identifier: AGPL-3.0-only
// What there is to build a picture from, read from the code itself. `bin/setloom.mjs` explains the options.
import {readFileSync, statSync} from 'node:fs';
import {dirname, resolve} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {runInThisContext} from 'node:vm';
import * as visuals from '../dist/esm/visuals.js';

const {changes, createSound, draftRecipe, forms, ingredients, lines, looks, motion: motionOf, painted, palette, palettes, roles, scenes, study} = visuals;
const list = (of, keep = () => true) => Object.fromEntries(Object.entries(of).filter(([, v]) => keep(v)).map(([k, v]) => [k, v.about || '']));
const catalog = () => ({
  form: list(forms),
  behind: {...list(scenes), ...Object.fromEntries(Object.keys(list(forms, f => f.far)).map(k => [k, `The ${k} form, far away on the horizon.`]))},
  look: {cloth: 'The open sheet of silk with one string for each part of the song, and no figure.', ...list(looks)},
  // A plain palette is six colours. A brilliant one is a ring of eight hues, and every part of the song keeps its own place on it.
  'plain palette': {...list(palettes, p => !p.ring), song: 'The colours the recipe gives, which is also where every stage starts.'},
  'brilliant palette': {...list(palettes, p => p.ring), 'mix-<number>': 'An invented palette. Any number works, and the same number always gives the same colours.'},
  'cloth state': ingredients.silk.about,
  'string state': ingredients.strings.about,
});

// What is wrong with a shot, in words.
function framing({size = 1, x = 0.5, sun = {}, ...other}, say) {
  const {at = 0, size: large = 1, high = 0, ...more} = sun, span = v => [v].flat(), number = v => Number.isFinite(v);
  for (const [of, names, extra] of [['a shot', 'size, x, sun', other], ['the sun of a shot', 'at, size, high', more]]) for (const key of Object.keys(extra)) say(`${of} has no "${key}". There are: ${names}`);
  for (const [key, value] of Object.entries({size, x})) if (![1, 2].includes(span(value).length) || !span(value).every(number)) say(`the \`${key}\` of a shot is one number, or two to travel between, and not ${JSON.stringify(value)}`);
  if (span(size).some(v => v <= 0) || large <= 0) say('a size in a shot is larger than 0, and 1 is as the form was drawn');
  if (![at, large, high].every(number)) say(`the sun of a shot takes numbers, and not ${JSON.stringify(sun)}`);
}

function check(songs) {
  const wrong = [], say = (where, what) => wrong.push(`${where}: ${what}`), oneOf = names => `There are: ${names.join(', ')}`;
  for (const [kind, of] of Object.entries({form: forms, scene: scenes, look: looks, palette: palettes})) for (const [k, v] of Object.entries(of)) if (!v.about) say(`${kind} ${k}`, 'has no `about` line');
  for (const [kind, of] of Object.entries({form: forms, look: looks})) for (const [k, {kin}] of Object.entries(of)) if (kin && (!of[kin] || of[kin].kin)) say(`${kind} ${k}`, `is kin to "${kin}", and that has to be the name of the first of its family. ${oneOf(Object.keys(of).filter(n => !of[n].kin))}`);

  for (const [k, {shots = []}] of Object.entries(forms)) for (const shot of shots) framing(shot, what => say(`form ${k}`, what));

  for (const {score, recipe} of songs) {
    const name = score.title || recipe.score, ids = score.parts.map(p => p.id), here = `song ${name}`;
    for (const [group, {parts}] of Object.entries(recipe.groups)) for (const id of parts || []) if (!ids.includes(id)) say(here, `group ${group} asks for part ${id}. ${oneOf(ids)}`);
    if (!recipe.colors && !palette(recipe.palette)) say(here, `unknown palette "${recipe.palette}". ${oneOf(Object.keys(palettes))}`);
    if (recipe.colors && recipe.colors.length !== recipe.chapters.length) say(here, `has ${recipe.colors.length} sets of colors for ${recipe.chapters.length} chapters. \`chapters\` says when each set begins`);
    for (const [key, states] of [['timeline', recipe.ingredient.states], ['strings', ingredients.strings.states]]) for (const cue of recipe[key]) if (!states[cue.state]) say(here, `${key} asks for state "${cue.state}". ${oneOf(Object.keys(states))}`);
    for (const key of ['chapters', 'timeline', 'strings', 'forms']) (recipe[key] || []).forEach((cue, i, all) => {
      if (i && !(cue.at > (all[i - 1].at ?? 0))) say(here, `${key}[${i}] does not come after the one before it`);
      if (cue.at >= score.duration) say(here, `${key}[${i}] is at ${cue.at} s, after the song has ended`);
    });
    if (recipe.look && recipe.look !== 'cloth' && !looks[recipe.look]) say(here, `unknown look "${recipe.look}". ${oneOf(['cloth', ...Object.keys(looks)])}`);
    for (const {form, behind, look, palette: worn, over = 0, shot} of recipe.forms || []) {
      if (shot) framing(shot, what => say(here, what));
      if (look && look !== 'cloth' && !looks[look]) say(here, `unknown look "${look}". ${oneOf(['cloth', ...Object.keys(looks)])}`);
      if (worn && worn !== 'song' && !palette(worn)) say(here, `unknown palette "${worn}". ${oneOf(['song', ...Object.keys(palettes)])}`);
      if (!(over >= 0)) say(here, `\`over\` is the seconds a change takes, and ${over} is none`);
      if (!forms[form]) say(here, `unknown form "${form}". ${oneOf(Object.keys(forms))}`);
      if (behind && !forms[behind]?.far && !scenes[behind]) say(here, `"${behind}" cannot stand behind. ${oneOf(Object.keys(catalog().behind))}`);
    }
    if (wrong.some(w => w.startsWith(here))) continue;

    const sound = createSound(score);
    for (const [form, drawing] of Object.entries({...forms, ...scenes})) for (let i = 0; i < 9; i++) {
      const t = score.duration * (i + 0.5) / 9, motion = motionOf(sound, recipe, t), seen = `form ${form} in ${name} at ${t.toFixed(1)} s`;
      try {
        const paths = drawing.draw?.(motion) || [];   // A scene has nothing in front.
        if (drawing.draw && !paths.some(p => p.role === 'body')) say(seen, 'has no path with role "body", so it cannot turn into another form');
        for (const p of [...paths, ...(drawing.far?.(motion) || [])]) {
          if (/NaN|Infinity|undefined/.test([p.d, p.tube, p.m, p.o].join(' '))) say(seen, `a ${p.role} path holds a number that is not a number`);
          if (!roles[p.role]) say(seen, `unknown role "${p.role}". ${oneOf(Object.keys(roles))}`);
          if (![1, 2, 3].includes(p.tier)) say(seen, `a ${p.role} path has no tier 1, 2 or 3`);
          lines.flatten(p.d);
        }
      } catch (e) { say(seen, e.message); }
    }
  }
  return [...new Set(wrong)];
}

const clock = t => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
// What someone needs to know about each part to say who is the beat and who leads. `sounds` is how loud it is in each fortieth of the song.
function map(score, recipe) {
  const all = changes(score), strong = all.slice(1).sort((a, b) => b.size - a.size).slice(0, 12), sound = createSound(score), step = score.duration / 40;
  const part = ({id, name, group, role}, i) => {
    const pitches = sound.notes[i].map(n => n[2]).filter(p => p), sounds = Array.from({length: 40}, (_, k) => +([1, 3, 5, 7].reduce((sum, q) => sum + sound.measured(i, (k + q / 8) * step), 0) / 4).toFixed(2));
    return {id, name, group, role, in: ['low', 'voice', 'air'].filter(g => recipe.groups[g]?.parts.includes(id) && !(g === 'air' && recipe.groups.air.parts === recipe.groups.voice.parts)), notes: pitches.length, lowest: pitches.length ? Math.min(...pitches) : null, highest: pitches.length ? Math.max(...pitches) : null, sounds};
  };
  return {parts: score.parts.map(part), controls: Object.fromEntries(Object.entries(score.controls || {}).map(([id, lines]) => [id, Object.keys(lines).map(Number)])), words: (score.words || []).length, changes: all.filter(c => c.bar === 1 || strong.includes(c)).map(c => ({...c, clock: clock(c.at)}))};
}

// A song is a score saved as JSON, a module that exports `score` and `recipe`, or the script that `page` writes, which sets `SONG`.
async function open(file) {
  if (!statSync(file, {throwIfNoEntry: false})?.isFile()) throw new Error(`There is no song at ${resolve(file)}. Name the song.js that \`page\` wrote.`);
  if (file.endsWith('.json')) return {score: JSON.parse(readFileSync(file, 'utf8'))};
  // The script runs as it does in a page, and so do the files it includes, which see each other's names.
  const text = readFileSync(file, 'utf8'), others = [], run = path => runInThisContext(readFileSync(path, 'utf8'), {filename: path});
  globalThis.SetloomVisuals = {...visuals, include: (...files) => others.push(...files)};
  const module = /^\s*(export|import)\b/m.test(text) ? await import(pathToFileURL(resolve(file)).href) : run(resolve(file));
  for (const other of others) run(resolve(dirname(file), other));
  const song = module?.score ? module : globalThis.SONG;
  if (!song?.score) throw new Error(`${file} neither exports \`score\` nor sets \`SONG = {score, recipe}\`.`);
  return song;
}

const args = process.argv.slice(2), file = args.find(a => !a.startsWith('--')), json = args.includes('--json');
const song = file ? await open(file) : null;
if (args.includes('--check')) {
  if (song && !song.recipe) throw new Error(`${file} does not export \`recipe\`, so there is nothing to check.`);
  const wrong = check([song || study()]);
  console.log(wrong.length ? wrong.slice(0, 40).join('\n') : `All ${Object.keys(forms).length} forms and the song are in order.`);
  process.exitCode = wrong.length ? 1 : 0;
} else if (args.includes('--roles')) {
  const names = Object.keys(looks), table = Object.fromEntries(Object.entries(roles).map(([role, about]) => [role, {about, ...Object.fromEntries(names.map(look => [look, painted(look, role)]))}]));
  if (json) console.log(JSON.stringify(table, null, 2));
  else {
    console.log(`${'ROLE'.padEnd(9)}${names.map(n => n.padEnd(14)).join('')}`);
    for (const [role, {about, ...by}] of Object.entries(table)) console.log(`${role.padEnd(9)}${names.map(n => (by[n] || '-').padEnd(14)).join('')}${about}`);
    console.log('\nfilled: a shape in colour or tone. line: a stroke along the path. bare: cut out of what lies behind it and left as paper. -: not drawn.');
  }
} else if (song) {
  const {parts, controls, words, changes} = map(song.score, song.recipe || draftRecipe(song.score)), wide = Math.max(...parts.map(p => String(p.id).length)), range = p => p.notes ? p.lowest === p.highest ? `${p.lowest}` : `${p.lowest}-${p.highest}` : '';
  if (json) console.log(JSON.stringify({parts, controls, words, changes}, null, 2));
  else {
    console.log(`${'PARTS'.padEnd(wide + 4)}notes  pitch    ${'from the beginning of the song to its end'.padEnd(42)}${song.recipe ? 'in the recipe' : 'a first guess'}`);
    for (const p of parts) console.log(`  ${String(p.id).padEnd(wide)}  ${String(p.notes || '-').padEnd(6)} ${range(p).padEnd(8)} ${p.sounds.map(v => ' ▁▃▅▇'[v < 0.03 ? 0 : Math.min(4, 1 + Math.floor(v * 5))]).join('')}  ${[p.in.join(', '), p.name === String(p.id) ? '' : p.name, p.group, p.role].filter(Boolean).join(' · ')}`.trimEnd());
    if (Object.keys(controls).length) { console.log('\nCONTROLLERS THAT MOVE, for sound.control(part, number, t)'); for (const [id, numbers] of Object.entries(controls)) console.log(`  ${id.padEnd(wide)}  ${numbers.join(', ')}`); }
    if (words) console.log(`\nWORDS\n  ${words} syllables, in sound.words`);
    console.log('\nWHERE THE MUSIC CHANGES MOST'); for (const c of changes) console.log(`  ${c.clock}  at: ${String(c.at).padEnd(7)} bar ${String(c.bar).padEnd(4)}${c.enter.length ? '  enter: ' + c.enter.join(', ') : ''}${c.leave.length ? '  leave: ' + c.leave.join(', ') : ''}`);
  }
} else if (json) console.log(JSON.stringify(catalog(), null, 2));
else {
  for (const [kind, pieces] of Object.entries(catalog())) {
    console.log(`\n${kind.toUpperCase()}`);
    const wide = Math.max(...Object.keys(pieces).map(k => k.length));
    // Relatives stand below the first of their family, set in a little.
    const of = {form: forms, look: looks}[kind] || {}, kin = name => of[name]?.kin;
    for (const first of Object.keys(pieces).filter(name => !kin(name))) for (const name of [first, ...Object.keys(pieces).filter(name => kin(name) === first)]) console.log(`  ${(kin(name) ? '  ' + name : name).padEnd(wide + 2)}  ${pieces[name]}`);
  }
  const page = name => pathToFileURL(fileURLToPath(new URL(`../examples/visuals/${name}`, import.meta.url)));
  console.log(`\nLook at a combination, in a browser from disk:\n  ${page('live.html')}?look=sketch&form=whale&behind=city&palette=tropic\n  ${page('sheet.html')}?forms=whale:city,coupe::2&looks=sketch,neon&palettes=tropic,mix-4821&t=40&cols=2`);
}
