// SPDX-License-Identifier: AGPL-3.0-only
// The two commands that bring a song in: `song` measures it once, and `make` turns a creation into the plan its scene reads.
import {execFileSync} from 'node:child_process';
import {existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync} from 'node:fs';
import {registerHooks, stripTypeScriptTypes} from 'node:module';
import {tmpdir} from 'node:os';
import {dirname, join, relative, resolve, sep} from 'node:path';
import {pathToFileURL} from 'node:url';
import vm from 'node:vm';
import {find, INSTALLED, LIBRARY, list, ROOM, spoken} from './room.mjs';

const PACKAGE = resolve(LIBRARY, '..');

// A creation imports the library by its name in npm, wherever the library lies. So a creation can be moved, and it still runs when npm has put the next version into another folder.
// Node takes the types out of a .ts file by itself, but never in node_modules, so there we do it. Its warning that this function is new is of no use to anybody here.
// A creation is always a module, also in a project whose package.json says that its files are CommonJS.
const NAME = '@appautomaton/setloom/vj/', HOME = pathToFileURL(LIBRARY + sep).href;
const untyped = url => { const warn = process.emitWarning; process.emitWarning = () => {}; try { return stripTypeScriptTypes(readFileSync(new URL(url), 'utf8')); } finally { process.emitWarning = warn; } };
registerHooks({
  resolve: (name, context, next) => name.startsWith(NAME) ? {url: new URL(name.slice(NAME.length), HOME).href, shortCircuit: true} : next(name, context),
  load: (url, context, next) => !url.endsWith('.ts') ? next(url, context)
    : INSTALLED && url.startsWith(HOME) ? {format: 'module', source: untyped(url), shortCircuit: true}
    : next(url, {...context, format: 'module-typescript'}),
});

export const creations = () => list('creations').filter(id => existsSync(find('creations', id, 'creation.ts')));

// The plan as it was last made, or null.
export function planOf(id) {
  const file = find('creations', id, 'plan.js'); if (!existsSync(file)) return null;
  let plan; vm.runInNewContext(readFileSync(file, 'utf8'), {VJ: {creation: p => { plan = p; }}}); return plan;
}

// The package reads MIDI and stems already. Its page is made in a temporary folder, and only what a scene can use is kept: the notes, and how loud every part is.
export function song(name, {mix, midi, stems}) {
  if (!existsSync(join(PACKAGE, 'dist/browser/visuals.js'))) throw new Error('The package that reads the song was never built. Run `node packages/setloom/scripts/build.mjs`.');
  if (!midi && !stems) throw new Error('A scene needs the parts of a song. Give the MIDI, the stems or both.');
  // songs/<name>.mp3 is a link to the recording. A recording that lies there itself is never touched.
  const sound = join(ROOM, 'songs', `${name}.mp3`), from = realpathSync(mix), there = lstatSync(sound, {throwIfNoEntry: false}), same = there && existsSync(sound) && realpathSync(sound) === from;
  if (there && !there.isSymbolicLink() && !same) throw new Error(`${sound} is a recording and no link, so it stays. Give it as --mix, move it away, or take another name.`);
  const work = mkdtempSync(join(tmpdir(), 'vj-song-'));
  try {
    const more = [...midi ? ['--midi', resolve(midi)] : [], ...stems ? ['--stems', resolve(stems)] : []];
    execFileSync(process.execPath, [join(PACKAGE, 'bin/setloom.mjs'), 'page', resolve(mix), ...more, '--title', name, '--layout', 'bare', '--out', join(work, 'page')], {stdio: 'pipe'});
    const box = vm.createContext({console, atob, btoa}); box.globalThis = box;
    for (const file of [join(PACKAGE, 'dist/browser/visuals.js'), join(work, 'page/song.js')]) vm.runInContext(readFileSync(file, 'utf8'), box, {filename: file});
    const {bpm, rate, frames, duration, parts, energy, notes} = box.SONG.score, round = x => +x.toFixed(3);
    const data = {
      bpm, rate, frames, duration, parts: parts.map(p => p.name), about: parts.map(p => `${p.group ?? ''} ${p.role ?? ''}`.trim()), energy,
      notes: notes.map(([t, long, pitch, force, part]) => [round(t), round(long), pitch, force, part]),
    };
    mkdirSync(join(ROOM, 'songs'), {recursive: true}); writeFileSync(join(ROOM, 'songs', `${name}.data.js`), `globalThis.SONG=${JSON.stringify(data)};\n`);
    if (!same) { rmSync(sound, {force: true}); symlinkSync(relative(dirname(sound), from), sound); }
    return data;
  } catch (e) { throw e.stderr ? new Error(String(e.stderr).trim()) : e; } finally { rmSync(work, {recursive: true, force: true}); }
}

// The notes of a song that was measured before.
export function known(name) {
  const file = find('songs', `${name}.data.js`); if (!existsSync(file)) return null;
  const box = vm.createContext({}); vm.runInContext(readFileSync(file, 'utf8'), box); return box.SONG;
}

// What creations/<id>/plan.js should be: creation.ts, run again.
export async function compose(id) {
  const file = find('creations', id, 'creation.ts'); if (!existsSync(file)) throw new Error(`There is no creations/${id}/creation.ts. There are: ${creations().join(', ')}.`);
  // Node says what is wrong in the file, and only in its stack also where.
  const {default: plan} = await import(pathToFileURL(file)).catch(e => { const line = /creation\.ts:(\d+)/.exec(e.stack)?.[1]; throw line ? new Error(`line ${line}: ${e.message}`) : e; });
  const text = `// Written by \`node vj.mjs make ${id}\` from creation.ts. Changes here are lost.\nVJ.creation(${JSON.stringify({id, act: existsSync(join(dirname(file), 'act.js')), ...plan})});\n`;
  return {plan, text};
}

export async function make(id) {
  const {plan, text} = await compose(id); writeFileSync(join(dirname(find('creations', id, 'creation.ts')), 'plan.js'), text);
  return {plan, size: text.length};
}

// A creation of one's own to begin with: the starter of the scene, with the busiest part of the song in it.
export function begin(id, scene, name) {
  const data = known(name), folder = join(ROOM, 'creations', id), starter = join(LIBRARY, 'scenes', scene, 'starter');
  const busy = data.parts.map((part, i) => [data.notes.filter(n => n[4] === i).length, part]).sort((a, b) => b[0] - a[0]).map(([, part]) => part), bars = Math.floor(data.duration * data.bpm / 240);
  const fill = text => spoken(text).replaceAll('$SONG', name).replaceAll('$PART', busy[0].replaceAll("'", "\\'")).replaceAll('$OTHER', (busy[1] ?? busy[0]).replaceAll("'", "\\'")).replaceAll('$HALF', Math.round(bars / 2)).replaceAll('$END', bars - 1);
  const files = ['creation.ts', 'act.js'].map(file => [join(folder, file), fill(readFileSync(join(starter, file), 'utf8'))]);
  mkdirSync(folder, {recursive: true}); for (const [file, text] of files) writeFileSync(file, text);
}
