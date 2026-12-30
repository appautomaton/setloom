/* SPDX-License-Identifier: AGPL-3.0-only */
// The materials of the piano. name: [colour, roughness, metal, kind, relief]. The kinds are drawn in light.js.
// It answers the same questions as ../wall/look.js, because ../../parts/mesh.js asks them.
globalThis.Look = (() => {
  const PLAIN = 0, IRON = 1, LACQUER = 2, SPRUCE = 3, WOOD = 4, FELT = 5, IVORY = 6, TURNED = 7;
  const table = {
    iron: ['cba260', .33, .84, IRON, 1], ironEdge: ['d3ad6c', .30, .86, IRON, .4], case: ['08080a', .07, 0, LACQUER, 0], inside: ['7a3a1c', .34, 0, WOOD, .4], pit: ['070605', .85, 0, PLAIN, 0],
    spruce: ['ba7b3f', .36, 0, SPRUCE, 1], maple: ['b98a55', .45, 0, WOOD, .5], graphite: ['1d1b1a', .48, .1, PLAIN, .4], shank: ['c8a273', .5, 0, WOOD, .3],
    ivory: ['efe9dc', .20, 0, IVORY, 0], ebony: ['0c0b0c', .24, 0, PLAIN, 0], damper: ['070606', .24, 0, PLAIN, .2], red: ['9c1b16', .95, 0, FELT, 1], cloth: ['8f1712', .95, 0, FELT, 1], wool: ['ded3bd', .95, 0, FELT, 1],
    pin: ['c6cad0', .24, 1, TURNED, 0], brass: ['d3a24a', .26, 1, PLAIN, 0], nickel: ['8f8f8c', .30, 1, PLAIN, 0], bolt: ['b98f4c', .3, 1, PLAIN, 0], bridgePin: ['c98f5a', .25, 1, PLAIN, 0],
  };
  // Not solids: the two kinds of wire, and the light a sounding string gives.
  const light = {steel: 'd6d9de', copper: 'a4704e', glow: 'ffd6a8'};
  // metal: how much of the plate shines like metal, where that is not as in the table. The rest of it takes colour like paint.
  const finishes = {
    concert: {},
    pale: {iron: 'd9bd94', ironEdge: 'e3cba6', case: 'eeeae2', inside: 'c9a27a', spruce: 'e3bd84', damper: '2a2624', red: '8a2f2a', cloth: '7d2a26', bolt: 'c9b88f', glow: 'ffc88a'},
    champagne: {metal: .42, iron: 'ead5c8', ironEdge: 'f3e3d8', case: 'f6f4f1', inside: 'e2c6b0', spruce: 'f0d9c4', damper: '1d1c1b', graphite: '5a5350', pit: '39342f', red: 'b9807a', cloth: 'b9807a', bolt: 'e0cbb6', brass: 'e3c39a', bridgePin: 'd8b08c', copper: 'b98a6c', glow: 'ffc88a'},
    bronze: {iron: '6d4a2c', ironEdge: '83593a', inside: '4a2413', spruce: 'b06f34', red: '23402f', cloth: '23402f', bolt: '7a5636', ivory: 'e6dcc6', glow: 'ffa24e', copper: 'b9704a'},
  };
  const names = Object.keys(table), linear = hex => [0, 2, 4].map(i => (parseInt(hex.slice(i, i + 2), 16) / 255) ** 2.2), rows = new Float32Array(names.length * 8);
  const look = {names, rows, linear, finish: 'concert', finishes: Object.keys(finishes), hex: n => finishes[look.finish][n] ?? table[n]?.[0] ?? light[n], colour: n => linear(look.hex(n)), printed: () => false,
    index: n => { const i = names.indexOf(n); if (i < 0) throw new Error(`No material called ${n}.`); return i; },
    use(finish) { look.finish = finishes[finish] ? finish : 'concert'; rows.set(names.flatMap(n => { const [, rough, metal, kind, relief] = table[n]; return [...look.colour(n), rough, kind === IRON ? finishes[look.finish].metal ?? metal : metal, kind, relief, 0]; })); }};
  look.use('concert'); return look;
})();
