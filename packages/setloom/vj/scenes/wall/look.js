/* SPDX-License-Identifier: AGPL-3.0-only */
// The materials. name: [colour, roughness, metal, kind, grain, mirror image of the lamp]. The kinds are drawn in light.js.
// A theme gives other colours to the same materials, so every machine can be hung in every theme.
globalThis.Look = (() => {
  const PLAIN = 0, PRINT = 1, TURNED = 2, VINYL = 3, CONE = 4, WALL = 5, BRUSHED = 6, FELT = 7, DIAL = 8, TAPE = 9, KEY = 10, BALL = 11, LAMP = 20, PAD = 21, DIGITS = 22, TRACE = 23, EYE = 24, HOLES = 25, PANE = 26, SEGMENTS = 27, DOTS = 28, BARS = 29, RING = 30, WAVE = 31, FLAP = 32, COIL = 33, HISTORY = 34, SCORE = 35, WOOD = 12;
  const table = {
    wall: ['d3d2cf', .9, 0, WALL, 1], bone: ['ebe8e1', .46, 0, PRINT, .5], white: ['f2f0eb', .38, 0, PRINT, .3], putty: ['c3beb4', .5, 0, PRINT, .7], stone: ['8b8984', .5, 0, PRINT, .7],
    graphite: ['2a2b2e', .46, 0, PRINT, .8], black: ['141517', .30, 0, PRINT, 0], rubber: ['1a1a1c', .8, 0, PLAIN, 1.2], pit: ['0b0b0c', .8, 0, PLAIN, 0],
    vermilion: ['f04c12', .38, 0, PRINT, .4], maize: ['ffc31f', .4, 0, PRINT, .4], petrol: ['14525a', .42, 0, PRINT, .5], cobalt: ['1740e4', .38, 0, PRINT, .4], mint: ['a5dac3', .44, 0, PRINT, .5], leaf: ['0e6748', .42, 0, PRINT, .5],
    ivory: ['f6f5f1', .22, 0, KEY, 0], ebony: ['0b0b0d', .13, 0, PLAIN, 0], felt: ['b3251a', .95, 0, FELT, 0], paper: ['ece4d0', .85, 0, PLAIN, .5],
    steel: ['cfd0ce', .28, 1, PLAIN, .2], turned: ['c9cac9', .3, 1, TURNED, 0], brushed: ['c2c3c2', .34, 1, BRUSHED, 0], brass: ['cfa257', .3, 1, BRUSHED, 0], gold: ['d3a350', .26, 1, TURNED, 0], chrome: ['d5d6d6', .1, 1, PLAIN, 0],
    cord: ['d23c1a', .5, 0, PLAIN, .3], cordBlue: ['1d6670', .5, 0, PLAIN, .3], cordWhite: ['dcd7cb', .5, 0, PLAIN, .3],
    vinyl: ['0b0b0d', .25, 0, VINYL, 0, .5], label: ['f04c12', .7, 0, PRINT, .3], glass: ['050807', .10, 0, PRINT, 0, 0], tube: ['050c0a', .06, 0, PRINT, 0, .10], cone: ['2f2f30', .9, 0, CONE, .8, .3], dial: ['f3e7c4', .6, 0, DIAL, 0], oxide: ['4a2f22', .4, 0, TAPE, 0],
    silicone: ['e4e1d8', .55, 0, PLAIN, .4], dark: ['3a3a3d', .5, 0, PLAIN, .6], jewel: ['5c0d05', .08, 0, PLAIN, 0], lens: ['33302c', .10, 0, PLAIN, 0], flap: ['1a1b1d', .5, 0, PLAIN, .4, .05], pencil: ['f0a81c', .34, 0, PLAIN, 0],
    desk: ['1c3672', .46, 0, WOOD, .5, .22], coffee: ['1c0d06', .06, 0, PLAIN, 0], crema: ['6b3a1c', .4, 0, PLAIN, 0], leather: ['1d1c1e', .55, 0, PLAIN, 1.4], page: ['f3ead6', .8, 0, PRINT, .4], wood: ['d9ae78', .7, 0, PLAIN, .6], padOff: ['43454b', .5, 0, PLAIN, .4],
    ballA: ['1740e4', .12, 0, BALL, 0], ballB: ['f04c12', .12, 0, BALL, 0], ballC: ['ffc31f', .12, 0, BALL, 0], ballD: ['f2f0eb', .12, 0, BALL, 0],
    // Light: the colour it shines in, and how it is drawn.
    amber: ['ff5210', .5, 0, PAD, 0], padA: ['f6a81c', .5, 0, PAD, 0], padB: ['2c5cff', .5, 0, PAD, 0], padC: ['35c492', .5, 0, PAD, 0], padD: ['ffe2b0', .5, 0, PAD, 0], glowA: ['ff3010', .5, 0, PAD, 0], glowB: ['ff5a14', .5, 0, PAD, 0], glowC: ['ff8f18', .5, 0, PAD, 0], glowD: ['ffd58a', .5, 0, PAD, 0], glowE: ['3fd49c', .5, 0, PAD, 0], glowF: ['1fb0ff', .5, 0, PAD, 0], glowG: ['2a5bff', .5, 0, PAD, 0], glowH: ['7a4dff', .5, 0, PAD, 0], score: ['ffffff', .5, 0, SCORE, 0], red: ['ff3b14', .5, 0, LAMP, 0], spark: ['ffd08a', .5, 0, LAMP, 0], vfd: ['8ff5dc', .5, 0, LAMP, 0], digits: ['8ff5dc', .5, 0, DIGITS, 0], trace: ['9df7d6', .5, 0, TRACE, 0], eye: ['7dffb4', .5, 0, EYE, 0],
    holes: ['1a1512', .5, 0, HOLES, 0], pane: ['ffffff', .05, 0, PANE, 0], segments: ['ffdc92', .5, 0, SEGMENTS, 0], dots: ['fff4e0', .5, 0, DOTS, 0], bars: ['ffcf73', .5, 0, BARS, 0], ring: ['fff4e6', .5, 0, RING, 0], wave: ['fff0d2', .5, 0, WAVE, 0], coil: ['ffc84a', .5, 0, COIL, 0], history: ['ffcf73', .5, 0, HISTORY, 0], numeral: ['f2efe6', .5, 0, FLAP, 0],
  };
  const themes = {
    studio: {},
    night: {desk: '23242a', wall: '26282d', bone: '3a3c42', white: '4b4d54', putty: '2e3035', stone: '54575e', graphite: '1d1f23', black: '101114', vermilion: 'f0501e', maize: 'c9963f', petrol: '123a42', cobalt: '1c2f63', mint: '51736a', leaf: '15382c', ivory: '222327', ebony: 'e6dcc6', paper: 'd6c49b', silicone: '3f4147', felt: '8a5a1e', label: 'c9963f', cordWhite: 'c9963f', cordBlue: '4f7a78', dial: 'e9cf93', ballA: '1c2f63', ballD: 'c9b27a', wave: 'ffcf8a', dots: 'ffd9a0', ring: 'ffd9a0'},
    porcelain: {desk: 'a5161a', wall: 'e6e4df', bone: 'f1efe9', white: 'f8f7f3', putty: 'e3dfd6', stone: 'cbc6bb', graphite: 'b9b4a9', black: '1a1a1c', vermilion: 'dd1f1a', maize: 'eae5da', petrol: 'd9d4c9', cobalt: 'dd1f1a', mint: 'edeae2', leaf: 'cdc7bb', felt: 'dd1f1a', cordBlue: 'dd1f1a', cordWhite: 'b9b4a9', cord: '1a1a1c', label: 'dd1f1a', ballA: 'dd1f1a', ballB: 'f8f7f3', ballC: 'dd1f1a', amber: 'ff2a1a', padA: 'ff2a1a', padB: 'ff2a1a', padC: 'ff2a1a', vfd: 'ff4a36', digits: 'ff4a36', trace: 'ffd9cf', eye: 'ff6a52'},
    blossom: {desk: '6b2f52', wall: 'ecd6cf', bone: 'f8ebe5', white: 'fdf5f0', putty: 'e6c0b6', stone: 'c58d86', graphite: '55263a', black: '2b1020', vermilion: 'ee5b4b', maize: 'f5b45f', petrol: '78375a', cobalt: '7a6bd0', mint: 'f6c9c4', leaf: 'b2465e', ivory: 'fdf4ef', ebony: '2b0f1e', felt: 'b2465e', paper: 'f7e2d2', silicone: 'f5e0d9', label: 'ee5b4b', cordBlue: '7a6bd0', dial: 'fbe3cf', ballA: '7a6bd0', ballB: 'ee5b4b', ballC: 'f5b45f', digits: 'ffc2b0', trace: 'ffc9d6', eye: 'ffa6b8', vfd: 'ffc2b0', padB: 'a58bff', padC: 'ff8fa8'},
    lagoon: {desk: '0b5560', wall: 'c6d9da', bone: 'e8f0ec', white: 'f6faf6', putty: 'a9c8c6', stone: '5f8f93', graphite: '0f3440', black: '061d27', vermilion: 'ff6a4a', maize: 'f7c95c', petrol: '0b5563', cobalt: '1268b3', mint: '9fdccb', leaf: '0a7a70', ebony: '05161e', felt: 'ff6a4a', paper: 'f0ead4', silicone: 'dbe9e4', label: 'ff6a4a', cord: 'ff6a4a', cordBlue: '1268b3', dial: 'eef0d3', ballA: '1268b3', ballB: 'ff6a4a', ballC: 'f7c95c'},
    olive: {desk: '7a4f2a', wall: 'd8cdb3', bone: 'efe5cd', white: 'f8f1de', putty: 'cdbb94', stone: '9a8757', graphite: '3a3126', black: '211b15', vermilion: 'cc4a1b', maize: 'e3a127', petrol: '55632f', cobalt: '2a5b60', mint: 'b8bc88', leaf: '465426', ivory: 'f8f0dc', ebony: '1c140e', felt: '7a2c16', paper: 'eedfba', silicone: 'e6d9bb', label: 'cc4a1b', cordBlue: '55632f', dial: 'f3dfae', ballA: '2a5b60', ballB: 'cc4a1b', ballC: 'e3a127', digits: 'ffb964', trace: 'c9f29a', eye: 'b8f07a', vfd: 'ffb964', padB: '6fb0a8', padC: 'a8c04a'},
  };
  const names = Object.keys(table), linear = hex => [0, 2, 4].map(i => (parseInt(hex.slice(i, i + 2), 16) / 255) ** 2.2), rows = new Float32Array(names.length * 8);
  // How strong the large lamp, the room and the small lights are, and the halo of the small lights.
  // [red, green, blue] of the large lamp and of the room, then how far the small lights reach and how much they bloom.
  const levels = {night: {key: [.42, .42, .42], room: [.40, .40, .40], near: 5.5, halo: .10}, dusk: {key: [1.42, .93, .55], room: [.27, .35, .53], near: 5.0, halo: .08}};
  const look = {names, levelsOf: name => levels[name] ?? {key: [1, 1, 1], room: [1, 1, 1], near: .7, halo: .02}, rows, linear, themes: Object.keys(themes), theme: 'studio', hex: n => themes[look.theme][n] ?? table[n][0],
    index: n => { const i = names.indexOf(n); if (i < 0) throw new Error(`No material called ${n}.`); return i; }, printed: n => [PRINT, DIAL].includes(table[n][3]),
    // The ink that can be read on a material.
    ink: n => { const [r, g, b] = linear(look.hex(n)); return .2126 * r + .7152 * g + .0722 * b > .16 ? '#1b1b1c' : '#ece7dc'; },
    use(theme) { look.theme = themes[theme] ? theme : 'studio'; rows.set(names.flatMap(n => { const [, rough, metal, kind, grain, shine = 1] = table[n]; return [...linear(look.hex(n)), rough, metal, kind, grain, shine]; })); return look.theme; }};
  look.use('studio'); return look;
})();
