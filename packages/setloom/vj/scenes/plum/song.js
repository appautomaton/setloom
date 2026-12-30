/* SPDX-License-Identifier: AGPL-3.0-only */
// What the plum hears: all of the study, 280 seconds. Each part owns a limb of the tree, and its notes open the blossoms on it, one by one, until the song
// is over. Between two of those a note only makes an open blossom nod. The more of the band plays, the more sun comes through the clouds.
globalThis.PlumSong = (() => {
  const CAST = {cast: [['felt', 'felt', 'ink'], ['tile', 'tile', 'ink'], ['mono', 'mono', 'ink'], ['sub', 'sub', 'ink'], ['dub', 'dub', 'ink'], ['arp', 'arp', 'ink'], ['crash', 'crash', 'ink'], ['clap', 'clap', 'ink'], ['rain', 'rain', 'ink'], ['kick', 'beat', 'ink'], ['pad', 'hold', 'ink']], flavours: {ink: [220, .1, .2]}};
  function read() {
    const K = Kit.read(CAST), {BAR, S, clamp} = Core, ease = Kit.ease, notes = part => K.by[part]?.notes ?? [], length = S.duration;
    // Which blossom of a limb opens with which note. The first ones come quickly, because the first notes of a part are the ones that are listened to.
    const openings = (part, many) => { const l = notes(part), out = []; for (let k = 0; k < many; k++) { const at = l[Math.min(l.length - 1, Math.floor(((k + .02) / many) ** 1.35 * l.length * .95))]; out.push(at ? at[0] + (out.at(-1) >= at[0] ? .13 * (k % 5) : 0) : length); } return out; };
    // Petals let go when a crash or the first kick after a pause comes down, and one with every drop of the rain near the end.
    const hits = notes('crash').map(n => ({t: n[0], many: 11})); const kicks = notes('beat'); kicks.forEach((n, i) => { if (i && n[0] - kicks[i - 1][0] > BAR * 1.5) hits.push({t: n[0], many: 26}); }); notes('rain').forEach((n, i) => { if (i % 2 === 0) hits.push({t: n[0], many: 1}); });
    // How much of the band plays, slowly: the light of the sun. A cloud takes some seconds to pass.
    const loud = [], soft = []; for (let t = 0; t <= length; t += .5) loud.push(K.full(t)); loud.forEach((_, i) => { let s = 0, w = 0; for (let k = -16; k <= 16; k++) { const g = Math.exp(-((k / 7) ** 2)); s += loud[clamp(i + k + 2, 0, loud.length - 1)] * g; w += g; } soft.push(s / w); });
    const low = .28, slow = t => { const x = clamp(t * 2, 0, soft.length - 1.001), i = Math.floor(x); return soft[i] + (soft[i + 1] - soft[i]) * (x - i); };
    return {length, BAR, openings, notes, hits: hits.sort((a, b) => a.t - b.t), sun: t => .30 + .70 * ease((slow(t) - low) / .36), parts: ['felt', 'tile', 'mono', 'sub', 'dub', 'arp']};
  }
  return {read};
})();
