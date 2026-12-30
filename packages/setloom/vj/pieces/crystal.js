/* SPDX-License-Identifier: AGPL-3.0-only */
const SNOW = VJ.world('snow');
VJ.piece({
  no: 7, id: 'crystal', title: 'Snow Crystal', family: 'Glass',
  about: 'Snow crystals that grow on dark wool, seen through a macro lens: clear ice with bright ridges and dark rims, single fibres of the wool in focus, and older crystals as soft shapes behind.',
  notes: 'One phrase grows one crystal, and the tune decides its shape. A note starts a pair of branches on all six arms at once: long and thin when it is high, short and broad when it is low, wider when it is loud. A chord closes a plate over the arms and turns the light, and in a rest the arms run on alone. In the fullest passages every voice grows a crystal of its own.',
  fits: 'Melodies with clear phrases of four or eight bars, slow or fast, also very quiet ones. No two songs get the same crystals.',
  options: {
    light: {title: 'Light', values: {north: 'North window', lamp: 'Lamp', dawn: 'Dawn', pastel: 'Pastel', neon: 'Neon', silver: 'Silver'}},
    from: {title: 'From', values: {left: 'Left', right: 'Right', below: 'Below', round: 'Walks round'}},
  },
  moment: 43.8, loop: 92.9, cost: {preview: 1.4, present: 3.5},
  // A song may bring a light of its own: a table instead of the name, and any angle. The head of packages/setloom/vj/scenes/worlds/snow.js says how.
  ...SNOW,
  async mount(host, seat) {
    const live = await SNOW.mount(host, seat), wear = o => Object.assign(Kit.worlds.snow, {light: o.light, from: {right: 35, below: -80}[o.from] ?? 123, walk: o.from === 'round' ? 14 : 0});
    wear(seat.options); return {...live, set: wear};
  },
});
