/* SPDX-License-Identifier: AGPL-3.0-only */
// How ALTUM moves the cloth. Laid flat it is night water: long swells, coral light from the shore and lagoon light from the open side. The low parts move it, the voices bring the light.
globalThis.Silk = (() => {
  const {bpm, rate, frames, duration, parts, energy, notes} = SONG, bar = n => (n - 1) * 240 / bpm;
  const sea = {uFoldAngle: 1.36, uFoldFreq: 2.7, uFlow: 1.1, uRipple: 0.034, uKeyDir: [-0.5, 0.8, 0.42], uFillDir: [0.55, -0.7, 0.5], uFill: 1.5};
  SetloomVisuals.addSong('altum', {
    chapters: [{at: 0, over: 1}, {at: bar(57), over: 8}, {at: bar(121), over: 6}, {at: bar(169), over: 8}],
    colors: [
      ['#03080b', '#0b2a33', '#ff9a86', '#ffd9c4', '#2fb6b4', '#ff8f6a'],
      ['#05070c', '#1a2440', '#ff8f9c', '#ffd2cc', '#4aa8d8', '#ff9a72'],
      ['#0a0c12', '#23405a', '#ffb48c', '#ffe6cd', '#3fb9c4', '#ff9a78'],
      ['#040708', '#122022', '#b8c9c6', '#eef0e6', '#2c5a60', '#ffb98a'],
    ],
    // Parts by their place in the song, counted from 1.
    groups: {low: {parts: [1, 2, 9]}, voice: {parts: [19, 28, 32]}, air: {parts: [18, 23, 24, 27], window: 0.4}},
    timeline: [
      {state: 'hang', with: sea},
      {at: bar(9), state: 'taut', over: 6, with: {...sea, uFoldFreq: 3.2, uFoldDepth: 0.13}},
      {at: bar(57), state: 'hang', over: 8, with: {...sea, uFoldDepth: 0.24, uFlow: 1.4}},
      {at: bar(73), state: 'taut', over: 6, with: {...sea, uFoldFreq: 3.4, uFoldDepth: 0.12}},
      {at: bar(121), state: 'daylight', over: 10, with: {...sea, uKeyDir: [0.5, 0.8, 0.42], uFillDir: [-0.6, -0.6, 0.5], uFill: 1.3, uBack: 0.35, uBackAt: [-0.5, 0.7]}},
      {at: bar(169), state: 'hang', over: 10, with: {...sea, uFoldDepth: 0.12, uFill: 0.8, uKey: 1.6}},
    ],
    strings: [{state: 'sound', with: {angle: 1.36}}, {at: bar(169), state: 'hush', over: 10, with: {angle: 1.36}}],
  });
  return {score: {title: 'ALTUM', bpm, rate, frames, duration, energy, notes, parts: parts.map((name, i) => ({id: i + 1, name}))}, recipe: SetloomVisuals.recipes.altum};
})();
