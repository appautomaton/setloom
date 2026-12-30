/* SPDX-License-Identifier: AGPL-3.0-only */
// Where the camera stands, and which part of its picture is seen at a second.
globalThis.Views = (() => {
  const S0 = x => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); }, P = ([u, v, z]) => [(u - Build.X0) / 100, v / 100, z / 100];
  // Straight from above, 4.7 m over the strings. In a tall window the player sits below and the tail points up.
  const whole = shape => { const tall = shape < .95, w = tall ? 17.6 : 30.8, h = tall ? 30.8 : 17.7, half = shape > w / h ? [h * shape / 2, h / 2] : [w / 2, w / shape / 2]; return {eye: [.05, 0, 47], to: [.05, 0, 0], up: tall ? [1, 0, 0] : [0, 1, 0], half, lamp: tall ? [28, 11, 36] : [-13, 20, 36]}; };
  // The camera low over the instrument, in millimetres of scale.js: where it stands, what it looks at (that is sharp), how wide the picture is there, how open the lens is.
  const close = {
    bass: {eye: [60, 640, 420], to: [900, 440, 0], wide: 640, lens: .10, lamp: [15, 16, 34]},
    tail: {eye: [2700, 700, 520], to: [1900, 330, 0], wide: 820, lens: .11},
    pins: {eye: [150, -300, 400], to: [450, 60, 0], wide: 400, lens: .09},
    holes: {eye: [2160, -170, 350], to: [1450, -40, 0], wide: 640, lens: .11},
    treble: {eye: [900, -820, 380], to: [660, -470, 0], wide: 350, lens: .09},
    dampers: {eye: [1010, -130, 300], to: [700, 170, 0], wide: 350, lens: .08},
  };
  const near = (name, shape) => { const {eye, to, wide, lens, lamp = [-13, 20, 36]} = close[name], tall = shape < .95, high = wide / 200 * (tall ? 1.1 : Math.sqrt(9 / 16 / shape)), half = [high * shape, high]; const a = P([to[0] - 900, to[1] - 600, 0]), b = P([to[0] + 900, to[1] + 600, 0]); return {eye: P(eye), to: P(to), up: [0, 0, 1], half, lens, lamp, box: [a[0], a[1], b[0], b[1]]}; };
  // The film: from which bar on which picture is seen, and the part of it that is seen at the start and at the end, as [x, y, size]. The cuts are on the bars.
  const film = [
    [1, 'whole', [.02, .02, .96], [0, 0, 1]], [3, 'bass', [.12, .13, .86], [.05, .02, .86]], [5, 'tail', [.02, .02, .86], [.12, .10, .86]], [7, 'pins', [.02, .10, .86], [.13, .05, .86]], [9, 'holes', [.13, .12, .86], [.02, .03, .86]],
    [11, 'treble', [.02, .02, .86], [.11, .12, .86]], [13, 'whole', [.035, .035, .93], [0, 0, 1]], [15, 'dampers', [.06, .08, .88], [.08, .06, .84]], [16, 'treble', [.13, .02, .82], [.08, .08, .82]], [17, 'whole', [0, 0, 1], [.02, .02, .96]],
  ];
  const at = t => { let i = film.length - 1; while (i && t < (film[i][0] - 1) * Score.bar - 1e-3) i--; const [bar, name, a, b] = film[i], from = (bar - 1) * Score.bar, to = i + 1 < film.length ? (film[i + 1][0] - 1) * Score.bar : Score.loop, k = (t - from) / (to - from), [x, y, s] = a.map((v, j) => v + (b[j] - v) * k); return {name, window: [x, y, s, s]}; };
  return {whole, near, at, names: Object.keys(close)};
})();
