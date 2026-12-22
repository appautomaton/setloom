/* SPDX-License-Identifier: AGPL-3.0-only */
// An original drawing, made once at full detail.
// Every line has a tier: 1 says "car" by itself, 2 explains how it is built, 3 rewards looking closer.
// Units: ground at y = 150, up is negative, 250 to the metre. The car faces left.
// Proportion does most of the work: the wheels stand two thirds as high as the roof, four of them would fit
// between the hubs, and the waist climbs from behind the front wheel until it sits on top of the rear one.
(function () {
  const {n, circle, about} = Loom.pen;
  const TAU = Math.PI * 2, at = (a, r) => `${n(r * Math.cos(a))} ${n(r * Math.sin(a))}`;
  const each = (count, make) => Array.from({length: count}, (_, i) => make(i)).join('');
  // Hub, tyre and arch of each wheel. The rear tyre is the taller one.
  const WHEELS = [{x: -352, y: 64, r: 86, arch: 94}, {x: 326, y: 60, r: 90, arch: 98}], SILL = 112;
  const foot = ({y, arch}) => Math.sqrt(arch * arch - (SILL - y) ** 2);
  const over = w => `L${n(w.x + foot(w))} ${SILL}A${w.arch} ${w.arch} 0 1 0 ${n(w.x - foot(w))} ${SILL}`;

  const NOSE = 'M-540 112L-562 104C-576 94 -588 78 -590 66C-590 60 -584 54 -572 48';
  const BACK = 'C-512 14 -444 -26 -368 -45C-322 -55 -274 -60 -232 -62C-168 -94 -104 -115 -38 -122C14 -127 72 -125 122 -117C204 -102 284 -82 366 -74C426 -70 482 -71 532 -79';
  const TAIL = 'L552 -76C551 -64 546 -54 538 -46L548 -8C551 16 549 36 540 52L506 92L428 112';
  const BODY = NOSE + BACK + TAIL + over(WHEELS[1]) + over(WHEELS[0]) + 'Z';
  const WAIST = 'M-250 -22C-140 -24 -4 -30 112 -42C196 -51 262 -66 336 -68C404 -69 474 -64 536 -58';
  const GLASS = [
    'M-210 -61C-160 -86 -116 -102 -74 -110L-124 -63Z',
    'M-108 -64L-56 -112C-12 -117 40 -116 82 -110L92 -74C30 -69 -42 -65 -108 -64Z',
    'M98 -107C146 -99 192 -88 232 -78C194 -75 148 -74 108 -73Z',
  ];

  const chassis = [
    {d: BODY, role: 'body', tier: 1},
    // One breath of the pen: nose, roof, tail.
    {d: NOSE + BACK + TAIL, role: 'contour', tier: 1},
    {d: 'M-258 -14C-140 -16 0 -22 116 -34C176 -40 220 -50 256 -58C232 -36 224 -4 228 40L238 112H-268L-256 62C-254 34 -254 8 -258 -14Z', role: 'coat', tint: 0.92, tier: 2},
    // The flank turns under below the waist, and again above the sill.
    {d: 'M-258 -14C-140 -16 0 -22 116 -34C176 -40 220 -50 256 -58C232 -36 224 -4 228 40L238 112H-268L-256 62C-254 34 -254 8 -258 -14Z', role: 'dusk', tier: 2, o: 0.42},
    {d: 'M-262 78C-120 60 40 54 230 66L238 112H-268Z', role: 'dusk', tier: 2, o: 0.5},
    {d: 'M-588 74C-556 70 -500 64 -446 62L-436 112H-540L-562 104C-574 96 -584 86 -588 74Z', role: 'dusk', tier: 2, o: 0.5},
    {d: 'M424 44C470 34 510 22 549 6C551 24 548 40 540 52L506 92L420 112C427 90 428 66 424 44Z', role: 'dusk', tier: 2, o: 0.55},
    // Sky lying along the metal: over the front wheel, the length of the waist, and on the haunch.
    {d: 'M-520 20C-464 -14 -408 -34 -350 -43C-310 -49 -272 -53 -238 -56C-280 -43 -324 -35 -366 -29C-420 -19 -470 0 -520 20Z', role: 'glint', tier: 3, o: 1.7},
    {d: 'M-246 -26C-140 -29 -4 -36 110 -48C190 -57 250 -72 334 -74C262 -63 196 -48 114 -39C-4 -26 -140 -21 -246 -26Z', role: 'glint', tier: 2, o: 2.6},
    {d: 'M250 -82C300 -73 352 -68 408 -67C452 -67 494 -69 534 -74C494 -63 452 -60 404 -60C350 -61 298 -70 250 -82Z', role: 'glint', tier: 3, o: 2},
    {d: GLASS.join(''), role: 'plane', tier: 2},
    // Glass mirrors the sky above and the street below, with a soft edge between them.
    {d: 'M-166 -81C-136 -94 -106 -104 -74 -110L-94 -91C-118 -89 -142 -85 -166 -81ZM-84 -86L-56 -112C-12 -117 40 -116 82 -110L86 -97C32 -99 -30 -96 -84 -86ZM100 -101L98 -107C134 -101 170 -93 204 -85C168 -89 134 -94 102 -96Z', role: 'glint', tier: 3, o: 2.2},
    {d: WAIST, role: 'line', tier: 2},
    // Air is taken in low at the front, and by one long blade ahead of the rear wheel.
    {d: 'M-578 74C-540 66 -500 60 -464 57C-458 68 -455 80 -456 92C-492 88 -530 88 -564 94C-571 88 -576 81 -578 74Z', role: 'dark', tier: 2},
    {d: 'M22 34C88 10 154 -10 226 -24C216 -4 212 20 216 48C150 56 78 50 22 34Z', role: 'dark', tier: 2},
    {d: 'M64 30C116 12 166 -2 218 -12M96 36C138 24 178 14 215 6M134 42C164 36 190 30 214 26', role: 'line', tier: 3},
    {d: 'M450 20C480 13 512 4 547 -9L548 4C514 17 482 26 451 32ZM451 42C482 35 512 26 545 14L542 28C512 38 482 47 450 53Z', role: 'dark', tier: 3},
    // Splitter, sill and diffuser: everything under the car is black.
    {d: 'M-570 100C-530 103 -480 104 -434 104L-438 120H-548Z', role: 'dark', tier: 2, tube: ''},
    {d: 'M-262 88C-120 80 80 80 232 88L242 122H-272Z', role: 'dark', tier: 2, tube: 'M-264 92C-120 84 80 84 234 92'},
    {d: 'M424 92L532 62L492 122H410Z', role: 'dark', tier: 2, tube: ''},
    {d: 'M446 92L436 122M472 85L460 122M498 78L482 122', role: 'line', tier: 3},
    // Lamps: a blade in front, a bar behind.
    {d: 'M-560 44C-530 24 -492 4 -446 -10C-458 4 -486 20 -526 36C-540 42 -552 46 -560 44Z', role: 'accent', tier: 2},
    {d: 'M-522 32L-508 20M-496 21L-482 9', role: 'line', tier: 3},
    {d: 'M462 -54C490 -51 516 -50 543 -51L538 -42C512 -41 488 -42 464 -45Z', role: 'accent', tier: 2, tint: 0.02},
    // Door, handle, bonnet, engine cover, fuel cap.
    {d: 'M-122 -66C-158 -40 -174 18 -164 94M94 -76C106 -50 104 -22 88 6', role: 'seam', tier: 3},
    {d: 'M44 -26L76 -29', role: 'line', tier: 3},
    {d: 'M-446 -14C-388 -38 -318 -52 -238 -60M250 -84C286 -72 340 -66 400 -66', role: 'seam', tier: 3},
    {d: 'M238 -88L262 -78M262 -83L286 -73M288 -79L312 -70M314 -76L338 -69', role: 'seam', tier: 3},
    {d: circle(276, -52, 8), role: 'seam', tier: 3},
    // The mirror stands off the door on a stalk.
    {d: 'M-120 -76C-112 -88 -92 -92 -76 -87C-73 -82 -74 -77 -78 -73C-92 -70 -108 -70 -120 -76Z', role: 'dark', tier: 2, tube: ''},
    {d: `${WAIST}M-210 -61C-160 -86 -116 -102 -74 -110C-24 -117 40 -116 82 -110C136 -101 190 -88 232 -78C120 -71 -40 -63 -210 -61M92 -74L82 -110M-116 -63L-65 -111M22 34C88 10 154 -10 226 -24M-262 88C-120 80 80 80 232 88`, role: 'contour', fine: true, tier: 1},
  ];

  // A forged wheel seen square on: ten blades in five pairs, each widening toward the rim.
  const arms = R => each(10, i => {
    const a = Math.floor(i / 2) * TAU / 5, side = i % 2 ? 1 : -1, p = (turn, r) => at(a + side * turn, r * R), blade = [p(0.10, 0.16), p(0.13, 0.97), p(0.29, 0.97), p(0.62, 0.16)];
    return `M${(side > 0 ? blade : blade.reverse()).join('L')}Z`;
  });
  const wires = R => each(10, i => { const a = Math.floor(i / 2) * TAU / 5, side = i % 2 ? 1 : -1; return `M${at(a + side * 0.42, 0.17 * R)}L${at(a + side * 0.20, 0.93 * R)}`; });
  const wheels = WHEELS.map(({r}) => {
    const R = r * 0.77;
    return {
      tyre: circle(0, 0, r), well: circle(0, 0, R), disc: circle(0, 0, R * 0.68), arms: arms(R), wires: wires(R), hub: circle(0, 0, R * 0.13),
      lip: circle(0, 0, R + 2.4) + `M${n(R - 2.4)} 0A${n(R - 2.4)} ${n(R - 2.4)} 0 1 1 ${n(2.4 - R)} 0A${n(R - 2.4)} ${n(R - 2.4)} 0 1 1 ${n(R - 2.4)} 0Z`,
      brake: `M${at(-0.62, R * 0.72)}A${n(R * 0.72)} ${n(R * 0.72)} 0 0 1 ${at(0.42, R * 0.72)}L${at(0.42, R * 0.44)}A${n(R * 0.44)} ${n(R * 0.44)} 0 0 0 ${at(-0.62, R * 0.44)}Z`,
      nuts: each(5, i => circle(0.22 * R * Math.cos(i * TAU / 5 + 0.63), 0.22 * R * Math.sin(i * TAU / 5 + 0.63), 1.6)),
    };
  });

  Loom.forms.coupe = {
    about: 'A low mid-engined sports car in profile. The wheels turn with the beat and the body settles on the kick.',
    box: [1180, 286], fill: [0.86, 0.74], at: 0.5, ground: 151,
    shots: [{}, {size: [1.9, 1.75], x: [0.88, 0.74], sun: {at: 0.24, size: 0.7}}, {size: 0.5, x: [0.20, 0.40], sun: {at: 0.64, size: 1.25}}],
    // `turn` is wheel rotation in revolutions, `kick` 0-1, `lean` -1..1.
    draw({turn: revs = 0, kick = 0, lean = 0, flow = 0}) {
      const body = about(0, 60, 0.006 * kick + 0.004 * lean);
      body[5] += 4 * kick;
      const out = [{d: 'M-700 150L700 150', role: 'ground', tier: 1}];
      // Light runs along the wet road, always away from the nose.
      for (let j = 0; j < 5; j++) {
        const q = (flow * (1.2 + (j % 3) * 0.4) + j * 0.37) % 1, x = -820 + 1640 * q, long = 150 + 90 * (j % 3), y = 172 + 15 * j;
        out.push({d: `M${n(x - long / 2)} ${y}L${n(x + long / 2)} ${y}`, role: 'air', tier: 2, o: Math.sin(q * Math.PI) ** 0.8});
      }
      for (const w of WHEELS) out.push({d: `M${n(w.x - foot(w) - 3)} ${SILL}A${w.arch + 3} ${w.arch + 3} 0 1 1 ${n(w.x + foot(w) + 3)} ${SILL}Z`, role: 'dark', tier: 2, tube: ''});
      out.push(...chassis.map(p => ({...p, m: body})));
      WHEELS.forEach(({x, y}, i) => {
        const w = wheels[i], spin = [...about(0, 0, -revs * TAU).slice(0, 4), x, y], still = [1, 0, 0, 1, x, y];
        out.push({d: w.tyre, role: 'tyre', tier: 1, m: still}, {d: w.well, role: 'dark', tier: 2, m: still, tube: ''}, {d: w.disc, role: 'rim', tier: 2, m: still, tube: ''});
        out.push({d: w.brake, role: 'accent', tier: 2, m: still, matte: true, tube: ''}, {d: w.arms, tube: w.wires, role: 'spoke', tier: 2, m: spin});
        out.push({d: w.lip, tube: w.well, role: 'ledge', tier: 1, m: still, flat: true}, {d: w.well, tube: '', role: 'contour', fine: true, tier: 1, m: still}, {d: w.hub, role: 'accent', tier: 2, m: spin, matte: true}, {d: w.nuts, role: 'line', tier: 3, m: spin});
      });
      return out;
    },
  };
})();
