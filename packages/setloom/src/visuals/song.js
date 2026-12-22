/* SPDX-License-Identifier: AGPL-3.0-only */
// From a finished song to a first picture: read its MIDI, find where the music changes, and draft a recipe to work on.
(function () {
  // The notes of a MIDI file as `makeScore` wants them, one part for each track that plays. A track may use several channels to
  // bend its notes one by one. Only a file with a single track is taken apart by channel, because it holds the whole band.
  // `data` is what `readFile` or `arrayBuffer()` gives. Tempo changes are followed, and `bpm` is the tempo that lasts longest.
  // A part also brings the controllers that move in it, such as a filter, and the words that are sung. A track that has only
  // those comes last, with no notes.
  Loom.readMidi = function (data) {
    const bytes = data instanceof Uint8Array ? data : new Uint8Array(data), view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const said = (from, to) => new TextDecoder().decode(bytes.subarray(from, to)).replaceAll('\0', ''), text = (from, to) => said(from, to).trim();
    if (bytes.length < 14 || text(0, 4) !== 'MThd') throw new Error('This is not a MIDI file.');
    const division = view.getUint16(12), tempos = [], tracks = [], others = [];
    if (division & 0x8000) throw new Error('This MIDI file counts in film frames. Export it again with bars and beats.');
    let title = '', last = 0;
    for (let at = 8 + view.getUint32(4); at + 8 <= bytes.length;) {
      const kind = text(at, at + 4), end = Math.min(bytes.length, at + 8 + view.getUint32(at + 4));
      let i = at + 8, tick = 0, status = 0, name = '';
      at = end;
      if (kind !== 'MTrk') continue;
      const channels = new Map(), open = new Map(), moves = new Map(), words = [], long = () => { let v = 0, b; do { b = bytes[i++]; v = v * 128 + (b & 127); } while (b & 128 && i < end); return v; };
      while (i < end) {
        tick += long();
        const lead = bytes[i] & 128 ? bytes[i++] : status;
        if (lead === 0xff) {
          const type = bytes[i++], size = long();
          if (type === 0x51 && size === 3) tempos.push([tick, (bytes[i] << 16 | bytes[i + 1] << 8 | bytes[i + 2]) / 1e6]);
          if (type === 0x03 && !name) name = text(i, i + size);
          if (type === 0x05 && said(i, i + size)) words.push([tick, said(i, i + size)]);
          i += size;
        } else if (lead >= 0xf0) i += long();
        else {
          status = lead;
          const what = lead >> 4, channel = lead & 15, pitch = bytes[i++], force = what === 0xc || what === 0xd ? 0 : bytes[i++], key = channel * 128 + pitch;
          if (what === 0xb && pitch < 120) {   // Above 119 a controller is an order, such as all notes off.
            const key = `${channel} ${pitch}`;
            if (!moves.has(key)) moves.set(key, []);
            moves.get(key).push([tick, force]);
          }
          if (what !== 0x9 && what !== 0x8) continue;
          if (what === 0x9 && force) {
            const note = [tick, null, pitch, force];
            if (!channels.has(channel)) channels.set(channel, []);
            channels.get(channel).push(note);
            open.set(key, [...open.get(key) || [], note]);
          } else { const note = open.get(key)?.shift(); if (note) note[1] = tick; }
        }
      }
      for (const notes of open.values()) for (const note of notes) note[1] = tick;   // A note that is never let go lasts as long as its track.
      last = Math.max(last, tick);
      if (!channels.size) title ||= name;   // The first track without notes carries the name of the piece.
      if (channels.size) tracks.push({name, channels, moves, words}); else if (moves.size || words.length) others.push({name, moves, words});
    }
    if (!tracks.length) throw new Error('This MIDI file has no notes.');
    // The controllers of one channel, or of a whole track, where the first channel that moves one speaks for the others.
    const turned = (moves, only) => { const all = {}; for (const [key, points] of moves) { const [channel, number] = key.split(' '); if (only === undefined || +channel === only) all[number] ??= points; } return all; };
    const drums = channels => channels.every(c => c === 9) ? 'Drums' : '', called = (name, channel) => name || `Channel ${channel + 1}`;
    const parts = tracks.length > 1 ? tracks.map(({name, channels, moves, words}) => ({name: called(name, [...channels.keys()][0]), group: drums([...channels.keys()]), notes: [...channels.values()].flat().sort((a, b) => a[0] - b[0]), controls: turned(moves), words}))
      : [...tracks[0].channels].map(([channel, notes], i, all) => ({name: all.length > 1 ? `${tracks[0].name} Channel ${channel + 1}`.trim() : called(tracks[0].name, channel), group: drums([channel]), notes, controls: turned(tracks[0].moves, channel), words: i ? [] : tracks[0].words}));
    others.forEach(({name, moves, words}, i) => parts.push({name: name || `Track without notes ${i + 1}`, group: '', notes: [], controls: turned(moves), words}));
    // Seconds at each change of tempo. Until the first one a quarter note lasts half a second.
    const beats = [[0, 0.5, 0]], held = new Map();
    for (const [tick, beat] of tempos.sort((a, b) => a[0] - b[0])) { const [from, was, at] = beats.at(-1); beats.push([tick, beat, at + (tick - from) * was / division]); }
    beats.forEach(([from, beat, at], i) => { const [, , to] = beats[i + 1] || [0, 0, at + Math.max(0, last - from) * beat / division]; held.set(beat, (held.get(beat) || 0) + to - at); });
    const seconds = tick => { const [from, beat, at] = beats.findLast(b => b[0] <= tick); return Math.round((at + (tick - from) * beat / division) * 1e4) / 1e4; };
    const [beat] = [...held].reduce((most, one) => one[1] > most[1] ? one : most);
    return {
      title, bpm: Math.round(6e4 / beat) / 1000,
      parts: parts.map(({name, group, notes, controls, words}) => ({
        name, group, notes: notes.map(([on, off, pitch, force]) => [seconds(on), Math.round((seconds(off) - seconds(on)) * 1e4) / 1e4, pitch, force]),
        ...(Object.keys(controls).length && {controls: Object.fromEntries(Object.entries(controls).map(([number, moves]) => [number, moves.map(([tick, value]) => [seconds(tick), value])]))}),
        ...(words.length && {words: words.map(([tick, word]) => [seconds(tick), word])}),
      })),
    };
  };

  // A song may be written in several files. Its `song.js` names the others, and they run right after it, in this order:
  // SetloomVisuals.include('room.js', 'film.js'). Every page that loads `song.js` then has them too, also one opened from disk.
  Loom.include = function (...files) {
    const from = globalThis.document?.currentScript?.src;
    if (!from) throw new Error('`include` belongs in the first lines of a script that a page loads with <script src>. A module imports its files instead.');
    for (const file of files) document.write(`<script src="${new URL(file, from).href}"><\/script>`);
  };

  // Where the music changes. Every fourth bar line is compared with what sounds in the four bars on either side of it.
  // `size` says how much changes there, and the first entry is how the song opens.
  Loom.changes = function (score) {
    const sound = Loom.createSound(score), bar = 240 / score.bpm;
    const heard = (part, from) => { let sum = 0; for (let k = 0; k < 32; k++) sum += sound.measured(part, from + (k + 0.5) * bar / 8); return sum / 32; };
    const blocks = Array.from({length: Math.max(1, Math.floor(score.duration / bar / 4))}, (_, i) => score.parts.map((_, p) => heard(p, i * 4 * bar)));
    return blocks.map((now, i) => {
      const before = blocks[i - 1] || now.map(() => 0), names = keep => score.parts.filter((_, p) => keep(now[p], before[p])).map(p => p.name);
      return {bar: i * 4 + 1, at: +(i * 4 * bar).toFixed(2), enter: names((a, b) => a > 0.08 && b < 0.03), leave: names((a, b) => a < 0.03 && b > 0.08), size: +now.reduce((sum, a, p) => sum + Math.abs(a - before[p]), 0).toFixed(2)};
    });
  };

  // Another cast for every scene, by chance: figure, how it is framed, backdrop, look and colours, each unlike the one before it. The same number
  // always deals the same. Where the music drops the picture cuts, and elsewhere one figure turns into the next.
  function shuffled(score, number) {
    let state = Math.imul(number + 1, 0x9E3779B1);
    const chance = () => { state = state + 0x6D2B79F5 | 0; let x = Math.imul(state ^ state >>> 15, 1 | state); x = x + Math.imul(x ^ x >>> 7, 61 | x) ^ x; return ((x ^ x >>> 14) >>> 0) / 2 ** 32; };
    const mixed = all => all.map(x => [chance(), x]).sort((a, b) => a[0] - b[0]).map(([, x]) => x);
    // Everything is dealt once before anything comes again. Relatives share one card and take turns on it, so a whale of any kind is as rare as a tree.
    const dealer = (names, of = {}) => {
      const kin = x => of[x]?.kin || x, families = new Map(), waiting = new Map();
      for (const x of names) families.set(kin(x), [...(families.get(kin(x)) || []), x]);
      let deck = [], last;
      return not => {
        const free = k => k !== last && k !== kin(not);
        if (!deck.some(free)) deck.push(...mixed([...families.keys()]));
        [last] = deck.splice(deck.findIndex(free), 1);
        if (!waiting.get(last)?.length) waiting.set(last, mixed(families.get(last)));
        return waiting.get(last).shift();
      };
    };
    const far = Object.keys(Loom.forms).filter(f => Loom.forms[f].far), form = dealer(Object.keys(Loom.forms), Loom.forms), behind = dealer([...Object.keys(Loom.scenes), ...far], Loom.forms), look = dealer(Object.keys(Loom.looks), Loom.looks), named = dealer(Object.keys(Loom.palettes).filter(p => Loom.palettes[p].ring));
    let way = -1;
    const framing = figure => { const {shots = [{}]} = Loom.forms[figure], left = shots.map((_, i) => i).filter(i => i !== way || shots.length < 2); way = left[Math.floor(chance() * left.length)]; return shots[way]; };
    const scene = (at, over) => { const figure = form(); return {at, form: figure, behind: behind(figure), shot: framing(figure), look: look(), palette: chance() < 0.35 ? `mix-${Math.floor(chance() * 1e4)}` : named(), ...over}; };
    const all = Loom.changes(score).slice(1), chosen = [], count = Math.max(2, Math.min(12, Math.round(score.duration / 28)));
    for (const change of [...all].sort((a, b) => b.size - a.size)) if (chosen.length < count - 1 && change.at > 10 && change.at < score.duration - 10 && chosen.every(c => Math.abs(c.at - change.at) > 12)) chosen.push(change);
    chosen.sort((a, b) => a.at - b.at);
    // No scene stays longer than about forty seconds, so a long one is parted where most changes in it.
    for (let i = 0; i <= chosen.length; i++) {
      const from = i ? chosen[i - 1].at : 0, to = chosen[i]?.at ?? score.duration, [most] = to - from > 44 ? all.filter(c => c.at > from + 12 && c.at < to - 12).sort((a, b) => b.size - a.size) : [];
      if (most) { chosen.splice(i, 0, most); i--; }
    }
    // A drop is where the bar after the line is much fuller than the bar before it.
    const sound = Loom.createSound(score), bar = 240 / score.bpm, sum = from => { let all = 0; for (let k = 0; k < 16; k++) for (let p = 0; p < score.parts.length; p++) all += sound.measured(p, from + (k + 0.5) * bar / 16); return all; };
    return [scene(0), ...chosen.map(({at}) => scene(at, sum(at) > 1.25 * sum(at - bar) && {over: 0}))];
  }

  // A recipe to begin with, for `addSong`. It guesses who leads from the names of the parts and from what they play, and
  // puts a new scene where the music changes most. Taste is not in it, so go through it once you have seen the picture.
  // With a number as `shuffle` it changes figure, look and colours with every scene, by chance.
  Loom.draftRecipe = function (score, {shuffle} = {}) {
    const sound = Loom.createSound(score), parts = score.parts.map(({id, name, group, role}, i) => {
      const notes = sound.notes[i], pitches = notes.map(n => n[2]).sort((a, b) => a - b), held = notes.reduce((sum, n) => sum + Math.min(2, n[1]), 0);   // A note longer than two seconds is a pad and sings no more for it.
      const alone = notes.filter((n, k) => !k || n[0] >= notes[k - 1][0] + notes[k - 1][1] * 0.7).length;
      return {id, words: `${name} ${group} ${role}`, count: notes.length, kinds: new Set(pitches).size, middle: pitches[pitches.length >> 1] ?? 60, held, line: alone / Math.max(1, notes.length)};
    }).filter(p => p.count);
    const named = words => parts.filter(p => words.test(p.words)), first = (...lists) => lists.find(list => list.length) || [], ids = (list, most) => list.slice(0, most).map(p => p.id);
    const beat = parts.filter(p => /\bkick|bass ?drum|\bbd\b|\b808\b/i.test(p.words) || p.kinds <= 2 && p.middle <= 36).sort((a, b) => b.count - a.count);
    const tune = parts.filter(p => !/sweep|riser|noise|wind|revers|backward|\bfx\b|impact/i.test(p.words) && p.kinds > 3 && p.middle >= 52 && p.line > 0.8).map(p => ({...p, sung: p.held * Math.sqrt(p.held / p.count)})).sort((a, b) => b.sung - a.sung);   // Long notes sing, quick ones only run.
    const air = named(/\bpads?\b|\bair\b|choir|strings|atmos|ambien|drone|wash/i);
    // As many scenes as the song has minutes, none shorter than twenty seconds.
    const cuts = [], count = Math.max(1, Math.min(5, Math.round(score.duration / 60)));
    for (const {at} of Loom.changes(score).slice(1).sort((a, b) => b.size - a.size)) if (cuts.length < count && at > 20 && at < score.duration - 20 && cuts.every(c => Math.abs(c - at) > 20)) cuts.push(at);
    const middle = [['piano', 'stars'], ['whale', 'sea'], ['jellyfish', 'stars'], ['city', 'mountains']];
    // The tree grows with the whole song, so it opens the piece and comes back at the end as another tree.
    const scenes = cuts.sort((a, b) => a - b).map((at, i) => { const home = i && i === cuts.length - 1, [form, behind] = home ? ['tree', 'sea'] : middle[i % middle.length]; return {at, form, behind, shot: Loom.forms[form].shots?.[home ? 0 : (i + 1) % 3]}; });
    return {
      look: 'silk', palette: 'tropic',
      groups: {
        low: {parts: ids(first(beat, named(/bass|sub/i), [...parts].filter(p => p.kinds > 1).sort((a, b) => a.middle - b.middle).slice(0, 1)), 3)},
        voice: {parts: ids(first(named(/lead|voice|vocal|\bvox\b|sing|melod|solo/i).filter(p => p.kinds > 1), tune), 3)},
        ...(air.length && {air: {parts: ids(air, 4), window: 0.4}}),
      },
      forms: shuffle === undefined ? [{at: 0, form: 'tree', behind: 'mountains', shot: Loom.forms.tree.shots[2]}, ...scenes] : shuffled(score, shuffle),
      chapters: [{at: 0}, ...cuts.map(at => ({at, over: 8}))],
    };
  };
})();
