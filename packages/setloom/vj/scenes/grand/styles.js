/* SPDX-License-Identifier: AGPL-3.0-only */
// The styles of the light that the notes give. `lamp` is the piano in its own warm light and is drawn in light.js. Every other style is one entry here, and a song brings its
// own by adding one. A struck string becomes a line of light, and glow.js works out what that line does to everything around it. Lengths are in units of 10 cm.
//   finish    the finish it was made for. It is used unless somebody picks another.
//   colours   from the lowest key to the highest, as many as you like. Or `pairs`: [bass strings, all others] at home, on the bright side and on the dark side of the harmony,
//             which is read from the lowest note under each pedal. Or `heat`: from the last glimmer to the loudest stroke, so that the colour tells how strongly a string still sounds.
//   ground    what the piano stands on: its colour at the keys, in the middle and at the tail, and how much of the lamp and of the sky it gives back. Without it there is only the dark.
//   room      how bright the studio stays in silence and at the loudest, with the colour of its lamp and of everything else in it.
//   string    how bright the line itself is, its width in mm, how white its core, the glass around it and how wide that is, how softly it fades towards its ends, how much the second and third string of a note show,
//             how brightly the other wires answer, and how far a string still swings.
//   light     how strong it is on surfaces and in mirrors, and how soft. A soft light is wide and has no edge.
//   above     what the haze sends back down on everything, also on what stands higher than the strings.
//   haze      the light that stands in the air: how strong, how high, how soft, how far it reaches, how cloudy it is, and how far the colour runs, like water on paper.
//   time      seconds to appear, how long it stands against the real string, how much of it stands, seconds to die, and how fast it runs to the bridge, in strings a second.
//   lens      light that spreads in the camera, close by and wide. ease: how much the eye closes in a full chord. share: how much the lines of a full chord share one strength. lift: how much more a short string gives, so that a high note is seen as well as a low one.
globalThis.Styles = {
  pastel: {
    finish: 'champagne', colours: ['5fb0ff', '9484ff', 'd982f2', 'ff729e', 'ff9262', 'ffcf60', 'a4eaa8', '66e2c4'],
    ground: {colours: ['fcdcd8', 'fffaf2', 'd6e8fc'], lamp: .66, sky: .72},
    room: {quiet: 1.28, loud: 1.30, lamp: [1.03, .99, .98], rest: [1.26, 1.25, 1.30]},
    string: {bright: 1.1, width: 0, white: 0, glass: .62, glow: .30, fade: .22, others: 0, wires: .05, swing: 1},
    light: {surfaces: 1.6, mirrors: .25, soft: .7, blur: .6}, above: {bright: 2.8, height: 1.5, soft: 1.2}, haze: {bright: .72, height: .32, soft: .55, reach: 2.6, cloud: .3, wash: .55},
    time: {in: .16, stay: 1.6, held: .55, out: 1.2, run: 1.6}, lens: {close: 0, wide: 0}, ease: .05, share: .17, lift: .6,
  },
  neon: {
    finish: 'concert', pairs: [['ff3312', 'ff9a30'], ['ff1f2e', 'ff6a24'], ['3559ff', 'ffb869']],
    room: {quiet: .05, loud: .09, lamp: [.95, .98, 1.05], rest: [.9, .95, 1.1]},
    string: {bright: 9, width: 2.6, white: .92, glass: .5, glow: .06, fade: 0, others: 0, wires: .30, swing: .3},
    light: {surfaces: .62, mirrors: 1.3, soft: .05, blur: .05}, above: {bright: .10, height: 1.2, soft: .8}, haze: {bright: .024, height: 1.2, soft: .07, reach: 2.6, cloud: .25, wash: 0},
    time: {in: .02, stay: 1.6, held: .6, out: .16, run: 4}, lens: {close: .10, wide: .05}, ease: .5, share: 0,
  },
  embers: {
    finish: 'bronze', heat: ['3a0400', 'b81a02', 'ff5210', 'ff9a35', 'ffc67c'],
    room: {quiet: .07, loud: .16, lamp: [.80, .92, 1.15], rest: [.7, .85, 1.15]},
    string: {bright: 3.4, width: 0, white: .06, glass: .22, glow: .05, fade: 0, others: .7, wires: .30, swing: .8},
    light: {surfaces: .7, mirrors: .8, soft: .14, blur: .14}, above: {bright: .12, height: 1.2, soft: .8}, haze: {bright: .032, height: 1.4, soft: .22, reach: 2.8, cloud: .5, wash: .12},
    time: {in: .02, stay: 1.35, held: .25, out: .9, run: 2.4}, lens: {close: .08, wide: .05}, ease: 1.1, share: 0,
  },
};
