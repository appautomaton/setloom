/* SPDX-License-Identifier: AGPL-3.0-only */
// What the tree hears: EURYDICE from bar 84, where the drums have gone and one chord is left, to bar 112, eight bars after they came back.
// Chords and bass are gusts, every note of a melody is a touch on one shoot, the kick is a shock in the ground, and a hat turns some leaves to their pale side.
globalThis.WillowSong = (() => {
  const FROM = 84, BARS = 28;
  const CAST = {cast: [['Impact', 'beat', 'leaf'], ['Low heartbeat', 'heart', 'leaf'], ['Loose hat', 'tick', 'leaf'], ['Fundamental', 'low', 'leaf'], ['Ninth', 'hold', 'leaf'], ['Dark brass', 'chord', 'leaf'], ['Answer', 'line', 'leaf'], ['Vowel', 'voice', 'leaf'], ['Clarinet', 'reed', 'leaf'], ['Upright', 'keys', 'leaf'], ['High sweep', 'bell', 'leaf']], flavours: {leaf: [80, .4, .5]}};
  function read() {
    const {by} = Kit.read(CAST), {BAR} = Core, start = FROM * BAR, end = start + BARS * BAR, notes = role => (by[role]?.notes ?? []).filter(n => n[0] > start - 16 && n[0] < end), at = n => n[0] - start;
    // Tones that begin within half a second are one chord. It is as strong as its tones together, and the brass doubles it.
    const gusts = []; for (const [role, k] of [['hold', 1], ['chord', 1.15]]) for (const n of notes(role)) { const g = gusts.find(g => Math.abs(g.t - at(n)) < .5); if (g) g.power += k * n[3] / 127; else gusts.push({t: at(n), power: k * n[3] / 127, root: n[2]}); }
    for (const g of gusts) { const a = ((g.root * 5) % 12 - 6) * .05; Object.assign(g, {power: .20 * Math.min(1.5, g.power / 2.4), x: Math.cos(a), z: Math.sin(a)}); }
    // The bass blows steadily, one short push for each note.
    for (const n of notes('low')) gusts.push({t: at(n), power: .030 * n[3] / 127, x: .98, z: .2});
    const touches = ['line', 'voice', 'reed', 'keys', 'bell'].flatMap(role => notes(role).map(n => ({t: at(n), pitch: n[2], force: (role === 'bell' ? .55 : 1) * (.45 + .55 * n[3] / 110), role}))), sort = l => l.sort((a, b) => a.t - b.t);
    return {length: BARS * BAR, BAR, gusts: sort(gusts), touches: sort(touches), beats: sort([...notes('beat').map(n => ({t: at(n), force: n[3] / 127})), ...notes('heart').map(n => ({t: at(n), force: .34 * n[3] / 87}))]), ticks: sort(notes('tick').map((n, i) => ({t: at(n), force: n[3] / 127, n: i})))};
  }
  return {read, FROM, BARS};
})();
