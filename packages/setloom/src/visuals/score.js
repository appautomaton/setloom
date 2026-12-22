/* SPDX-License-Identifier: AGPL-3.0-only */
// What the pictures know about a song, made from its notes, and a short piece of our own to try them with.
(function () {
  const RATE = 31.25;   // Level frames in a second.
  // How loud a part is, guessed from its notes: struck at once, sinking while held, gone soon after.
  function levelsOf(notes, frames, rate) {
    const out = new Float32Array(frames);
    for (const [start, length, , velocity] of notes) {
      const end = start + length, last = Math.min(frames, Math.ceil((end + 0.6) * rate));
      for (let i = Math.max(0, Math.ceil(start * rate)); i < last; i++) {
        const t = i / rate, held = 0.45 + 0.55 * Math.exp(-(Math.min(t, end) - start) * 2.2);
        out[i] = Math.max(out[i], velocity / 127 * held * (t > end ? Math.exp(-(t - end) * 9) : 1));
      }
    }
    return out;
  }

  // When a part was struck, guessed from its level: at every quick rise, until it falls silent or is struck again.
  // The pitch is unknown, so every note gets the same one.
  function notesOf(levels, rate) {
    const notes = [], back = Math.max(1, Math.round(rate * 0.1)), apart = 0.12, sounding = 0.06;
    let open = null;
    const close = i => { if (open) notes.push([open.at, Math.max(0.05, i / rate - open.at), 60, Math.max(1, Math.round(127 * Math.min(1, open.top)))]); open = null; };
    for (let i = 0; i < levels.length; i++) {
      const v = levels[i];
      let before = v;
      for (let k = Math.max(0, i - back); k < i; k++) before = Math.min(before, levels[k]);
      if (open && v < sounding / 2) close(i);
      if (v >= sounding && (!open || v - before > 0.12 && i / rate - open.at > apart)) { close(i); open = {at: i / rate, top: v}; }
      if (open) open.top = Math.max(open.top, v);
    }
    close(levels.length);
    return notes;
  }

  // The moves of one controller as a line through few points, [second, value, second, value, ...]. A value holds until the next
  // one, but moves that follow each other closely are one turn of the hand and glide. What a straight line says already, give or take one step of 127, is left out.
  function lineOf(moves) {
    const all = [], out = [];
    for (const [t, v] of [...moves].sort((a, b) => a[0] - b[0])) {
      const last = all.at(-1);
      if (last && t <= last[0]) { last[1] = v; continue; }
      if (last && t - last[0] > 0.25 && v !== last[1]) all.push([t - 0.03, last[1]]);
      all.push([t, v]);
    }
    let from = all[0], low = -Infinity, high = Infinity;
    all.forEach(([t, v], i) => {
      if (i) {
        const slope = (v - from[1]) / (t - from[0]);
        if (slope < low || slope > high) { from = all[i - 1]; out.push(from); low = -Infinity; high = Infinity; }
        low = Math.max(low, (v - 1 - from[1]) / (t - from[0])); high = Math.min(high, (v + 1 - from[1]) / (t - from[0]));
      } else out.push(from);
    });
    if (all.length > 1) out.push(all.at(-1));
    return out.flatMap(([t, v]) => [Math.round(t * 100) / 100, v]);
  }

  // `notes` are [start in seconds, length in seconds, MIDI pitch, velocity 1-127]. `levels` are 0-1, `rate` of them a
  // second, measured from the part's own recording. They show how it was played, so give them when there are stems.
  // Either one is enough, and the other is then guessed from it. `controls` are the moves of its MIDI controllers by number,
  // each [second, 0-127], and `words` what it sings, each [second, text]. A part with only these is heard in the others, as a
  // hand on the whole desk is. It is no part of the picture, but `sound.control` and `sound.words` know it.
  Loom.makeScore = function ({title = '', bpm, duration, rate = RATE, parts: given}) {
    if (!(bpm > 0)) throw new Error('A score needs `bpm`, the tempo in quarter notes a minute.');
    if (!Array.isArray(given) || !given.length) throw new Error('A score needs `parts`, a list of {id, name, notes}.');
    const known = given.map((p, i) => ({...p, id: p.id ?? i + 1})), parts = known.filter(p => p.notes?.length || p.levels || !(p.controls || p.words));
    if (!parts.length) throw new Error('A score needs at least one part with `notes` or `levels`.');
    const ids = parts.map(p => p.id), named = i => `Part "${parts[i].name ?? ids[i]}"`;
    known.forEach(({id}, i) => { if (known.findIndex(p => p.id === id) !== i) throw new Error(`Two parts have the id ${JSON.stringify(id)}.`); });
    parts.forEach(({notes = [], levels}, i) => {
      if (!notes.length && !levels) throw new Error(`${named(i)} has neither \`notes\` nor \`levels\`.`);
      const bad = notes.find(note => !(Array.isArray(note) && note.length >= 4 && note.slice(0, 4).every(Number.isFinite) && note[0] >= 0 && note[1] >= 0));
      if (bad) throw new Error(`${named(i)} has a note that is not [start, length, pitch, velocity]: ${JSON.stringify(bad)}`);
    });
    const long = duration ?? parts.reduce((most, {notes = [], levels}) => notes.reduce((m, [a, b]) => Math.max(m, a + b), Math.max(most, levels ? levels.length / rate : 0)), 0);
    if (!(long > 0)) throw new Error('A score needs a `duration` in seconds.');
    const frames = Math.max(2, Math.ceil(long * rate)), bytes = new Uint8Array(parts.length * frames);
    parts.forEach(({notes = [], levels}, i) => {
      const row = levels || levelsOf(notes, frames, rate);
      for (let k = 0; k < frames; k++) bytes[i * frames + k] = Math.round(255 * Math.max(0, Math.min(1, row[k] || 0)));
    });
    const played = parts.map(({notes = [], levels}) => notes.length ? notes : notesOf(levels, rate));
    let energy = '';
    for (let i = 0; i < bytes.length; i += 8192) energy += String.fromCharCode(...bytes.subarray(i, i + 8192));
    return {
      title, bpm, rate, duration: long, frames, energy: btoa(energy),
      parts: parts.map(({name, group = '', role = ''}, i) => ({id: ids[i], name: name ?? String(ids[i]), group, role})),
      notes: played.flatMap((notes, i) => notes.map(([a, b, c, d]) => [a, b, c, d, i])).sort((a, b) => a[0] - b[0]),
      ...(known.some(p => p.controls) && {controls: Object.fromEntries(known.filter(p => p.controls).map(p => [p.id, Object.fromEntries(Object.entries(p.controls).filter(([, moves]) => moves.length).map(([number, moves]) => [number, lineOf(moves)]))]))}),
      ...(known.some(p => p.words) && {words: known.flatMap(p => (p.words || []).map(([t, word]) => [t, word, p.id])).sort((a, b) => a[0] - b[0])}),
    };
  };

  // Forty bars in D minor for sixteen parts, with a scene every four bars. Nothing here is a recording.
  Loom.study = function () {
    const BPM = 112, beat = 60 / BPM, BARS = 40, parts = [], chords = [[50, 57, 60, 65], [46, 53, 57, 62], [53, 57, 60, 64], [48, 55, 58, 64]];
    const chance = n => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
    // `when` lists the bars a part plays in, as [from, to), and `write(bar)` its notes as [beat, beats, pitch, velocity].
    const part = (name, group, when, write) => parts.push({name, group, notes: Array.from({length: BARS}, (_, bar) => bar).filter(bar => when.some(([a, b]) => bar >= a && bar < b)).flatMap(bar => write(bar, chords[bar >> 1 & 3]).map(([at, long, pitch, velocity]) => [(bar * 4 + at) * beat, long * beat, pitch, velocity])).filter(n => n[0] >= 0)});
    const every = (step, make) => Array.from({length: Math.round(4 / step)}, (_, i) => make(i * step, i)).filter(Boolean);
    part('Kick', 'Drums', [[4, 36], [38, 40]], () => every(1, at => [at, 0.2, 36, 118]));
    part('Clap', 'Drums', [[8, 24], [28, 36]], () => [[1, 0.15, 39, 92], [3, 0.15, 39, 98]]);
    part('Hat', 'Drums', [[6, 36]], bar => every(0.5, (at, i) => i % 2 && [at, 0.1, 42, 66 + 30 * chance(bar * 8 + i)]));
    part('Shaker', 'Drums', [[12, 24], [28, 36]], bar => every(0.25, (at, i) => [at, 0.08, 70, 40 + 36 * chance(bar * 16 + i + 7)]));
    part('Bass', 'Low', [[4, 24], [26, 38]], (bar, c) => every(0.5, (at, i) => i !== 0 && i !== 4 && [at, 0.4, c[0] - 12 + (i === 7 ? 7 : 0), 84 + 20 * chance(bar + i)]));
    part('Sub', 'Low', [[8, 24], [28, 36]], (bar, c) => [[0.5, 3.3, c[0] - 24, 88]]);
    part('Piano', 'Keys', [[0, 12], [16, 32], [36, 40]], (bar, c) => c.flatMap((p, i) => [[0.02 * i, 1.6, p + 12, 74], [2.5 + 0.02 * i, 1, p + 12, 62]]));
    part('Marimba', 'Keys', [[8, 24], [28, 36]], (bar, c) => every(0.5, (at, i) => chance(bar * 5 + i) > 0.35 && [at, 0.25, c[(i * 3 + bar) % 4] + 24, 70 + 40 * chance(i + bar * 3)]));
    part('Vibraphone', 'Keys', [[24, 40]], (bar, c) => [[0, 2, c[3] + 12, 72], [1.5, 2, c[1] + 24, 66], [3, 1.5, c[2] + 24, 70]]);
    part('Pad', 'Air', [[0, 40]], (bar, c) => bar % 2 ? [] : c.map(p => [0, 7.6, p + 12, 58]));
    part('Bells', 'Air', [[0, 8], [12, 16], [24, 40]], (bar, c) => [[1, 2, c[2] + 36, 60], [3.5, 2, c[bar % 4] + 36, 54]].filter((_, i) => bar % 2 || !i));
    const line = [[0, 1.5, 0], [1.5, 0.5, 2], [2, 2, 3], [4, 1, 5], [5, 1, 3], [6, 2, 2]], scale = [62, 64, 65, 67, 69, 72, 74];
    const sing = (up, soft) => bar => line.filter(([at]) => (at >= 4) === (bar % 2 === 1)).map(([at, long, i]) => [at % 4, long * 0.94, scale[(i + (bar >> 2) % 3) % 7] + up, soft + 14 * chance(bar + at)]);
    part('Horn', 'Lead', [[12, 20], [32, 36]], sing(-5, 92));
    part('Viola', 'Lead', [[4, 8], [20, 28], [36, 40]], sing(0, 84));
    part('Voice', 'Lead', [[16, 24], [28, 36]], sing(7, 88));
    part('Clarinet', 'Lead', [[10, 14], [24, 28]], sing(12, 74));
    part('Cello', 'Lead', [[0, 4], [22, 30], [36, 40]], (bar, c) => [[0, 3.8, c[0], 80]]);
    const scene = (bar, form, behind, way = 1) => ({at: bar * 4 * beat, form, behind, shot: Loom.forms[form].shots[way - 1]}), id = name => parts.findIndex(p => p.name === name) + 1;
    return {
      score: Loom.makeScore({title: 'Study', bpm: BPM, duration: BARS * 4 * beat + 2, parts}),
      recipe: Loom.addSong('study', {
        groups: {low: {parts: ['Kick', 'Bass', 'Sub'].map(id)}, voice: {parts: ['Horn', 'Viola', 'Voice', 'Clarinet'].map(id)}, air: {parts: ['Pad', 'Bells'].map(id), window: 0.4}},
        palette: 'tropic', chapters: [0, 12, 24, 32].map(bar => ({at: bar * 4 * beat, over: 4})),
        forms: [scene(0, 'palms', undefined, 3), scene(4, 'coupe', 'street'), scene(8, 'hotel', undefined, 2), scene(12, 'city'), scene(16, 'rooms', 'stars', 3), scene(20, 'flamingo', 'palms', 2), scene(24, 'jellyfish'), scene(28, 'piano', 'stars', 2), scene(32, 'whale', 'city'), scene(36, 'tree', 'mountains', 3)],
      }),
    };
  };
})();
