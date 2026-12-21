/* SPDX-License-Identifier: AGPL-3.0-only */
// Who lives behind the windows, cut in black paper: people seen close, from the waist up, and the things they keep.
// Each fills a window 104 wide and 78 high and is cut off by the sill at y = 0, the way a neighbour is.
// `w` sways in time, `s` is how hard the part was just struck.
Loom.people = (function () {
  const {n, circle, box, bar, blob, bust, cut, ribbon, leaf} = Loom.pen;
  const disc = (x, y, r, q = r) => Array.from({length: 10}, (_, i) => [x + r * Math.cos(i * Math.PI / 5), y + q * Math.sin(i * Math.PI / 5)]);

  // A head in profile, standing on the base of its neck. `face` is 1 when it looks right.
  const PROFILE = [[4.4, 3], [3.6, -2], [4.6, -4.4], [8.6, -4.6], [9.4, -6.2], [8.7, -7.6], [9.7, -8.8], [9.1, -10.2], [11.8, -11.8], [9.4, -15], [9.2, -18.4], [7.4, -21.6], [1.6, -24], [-5, -21.8], [-7.4, -16], [-5.8, -10], [-4.8, -4], [-6, 3]];
  const CAP = [[9, -19.4], [6.6, -24], [0, -26.4], [-6.4, -24], [-9, -17.4], [-7.4, -9.4], [-4, -11], [-1.6, -16.4], [4, -19.4]];
  const HAIR = {
    short: [CAP],
    bun: [CAP, disc(-10.4, -22.6, 4.4)],
    bob: [[[9.4, -19.6], [6, -25.4], [-1, -27], [-8, -24], [-11, -16], [-11, -6], [-7, -3], [-3, -5], [-1.4, -12], [1, -18]]],
    curls: [disc(-2.4, -19, 11, 10.4), disc(-9.4, -13, 5.4), disc(4.4, -24.6, 5)],
    hat: [CAP, [[-13, -18.6], [-3, -20.4], [8, -20.6], [16, -18.4], [15.6, -20.6], [8.6, -22.8], [7.4, -29.6], [1, -31], [-6.4, -30], [-8.4, -22.2], [-13.4, -20.4]]],
    long: [[[9, -19.6], [5.6, -25.4], [-2, -26.8], [-8.6, -23], [-10.6, -14], [-13.4, -4], [-14.4, 7], [-9, 9], [-5, 2], [-3, -8], [0, -17]]],
  };
  function head(x, y, {hair = 'short', face = 1, tilt = 0, size = 0.8} = {}) {
    const c = Math.cos(tilt), s = Math.sin(tilt), put = ([u, v]) => [x + face * size * (c * u - s * v), y + size * (s * u + c * v)];
    return [PROFILE, ...HAIR[hair]].map(shape => blob(shape.map(put))).join('');
  }
  // An arm from the shoulder over the elbow to the hand, with the hand itself as the last thickening.
  const arm = (a, b, c, thick = 7) => ribbon([a, b, c, [c[0] + (c[0] - b[0]) * 0.20, c[1] + (c[1] - b[1]) * 0.20]], [thick, thick * 0.80, thick * 0.50, thick * 0.54]);
  const glass = (x, y) => `M${n(x - 3)} ${n(y - 12)}H${n(x + 3)}L${n(x + 2)} ${n(y - 6)}Q${n(x)} ${n(y - 4)} ${n(x - 2)} ${n(y - 6)}Z` + bar(x, y - 5, x, y, 0.5) + box(x - 2.4, y - 0.8, 4.8, 0.8);

  return {
    // Arms over her head, weight going from hip to hip.
    dancer(w, s) {
      const k = Math.sin(w), hip = 5 * k, chest = -3.4 * k, up = 3 * s;
      return bust([[hip + 16, 0], [hip + 13.4, -9], [hip * 0.4 + 6.4, -21], [chest + 8.8, -32], [chest + 9.4, -39], [chest + 3, -42.4], [chest - 3, -42.4], [chest - 9.4, -39], [chest - 8.6, -32], [hip * 0.4 - 6.4, -21], [hip - 13.4, -9], [hip - 16, 0]])
        + arm([chest + 7.6, -38.6], [chest + 18 + 2 * k, -52 - up], [chest + 7 + 5 * k, -69 - up], 5.4) + arm([chest - 7.6, -38.6], [chest - 19 + 2 * k, -47 - up], [chest - 12 + 6 * k, -65 - up], 5.4)
        + head(chest + 0.6, -42, {hair: 'long', face: k > 0 ? 1 : -1, tilt: -0.10 * Math.abs(k), size: 0.72});
    },
    // Two people who have been dancing for so long that they have almost stopped.
    couple(w) {
      const k = 2.6 * Math.sin(w / 2), x = k * 0.5;
      return bust([[x - 2, 0], [x - 3, -16], [k - 4, -30], [k - 5, -38], [k - 11, -45], [k - 19, -40], [k - 24, -26], [x - 24, -10], [x - 23, 0]])
        + bust([[x + 25, 0], [x + 21, -10], [x + 15, -21], [k + 19, -32], [k + 16, -38.6], [k + 9, -40], [k + 4, -34], [x + 5, -20], [x + 1, -8], [x - 1, 0]])
        + arm([k - 13, -40], [k + 1, -27], [k + 18, -25], 7) + arm([k + 11, -36.6], [k - 1, -39.6], [k - 15, -45], 5)
        + head(k - 9, -44, {tilt: 0.16, size: 0.80}) + head(k + 9.4, -39, {hair: 'bun', face: -1, tilt: -0.06, size: 0.74});
    },
    // She sits with her back to the room. Only the ears and the tail are listening.
    cat(w, s) {
      const k = Math.sin(w * 0.5), ear = 1.6 * s;
      return bust([[17, 0], [20, -10], [15, -26], [8, -37], [0, -40], [-8, -37], [-15, -26], [-20, -10], [-17, 0]])
        + blob([[13 + k, -45], [10.4 + k, -52], [k, -54.4], [k - 10.4, -52], [k - 13, -45], [k - 9, -37.6], [k, -36], [k + 9, -37.6]])
        + [1, -1].map(side => bust([[k + side * 12.6, -46], [k + side * 12.4, -54], [k + side * 10.6, -60.4 - ear], [k + side * 6.4, -57], [k + side * 2, -53]])).join('')
        + ribbon([[14, -4], [27, -3.4], [36, -9], [37 + 2 * k, -20 - 4 * s], [31 + 4 * k, -28 - 6 * s]], [7, 6, 5.4, 4.6, 3.4]);
    },
    // The horn opens a little with every note.
    gramophone(w, s) {
      const k = 2.4 * s, flare = [[-12, -53.4], [3, -56], [12 + k, -64], [18 + k, -75 - k * 0.6], [28 + k, -71 - k], [30.6 + k, -61], [36.4 + k, -53], [32 + k, -43 + k * 0.4], [29 + k, -33 + k * 0.4], [19 + k, -31 + k * 0.6], [10, -41], [0, -45], [-12, -46.4]];
      return box(-34, -15, 62, 15) + box(-37, -17.4, 68, 3) + box(-24, -29, 42, 10) + box(-27, -20.4, 48, 3.4) + ribbon([[-20, -30.4], [-3, -31.4], [14, -30.4]], [1.6, 2.6, 1.6])
        + ribbon([[-14, -30], [-20.6, -36], [-19, -45], [-8, -49.8]], [2.6, 3.4, 5, 7]) + bust(flare)
        + circle(-24.6, -25, 1.6) + bar(-24, -25, -31, -25, 0.8) + bar(-31, -25, -31, -21, 0.8);
    },
    // The horn goes up when the note is loud.
    trumpeter(w, s) {
      const a = -0.12 - 0.20 * s + 0.05 * Math.sin(w), at = (u, v) => [-7 + u * Math.cos(a) - v * Math.sin(a), -50 + u * Math.sin(a) + v * Math.cos(a)];
      return bust([[-4, 0], [-6, -14], [-7, -28], [-10, -39], [-18, -43], [-27, -38], [-33, -24], [-33, -8], [-32, 0]])
        + head(-17, -42, {hair: 'hat', tilt: a - 0.06, size: 0.78})
        + bar(...at(0, 0), ...at(34, 0), 1.1) + bar(...at(11, 4.6), ...at(29, 4.6), 1) + [15, 19, 23].map(u => bar(...at(u, -4), ...at(u, 6), 1.3)).join('') + bust([at(28, -1.2), at(36, -2), at(42, -4.4), at(46, -9), at(47.4, 0), at(46, 9), at(42, 4.4), at(36, 2), at(28, 1.2)])
        + arm([-20, -37], [-8, -23], at(18, 5), 7.4) + arm([-15, -38], [4, -30], at(23, 5), 6);
    },
    pianist(w, s) {
      const k = Math.sin(w), lean = 2.4 * k;
      return `M-52 0V-50Q-52 -52 -50 -52H-31Q-29 -52 -29 -50V-27H-11V-19.6H-15V0Z` + cut([[-31, -49], [-21.6, -30], [-19.6, -30.6], [-29, -51]]) + ribbon([[-44, -52], [-44, -62]], [1, 1]) + blob([[-52, -60], [-48, -69], [-40, -69], [-36, -60]])
        + bust([[36, 0], [33, -14], [lean + 27, -30], [lean + 21, -39.6], [lean + 13, -42], [lean + 7, -36], [lean + 10, -22], [15, -8], [14, 0]])
        + arm([lean + 13, -36.6], [1, -25], [-15, -29.4 - 7 * s], 6.6) + head(lean + 13, -41, {face: -1, hair: 'bob', tilt: 0.12 + 0.10 * k, size: 0.78});
    },
    bassist(w, s) {
      const k = Math.sin(w), bow = 7 * Math.sin(w * 2);
      return bust([[-5, 0], [-8, -16], [-6, -30], [-10, -41], [-19, -44], [-28, -38], [-32, -20], [-31, 0]])
        + bust([[34, 0], [33.4, -7], [27.4, -14], [30, -22], [26.6, -31], [18, -36], [10.4, -34.6], [6.6, -27], [9, -19], [4, -11], [2, 0]])
        + ribbon([[18, -33], [13.4, -52], [9, -70]], [4.6, 3.8, 3]) + circle(8.4, -72, 3.2) + bar(3.6, -68, 13.6, -70.6, 0.8) + bar(4.6, -64, 14.6, -66.6, 0.8)
        + arm([-15, -39], [-3, -45], [13, -54 + 4 * k], 6.4) + arm([-20, -37], [-10, -19], [8 + bow, -18], 7) + bar(-8 + bow, -14, 44 + bow, -21, 0.8)
        + head(-18, -43, {tilt: 0.14 + 0.06 * k, size: 0.78});
    },
    violinist(w, s) {
      const k = Math.sin(w), bow = 9 * Math.sin(w * 2), a = -0.42, on = (u, v = 0) => [u * Math.cos(a) - v * Math.sin(a), -47 + u * Math.sin(a) + v * Math.cos(a)];
      return bust([[14, 0], [9, -13], [4, -23], [6, -33], [2, -40.6], [-7, -42], [-15, -37], [-15, -24], [-12, -12], [-20, 0]])
        + blob([on(1, -4), on(8, -5), on(12, -3), on(17, -4.4), on(21, 0), on(17, 4.4), on(12, 3), on(8, 5), on(1, 4)]) + bar(...on(18), ...on(38), 1.2) + circle(...on(39), 1.8)
        + arm([-2, -37], [16, -36], on(34, 3), 5.6) + arm([-10, -37], [-3, -22 + 0.3 * bow], [18 + bow * 0.5, -34 - bow * 0.7], 6)
        + bar(20 + bow * 0.5, -35 - bow * 0.7, 6 + bow * 0.4, -72 - bow * 0.3, 0.7) + head(-5, -41, {hair: 'bun', tilt: 0.20 + 0.05 * k, size: 0.76});
    },
    // A wing chair, a book, and a lamp that swings a little when a door is slammed somewhere.
    reader(w, s) {
      const a = 0.08 * Math.sin(w * 0.5) * (1 + 2 * s), x = 26 + 26 * Math.sin(a), y = -78 + 24 * Math.cos(a);
      return bust([[-46, 0], [-48, -28], [-46, -56], [-38, -62], [-30, -58], [-31, -38], [-24, -20], [-4, -17], [0, -12], [0, 0]])
        + bust([[2, 0], [4, -10], [-6, -16], [-13, -24], [-15, -34], [-22, -38], [-31, -34], [-32, -18], [-26, 0]]) + head(-22, -37, {hair: 'curls', tilt: 0.30 + 0.03 * Math.sin(w * 0.5), size: 0.78})
        + arm([-22, -31], [-9, -20], [4, -27], 6) + cut([[0, -22], [5, -37], [15, -34.6], [11, -20.4]]) + cut([[11, -20.4], [15, -34.6], [25, -36], [22, -21]])
        + bar(26, -78, x, y, 0.6) + `M${n(x - 3)} ${n(y - 2)}Q${n(x - 5)} ${n(y + 6)} ${n(x - 14)} ${n(y + 13)}H${n(x + 14)}Q${n(x + 5)} ${n(y + 6)} ${n(x + 3)} ${n(y - 2)}Z`;
    },
    // A fan palm that nobody waters. It nods when the part is struck.
    plant(w, s) {
      return 'M-15 -17L-11.400 0H11.400L15 -17Z' + box(-17, -20, 34, 4) + [-1.42, -1.02, -0.66, -0.32, 0.02, 0.36, 0.72, 1.08, 1.46].map((a, i) => {
        const q = a + 0.05 * Math.sin(w * 0.5 + i) * (1 + 2 * s), L = 54 - 8 * Math.abs(a) - (i % 2) * 7;
        return leaf(0, -18, q * 0.72, L, 5.6, 0.40 * q);
      }).join('');
    },
    // Elbows on the sill, looking at the street.
    dreamer(w, s) {
      const k = Math.sin(w * 0.5), smoke = Array.from({length: 7}, (_, i) => [33 + (0.4 + i * 1.1) * Math.sin(i * 1.1 - w * 0.5), -15 - i * 9]);
      return bust([[-3, 0], [-6, -13], [-8, -26], [-14, -35], [-23, -36], [-33, -28], [-39, -12], [-41, 0]]) + arm([-17, -31], [2, -5], [7, -25], 7) + arm([-26, -28], [-6, -2], [21, -5], 7)
        + head(-9, -33, {hair: 'bob', tilt: 0.10 + 0.04 * k, size: 0.86}) + bar(25.6, -6.4, 32.4, -13.6, 0.7) + ribbon(smoke, [0.8, 1.6, 2.2, 2.4, 2, 1.2, 0.4]) + glass(44, 0);
    },
  };
})();
