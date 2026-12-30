// SPDX-License-Identifier: AGPL-3.0-only
// A small creation in Tokyo, to write your own in. It has one of everything: lamps on notes, a camera with a cut, an hour of its own, a choice of two lights, and an act.
// `node packages/setloom/vj/vj.mjs cues tokyo` lists everything a song can do, and `node packages/setloom/vj/vj.mjs song $SONG` who plays what. Bars are counted from 0.
import {compose, hear} from '../../compose.ts';
import {tokyo} from '../../scenes/tokyo/cues.ts';

const song = hear('$SONG'), {at, notes, some, over} = song;

export default compose(tokyo, song, {
  title: 'Say its name', about: 'Say in one sentence what is seen.', moment: at($HALF),
  options: {light: {title: 'Light', values: {warm: 'Warm night', cold: 'Cold night'}}},
  data: {strokes: notes('$PART')},   // For act.js. Nobody else reads it.
}, {
  // The street stands there from the beginning, in the dark. Each stroke switches on one more lamp that can be seen, and in the middle of the song everything follows.
  lit: {seen: some(120, notes('$PART', 0, $HALF)), rest: at($HALF)},
  answer: {sag: notes('$OTHER')},
  hours: [[0, 'night']], wet: over([[0, .1], [$HALF, 1]]), rain: over([[0, 0], [$HALF, .6]]), drops: 4600,
  // Two shots with a cut. A mark: second, height of the picture in metres, what it looks at (x, y, z), the eye (x, y), the lens, and the x a narrow window looks at.
  shots: [
    [[at(0), 8.1, -11.4, 3.9, 3, -9.4, 3.3, 3.67, -12.5], [at($HALF), 20, 2, 9, -6, 6, 11, 3.67, -8]],
    [[at($HALF), 32, 4.6, 12, -6, 11, 18, 3.67, 0], [at($END), 42.5, 2.6, 13.6, -6, 11.5, 21, 3.67, 0]],
  ],
  // An hour of its own: the night, a little darker. The style `cold` below uses it.
  light: {colder: {from: 'night', expo: 1.45, horizon: [.026, .034, .040]}},
}, {
  // What each value of the choice changes. `warm` changes nothing.
  cold: {hours: [[0, 'colder']], colour: {street: [.72, 1, .92], avenue: [.72, 1, .92], shop: [.85, 1, .95]}},
});
