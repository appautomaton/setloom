/* SPDX-License-Identifier: AGPL-3.0-only */
// Which machines hang together. `pack` fits a list of machines into a rectangle without gaps and closes what is left with the smallest ones.
globalThis.Plans = (() => {
  const random = seed => () => { seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  // Colours that must not touch each other. White, grey and black may.
  const LOUD = ['vermilion', 'maize', 'petrol', 'cobalt', 'mint', 'leaf'], LEFT = ['vent/white', 'gills/stone', 'pair/putty', 'stack/graphite', 'pair/black//maize', 'gills/black', 'vent/graphite', 'stack/white//vermilion', 'tiny/white', 'dot/black', 'plus/cobalt', 'jack/stone', 'bolt/putty', 'tiny/maize', 'dot/white/kick', 'plus/vermilion', 'jack/black', 'bolt/white', 'tiny/graphite//white', 'plus/leaf', 'dot/putty/clap', 'bolt/graphite', 'jack/white', 'tiny/vermilion//white'];
  function once(list, W, H, rnd) {
    const grid = new Int16Array(W * H).fill(-1), put = [], left = list.map(Wall.read), spare = LEFT.map(Wall.read); let spent = 0, clash = 0, turn = Math.floor(rnd() * spare.length);
    const free = (x, y, w, h) => { if (x + w > W || y + h > H) return false; for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) if (grid[j * W + i] >= 0) return false; return true; };
    const beside = (m, x, y) => { let n = 0; const look = (i, j) => { if (i < 0 || j < 0 || i >= W || j >= H) return; const k = grid[j * W + i]; if (k < 0) return; const o = put[k][3]; if (o.body === m.body) n += LOUD.includes(m.body) ? 5 : .5; else if (LOUD.includes(o.body) && LOUD.includes(m.body)) n += .8; if (o.name === m.name) n += 6; }; for (let i = x; i < x + m.w; i++) { look(i, y - 1); look(i, y + m.h); } for (let j = y; j < y + m.h; j++) { look(x - 1, j); look(x + m.w, j); } return n / (2 * (m.w + m.h)); };
    const set = (m, x, y) => { clash += beside(m, x, y) * m.w * m.h; put.push([m.spec, x, y, m]); for (let j = y; j < y + m.h; j++) for (let i = x; i < x + m.w; i++) grid[j * W + i] = put.length - 1; };
    // The large ones first and anywhere along the edges of what is already there, then the others where they fit.
    const area = m => m.w * m.h; left.sort((a, b) => area(b) - area(a) + (rnd() - .5) * 14);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { if (grid[y * W + x] >= 0) continue;
      let gap = 0; while (x + gap < W && grid[y * W + x + gap] < 0) gap++;
      const fits = left.filter(m => free(x, y, m.w, m.h) && (gap - m.w !== 1 || rnd() < .25)); if (fits.length) { const best = fits.map(m => [m, area(m) ** .55 * (.35 + rnd()) - beside(m, x, y) * 3 + (gap === m.w ? 1.2 : 0)]).sort((a, b) => b[1] - a[1])[0][0]; left.splice(left.indexOf(best), 1); set(best, x, y); }
      else { const all = spare.filter(m => free(x, y, m.w, m.h)); const m = all.sort((a, b) => area(b) - area(a) || beside(a, x, y) - beside(b, x, y) || ((spare.indexOf(a) + turn) % spare.length) - ((spare.indexOf(b) + turn) % spare.length))[0]; turn += 5; spent += area(m); set(m, x, y); } }
    return {score: spent * 1.0 + left.reduce((s, m) => s + area(m) * 1.6, 0) + clash * .55, left: left.map(m => m.spec), plan: {w: W, h: H, items: put.map(p => p.slice(0, 3))}};
  }
  // Tries many ways, and several rectangles near the wanted shape, and keeps the best. The same seed gives the same wall.
  function pack(list, shape, {seed = 1, tries = 500, room = 1.03} = {}) {
    const area = list.map(Wall.read).reduce((s, m) => s + m.w * m.h, 0) * room, rnd = random(seed), big = Math.max(...list.map(Wall.read).map(m => m.w)), high = Math.max(...list.map(Wall.read).map(m => m.h)); let best = null;
    const H0 = Math.sqrt(area / shape), sizes = []; for (let h = Math.max(high, Math.floor(H0) - 1); h <= Math.max(high, Math.ceil(H0) + 1); h++) for (const w of [Math.floor(area / h), Math.ceil(area / h)]) if (w >= big) sizes.push([w, h]);
    if (!sizes.length) sizes.push([big, Math.max(high, Math.ceil(area / big))]);
    for (let i = 0; i < tries; i++) { const [w, h] = sizes[i % sizes.length], r = once(list, w, h, rnd); r.score += Math.abs(Math.log(w / h / shape)) * area * .12; if (!best || r.score < best.score) best = r; }
    return best;
  }
  // Every machine once, on shelves with room between them.
  function shelves(names, shape) { const list = names.map(Wall.read).sort((a, b) => b.h - a.h || b.w - a.w), area = list.reduce((s, m) => s + (m.w + .6) * (m.h + .6), 0), W = Math.ceil(Math.sqrt(area * shape) * 1.03); let x = 0, y = 0, row = 0; const items = []; for (const m of list) { if (x + m.w > W) { x = 0; y += row + .6; row = 0; } items.push([m.spec, x, y]); x += m.w + .6; row = Math.max(row, m.h); } return {w: W, h: Math.ceil(y + row), items}; }

  const sets = {
    wall: ['player', 'turntable', 'tape/stone', 'computer', 'scope', 'mixer/mint', 'pins', 'octave', 'speaker/white', 'coil', 'cassette/putty//vermilion', 'steps', 'field', 'wide', 'radio', 'dial', 'pads', 'eight/white', 'counter', 'metronome', 'meter', 'four', 'gears', 'ball//bass/ballB', 'roller', 'slide/leaf', 'flip/graphite', 'gain', 'clock', 'cymbal', 'bell', 'wheel', 'single', 'jog', 'flower', 'keypad', 'grille', 'patch', 'eye', 'note', 'blinds', 'tempo', 'trail', 'spring', 'columns', 'wheels', 'toggles', 'rail', 'power', 'pearl', 'needle', 'phase', 'wave', 'petal', 'mute', 'push', 'lamp', 'mesh', 'flower/cobalt', 'gain/maize/kick/black', 'ball/putty/felt/ballA', 'phase/maize/bar', 'needle/leaf/pad', 'slide/white/open/vermilion', 'wave/leaf/felt', 'pearl/white/shaker'],
    medium: ['player', 'turntable', 'tape/stone', 'scope', 'mixer/white', 'steps', 'coil', 'speaker/white', 'dial', 'flip/graphite', 'gears', 'ball', 'gain', 'pearl', 'power', 'petal', 'cymbal', 'wave'],
    small: ['octave', 'turntable', 'ball/putty/bass/ballA', 'gears', 'coil', 'pearl', 'petal', 'flower/white', 'phase'],
  };
  return {pack, shelves, sets, random};
})();
