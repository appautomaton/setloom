/* SPDX-License-Identifier: AGPL-3.0-only */
// Boxes of sweets: colours that were chosen together. One clean ground, a family of quiet sweets, and one or two that stand out.
// A flavour is a hue, a saturation and a lightness, one for each role.
globalThis.Boxes = {
  milk: {pale: 1, light: .80, clear: .80, milk: .50, room: [.80, .775, .735], floor: [.27, .26, .245],
    flavours: {beat: [356, .95, .40], line: [6, .95, .52], hold: [30, 1, .54], low: [350, .90, .46], answer: [44, 1, .56], chord: [16, .98, .55], run: [40, .30, .93], snap: [34, .85, .66], tick: [36, .20, .95]}},
  violet: {pale: 0, light: 1.05, clear: 1, milk: .9, room: [.026, .012, .062], floor: [.030, .006, .034],
    flavours: {beat: [250, .92, .48], line: [26, 1, .55], hold: [190, .98, .46], low: [322, .95, .50], answer: [334, 1, .62], chord: [262, .80, .76], run: [190, .98, .56], snap: [34, .90, .62], tick: [210, .35, .94]}},
  studio: {pale: 1, light: .80, clear: .62, milk: .60, room: [.74, .80, .79], floor: [.24, .27, .27],
    flavours: {beat: [6, .98, .48], line: [208, 1, .48], hold: [160, .95, .40], low: [230, .90, .42], answer: [46, 1, .54], chord: [6, .98, .54], run: [160, .90, .46], snap: [46, .98, .60], tick: [200, .25, .94]}},
  cobalt: {pale: 1, light: .90, clear: .80, milk: .95, room: [.045, .13, .62], floor: [.020, .055, .26],
    flavours: {beat: [230, 1, .34], line: [8, 1, .60], hold: [196, 1, .62], low: [350, 1, .64], answer: [205, .70, .93], chord: [16, 1, .68], run: [205, .60, .94], snap: [200, .60, .90], tick: [205, .30, .97]}},
  night: {pale: 0, light: 1.05, clear: 1, milk: .8, room: [.012, .020, .060], floor: [.010, .016, .045],
    flavours: {beat: [226, .90, .46], line: [215, .55, .84], hold: [205, .90, .60], low: [236, .75, .52], answer: [14, .95, .58], chord: [220, .50, .78], run: [18, .98, .62], snap: [210, .50, .86], tick: [205, .35, .94]}},
  // The same cast in the colours of a box.
  fill: (song, name) => ({...song, ...Boxes[name], cast: song.cast.map(([part, role, , more]) => [part, role, role, more])}),
};
