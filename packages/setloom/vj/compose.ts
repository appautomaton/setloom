// SPDX-License-Identifier: AGPL-3.0-only
// How a song and a scene are put together. A creation hears a song, says which sound does what, and gives back a plan: nothing but seconds and numbers.
// The scene reads the plan and never learns which song it was. `node vj.mjs make <creation>` runs this file in Node, so a wrong name stops here and not on the page.
import {existsSync, readFileSync} from 'node:fs';
import vm from 'node:vm';
import {find, list as listOf} from './room.mjs';

// ---- Hearing. Bars are counted from 0, and every answer is in seconds.
interface Song { bpm: number; rate: number; frames: number; duration: number; parts: string[]; energy: string; notes: [number, number, number, number, number][] }
export interface Points { at: [number, number][]; log?: boolean; line?: boolean }
// Strokes that lie closer together than this are one stroke to the eye.
const ONE = .065;

export function hear(name: string) {
  const file = find('songs', `${name}.data.js`);
  if (!existsSync(file)) {
    const there = listOf('songs').filter(f => f.endsWith('.data.js')).map(f => f.replace('.data.js', ''));
    throw new Error(`There is no song called "${name}". There are: ${there.join(', ')}. \`node vj.mjs song\` adds one.`);
  }
  const box = vm.createContext({}) as {SONG: Song};
  vm.runInContext(readFileSync(file, 'utf8'), box);
  const song = box.SONG, bar = 240 / song.bpm, at = (bars: number) => bars * bar;
  const index = (part: string) => {
    const i = song.parts.indexOf(part);
    if (i < 0) throw new Error(`"${name}" has no part called "${part}". It has: ${song.parts.join(', ')}.`);
    return i;
  };

  // Every stroke of a part between two bars. A chord is one stroke.
  const notes = (part: string, from = 0, to = 1e4) => {
    const p = index(part), out: number[] = [];
    for (const [t] of song.notes.filter(n => n[4] === p).sort((a, b) => a[0] - b[0])) {
      if (t >= at(from) - 1e-3 && t < at(to) && (!out.length || t - out[out.length - 1] > ONE)) out.push(t);
    }
    return out;
  };
  // The first stroke of a part at or after a bar, or the bar itself when none follows.
  const next = (part: string, from: number) => notes(part, from)[0] ?? at(from);
  // Several lists played as one.
  const weave = (...lists: number[][]) => lists.flat().sort((a, b) => a - b).filter((t, i, all) => !i || t - all[i - 1] > ONE);
  // Every second, third, fourth … stroke of a list.
  const every = (n: number, list: number[], first = 0) => list.filter((_, i) => i % n === first);
  // As many strokes as asked for, spread evenly over a list.
  const some = (n: number, list: number[]) => list.length <= n ? list : Array.from({length: n}, (_, i) => list[Math.floor((i + .5) * list.length / n)]);
  // Points [bar, value] as points [second, value].
  const over = (points: [number, number][], how: Omit<Points, 'at'> = {}): Points => ({at: points.map(([b, v]) => [at(b), v]), ...how});
  // The notes themselves, for a creation with an act of its own: when, how long, how high, how hard (0 to 1).
  const score = (part: string, from = 0, to = 1e4) => {
    const p = index(part);
    return song.notes.filter(n => n[4] === p && n[0] >= at(from) - 1e-3 && n[0] < at(to)).map(([t, long, pitch, force]) => ({t, long, pitch, force: force / 127}));
  };
  // How loud a part is, from 0 to 1 of its own loudest moment, with a value every `step` seconds.
  const level = (part: string, {step = .5, from = 0, to = 1} = {}): Points => {
    const p = index(part), raw = Buffer.from(song.energy, 'base64').subarray(p * song.frames, (p + 1) * song.frames), top = Math.max(1, ...raw), wide = Math.max(1, Math.round(step * song.rate)), out: [number, number][] = [];
    for (let i = 0; i < song.frames; i += wide) out.push([i / song.rate, from + (to - from) * Math.max(...raw.subarray(i, i + wide)) / top]);
    return {at: out, line: true};
  };
  return {name, bar, at, duration: song.duration, parts: song.parts, notes, next, weave, every, some, over, level, score};
}

// ---- What a scene can be told. A scene lists its cues once, each with its kind and one sentence. The types, the check and the help all come from that list.
type Limits = {duration: number; notes: string[]};
type Test = (value: any, limits: Limits) => string | undefined;   // What is wrong with it, or nothing.
export interface Kind<T> { about: string; says: string; wrong: Test; like?: T }
export type Told<C> = {[K in keyof C]?: C[K] extends Kind<infer T> ? T : Told<C[K]>};
const kind = <T>(says: string, wrong: Test) => (about: string): Kind<T> => ({about, says, wrong});

const number = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const second: Test = (v, {duration}) => !number(v) ? 'is no number' : v > duration + 1 ? `is at ${v.toFixed(1)} s, after the end of the song` : undefined;
const rising = (list: number[]) => list.every((v, i) => !i || v >= list[i - 1]);
const list: Test = (v, limits) => !Array.isArray(v) ? 'is no list' : !v.length ? 'is an empty list. Perhaps the part does not play between these bars' : v.map(x => second(x, limits)).find(Boolean);

export const time = kind<number>('a second', second);
export const times = kind<number[]>('a list of seconds', list);
export const strokes = kind<number[]>('a list of seconds, one after the other', (v, limits) => list(v, limits) ?? (rising(v) ? undefined : 'is not in the order of time'));
export const amount = kind<number>('a number', v => number(v) ? undefined : 'is no number');
export const pair = kind<[number, number]>('two numbers', v => Array.isArray(v) && v.length === 2 && v.every(number) ? undefined : 'is no pair of numbers');
export const span = kind<[number, number, number]>('[first second, last second, seconds for a floor]', v => Array.isArray(v) && v.length === 3 && v.every(number) ? undefined : 'does not have three numbers');
export const points = kind<Points>('points over the seconds, from over() or level()', v => {
  if (!Array.isArray(v?.at) || !v.at.length || !v.at.every((p: unknown) => Array.isArray(p) && p.length === 2 && p.every(number))) return 'has no list of [second, value] in `at`';
  return rising(v.at.map((p: number[]) => p[0])) ? undefined : 'has points that are not in the order of time';
});
// A list of marks, each with its second first and the same number of values. `more`: how many a mark may have instead.
export const marks = (long: number, more = long): Test => v => {
  if (!Array.isArray(v) || !v.length) return 'has no marks';
  const full = v[0]?.length === more ? more : long, bad = v.findIndex(m => !Array.isArray(m) || m.length !== full || !m.every(number));
  return bad >= 0 ? `needs ${full} numbers in every mark, and mark ${bad + 1} has ${v[bad]?.length ?? 'none'}` : rising(v.map(m => m[0])) ? undefined : 'has marks that are not in the order of time';
};
// A table, with a test of its own. `named` is the test for the names in it.
export const table = <T>(says: string, wrong: Test = () => undefined) => kind<T>(says, (v, limits) => typeof v !== 'object' || v === null ? 'is no table' : wrong(v, limits));
export const named = (names: string[], what: string): Test => v => {
  const odd = (Array.isArray(v) ? v : Object.keys(v)).find((name: string) => !names.includes(name));
  return odd === undefined ? undefined : `knows no ${what} "${odd}". There is: ${names.join(', ')}`;
};

// `styles` are the cues a style may change: those that say how it looks. `help` is printed by `node vj.mjs cues`, below the cues.
// `whole` looks at all of them together and says what doesn't fit.
interface Scene { id: string; cues: object; styles?: string[]; help?: string; whole?: (cues: any) => string | undefined }
// `options` are choices one can switch while it plays, as a piece has them, and the last argument of compose() says what each value changes. `data` is for the act and nobody else reads it.
interface Choice { title: string; values: {[value: string]: string} }
// `tracks` are eight colours for the list of tracks in a Show, so that it looks as if it belonged to the picture. Neighbours should differ.
export interface About { title: string; about: string; moment: number; tracks?: string[]; options?: {[name: string]: Choice}; data?: unknown }
export type Plan = About & {styles: object; scene: string; song: string; sound: string; duration: number; bar: number; cues: object; notes?: string[]};

const isKind = (v: object): v is Kind<unknown> => typeof (v as Kind<unknown>).wrong === 'function';
function check(cues: object, told: object, limits: Limits, path: string[] = []) {
  for (const [name, value] of Object.entries(told)) {
    const cue = (cues as Record<string, object>)[name], where = [...path, name].join('.');
    if (value === undefined) throw new Error(`"${where}" has no value. A list may be shorter than you think.`);
    if (!cue) throw new Error(`The scene has no cue "${where}". Here it has: ${Object.keys(cues).join(', ')}.`);
    if (!isKind(cue)) { check(cue, value, limits, [...path, name]); continue; }
    const wrong = cue.wrong(value, limits);
    if (wrong) throw new Error(`"${where}" ${wrong}. It has to be ${cue.says}.`);
  }
}

// Puts them together. What a creation does not mention stays as the scene has it: it stands there from the beginning.
export function compose<C extends Scene>(scene: C, song: ReturnType<typeof hear>, about: About, cues: Told<C['cues']>, styles: {[value: string]: Told<C['cues']>} = {}): Plan {
  const limits: Limits = {duration: song.duration, notes: []};
  if (!about.title || !about.about) throw new Error('A creation needs a title, and one sentence in `about` that says what is seen.');
  if (about.tracks && (about.tracks.length !== 8 || !about.tracks.every(c => /^#[0-9a-f]{6}$/.test(c)))) throw new Error('`tracks` has to be a list of eight colours such as #3fd8f2.');
  if (second(about.moment, limits)) throw new Error('`moment` has to be a second of the song that shows it well.');
  // What a style mentions takes the place of what was there. In a group of cues, such as `answer`, the others stay.
  const known = scene.cues as Record<string, object>, base = cues as Record<string, object>, dressed: Record<string, object> = {};
  const together = (all: object) => { const wrong = scene.whole?.(all); if (wrong) throw new Error(wrong); };
  check(scene.cues, cues, limits); together(cues);
  for (const [name, choice] of Object.entries(about.options ?? {})) {
    if (!choice?.title || !choice.values) throw new Error(`The choice "${name}" in \`options\` needs a title and values, as in {title: 'Light', values: {night: 'Night', cold: 'Cold'}}. What only your act reads belongs in \`data\`.`);
  }
  const values = Object.values(about.options ?? {}).flatMap(o => Object.keys(o.values)), may = scene.styles ?? [];
  for (const [name, style] of Object.entries(styles)) {
    if (!values.includes(name)) throw new Error(`The style "${name}" is no value of a choice in \`options\`. There are: ${values.join(', ') || 'none'}.`);
    const never = Object.keys(style).find(cue => !may.includes(cue));
    if (never) throw new Error(`The style "${name}" can't change \`${never}\`, because that is built once. A style may change: ${may.join(', ')}.`);
    check(scene.cues, style, limits, [name]);
    dressed[name] = Object.fromEntries(Object.entries(style).map(([cue, value]) => [cue, isKind(known[cue]) ? value : {...base[cue], ...value as object}]));
    together({...cues, ...dressed[name]});
  }
  return {...about, styles: dressed, scene: scene.id, song: song.name, sound: `songs/${song.name}.mp3`, duration: song.duration, bar: song.bar, cues, ...limits.notes.length && {notes: limits.notes}};
}

// The tables of a scene as its own files have them, so that a name is written down only once.
export function tablesOf(space: string, files: string[]) {
  const box = vm.createContext({Math});
  for (const file of ['parts/curve', ...files]) vm.runInContext(readFileSync(new URL(`${file}.js`, import.meta.url), 'utf8'), box, {filename: `${file}.js`});
  return vm.runInContext(space, box);
}
