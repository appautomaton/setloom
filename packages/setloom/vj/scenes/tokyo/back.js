/* SPDX-License-Identifier: AGPL-3.0-only */
// The back of the picture: towers a kilometre away in the haze. They are walls like all others, from the pages of the style book whose names begin with "tower", so a tower costs five rectangles.
Tokyo.back = (() => {
  // [x, z, wide, deep, high, style, colour, colour of what lies back, what stands on it]
  const SKYLINE = [
    [-318, -1000, 46, 38, 104, 'towerRibbon', '#c9cccb', null, 'plant'], [-250, -960, 40, 36, 128, 'towerRibs', '#d6d6d2', '#54595c', 'mast'], [-196, -1100, 56, 40, 100, 'towerFlats', '#d2cbbd', '#c4bdae', 'plant'], [-140, -1010, 48, 40, 137, 'towerGrid', '#85705d', '#6a5a4b', 'mast'], [-82, -1160, 40, 38, 118, 'towerDark', '#4a5358', null, 'plant'], [-34, -960, 34, 34, 88, 'towerFlats', '#dcd8cd', '#cfcabd', 'plant'],
    [86, -1180, 50, 40, 150, 'towerDark', '#333d44', null, 'mast'], [30, -1010, 40, 36, 94, 'towerFlats', '#ddd9cf', '#d3cec2', 'plant'], [150, -1060, 38, 34, 124, 'towerRibbon', '#bfc5c7', null, 'mast'], [204, -1000, 46, 40, 96, 'towerGrid', '#b5a693', '#93836f', 'plant'], [262, -1140, 44, 38, 146, 'towerRibs', '#a6aaab', '#43494d', 'mast'], [322, -1000, 50, 40, 108, 'towerDark', '#3d474d', null, 'plant'], [-378, -1090, 50, 40, 134, 'towerGrid', '#aaa294', '#8b8375', 'mast'], [384, -1070, 44, 40, 122, 'towerFlats', '#d9d4c8', '#c9c3b5', 'plant'],
  ];
  function towers(city, {list = SKYLINE, when = () => -1e6} = {}) {
    for (const [x, z, w, d, h, style, tint, tint2, top] of list) { const f = Tokyo.facade.BOOK[style].floor, born = when(x), t = Tokyo.house.make(city, {at: [x - w / 2, 0, z], w, d, rim: 4, seed: x + z, born, step: .03, tiers: [{style, floors: Math.round(h / f), tint, tint2: tint2 ?? tint, left: style, right: style}]}), y = t.top;
      city.build({at: [x, y, z - d / 2], tint, born: t.done, take: .4, grow: 'y', seed: x}, m => { m.of('cast').box(-w * .08, 0, 0, w * .56, 7, d * .5).box(w * .22, 0, 2, w * .16, 10, d * .3); m.of('grey'); for (let i = 0; i < 5; i++) m.box(-w * .3 + i * w * .12, 7, 0, w * .07, 2.4, d * .2); }); if (top === 'mast') city.put('mast', {at: [x - w * .1, y + 7, z - d / 2], size: [2.2, 1.4, 2.2], born: t.done + .2}); }
  }
  return {SKYLINE, towers};
})();
