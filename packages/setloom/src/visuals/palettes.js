/* SPDX-License-Identifier: AGPL-3.0-only */
// Colour worlds any song can wear. Each has four chapters; the recipe decides when
// a chapter begins, so changing colour never changes the story.
// Plain palettes give six role colours per chapter: 0 shadow, 1 body and sky, 2 sheen, 3 key light, 4 fill light, 5 lamps and sun.
Object.assign(Loom.palettes, {
  dark: {
    label: 'Dark', about: 'Black and silver, almost without hue.',
    lens: {uExposure: 1.05, uVignette: 0.7, uBloom: 0.14},
    chapters: [
      ['#020203', '#0d0f13', '#7b818c', '#dfe2e8', '#1b1f27', '#8a8f9a'],
      ['#030202', '#160f0f', '#8d7a75', '#ece1da', '#261b1c', '#9a8880'],
      ['#010203', '#0a1114', '#667a83', '#d5e0e5', '#142027', '#7f929b'],
      ['#040303', '#120f0d', '#9c8f84', '#fbf3e8', '#1d1815', '#a8937c'],
    ],
  },
  neon: {
    label: 'Neon', about: 'Hot pink, violet and electric blue on black.',
    lens: {uBloom: 0.3},
    chapters: [
      ['#04010a', '#1c0430', '#ff3fa4', '#ffc4e4', '#2f3bff', '#ff3fa4'],
      ['#0a0106', '#3d0620', '#ff4d5e', '#ffd9c8', '#a21cff', '#ff8a3d'],
      ['#02030d', '#0a0f45', '#4f7bff', '#cfdeff', '#ff2f9e', '#5f8bff'],
      ['#0a0208', '#33070f', '#ff7a35', '#ffe2a8', '#ff1f8a', '#ff9a3d'],
    ],
  },
  pastel: {
    label: 'Pastel', about: 'Powder pink, mint and cream over soft lilac.',
    lens: {uExposure: 0.78, uVignette: 0.12, uBloom: 0.24},
    chapters: [
      ['#6d6a9a', '#7f74aa', '#f3c4da', '#ffeee8', '#8fd0c6', '#ffe3c8'],
      ['#96687e', '#ad7483', '#ffc6b6', '#fff0e0', '#b9a2e0', '#ffd9c0'],
      ['#5f7ba0', '#7192bb', '#c4e0f4', '#f3f9ff', '#ceb4ea', '#dceaf5'],
      ['#9c6f80', '#bd8583', '#ffd9a0', '#fff6d8', '#ee94ae', '#ffd9a8'],
    ],
  },
  cyber: {
    label: 'Cyber', about: 'Mint and violet light on black.',
    lens: {uBloom: 0.24},
    chapters: [
      ['#010406', '#04181c', '#2ff5d0', '#dcfff4', '#5a1cff', '#2ff5d0'],
      ['#03010a', '#150838', '#9a5cff', '#e6d4ff', '#00d5ff', '#b18cff'],
      ['#010503', '#06200f', '#a8f52e', '#f0ffc8', '#0a5bff', '#c8ff5a'],
      ['#02040a', '#070d1a', '#8fbcff', '#f2f8ff', '#00ffae', '#7fd0ff'],
    ],
  },

  // Brilliant palettes: a ring of eight hues, the night behind them, and where each chapter stands on the ring.
  // Every part of the song keeps its own place on it, so one picture holds the whole ring at once.
  aurora: {
    label: 'Aurora', about: 'Green, blue and violet over deep navy.', night: '#04081c', turns: [0, 0.3, 0.55, 0.08],
    ring: ['#3dffa0', '#12e6c8', '#2aa8ff', '#5b5cff', '#a24bff', '#ff4fc3', '#7c5cff', '#18b9e6'],
  },
  tropic: {
    label: 'Tropic', about: 'Hot pink through orange to gold, answered by turquoise.', night: '#1a0524', turns: [0, 0.2, 0.8, 0.12],
    ring: ['#ff2f7d', '#ff6a3d', '#ffb43a', '#ffe27a', '#3fe0c5', '#14b4c8', '#8a4dff', '#ff3fb0'],
  },
  prism: {
    label: 'Prism', about: 'The whole spectrum at full strength.', night: '#07070d', turns: [0.94, 0.6, 0.78, 0.14],
    ring: ['#ff2a3d', '#ff8a1f', '#ffe83b', '#38f06a', '#14e0e0', '#2a7dff', '#7a3cff', '#ff2fc0'],
  },
  nebula: {
    label: 'Nebula', about: 'Violet and blue with warm pink in them.', night: '#07041a', turns: [0.5, 0, 0.62, 0.2],
    ring: ['#ff4fa0', '#ff7a5c', '#ffb86b', '#ff6aa8', '#b04dff', '#5a4dff', '#2aa8ff', '#8a5cff'],
  },
  peacock: {
    label: 'Peacock', about: 'Teal and ultramarine with a flash of gold.', night: '#021018', turns: [0, 0.3, 0.12, 0.86],
    ring: ['#08c7b0', '#0a9fe0', '#2a5cf0', '#6a3fe0', '#2f7be8', '#0fbf9a', '#8fd14a', '#f0b429'],
  },
  peony: {
    label: 'Peony', about: 'Crimson, coral and magenta.', night: '#1c0414', turns: [0, 0.6, 0.25, 0.9],
    ring: ['#ff1f5a', '#ff4d4d', '#ff8a3c', '#ffb0a0', '#ff5fa8', '#d02fd6', '#8a2fe0', '#e01f8f'],
  },
  dunhuang: {
    label: 'Dunhuang', about: 'Mineral pigments from the Mogao caves: cinnabar and ochre, with malachite and azurite.', night: '#17110c', turns: [0.5, 0.58, 0.97, 0.46],
    ring: ['#2fa58c', '#2f8fb8', '#3a5fb0', '#7a5a9a', '#c9525a', '#de4a2b', '#e39a34', '#9fb56a'],
  },
  opal: {
    label: 'Opal', about: 'Pearly pastels in full daylight.', night: '#8f86b8', light: true, turns: [0, 0.55, 0.3, 0.12], lens: {uExposure: 0.9, uVignette: 0.06, uBloom: 0.22, uVivid: 0.4},
    ring: ['#ffb3dd', '#ffd0a8', '#fff09a', '#b4f5c8', '#9cebf5', '#a8c4ff', '#cdb0ff', '#f5abee'],
  },
});
