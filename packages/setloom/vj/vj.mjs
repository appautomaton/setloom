#!/usr/bin/env node
// SPDX-License-Identifier: AGPL-3.0-only
// The command line of the library. `node vj.mjs` explains itself.
import {existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import vm from 'node:vm';
import {begin, compose, creations, known, make, planOf, song} from './creations.mjs';
import {record} from './record.mjs';
import {CLONE, ELSEWHERE, find as fileOf, INSTALLED, LIBRARY, list as listOf, own, ROOM, roomPath, spoken} from './room.mjs';
import {makeShow} from './show.mjs';

const at = (...p) => join(LIBRARY, ...p), inRoom = (...p) => join(ROOM, ...p), read = (...p) => readFileSync(at(...p), 'utf8'), print = text => console.log(spoken(text));
const STATES = ['keep', 'fix', 'open', 'drop'], BUDGET = {preview: 4, present: 8}, FAMILIES = ['Machines', 'Moonlight', 'Glass', 'Sweets', 'Water', 'Places', 'Drawings', 'Studies'];
class Wrong extends Error {}
const wrong = message => { throw new Wrong(message); };

// ---- What is there. A piece runs in a context of its own, as it has a page of its own.
const FILES = readdirSync(at('pieces')).filter(f => f.endsWith('.js')).sort();
const pieces = FILES.map(file => { let piece; const box = vm.createContext({VJ: {piece: p => { piece = p; }}}); vm.runInContext(read('engines.js'), box); try { vm.runInContext(read('pieces', file), box, {filename: `pieces/${file}`}); } catch (e) { wrong(`pieces/${file}: ${e.message}`); } return piece ?? wrong(`pieces/${file} calls no VJ.piece.`); }).sort((a, b) => a.no - b.no);
// Verdicts belong to a room, because they are what one person said. The library has none.
const JUDGED = existsSync(inRoom('verdicts.json')), said = () => JUDGED ? JSON.parse(readFileSync(inRoom('verdicts.json'), 'utf8')) : {}, still = id => `stills/${id}.webp`;
// The word of the user counts. Without it the agent's is shown, and it stays a suggestion.
const verdict = v => v?.user ? {state: v.user.state, by: 'user', words: v.user.words} : v?.agent ? {state: v.agent.state, by: 'agent', words: v.agent.words} : {state: 'open', by: 'agent', words: ''};
const catalogue = () => { const verdicts = said(); return {pieces: pieces.map(({files, mount, source, ...p}) => ({...p, still: still(p.id), source: `packages/setloom/vj/${source ?? files.at(-1)}`, round: verdicts[p.id]?.round ?? 1, verdict: verdict(verdicts[p.id])}))}; };
// What the user has dropped is gone for good: it is on no page and in no list. Its number stays taken.
const gone = p => p.verdict.state === 'drop' && p.verdict.by === 'user';
const keep = all => { writeFileSync(inRoom('verdicts.json'), `{\n${Object.entries(all).map(([id, v]) => `  ${JSON.stringify(id)}: ${JSON.stringify(v)}`).join(',\n')}\n}\n`); build(); };
// What was made for a song, with the piece it is played in.
const works = () => creations().map(id => ({id, plan: planOf(id)})).filter(c => c.plan).map(({id, plan: {title, about, scene, song, duration, moment}}) => ({id, title, about, scene, song, loop: duration, moment, ...own(id) && {own: true}}));
const page = (home, judged = home === ROOM && JUDGED) => `/* Written by \`node vj.mjs build\` from pieces/ and creations/. Changes here are lost. */\nglobalThis.VJ_CATALOG = ${JSON.stringify({pieces: catalogue().pieces.filter(p => !judged || !gone(p)).map(({verdict, round, ...p}) => judged ? {...p, round, verdict} : p), creations: works().filter(c => home === ROOM || !c.own)}, null, 1)};\n`;
// The library has a list of its own, and a room has one with everything in it. A library from npm is as it was published.
const LISTS = INSTALLED ? [ROOM] : [...new Set([LIBRARY, ROOM])], build = () => { for (const home of LISTS) { mkdirSync(home, {recursive: true}); writeFileSync(join(home, 'catalog.js'), page(home)); } };
const ours = what => { if (INSTALLED) wrong(`${what} changes the library, and npm would throw the change away with the next version. Do it in a clone of https://github.com/appautomaton/setloom.`); };
const REVIEW = `${pathToFileURL(at('review/index.html'))}${ELSEWHERE && existsSync(inRoom('catalog.js')) ? `?room=${roomPath}` : ''}#all`;

// ---- What the commands share.
const HELP = `The moving pictures of Setloom. Look through all of them in a browser:
  ${REVIEW}

${INSTALLED ? 'Your songs and creations go into the folder setloom-vj where you run this. --room FOLDER, or SETLOOM_VJ_ROOM, names another one, which has to be there.' : "Run it from anywhere. --room FOLDER, or SETLOOM_VJ_ROOM, names a folder with songs/ and creations/ that aren't in the library. Songs, creations and verdicts then go there. new, take and prints change the library."}

  node vj.mjs list [--family Machines] [--state keep]        every piece with its cost and one line about it, and in a room with verdicts also its state. What the user dropped only with --state drop
  node vj.mjs show <id or number> [more of them]             what it looks like, what the notes change, which music it suits, its choices and addresses
  node vj.mjs show <creation or piece> --mix FILE --out FOLDER    makes the page of a finished song with this picture. Also --stems FOLDER, --midi FILE_OR_FOLDER, --title TEXT, --cover SECOND, --font NAME
  node vj.mjs record <creation> --mix FILE --out FILE.mp4    writes a creation as a video, frame by frame. Also --from SECOND, --to SECOND, --width, --height and any choice
  node vj.mjs url <id or number> [theme=night t=12 quality=present still]    the address of exactly this picture
  node vj.mjs parts [word]                                   the single machines of the wall
  node vj.mjs verdict <id or number> keep|fix|drop|open "words" [--by user]    what somebody says about it. \`--by user\` only for the user's own words
  node vj.mjs renew <ids or numbers>    the piece was made anew, so everything said about the old one is forgotten, also on the review page
  node vj.mjs song [name]                                    the songs that are there, or who plays what in one of them
  node vj.mjs song <name> --mix FILE [--midi FILE_OR_FOLDER] [--stems FOLDER]    measures a song once, for every scene
  node vj.mjs create <creation> --scene tokyo --song <name>  a small creation that already works, to write your own in
  node vj.mjs make <creation>                                writes the plan of creations/<creation>/creation.ts, or says what is wrong in it. Without a name all of them
  node vj.mjs cues <scene>                                   everything a song can do in a scene
  node vj.mjs new <id>                                       a small piece in the library that already works, to draw your own in
  node vj.mjs take <report.json>                             stores the stills and costs that bench.html measured
  node vj.mjs prints <report.json>                           stores what prints.html drew as the standard that every later change is compared with
  node vj.mjs build                                          writes catalog.js again
  node vj.mjs check                                          finds what is missing, broken, too slow or out of date

list, show and parts also take --json. Families: ${FAMILIES.join(', ')}.
States: ${STATES.join(', ')}. A question mark behind a state means that an agent suggests it and the user has not decided. A room has verdicts when it has a verdicts.json, and {} is enough to begin.`;
const flags = (args, allowed) => { const rest = [], on = {}; for (let i = 0; i < args.length; i++) { if (!args[i].startsWith('--')) { rest.push(args[i]); continue; } const name = args[i].slice(2); if (!(name in allowed)) wrong(`There is no --${name} here. ${Object.keys(allowed).length ? `There is: ${Object.keys(allowed).map(k => `--${k}`).join(', ')}.` : ''}`); if (allowed[name] === true) { on[name] = true; continue; } const value = args[++i]; if (!allowed[name].includes(value)) wrong(`--${name} is one of: ${allowed[name].join(', ')}.`); on[name] = value; } return {rest, on}; };
const find = key => { const list = catalogue().pieces; if (!key) wrong('Say which piece, by its id or its number. `list` has them all.'); return list.find(p => p.id === key || String(p.no) === key) ?? wrong(`There is no piece "${key}". There are: ${list.map(p => `${p.no} ${p.id}`).join(', ')}.${creations().length ? ` Creations: ${creations().join(', ')}.` : ''} Your own are looked for in ${ROOM}.`); };
const json = value => print(JSON.stringify(value, null, 1)), state = v => v.state + (v.by === 'user' ? '' : '?'), over = cost => Object.keys(BUDGET).filter(q => cost?.[q] > BUDGET[q]);
const table = rows => { const wide = rows[0].map((_, i) => Math.max(...rows.map(r => String(r[i]).length))); return rows.map(r => r.map((x, i) => i === r.length - 1 ? x : String(x).padEnd(wide[i])).join('  ')).join('\n'); };
const NAME = /^[a-z][a-z0-9-]*$/, NAMES = 'A name has small letters, digits and hyphens, and begins with a letter';
const RESERVED = ['piece', 't', 'still', 'quality'], address = (id, more = []) => `${pathToFileURL(at('stage.html'))}?${[`piece=${id}`, ...more].join('&')}`;

// ---- The machines of the wall, from the files of the wall itself. They build nothing until they are hung, so they need no browser.
function machines() {
  // A machine without an `about` of its own is described by the comment above it.
  const box = vm.createContext({atob, Wall: {}, console}), above = {}; for (const f of ['songs/study.data', 'scenes/wall/music', 'parts/mesh', ...['look', 'parts', 'modules', 'more', 'plans', 'desk'].map(f => `scenes/wall/${f}`)]) { const code = read(`${f}.js`); vm.runInContext(code, box, {filename: `${f}.js`}); for (const [, comment, id] of code.matchAll(/\/\/ (?:---- )?([^\n]+)\n\s+(\w+): \{/g)) above[id] = comment; }
  const {list, colours, parts} = vm.runInContext('({list: Modules, colours: Look.names.filter(n => Look.printed(n)), parts: SONG.parts})', box);
  return {colours: [...colours], parts: [...parts], list: Object.entries(list).map(([id, m]) => ({id, title: m.title ?? id, w: m.w, h: m.h, body: m.body ?? null, accent: m.accent ?? null, part: m.part ?? null, about: m.about ?? above[id] ?? null, reads: m.reads ?? (m.part === 'all' ? 'Reads everything together.' : m.part ? `Reads the part \`${m.part}\`.` : null)}))};
}

const COMMANDS = {
  list(args) {
    const {on} = flags(args, {state: STATES, family: FAMILIES, json: true}), list = catalogue().pieces.filter(p => (on.state ? p.verdict.state === on.state : !gone(p)) && (!on.family || p.family === on.family));
    if (on.json) return json(list.map(({no, id, title, family, verdict: v, cost, about, fits}) => ({no, id, title, family, state: v.state, by: v.by, cost, about, fits})));
    if (!list.length) return print('No piece is like that.');
    print(table(list.map(p => [String(p.no).padStart(2), p.id, ...JUDGED ? [state(p.verdict)] : [], p.cost ? `${p.cost.preview.toFixed(1)}/${p.cost.present.toFixed(1)} ms${over(p.cost).length ? '!' : ''}` : 'not measured', p.about])));
    print(`\n\`show\` with a few of these ids says which music each one suits. ${JUDGED ? '? an agent suggests it, the user has not decided. ' : ''}! over the budget of 4 ms (preview) or 8 ms (present).\nLook through all of them: ${REVIEW}`);
  },
  record(args) { record(args, planOf, wrong); },
  show(args) {
    if (args.some(a => a === '--mix' || a === '--out')) return makeShow(args, id => pieces.find(p => p.id === find(id).id), planOf, wrong);
    const {rest, on} = flags(args, {json: true}), list = (rest.length ? rest : [undefined]).map(find); if (on.json) return json(rest.length > 1 ? list : list[0]);
    print(list.map(p => [`${p.no} ${p.title} (${p.id}), ${p.family}`, p.about, ...table([
      ['  Notes', p.notes], ['  Suits', p.fits], ...JUDGED ? [['  Verdict', p.verdict.by === 'agent' && !p.verdict.words ? 'open, nobody has judged this version yet' : `${p.verdict.state}, ${p.verdict.by === 'user' ? 'said by the user' : 'suggested by an agent'}${p.verdict.words ? `: ${p.verdict.words}` : ''}`]] : [],
      ...Object.entries(p.options).map(([k, {title, values}], i) => [i ? '' : '  Choices', `${k}=${Object.entries(values).map(([v, name]) => v.toLowerCase() === name.toLowerCase() ? v : `${v} (${name})`).join(' | ')}`]),
      ['  Time', `starts again after ${p.loop} s, and second ${p.moment} shows it well`],
      ['  Cost', p.cost ? `${p.cost.preview} ms in preview, ${p.cost.present} ms in present${over(p.cost).length ? `. Over the budget in ${over(p.cost).join(' and ')}` : ''}` : 'not measured yet'],
      ['  Still', existsSync(at(p.still)) ? at(p.still) : `none here. ${pathToFileURL(at('bench.html'))}?pieces=${p.id} makes it`], ['  Open', address(p.id, [`t=${p.moment}`])], ['  For a show', address(p.id, ['quality=present'])],
      ['  Code', `${p.source}, mounted by packages/setloom/vj/pieces/${p.id}.js`], ['  Your song', `${p.song}${p.creation ? '' : CLONE}`]]).split('\n')].join('\n')).join('\n\n'));
  },
  url([key, ...wishes]) {
    const p = find(key), names = [...Object.keys(p.options), 't', 'quality', 'still'];
    print(address(p.id, wishes.map(wish => {
      const [name, value] = wish.split('='); if (!names.includes(name)) wrong(`${p.title} has no "${name}". There is: ${names.join(', ')}.`); if (name === 'still') return 'still';
      if (name === 't' && !(value && +value >= 0 && +value <= p.loop)) wrong(`t is a second from 0 to ${p.loop}.`);
      const values = name === 'quality' ? Object.keys(BUDGET) : Object.keys(p.options[name]?.values ?? {}); if (name !== 't' && !values.includes(value)) wrong(`${name} is one of: ${values.join(', ')}.`); return `${name}=${value}`;
    })));
  },
  parts(args) {
    const {rest: [word = ''], on} = flags(args, {json: true}), {list, colours, parts} = machines(), found = list.filter(m => JSON.stringify(m).toLowerCase().includes(word.toLowerCase())); if (on.json) return json({machines: found, colours, parts});
    if (!found.length) wrong(`No machine has "${word}" in its name, its colours or what it reads.`);
    print(table([['name', 'cells', 'colours', 'what it shows'], ...found.map(m => [m.id, `${m.w}x${m.h}`, [m.body, m.accent].filter(Boolean).join(', ') || 'its own', [m.about, m.reads].filter(Boolean).join(' ') || 'Nothing is written down about it.'])]));
    print(`\nA wall asks for name/body/part/accent, and only the name is needed: gain/maize/kick/black. Bodies: ${colours.join(', ')}. Parts: ${parts.join(', ')}.\nTry some by themselves: ${pathToFileURL(at('scenes/wall/index.html'))}?pick=octave,gears,ball//felt/ballA`);
  },
  verdict(args) {
    if (!JUDGED) wrong(`Verdicts belong to a room. Name one with --room, and begin with a verdicts.json that holds {}.`);
    const {rest: [key, next, ...words], on} = flags(args, {by: ['user', 'agent']}), p = find(key), by = on.by ?? 'agent', text = words.join(' ').trim(); if (!STATES.includes(next)) wrong(`A verdict is one of: ${STATES.join(', ')}.`); if (!text && by === 'agent') wrong('Say why, in one sentence.');
    const all = said(); all[p.id] = {...all[p.id], [by]: {state: next, words: text}}; keep(all);
    const now = find(p.id).verdict; print(`${p.title}: ${now.state}, ${now.by === 'user' ? 'said by the user' : 'suggested by an agent'}.${by === 'agent' && now.by === 'user' ? ' Your suggestion is stored, and the word of the user counts.' : ''}`);
  },
  renew(keys) {
    if (!JUDGED) wrong('Verdicts belong to a room. Name one with --room.'); if (!keys.length) wrong('Say which pieces were made anew: node vj.mjs renew 3 willow'); const all = said();
    for (const p of keys.map(find)) { all[p.id] = {round: (all[p.id]?.round ?? 1) + 1}; print(`${p.title}: version ${all[p.id].round}, and nobody has judged it yet.`); } keep(all);
  },
  song(args) {
    const tell = (name, {bpm, duration, parts, notes}) => { const bar = t => Math.floor(t * bpm / 240 + 1e-3); print(`${fileOf('songs', `${name}.data.js`)}: ${bpm} beats a minute, ${duration.toFixed(1)} s, ${Math.round(duration * bpm / 240)} bars, ${notes.length} notes.`);
      print(table(parts.map((part, i) => { const mine = notes.filter(n => n[4] === i).map(n => n[0]); return [`  ${part}`, mine.length || 'no notes', mine.length ? `bar ${bar(Math.min(...mine))} to ${bar(Math.max(...mine))}` : 'only its loudness']; }))); };
    const there = listOf('songs').filter(f => f.endsWith('.data.js')).map(f => f.replace('.data.js', ''));
    if (!args.length) return print(there.join('\n')); if (args.length === 1) return known(args[0]) ? tell(args[0], known(args[0])) : wrong(`There is no song "${args[0]}". There are: ${there.join(', ')}.`);
    const name = args[0], on = {}; for (let i = 1; i < args.length; i += 2) { const key = args[i].replace(/^--/, ''); if (!['mix', 'midi', 'stems'].includes(key) || !args[i + 1]) wrong('node vj.mjs song night --mix night.mp3 --midi midi/ --stems stems/'); on[key] = args[i + 1]; }
    if (!NAME.test(name)) wrong(`"${name}" can't be the name of a song. ${NAMES}: node vj.mjs song night --mix night.mp3 --midi midi/ --stems stems/`); if (!on.mix) wrong('Say where the recording is: node vj.mjs song night --mix night.mp3 --midi midi/ --stems stems/'); for (const file of Object.values(on)) if (!existsSync(file)) wrong(`${file} is missing.`);
    let data; try { data = song(name, on); } catch (e) { wrong(e.message); } tell(name, data);
  },
  create(args) {
    const [id] = args, on = Object.fromEntries([1, 3].map(i => [args[i], args[i + 1]])), scene = on['--scene'], name = on['--song'], use = 'node vj.mjs create night --scene tokyo --song altum';
    if (!id || !scene || !name) wrong(`Say what it is called, in which scene it plays and to which song: ${use}`); if (!NAME.test(id)) wrong(`"${id}" can't be the name of a creation. ${NAMES}: ${use}`); if (existsSync(fileOf('creations', id))) wrong(`creations/${id} is already there.`);
    if (!existsSync(at('scenes', scene, 'starter'))) wrong(`${scene} has no cues for a song yet. These have: ${readdirSync(at('scenes')).filter(s => existsSync(at('scenes', s, 'starter'))).join(', ')}.`);
    if (!known(name)) wrong(`There is no song "${name}". \`node vj.mjs song\` lists them, and adds one.`); begin(id, scene, name); return COMMANDS.make([id]);
  },
  async make(ids) {
    for (const id of ids.length ? ids : creations()) { const {plan, size} = await make(id).catch(e => wrong(`creations/${id}: ${e.message}`)); for (const note of plan.notes ?? []) print(`${id}: ${note}`); print(`${id}: ${plan.title}, ${plan.song} in ${plan.scene}, ${Math.round(size / 1024)} KB\n  ${pathToFileURL(at('film.html'))}?creation=${id}${own(id) ? `&room=${roomPath}` : ''}`); if (!existsSync(fileOf(plan.sound))) print(`  ${plan.sound} is missing, so nothing sounds there yet. \`node vj.mjs song ${plan.song} --mix FILE\` with the MIDI or the stems puts it there.`); }
    build();
  },
  async cues([scene]) {
    const file = at('scenes', scene ?? '', 'cues.ts'); if (!scene || !existsSync(file)) wrong(`Say which scene. These have cues: ${readdirSync(at('scenes')).filter(s => existsSync(at('scenes', s, 'cues.ts'))).join(', ')}.`);
    const rows = [], walk = (cues, path) => { for (const [name, cue] of Object.entries(cues)) if (typeof cue.wrong === 'function') rows.push([[...path, name].join('.'), cue.about, `(${cue.says})`]); else walk(cue, [...path, name]); };
    const {cues, help = ''} = Object.values(await import(pathToFileURL(file)))[0]; walk(cues, []); print(rows.map(([name, about, says]) => `${name.padEnd(28)} ${about} ${says}`).join('\n') + `\n${help}`);
  },
  new([id]) {
    ours('new');
    if (!NAME.test(id ?? '')) wrong(`${NAMES}: node vj.mjs new night-train`); if (FILES.includes(`${id}.js`)) wrong(`pieces/${id}.js is already there.`);
    const no = Math.max(0, ...pieces.map(p => p.no)) + 1, title = id[0].toUpperCase() + id.slice(1).replaceAll('-', ' '); writeFileSync(at('pieces', `${id}.js`), STARTER.replaceAll('$NO', no).replaceAll('$ID', id).replaceAll('$TITLE', title));
    print(`pieces/${id}.js is number ${no}. Look at it: ${address(id)}\nThen \`node vj.mjs check\` says what it still needs.`);
  },
  take([file]) {
    ours('take');
    if (!file || !existsSync(file)) wrong('Say which file has the report. The README says how to make one.'); const text = readFileSync(file, 'utf8'), report = JSON.parse(text.slice(text.indexOf('['), text.lastIndexOf(']') + 1));
    for (const {piece: id, cost, still: picture, message} of report) {
      const p = find(id), path = at('pieces', `${id}.js`); if (message) { print(`${id}: ${message}`); continue; }
      writeFileSync(path, readFileSync(path, 'utf8').replace(/cost: (null|\{[^}]*\})/, `cost: {preview: ${cost.preview}, present: ${cost.present}}`)); if (picture) { mkdirSync(at('stills'), {recursive: true}); writeFileSync(at('stills', `${id}.webp`), Buffer.from(picture.split(',')[1], 'base64')); } p.cost = cost; print(`${id}: ${cost.preview} and ${cost.present} ms${over(cost).length ? ', over the budget' : ''}`);
    }
    print('Now run `node vj.mjs build`.');
  },
  prints([file]) {
    if (!file || !existsSync(file)) wrong('Say which file has the report of prints.html. The README says how to make one.'); const text = readFileSync(file, 'utf8'), report = JSON.parse(text.slice(text.indexOf('['), text.lastIndexOf(']') + 1));
    const read = file => { const box = vm.createContext({}); if (existsSync(file)) vm.runInContext(readFileSync(file, 'utf8'), box); return {...box.VJ_PRINTS}; };
    for (const {piece: id, message} of report) if (message) wrong(`${id}: ${message}`);
    // A creation of the room has its standard in the room. Everything else belongs to the library.
    for (const [file, mine] of [...INSTALLED ? [] : [[at('prints.js'), id => !own(id)]], ...ELSEWHERE ? [[inRoom('prints.js'), own]] : []]) {
      const news = report.filter(r => mine(r.piece)); if (!news.length) continue; const all = {...read(file), ...Object.fromEntries(news.map(({piece, list}) => [piece, {list}]))};
      writeFileSync(file, `// Written by \`node vj.mjs prints\`. What every piece looks like at eight seconds, very small. prints.html compares with it.\nglobalThis.VJ_PRINTS = {\n${[...pieces.map(p => p.id), ...creations()].filter(id => all[id]).map(id => `${JSON.stringify(id)}: ${JSON.stringify(all[id])}`).join(',\n')}\n};\n`);
    }
    print(`${report.length} stored.`);
  },
  build() { build(); const away = catalogue().pieces.filter(gone).length; print(`catalog.js has ${pieces.length - away} pieces.${away ? ` The user has dropped ${away} more.` : ''}`); },
  async check() {
    const bad = [], old = [], text = v => typeof v === 'string' && v.trim(), verdicts = said();
    pieces.forEach((p, i) => {
      const say = what => bad.push(`${p.id ?? FILES[i]}: ${what}`), {state: now} = verdict(verdicts[p.id]);
      if (!FILES.includes(`${p.id}.js`)) say('the id is not the name of its file'); if (!Number.isInteger(p.no) || pieces.some(o => o !== p && o.no === p.no)) say(`the number ${p.no} is missing or used twice`);
      for (const key of ['title', 'about', 'notes', 'fits', 'song']) if (!text(p[key])) say(`has no \`${key}\``); if (!FAMILIES.includes(p.family)) say(`the family is one of: ${FAMILIES.join(', ')}`); if (typeof p.mount !== 'function') say('has no `mount`');
      if (!(p.loop > 0) || !(p.moment >= 0 && p.moment < p.loop)) say('`moment` has to lie inside `loop`');
      for (const [name, o] of Object.entries(p.options ?? (say('has no `options`, not even {}'), {}))) { const keys = Object.keys(o.values ?? {}); if (!text(o.title) || keys.length < 2 || !keys.every(k => text(o.values[k]))) say(`the choice ${name} needs a title and two or more named values`); if (keys.some(k => /^\d+$/.test(k))) say(`the values of ${name} can't be numbers, because they would lose their order`); if (RESERVED.includes(name)) say(`a choice can't be called ${name}`); }
      for (const file of [...(p.files ?? (say('has no `files`'), [])), ...(p.source ? [p.source] : [])]) if (!existsSync(at(file))) say(`${file} is missing`);
      if (!p.cost) say('its cost was never measured'); for (const q of over(p.cost)) (now === 'drop' ? old : bad).push(`${p.id}: ${p.cost[q]} ms in ${q}, and the budget is ${BUDGET[q]}`);
    });
    for (const [id, v] of Object.entries(verdicts)) { if (!pieces.some(p => p.id === id)) bad.push(`verdicts.json: there is no piece ${id}`); for (const [by, w] of Object.entries(v)) if (by === 'round' ? !Number.isInteger(w) : !['user', 'agent'].includes(by) || !STATES.includes(w.state) || by === 'agent' && !text(w.words)) bad.push(`verdicts.json: ${id} needs a state, by user or agent, and the agent has to say why`); }
    for (const id of creations()) { const plan = planOf(id), again = await compose(id).catch(e => e); if (again instanceof Error) bad.push(`creations/${id}: ${again.message}`); else if (plan && readFileSync(fileOf('creations', id, 'plan.js'), 'utf8') !== again.text) bad.push(`creations/${id}: creation.ts, its song or the library has changed since the plan was made. Run \`node vj.mjs make ${id}\``); if (!plan) bad.push(`creations/${id}: it was never made. Run \`node vj.mjs make ${id}\``); else if (!pieces.some(p => p.id === plan.scene)) bad.push(`creations/${id}: there is no scene ${plan.scene}`); }
    for (const home of LISTS.filter(existsSync)) { const file = join(home, 'catalog.js'); if (!existsSync(file) || readFileSync(file, 'utf8') !== page(home)) bad.push(`${file} is out of date. Run \`node vj.mjs build\``); }
    if (old.length) print(`Over the budget, but turned down anyway:\n  ${old.join('\n  ')}`); if (bad.length) wrong(`${bad.length} ${bad.length === 1 ? 'thing is' : 'things are'} wrong:\n  ${bad.join('\n  ')}`); print(`All ${pieces.length} pieces and ${creations().length} ${creations().length === 1 ? 'creation' : 'creations'} are in order.`);
  },
};

const STARTER = `/* SPDX-License-Identifier: AGPL-3.0-only */
VJ.piece({
  no: $NO, id: '$ID', title: '$TITLE', family: 'Studies',
  about: 'Say in one sentence what is seen.',
  notes: 'A ring grows with every kick, and the light in the middle is as strong as the bass.',
  fits: 'Say which music it suits, and which it does not.',
  options: {colours: {title: 'Colours', values: {warm: 'Warm', cold: 'Cold'}}},
  moment: 12, loop: 92.9, cost: null,
  // Core has the notes and the loudness of ALTUM, and a few tools for WebGL. When the drawing grows, give it a folder and a file of its own and name that here.
  files: ['songs/altum.data.js', 'parts/core.js'], source: 'pieces/$ID.js',
  song: 'Load the data of another song in \`files\` and name its parts in \`draw\`.',
  mount(host, {options, size}) {
    const {canvas, fit} = VJ.canvas(host, size), engine = Core.engine(canvas), from = 24 * Core.BAR, COLOURS = {warm: [1, .42, .12], cold: [.2, .55, 1]};
    const picture = engine.program(\`uniform vec2 uRes;uniform vec3 uColour;uniform float uAge,uBass;out vec4 o;
void main(){vec2 p=(gl_FragCoord.xy*2.-uRes)/uRes.y;float r=length(p),ring=exp(-pow((r-.25-uAge*1.4)*16.,2.))*exp(-uAge*3.),core=exp(-r*r*14.)*uBass;o=vec4(pow(uColour*(ring+core)+.012,vec3(1./2.2)),1.);}\`);
    return {
      set(next) { options = next; },
      // The same second always gives the same picture, so everything is worked out from t.
      draw(t) { fit(); const at = from + t; engine.pass(picture, {uColour: COLOURS[options.colours], uAge: Math.min(9, Core.since('Keel', at)), uBass: Core.level('Sub', at)}); },
    };
  },
});
`;

const [name, ...args] = process.argv.slice(2);
try { if (!name || ['help', '--help', '-h'].includes(name) || args.includes('--help')) print(HELP); else await (Object.hasOwn(COMMANDS, name) ? COMMANDS[name] : wrong(`There is no command "${name}". There is: ${Object.keys(COMMANDS).join(', ')}.`))(args); } catch (e) { if (!(e instanceof Wrong)) throw e; console.error(spoken(e.message)); process.exitCode = 1; }
