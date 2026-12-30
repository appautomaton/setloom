/* SPDX-License-Identifier: AGPL-3.0-only */
// A nocturne of eighteen bars in A minor, written for this picture: 60 beats a minute, four to a bar, from the lowest key to the highest.
// It breathes in for twelve bars, lets one chord go in the thirteenth, falls silent in the fifteenth, and ends with one slow run over the whole keyboard.
// Another piece gets in here: notes are [second, seconds, key 21 to 108, loudness 0 to 127], pedal is [down, up] in seconds, loop is the length in seconds.
globalThis.Score = (() => {
  const BAR = 4, notes = [], pedal = [], shape = [0, 46, 48, 52, 50, 56, 60, 66, 58, 66, 76, 90, 104, 122, 84, 0, 44, 46, 0];
  // One bar: the left hand in even steps, the right hand as [beat, beats, keys, more or less loud].
  const bar = (n, left, right, {step = .5, hold = 1.1, lift = 3.92} = {}) => {
    const at = (n - 1) * BAR, loud = shape[n], add = (beat, beats, keys, more = 0) => [keys].flat().forEach((k, i) => notes.push([+(at + beat + i * .011).toFixed(3), +(beats * .96).toFixed(3), k, Math.min(127, loud + more + (k > 71 ? 4 : 0))]));
    left.forEach((k, i) => add(i * step, step * hold, k, (i ? -6 : 4) + (i % 4 === 0 ? 3 : 0))); right.forEach(([beat, beats, keys, more = 12]) => add(beat, beats, keys, more)); if (lift) pedal.push([at + .06, at + lift]);
  };
  bar(1, [33, 40, 47, 48, 52, 48, 47, 40], [[2, 1.5, 76], [3.5, .5, 74, 6]]);
  bar(2, [29, 36, 45, 48, 55, 48, 45, 36], [[0, 2, [69, 72]], [2, 1, 71, 8], [3, 1, 67, 6]]);
  bar(3, [26, 33, 41, 48, 52, 48, 41, 33], [[0, 1.5, 69], [1.5, .5, 72, 8], [2, 1.5, [72, 77], 16], [3.5, .5, 76, 10]]);
  bar(4, [28, 35, 45, 50, 52, 50, 44, 35], [[0, 2, [69, 76]], [2, 1, [68, 74], 8], [3, 1, 71, 4]]);
  bar(5, [21, 33, 40, 47, 52, 47, 40, 33], [[0, 1.5, [76, 88]], [1.5, .5, [74, 86], 6], [2, 1, [72, 84], 8], [3, 1, [71, 83], 6]]);
  bar(6, [29, 41, 48, 52, 57, 52, 48, 41], [[0, 1.5, [69, 81]], [1.5, .5, [76, 88], 10], [2, 2, [77, 81, 89], 14]]);
  bar(7, [31, 43, 50, 52, 59, 52, 50, 43], [[0, 1.5, [79, 91]], [1.5, .5, [83, 95], 10], [2, 1, [86, 98], 16], [3, 1, [79, 91], 6]]);
  bar(8, [23, 35, 41, 45, 28, 40, 44, 50], [[0, 1, [77, 81, 86]], [1, .5, 74, 4], [1.5, .5, 77, 6], [2, 1, [74, 80], 8], [3, .5, 76, 4], [3.5, .5, 77, 6]]);
  bar(9, [33, 40, 45, 48, 52, 57, 60, 64, 69, 64, 60, 57, 52, 48, 45, 40], [[0, 2, [69, 72, 76, 81]], [2, 1, [71, 74, 79, 83]], [3, 1, [72, 76, 81, 84]]], {step: .25});
  bar(10, [29, 36, 41, 45, 48, 53, 57, 60, 65, 60, 57, 53, 48, 45, 41, 36], [[0, 1.5, [72, 77, 81, 84]], [1.5, .5, [74, 79, 83, 86], 8], [2, 2, [76, 81, 84, 88], 14]], {step: .25});
  bar(11, [26, 33, 38, 45, 50, 53, 57, 62, 65, 62, 57, 53, 50, 45, 38, 33], [[0, 1, [77, 81, 86, 89]], [1, 1, [79, 84, 88, 91]], [2, 1, [81, 86, 89, 93]], [3, 1, [84, 89, 93, 96]]], {step: .25});
  bar(12, [71, 74, 77, 80, 83, 86, 88, 92, 95, 92, 88, 86, 88, 92, 95, 98], [[0, .5, [28, 40]], [.5, .5, [32, 44]], [1, .5, [35, 47]], [1.5, .5, [38, 50]], [2, .5, [40, 52]], [2.5, .5, [44, 56]], [3, .5, [47, 59]], [3.5, .4, [50, 62]]], {step: .25, lift: 3.84});
  bar(13, [], [[0, 2.6, [21, 33, 41, 45, 48, 53, 57, 60, 65, 69, 72, 77, 81, 84, 89, 93, 96], 0]], {lift: 3.9});
  bar(14, [], [[0, 3.6, [24, 31, 43, 48, 52, 55, 60, 64, 67, 72, 76, 84, 88], 0], [2, 1.9, [79, 91], -18]], {lift: 4.5});
  bar(16, [], [[0, 1.2, 100, 0], [1.25, 1, 95, -4], [2.25, 1, 96, -2], [3.25, .7, 93, -6]], {lift: 3.9});
  const RUN = [21, 28, 33, 40, 45, 47, 52, 57, 60, 64, 69, 71, 76, 81, 84, 88, 93, 95, 100, 105, 108]; bar(17, [], RUN.map((k, i) => [i * .168, .5, k, i % 5 ? 0 : 6]), {lift: 7.2});
  notes.sort((a, b) => a[0] - b[0]); return {title: 'Nocturne for a picture', notes, pedal, loop: 72, bar: BAR, beat: 1};
})();
