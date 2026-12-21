#!/usr/bin/env node
// SPDX-License-Identifier: AGPL-3.0-only
// What there is to build a picture from, read from the code itself.
//   node catalog.mjs                    every piece, with one line about it
//   node catalog.mjs song.mjs           the parts of your song, and where its music changes
//   node catalog.mjs song.mjs --check   look through its recipe and draw every form in it, without a browser
//   --json                              either list for a program
// `song.mjs` exports `score` and `recipe`. A score saved as JSON works too, for the parts and the changes.
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createSound, forms, ingredients, lines, looks, palette, palettes, study} from '../../dist/esm/visuals.js';

const list = (of, keep = () => true) => Object.fromEntries(Object.entries(of).filter(([, v]) => keep(v)).map(([k, v]) => [k, v.about || '']));
const catalog = () => ({
  form: list(forms),
  behind: Object.fromEntries(Object.keys(list(forms, f => f.far)).map(k => [k, `The ${k} form, far away on the horizon.`])),
  look: {cloth: 'The open sheet of silk with one string for each part of the song, and no figure.', ...list(looks)},
  // A plain palette is six colours. A brilliant one is a ring of eight hues, and every part of the song keeps its own place on it.
  'plain palette': {...list(palettes, p => !p.ring), song: 'The colours the recipe gives, which is also where every stage starts.'},
  'brilliant palette': {...list(palettes, p => p.ring), 'mix-<number>': 'An invented palette. Any number works, and the same number always gives the same colours.'},
  'cloth state': ingredients.silk.about,
  'string state': ingredients.strings.about,
});

function check(songs) {
  const wrong = [], say = (where, what) => wrong.push(`${where}: ${what}`), oneOf = names => `There are: ${names.join(', ')}`;
  for (const [kind, of] of Object.entries({form: forms, look: looks, palette: palettes})) for (const [k, v] of Object.entries(of)) if (!v.about) say(`${kind} ${k}`, 'has no `about` line');

  // A role is known when some material paints it or reads its outline.
  const roles = new Set(['ground', 'air', 'seam', 'line', 'contour', 'limb1', 'glint', 'pane', 'farline', 'far', 'lamp', 'figure']);
  for (const m of Object.values(looks)) for (const role of Object.keys(m.reading || {})) roles.add(role.split(' ')[0]);
  for (const role of ['mass', 'ledge', 'plane', 'dark', 'accent', 'shade', 'light', 'thread', 'rim', 'spoke']) roles.add(role);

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
    for (const {form, behind} of recipe.forms || []) {
      if (!forms[form]) say(here, `unknown form "${form}". ${oneOf(Object.keys(forms))}`);
      if (behind && !forms[behind]?.far) say(here, `"${behind}" cannot stand behind. ${oneOf(Object.keys(catalog().behind))}`);
    }
    if (wrong.some(w => w.startsWith(here))) continue;

    const sound = createSound(score);
    for (const [form, drawing] of Object.entries(forms)) for (let i = 0; i < 9; i++) {
      const t = score.duration * (i + 0.5) / 9, bars = t * score.bpm / 240, seen = `form ${form} in ${name} at ${t.toFixed(1)} s`;
      const motion = {sound, t, turn: bars * 2, flow: bars / 4, kick: sound.group(recipe.groups.low.parts, t, 0.06), lean: sound.group(recipe.groups.voice.parts, t, 0.5) * 2 - 1};
      try {
        const paths = drawing.draw(motion);
        if (!paths.some(p => p.role === 'body')) say(seen, 'has no path with role "body", so it cannot turn into another form');
        for (const p of [...paths, ...(drawing.far?.(motion) || [])]) {
          if (/NaN|Infinity|undefined/.test([p.d, p.tube, p.m, p.o].join(' '))) say(seen, `a ${p.role} path holds a number that is not a number`);
          if (!roles.has(p.role)) say(seen, `unknown role "${p.role}". ${oneOf([...roles])}`);
          if (![1, 2, 3].includes(p.tier)) say(seen, `a ${p.role} path has no tier 1, 2 or 3`);
          lines.flatten(p.d);
        }
      } catch (e) { say(seen, e.message); }
    }
  }
  return [...new Set(wrong)];
}

// Where the music changes. Every fourth bar line is compared with what sounds in the four bars on either side of it.
function map(score) {
  const sound = createSound(score), bar = 240 / score.bpm, clock = t => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
  const heard = (part, from) => { let sum = 0; for (let k = 0; k < 32; k++) sum += sound.measured(part, from + (k + 0.5) * bar / 8); return sum / 32; };
  const blocks = Array.from({length: Math.floor(score.duration / bar / 4)}, (_, i) => score.parts.map((_, p) => heard(p, i * 4 * bar)));
  const changes = blocks.map((now, i) => {
    const before = blocks[i - 1] || now.map(() => 0), names = keep => score.parts.filter((_, p) => keep(now[p], before[p])).map(p => p.name);
    return {bar: i * 4 + 1, at: +(i * 4 * bar).toFixed(2), enter: names((a, b) => a > 0.08 && b < 0.03), leave: names((a, b) => a < 0.03 && b > 0.08), size: now.reduce((sum, a, p) => sum + Math.abs(a - before[p]), 0)};
  });
  const strong = [...changes.slice(1)].sort((a, b) => b.size - a.size).slice(0, 12).map(c => c.bar);
  return {parts: score.parts.map(({id, name, group, role}) => ({id, name, group, role})), changes: changes.filter(c => c.bar === 1 || strong.includes(c.bar)).map(c => ({...c, clock: clock(c.at)}))};
}

const args = process.argv.slice(2), file = args.find(a => !a.startsWith('--')), json = args.includes('--json');
const song = !file ? null : file.endsWith('.json') ? {score: JSON.parse(readFileSync(file, 'utf8'))} : await import(pathToFileURL(resolve(file)).href);
if (song && !song.score) throw new Error(`${file} does not export \`score\`.`);
if (args.includes('--check')) {
  if (song && !song.recipe) throw new Error(`${file} does not export \`recipe\`, so there is nothing to check.`);
  const wrong = check([song || study()]);
  console.log(wrong.length ? wrong.slice(0, 40).join('\n') : `All ${Object.keys(forms).length} forms and the song are in order.`);
  process.exitCode = wrong.length ? 1 : 0;
} else if (song) {
  const {parts, changes} = map(song.score);
  if (json) console.log(JSON.stringify({parts, changes}, null, 2));
  else {
    console.log('PARTS'); for (const p of parts) console.log(`  ${String(p.id).padStart(3)}  ${p.name.padEnd(20)} ${p.group.padEnd(12)} ${p.role}`);
    console.log('\nWHERE THE MUSIC CHANGES MOST'); for (const c of changes) console.log(`  ${c.clock}  at: ${String(c.at).padEnd(7)} bar ${String(c.bar).padEnd(4)}${c.enter.length ? '  enter: ' + c.enter.join(', ') : ''}${c.leave.length ? '  leave: ' + c.leave.join(', ') : ''}`);
  }
} else if (json) console.log(JSON.stringify(catalog(), null, 2));
else {
  for (const [kind, pieces] of Object.entries(catalog())) {
    console.log(`\n${kind.toUpperCase()}`);
    const wide = Math.max(...Object.keys(pieces).map(k => k.length));
    for (const [name, about] of Object.entries(pieces)) console.log(`  ${name.padEnd(wide)}  ${about}`);
  }
  console.log('\nSee any combination:  sheet.html?forms=whale:city,coupe&looks=sketch,neon&palettes=tropic,mix-4821&t=40&cols=2\nWatch it move:        live.html?look=sketch&form=whale&behind=city&palette=tropic\nPut it in a page:     README.md, beside this file');
}
