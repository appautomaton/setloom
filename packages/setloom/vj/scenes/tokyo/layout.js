/* SPDX-License-Identifier: AGPL-3.0-only */
// What stands where in this street, as tables. scene.js builds a street from them, and cues.ts names what a song can do with each thing.
// Metres; x to the right, y up, z towards the camera. A house goes by its left front corner. Things are built in the order of their table.
// The ground under it, where the street runs, climbs and bends, is in scene.js: camera and cars follow it too.
{
  // One part of a house, from below to above: style (see facade.js), floors, colour, and what else house.js can do with it.
  const tier = (style, floors, tint, more = {}) => ({style, floors, tint, ...more});

  Tokyo.LAYOUT = {
    // ================ The avenue before the railway.
    // Ground and kerbs: what, colour, [x0, z0, x1, z1], height. The street begins between x = 4 and x = 19.
    ground: [
      ['asphalt', '#7d7e7e', [-90, 3.7, 90, 62], 0],
      ['asphalt', '#7e7f7f', [4, -25, 19, 3.8], .004],
      ['asphalt', '#7a7b7b', [-90, -16, 4, -8.8], 0],
      ['asphalt', '#7a7b7b', [19, -16, 90, -8.8], 0],
      ['paving', '#a8a399', [-90, -1.3, 4, 3.6], .15],
      ['kerb', null, [-90, 3.65, 4, 3.65]],
      ['kerb', null, [4, 3.65, 4, -1.3]],
      ['paving', '#a09b91', [-90, -16.4, 4, -14.6], .15],
      ['cast', '#8b877e', [-90, -8.8, 4, -1.3], 0],
      ['paving', '#a8a399', [19, -1.3, 90, 3.6], .15],
      ['kerb', null, [19, 3.65, 90, 3.65]],
      ['kerb', null, [19, -1.3, 19, 3.65]],
      ['paving', '#a09b91', [19, -16.4, 90, -14.6], .15],
      ['cast', '#8b877e', [19, -8.8, 90, -1.3], 0],
    ],
    // The lamp that burns when the song begins: x, y, z.
    firstLamp: [-12.5, .15, 3.1],
    // The railing along the kerb, two metres a piece: x of the first and the last piece.
    // The left one leaves gaps, and grows to both sides from `middle`.
    railing: {
      left: {from: -40, to: 0, gaps: [-22, -10], middle: -13.4},
      right: {from: 27, to: 57},
    },
    // Single things: part, its cue under `born`, [x, y, z], more. First those at the first lamp, then two trees.
    atTheLamp: [
      ['postbox', 'postbox', [-9.4, .15, 2.7], {take: .9}],
      ['treeB', 'tree', [-4.3, .15, 2.0], {size: .82, turn: 2, tint: '#4c5f2c', take: 9}],
      ['bike', 'bikes', [-15.2, .15, 2.4], {turn: Math.PI / 2 - 1.52, tint: '#2d3d5c', take: .7, seed: -15.2}],
      ['bike', 'bikes', [-14.6, .15, 2.4], {turn: Math.PI / 2 - 1.46, tint: '#8f2b22', take: .7, seed: -14.6}],
    ],
    trees: [
      ['treeD', 'treeRight', [38.5, .15, 2.2], {size: 1.05, turn: 5, tint: '#495a2e', take: 9}],
      ['treeNear', 'treeNear', [-20.5, 0, 36], {size: 1.75, turn: 1, tint: '#46582b', take: 14}],
    ],
    // A little of the light of the avenue catches the edge of the near tree. The lamp itself stands outside the picture:
    // where it stands, where its light comes from, and which way that goes.
    glint: {lamp: [-10, 7, 33], at: [-9.5, 8.4, 33.5], way: [-.8, -.35, .3]},
    // Manhole covers: x, z.
    lids: [[-11.4, 8.6], [16, 7.4], [2, 25]],
    // Poles: x. The wires between them: from x, to x, seed.
    poles: [2.75, -23.5, 28.6, -46, 55],
    cables: [[-23.5, 2.75, 4], [-46, -23.5, 3], [28.6, 55, 6]],
    // The other lamps of the avenue: x.
    avenueLamps: [-33, 33.5],
    // Vending machines: part, x.
    vending: [['vendA', -20.9], ['vendB', -19.75]],
    // Bicycles in a row: x of the first, how many, seed.
    parked: [[-31.5, 9, 4], [30, 6, 9]],
    // Traffic lights: x, turn, name. The front one faces the camera and shines on its surroundings.
    signals: [[3.55, 0, 'front'], [19.9, Math.PI, 'back']],
    // The crossings, before the street and over the avenue: how many stripes, the first as [x0, z0, x1, z1], and the step [x, z] to the next.
    crossings: [
      [15, [4.7, .3, 5.16, 3.4], [.93, 0]],
      [43, [20.4, 5.2, 25.4, 5.65], [0, .9]],
    ],
    // The lines of the avenue: [x0, z0, x1, z1], more.
    lines: [
      [[-90, 21, 18.4, 21.2], {tint: '#d9a83a'}],
      [[27, 21, 90, 21.2], {tint: '#d9a83a'}],
      [[-90, 12.4, 18, 12.56], {dash: 5}],
      [[28, 12.4, 90, 12.56], {dash: 5}],
      [[-90, 29.8, 18, 29.96], {dash: 5}],
      [[28, 29.8, 90, 29.96], {dash: 5}],
      [[18.8, 4.6, 19.3, 20.8]],
      [[26.4, 21.4, 26.9, 38]],
    ],

    // ================ The railway.
    viaduct: {
      // Two rows of arches: x where each begins, and how many there are. `bay` is the width of one. The bridge over the street lies between them.
      bay: 7.4, left: {from: -56.2, bays: 8}, right: {from: 20, bays: 5},
      piers: {left: 3.8, right: 19.2}, bridge: [4.5, 18.5],
      // In which order it is set, one piece for each stroke: first beside the lamp, then outwards to both sides. They are counted from 0, from the left.
      order: [
        'left column 6', 'left column 5', 'left column 7', 'left beam 5', 'left beam 6', 'left column 4', 'left beam 4', 'left column 8', 'left beam 7',
        'left pier', 'right pier', 'bridge',
        'left column 3', 'left beam 3', 'right column 0', 'right column 1', 'right beam 0', 'left column 2', 'left beam 2', 'right column 2', 'right beam 1',
        'left column 1', 'left beam 1', 'right column 3', 'right beam 2', 'left column 0', 'left beam 0', 'right column 4', 'right beam 3',
        'right column 5', 'right beam 4',
      ],
      // Rails: x of the first and the last piece, five metres each.
      rails: [-60, 60],
      // Masts: x, in the order they are set. They stand so that none of them hides a picture. The wires run on to `wires`, outside the picture.
      masts: [-4.5, -31, 20.4, -58, 58], wires: [-88, 88],
    },
    // What closes the arches, from left to right, eight at the left of the street and five at its right: style, colour, second colour.
    // `front` is a shop with shutters. The one without a name among `shops` stays shut.
    arches: [
      ['under', '#8b877e', '#5f6c69'],
      ['under', '#8f8b81', '#7c7565'],
      ['under', '#8b877e', '#5d6a6c'],
      ['front', '#6f675d', '#7f8b8c'],
      ['under', '#8f8b81', '#6d7a72'],
      ['front', '#84796c', '#8b9c94'],
      ['front', '#7a6c5e', '#8c9ba6'],
      ['front', '#6f5f50', '#90a09a'],
      ['front', '#7b6f63', '#8a9aa3'],
      ['under', '#95918a', '#75858c'],
      ['under', '#8b877e', '#7c7565'],
      ['under', '#8f8b81', '#5f6c69'],
      ['under', '#8b877e', '#5f6c69'],
    ],
    // In which order they are closed.
    archOrder: [5, 4, 6, 3, 8, 7, 2, 9, 1, 10, 0, 11, 12],
    // Who has a shop in them, by the name on the board: which arch, what is sold (0 a bar, 1 goods on tables, 2 shelves under tubes),
    // how white its lamps are (0 a bulb, 1 a tube), how wide the board is and how high it hangs, and how strongly the shop shines.
    // `cloth` before the door: picture, how far from the middle, width. `awning`: its colour.
    shops: {
      komugi: {arch: 5, goods: 1, white: .5, w: 4.0, y: 3.5, power: 1.1, awning: '#8a5a34', stripe: true},
      mikazuki: {arch: 6, goods: 0, white: .3, w: 5.0, y: 3.65, power: 1.2},
      yorimichi: {arch: 7, goods: 0, white: 0, w: 5.8, y: 3.7, power: 1.35, cloth: ['norenizaka', -.6, 2.6]},
      ichirin: {arch: 8, goods: 1, white: .8, w: 3.6, y: 3.5, power: .9, awning: '#5b2a33'},
    },
    // Paper lanterns in a row before one of them: the arch, how many, the first from its middle, the step to the next.
    lanterns: {arch: 7, count: 5, from: -2.36, step: 1.18},
    // Beside which arches pipes, meters, boxes and cables are screwed to the column, and over which an air conditioner hangs.
    fittings: {columns: [6, 5, 7, 4, 3, 8, 2], coolers: [4, 2, 9]},

    // ================ Houses with a name.
    // x, width, depth, z; `people`: the share of its rooms that are lit; `lamps`: how bright, and which floors are lit from end to end;
    // `scaffold`: before which walls one stands while it is built; `dress` and `roof`: what hangs on it and stands on it, null for nothing.
    houses: {
      // The first row, from left to right. a1, a dark block of flats, is the quiet side of the picture.
      a1: {
        x: -48, w: 22.6, d: 15, z: -16.4, people: .16, lamps: {low: .35, high: .8}, scaffold: ['front', 'right'], roof: {rich: .4, lift: false},
        tiers: [tier('front', 1, '#7d7468'), tier('flats', 7, '#75644f', {tint2: '#8b7d69'})],
      },
      a2: {
        x: -24.8, w: 5.4, d: 13, z: -16, people: .42, scaffold: ['front'], dress: {exhaust: 'right'}, roof: {rich: .5, lift: false},
        tiers: [tier('front', 1, '#7a6f63'), tier('pencil', 6, '#a09d95')],
      },
      a3: {
        x: -18.9, w: 9.8, d: 13, z: -16.2, people: .32, scaffold: ['front', 'right'], roof: {rich: .5, lift: false},
        tiers: [tier('front', 1, '#a7a399'), tier('tile', 6, '#a08d74')],
      },
      a4: {
        x: -8.6, w: 4.6, d: 11, z: -16, people: .7, scaffold: ['front'], roof: {lift: false, rail: false}, roofTint: '#6d6a63',
        tiers: [tier('shop', 1, '#b7ab93'), tier('shop', 2, '#bfb39b')],
      },
      a5: {
        x: -3.8, w: 7.8, d: 13.5, z: -15.7, cut: 2.4, people: .22, lamps: {rows: [2, 4, 5], low: .75}, scaffold: ['front', 'right'],
        dress: {ac: 0}, roof: {rich: .5},
        tiers: [tier('front', 1, '#8b8781'), tier('curtain', 5, '#8f979b', {tint2: '#2d3f48', right: 'curtain'})],
      },
      b1: {
        x: 19, w: 9.6, d: 14, z: -15.6, people: .18, lamps: {rows: [2], low: .6}, scaffold: ['front', 'left'], roof: {rich: .5},
        tiers: [tier('front', 1, '#a7a399'), tier('ribbon', 5, '#cfcabd', {ledge: {out: .18, h: .14, from: 1}, left: 'ribbon'})],
      },
      b2: {
        x: 29, w: 4.7, d: 12, z: -16.2, people: .3, scaffold: ['front', 'left'], dress: {exhaust: 'left'},
        tiers: [tier('front', 1, '#8d8880'), tier('metal', 7, '#a9aeb0')],
      },
      b3: {
        x: 34.1, w: 12, d: 13, z: -15.9, people: .3, lamps: {low: .4, high: .9}, scaffold: ['front', 'left'], roof: {board: true, lift: false},
        tiers: [tier('front', 1, '#a7a399'), tier('grid', 4, '#a39b8e')],
      },
    },
    // Behind them: a stairwell of glass blocks that never goes dark, and a small hotel with its name on the roof.
    housesBehind: {
      c1: {
        x: -10.4, w: 3.2, d: 9, z: -33, people: 1, lamps: {low: .5, high: .75}, scaffold: ['front'], dress: null, roof: null,
        tiers: [tier('blocks', 7, '#8d8880')],
      },
      c2: {
        x: -24, w: 13.4, d: 12, z: -34, people: .45, scaffold: ['front'], dress: null, roof: null,
        tiers: [tier('tile', 9, '#8d7b68')],
      },
    },
    // Pictures on the walls: house, name, how far from its left corner and how high, [columns, rows] it is put up in, and its width or height.
    pictures: [
      ['a5', 'namima', 2.7, 12.4, [3, 1], {w: 5.0}],
      ['a3', 'yukinone', 6.3, 11.6, [2, 3], {w: 5.7}],
      ['b1', 'oriha', 6.9, 10.9, [1, 4], {h: 8.4}],
      ['a2', 'natsume', .72, 10.9, [1, 3], {h: 6.2, deep: .3}],
      ['b2', 'stackB', 1.0, 11.0, [1, 8], {h: 7.6, deep: .3}],
    ],
    // Signs on a frame on the roof: house, name, how far from its left corner, width, height of the legs, and whether floodlights stand before it.
    roofSigns: [
      ['b3', 'harunire', 3.6, 6.4, 1.0, true],
      ['c2', 'hotel', 6.7, 10.4, 1.1, false],
    ],

    // Neon, which only a night has. neon.js draws each sign and knows how large it is. On a house: its name, metres from its left front corner to the left edge of the sign, from the ground to the lower
    // edge, or from the roof with `roof`, and how far before the wall. Along the hill: which side, z, and metres over the ground there. `arm`: the arms that hold it reach to the left (-) or to the right.
    neon: {
      byakuya: {house: 'b1', x: .3, up: 1.15, out: -1.0, roof: true},
      record: {house: 'a5', x: 8.1, up: 10.4, out: -2.9, arm: -.4},
      // The masts over the rails pass before the left of this roof, so the sign is narrow and stands at its right end.
      akari: {house: 'a4', x: 3.42, up: 1.0, out: .35, roof: true},
      billiard: {house: 'b3', x: 1.6, up: 9.6, out: .42},
      sake: {house: 'b1', x: -2.15, up: 12.6, out: -1.2, arm: .4},
      oden: {side: 'left', z: -45, up: 10.2, arm: -.4},
      jazz: {side: 'right', z: -73, up: 8.6, arm: .4},
      ramen: {side: 'left', z: -112, up: 9.4, arm: -.4},
    },

    // ================ The street that climbs the hill. It bends as it climbs; every x here is meant before the bend.
    // Asphalt, pavement and paint: what, colour, x from and to, z from and to, height, and for a broken line [length of a piece, one in how many is painted].
    lanes: [
      ['asphalt', '#7e7f7f', 4, 19, -25, -242, .004],
      ['paving', '#9d998f', 3.98, 5.9, -16.4, -236, .14],
      ['paving', '#9d998f', 17.1, 19.02, -16.4, -236, .14],
      ['cast', '#b9b6ad', 5.9, 6.08, -16.4, -236, .155],
      ['cast', '#b9b6ad', 16.92, 17.1, -16.4, -236, .155],
      // A line in the middle and one along each side.
      ['mark', '#e9e8e2', 11.43, 11.57, -27, -236, .02, [3.4, 2]],
      ['mark', '#e9e8e2', 6.25, 6.36, -27, -236, .02],
      ['mark', '#e9e8e2', 16.65, 16.76, -27, -236, .02],
      // What the road works left behind: long trenches of darker asphalt.
      ['asphalt', '#5a5b5c', 8.9, 10.2, -31, -66, .010],
      ['asphalt', '#66676a', 12.6, 13.5, -48, -92, .010],
      ['asphalt', '#606163', 7.3, 8.3, -88, -140, .010],
      ['asphalt', '#57585a', 14.2, 15.6, -110, -150, .010],
      ['asphalt', '#66676a', 9.6, 11.0, -150, -200, .010],
    ],
    // Its manhole covers: x, z.
    streetLids: [[10.7, -40], [13.9, -58], [8.0, -77], [12.4, -101], [9.4, -132]],
    // Its poles: z. None stands before the first signs, which are the ones that can be read from the avenue.
    streetPoles: [-66, -95, -124],
    // Its houses take turns in style and colour. How deep and how high each is, the dice say.
    streetHouses: {
      styles: ['tile', 'ribbon', 'pencil', 'flatsBars', 'grid', 'brick', 'metal', 'tile', 'ribbon', 'pencil'],
      tints: ['#a8967c', '#c9c5b9', '#9a8672', '#bfc3c2', '#8f8a80', '#b8b2a3', '#a99f8e', '#7c4a3b'],
    },
    // The signs that stand out from them, one for each house from near to far. No name occurs twice.
    streetSigns: {
      left: [
        'hinoko', 'hodoku', 'homura', 'kotonoha', 'watagumo', 'komadori', 'yadorigi', 'hazuki', 'mizuiro', 'nanatsu',
        'yunagi', 'kaede', 'gekkyu', 'sazanami', 'tomari', 'hakuro', 'minori', 'aoba', 'kiriko',
      ],
      right: [
        'migiwa', 'isana', 'ginga', 'shichi', 'yorube', 'suzuri', 'ikkoku', 'ramune', 'kasumi', 'tsuzumi', 'stackA', 'tokinowa', 'mizo', 'kodama',
      ],
    },

    // The ground floors of those houses at night, from near to far on each side, and what stands before them. frontage.js knows every kind and says what else can be written behind it; by day none of this is there.
    // `units`: [kind, how wide in metres, more], from the lower corner of the house uphill. They are stretched to fill the house. `out`: how far a unit stands before the wall of the house, or behind it.
    // `things`: [name, before which unit, where along it from 0 to 1, how far from the wall, more]. The pavement is 1.9 metres wide, and lamps and poles stand on its outer edge.
    // Light and dark take turns: what is open lies between two street lamps, and what lies under one is shut.
    frontages: {
      left: [
        {units: [['shut', 3.6, {tint: '#75807c'}], ['door', 1.5, {tint: '#4b4f50', plate: 'plateB'}], ['shut', 5.2, {tint: '#8b8578', many: 2, awning: '#5d2b26'}]], things: [['cooler', 1, .2, .02]]},
        {units: [['shut', 4.4, {tint: '#6f7b86', skin: 'tiles', wall: '#8d8b84', many: 2}], ['blank', 1.6, {window: true, out: -.25}], ['shut', 3.4, {tint: '#8f8f8a', lean: true, out: .10}], ['door', 1.4, {tint: '#6b3b30'}]], things: [['pipe', 1, .15, 0], ['meters', 1, .5, 0]]},
        {units: [['shut', 3.2, {tint: '#7b6a5c', board: 'tasogare', wall: '#6f665a'}], ['vend', 2.3, {part: 'vendA', out: -.05}], ['shut', 4.6, {tint: '#6a756c', many: 2, awning: '#3d4a44'}], ['door', 1.4, {lit: 'bulb', tint: '#39424a'}]], things: [['crates', 2, .12, .30]]},
        // The house that the walk begins with: shutters, a door, and the bar.
        {units: [['shut', 3.1, {tint: '#737e7b', wall: '#7f7b72', lean: true}], ['door', 1.5, {out: -.35, tint: '#3f4a48', mail: 6, skin: 'mosaic', wall: '#6d6257'}], ['bar', 4.1, {}], ['shut', 3.4, {tint: '#8a8171', skin: 'bricks', wall: '#5e4034', awning: '#33413b', out: .06}]],
          things: [['pipe', 0, .95, 0], ['cooler', 1, .45, .02, {y: 2.75}], ['umbrellas', 2, .30, .28], ['wheels', 2, .03, 1.15, {text: '立呑'}], ['bike', 3, .55, .55, {tint: '#26352f'}]]},
        {units: [['shut', 3.5, {tint: '#66727d', wall: '#807b70', many: 1}], ['club', 2.3, {}], ['vend', 2.4, {part: 'vendB'}], ['shut', 3.9, {tint: '#8d8b83', lean: true, skin: 'tiles', wall: '#7c7a72', board: null}]],
          things: [['gas', 0, .03, 0], ['meters', 1, .04, 0, {many: 1}], ['cooler', 3, .3, .02, {y: 2.7}], ['crates', 3, .2, .32, {many: 2, tint: '#3c5a6a'}]]},
        {units: [['shut', 4.0, {tint: '#7a5c50', board: 'barber', wall: '#8b877c'}], ['door', 1.4, {out: -.3, tint: '#454b4d', lit: 'kitchen', mail: 4}], ['shut', 5.8, {tint: '#7c837f', many: 2, awning: '#44352c'}]], things: [['pipe', 1, .05, 0], ['planter', 1, .9, .3], ['planter', 1, 1.1, .32, {tall: .3}]]},
        {units: [['panes', 3.6, {wall: '#5c5a56', board: 'sorami'}], ['blank', 1.5, {window: true}], ['shut', 3.2, {tint: '#69706b', lean: true}], ['shut', 3.4, {tint: '#8b7f6a'}]], things: [['cooler', 1, .5, .02], ['bike', 0, .5, .5, {tint: '#6d2a22'}]]},
        {units: [['shut', 4.4, {tint: '#747c84', many: 2}], ['door', 1.5, {lit: 'bulb', tint: '#5b3b2c'}], ['shut', 3.6, {tint: '#8a867c', awning: '#5a3b28'}], ['vend', 2.2, {part: 'vendA'}]], things: [['pipe', 1, .1, 0]]},
      ],
      right: [
        {units: [['shut', 5.0, {tint: '#7d7f7c', many: 2, wall: '#7c786f'}], ['door', 1.4, {out: -.3, tint: '#4a5450'}], ['shut', 3.6, {tint: '#6d7884', lean: true}]], things: [['pipe', 1, .1, 0]]},
        {units: [['shut', 3.4, {tint: '#8a8273', awning: '#2f4238'}], ['blank', 1.7, {window: true, skin: 'tiles', wall: '#8a887f'}], ['shut', 5.0, {tint: '#6e7a76', many: 2, lean: true, out: .08}], ['door', 1.5, {tint: '#3d3f43', plate: 'plateB'}]], things: [['cooler', 1, .5, .02], ['bike', 2, .3, .55, {tint: '#8a8a86'}]]},
        {units: [['door', 1.5, {out: -.4, tint: '#5a4a3c', lit: 'bulb'}], ['shut', 3.7, {tint: '#7e766b', board: 'yaokichi', wall: '#6b675f'}], ['shut', 3.0, {tint: '#73807d', awning: '#41504c'}], ['blank', 1.4, {}], ['shut', 3.2, {tint: '#8e8d87', lean: true}]], things: [['crates', 1, .85, .30, {tint: '#6a5a2c'}], ['meters', 3, .3, 0], ['pipe', 3, .9, 0]]},
        // On this side the machines for washing turn all night.
        {units: [['shut', 2.6, {tint: '#6c7780', wall: '#77736a', awning: '#2f3a44'}], ['laundry', 4.6, {skin: 'tiles', wall: '#8f9290'}], ['door', 1.4, {out: -.45, tint: '#4c5450', mail: 6}], ['shut', 4.3, {tint: '#82796a', many: 1, awning: '#5b2f28', wall: '#6e6a62'}]],
          things: [['cooler', 0, .28, .02, {y: 2.55}], ['bike', 1, .12, .60, {tint: '#8f8f8a'}], ['pipe', 2, .95, 0], ['crates', 3, .85, .32]]},
        {units: [['vend', 2.3, {part: 'vendA'}], ['shut', 3.4, {tint: '#7b8480', board: 'tokinowa', out: -.1, wall: '#7a766d'}], ['shut', 3.1, {tint: '#75665a', lean: true}]], things: [['planter', 1, .05, .3], ['meters', 2, .02, 0, {many: 1}]]},
        {units: [['shut', 3.0, {tint: '#7e8b8f'}], ['noodles', 3.9, {}], ['door', 1.4, {out: -.2, tint: '#453c36'}], ['shut', 3.6, {tint: '#6b706a', awning: '#3b4a4f'}]], things: [['pipe', 2, .1, 0], ['crates', 0, .8, .3, {many: 4, tint: '#8a6a22'}], ['cooler', 2, .5, .02]]},
        {units: [['shut', 4.6, {tint: '#86837b', many: 2}], ['blank', 1.5, {window: true}], ['shut', 3.1, {tint: '#5f6d69', lean: true}], ['door', 1.4, {glow: 'bulb'}]], things: [['bike', 0, .6, .5, {tint: '#2d3d5c'}]]},
      ],
      // Farther up nobody can tell one from another. The rest of the houses take turns with these.
      others: [
        {units: [['shut', 4.4, {tint: '#7a817e', many: 2}], ['door', 1.5, {out: -.2, glow: 'bulb'}], ['shut', 3.8, {tint: '#80786b', lean: true}]]},
        {units: [['shut', 3.4, {tint: '#6e7983'}], ['vend', 2.2, {}], ['shut', 4.6, {tint: '#8a857b', many: 2, awning: '#4a3a30'}]]},
        {units: [['door', 1.5, {tint: '#4a4f4e'}], ['shut', 3.8, {tint: '#747d75', lean: true}], ['blank', 1.4, {window: true}], ['shut', 3.4, {tint: '#8b8c88'}]]},
        {units: [['shut', 4.8, {tint: '#7d7468', many: 2, awning: '#39463f'}], ['door', 1.4, {glow: 'kitchen', out: -.1}], ['panes', 3.4, {wall: '#66625a', glow: 'bulb'}]]},
        {units: [['shut', 3.2, {tint: '#69736f', out: .06}], ['shut', 3.6, {tint: '#888378', lean: true}], ['blank', 1.6, {}], ['shut', 3.0, {tint: '#72797f'}]]},
      ],
      // The kerb gets a height and water that runs along it, from z to z, with a grating here and there: [side, z].
      kerbs: {from: -30, to: -150, drains: [['left', -48], ['left', -70.5], ['left', -88], ['right', -56], ['right', -72], ['right', -99]]},
      // Yellow blocks that lead somebody who cannot see up the left pavement. The columns are those of `lanes`.
      lanes: [['paving', '#7f7250', 4.92, 5.22, -30, -150, .147]],
    },

    // ================ The city behind.
    // The rows, from near to far: name, x from and to, z, height from and to, and more.
    // `spread`: how far a house may stand back; `wide`: how wide one is, from and to; `rich`: how much stands on the roofs.
    // `closes`: the row stands behind the end of the street and closes the view, so it leaves no gap for the street and the houses along it.
    rows: [
      ['left', -62, -25, -36, 11, 22, {rich: .5, scaffold: ['front']}],
      ['right', -9, 72, -36, 11, 22, {rich: .5, scaffold: ['front']}],
      ['second', -74, 84, -60, 11, 26, {rich: .4}],
      ['third', -92, 100, -94, 10, 30, {rich: .4, spread: 14}],
      ['fourth', -112, 124, -142, 10, 32, {rich: .15, spread: 22}],
      ['fifth', -150, 165, -255, 8, 26, {rich: 0, spread: 20, wide: [9, 22], closes: true}],
      ['sixth', -200, 215, -330, 8, 32, {rich: 0, spread: 40, wide: [10, 26], closes: true}],
      ['seventh', -260, 280, -460, 8, 44, {rich: 0, spread: 60, wide: [12, 30], closes: true}],
    ],
    // What their houses are painted in, by style: greys and browns that stay quiet at night, and one second colour. The dice choose, so the order counts.
    paints: {
      ribbon: [['#c9c5b9', '#b8b2a3', '#bfc3c2'], '#c6c0b3'],
      tile: [['#a8967c', '#9a8672', '#8d7b68'], '#c6c0b3'],
      pencil: [['#a09d95', '#94918a'], '#c6c0b3'],
      curtainPale: [['#bfc5c6', '#aeb6b8'], '#aab4b5'],
      grid: [['#a39b8e', '#8f8a80'], '#c6c0b3'],
      metal: [['#b4b9bb', '#9fa6a9'], '#c6c0b3'],
      brick: [['#7c4a3b', '#6b4236'], '#c6c0b3'],
      flats: [['#bfb39e', '#a99f8e'], '#c6c0b3'],
      flatsBars: [['#cfcbc0', '#b5ab99'], '#c6c0b3'],
      flatsGlass: [['#a99c88', '#8d8478'], '#c6c0b3'],
      curtain: [['#8f979b'], '#2d3f48'],
    },
    // Towers from half a kilometre to one and a half away:
    // x of the middle, z, width, depth, height, style, colour, second colour, and whether a crane builds it.
    towers: [
      [-168, -620, 30, 30, 96, 'towerFlats', '#b9b2a4', '#a9a294', true],
      [118, -760, 36, 32, 132, 'towerDark', '#333d44', '#333d44', true],
      [-60, -1000, 38, 36, 96, 'towerDark', '#4a5358', '#4a5358'],
      [212, -900, 34, 34, 92, 'towerFlats', '#bdb9af', '#b3aea2'],
      [-52, -640, 26, 26, 66, 'towerFlats', '#b9b4aa', '#b0ab9f'],
      [170, -1300, 70, 44, 164, 'towerRibbon', '#9fa5a7', '#9fa5a7'],
      [-118, -1350, 60, 40, 190, 'towerRibs', '#b6b6b2', '#54595c'],
      [-84, -1500, 40, 44, 150, 'towerGrid', '#85705d', '#6a5a4b'],
      [256, -1150, 50, 40, 176, 'towerGrid', '#958673', '#73664f'],
      [-232, -900, 46, 38, 118, 'towerRibbon', '#a9acab', '#a9acab'],
      [-300, -1250, 56, 40, 160, 'towerDark', '#3d474d', '#3d474d'],
    ],
    // What lies behind all that at night, as far as one can see. far.js fills it with houses by one seed. Near the camera it is `wide` metres to each side, and wider by `spread` with every metre into the depth.
    far: {
      seed: 41, deep: 3300, wide: 100, spread: .37, tints: ['#a39c90', '#8f8a80', '#b3aea3', '#7d7a74', '#9aa0a2', '#6f7478', '#93806c'],
      // The light of lamps in the streets, sodium and white, and of small signs: mostly white and amber, seldom a colour.
      lamps: [[1, .52, .20], [.60, .86, 1]], signs: [[.50, .52, .48], [.60, .36, .16], [.50, .52, .48], [.60, .36, .16], [.8, .045, .025], [.09, .42, .62]],
      // Towers stand close together, as they do round the large stations: x and z of the middle, how far round it, how many, height from and to.
      clusters: [
        [-262, -730, 80, 4, 52, 84], [330, -690, 90, 5, 50, 90], [-420, -1330, 170, 9, 80, 168], [470, -1560, 230, 11, 90, 205], [-70, -1900, 190, 7, 90, 180],
        [-880, -2250, 280, 13, 90, 215], [900, -2480, 300, 12, 90, 200], [330, -2750, 240, 9, 100, 225],
      ],
      // The raised expressway, which sweeps from the left to the far right, and the avenue that goes on where the street leaves the picture: three points each, how high, how wide, how far from lamp to lamp,
      // whether they stand on both sides, their colour, and how many cars drive each way.
      roads: [
        {points: [[-760, -660], [-60, -500], [980, -1420]], up: 25, wide: 14, every: 25, lamp: [1.4, 1.85, 2.2], cars: 90, floor: [.050, .070, .085]},
        {points: [[39, -240], [125, -1700], [217, -3280]], up: .3, wide: 20, every: 31, both: true, lamp: [.52, .25, .085], cars: 80, floor: [.20, .080, .021]},
      ],
    },
    // One crane stands behind the first row while that is built: x, z, height.
    crane: {x: -6.2, z: -29.6, fixed: 21},

    // ================ People: cue, how many seconds they are there, [x, z, which way, size], [metres a second, where in the step], the colour of the umbrella.
    // Two begin behind the bridge while a train hides the street above it, stop halfway up and stay.
    people: [
      ['couple', 40, [5.0, -37.5, -1, 1.22], [.85, .1], [.040, .046, .062, .04]],
      ['couple', 40.6, [5.95, -37, -1, 1.22], [.82, .62], [.13, .10, .075, -.05]],
      ['down', 125, [17.9, -176, 1, 1.30], [.98, .8], [.10, .036, .034, 0]],
      ['up', 47, [5.6, -150, 1, 1.26], [1.0, .45], [.055, .06, .055, 0]],
      // Two for a camera that walks up the hill at night: one goes ahead of it on the right, the other comes down on the left, as far as the stairway to the club. Both have a clear umbrella.
      ['ahead', 170, [17.9, -42.6, -1, 1.0], [.95, .1], [0, 0, 0, .05]],
      ['home', 41, [5.45, -122.6, 1, 1.0], [1.02, .62], [0, 0, 0, -.06]],
    ],
  };
}
