/* SPDX-License-Identifier: AGPL-3.0-only */
// Two more cars, both original drawings. Units and ground are the coupe's: ground at y = 150, up is negative, and they face left.
(function () {
  const {n, circle, about, leaf, bar, bust, blob, ease} = Loom.pen, TAU = Math.PI * 2, SILL = 112;
  const foot = (y, arch) => Math.sqrt(Math.max(0, arch * arch - (SILL - y) ** 2)), over = ({x, y, arch}) => `L${n(x + foot(y, arch))} ${SILL}A${arch} ${arch} 0 1 0 ${n(x - foot(y, arch))} ${SILL}`;
  const road = flow => Array.from({length: 5}, (_, j) => { const q = (flow * (1.0 + (j % 3) * 0.35) + j * 0.37) % 1, x = -820 + 1640 * q, long = 150 + 90 * (j % 3), y = 172 + 15 * j; return {d: `M${n(x - long / 2)} ${y}L${n(x + long / 2)} ${y}`, role: 'air', tier: 2, o: Math.sin(q * Math.PI) ** 0.8}; });
  const ring = (r, w) => circle(0, 0, r) + `M${n(r - w)} 0A${n(r - w)} ${n(r - w)} 0 1 1 ${n(w - r)} 0A${n(r - w)} ${n(r - w)} 0 1 1 ${n(r - w)} 0Z`;
  // A tyre with a white wall and a polished cap. The slots in the cap show that it turns.
  function wheel({x, y, r}, revs) {
    const spin = [...about(0, 0, -revs * TAU).slice(0, 4), x, y], still = [1, 0, 0, 1, x, y], slots = Array.from({length: 10}, (_, i) => { const a = i * TAU / 10; return circle(0.40 * r * Math.cos(a), 0.40 * r * Math.sin(a), 0.055 * r); }).join('');
    return [
      {d: circle(0, 0, r), role: 'tyre', tier: 1, m: still}, {d: ring(0.80 * r, 0.20 * r), role: 'ledge', flat: true, tier: 1, m: still}, {d: circle(0, 0, 0.58 * r), role: 'dark', tier: 2, m: still, tube: ''}, {d: circle(0, 0, 0.52 * r), role: 'rim', tier: 2, m: still, tube: ''},
      {d: slots, role: 'seam', tier: 2, m: spin}, {d: slots, role: 'dark', tier: 2, flat: true, m: spin, tube: ''}, {d: circle(0, 0, 0.21 * r), role: 'accent', matte: true, tier: 2, m: still}, {d: `M${n(-0.10 * r)} ${n(-0.06 * r)}L${n(0.05 * r)} ${n(-0.13 * r)}`, role: 'line', tier: 3, m: spin},
      {d: circle(0, 0, 0.80 * r) + circle(0, 0, 0.55 * r), role: 'contour', fine: true, tier: 1, m: still},
    ];
  }
  const settle = (kick, lean, bob = 1) => { const m = about(0, 60, (0.007 * kick + 0.005 * lean) * bob); m[5] += 5 * kick * bob; return m; };

  // ---- A convertible with fins, as long as a boat.
  const C1 = {x: -384, y: 72, r: 78, arch: 88}, C2 = {x: 352, y: 72, r: 78, arch: 84};
  const TOP = 'M-604 98C-622 92 -628 78 -626 60L-622 -2C-620 -30 -602 -44 -574 -47C-460 -60 -320 -60 -190 -46L-168 -42H204C300 -46 420 -62 516 -94C566 -110 612 -118 650 -118';
  const REAR = 'C638 -92 624 -66 618 -34L626 36C626 68 616 90 598 100L540 112';
  const HULL = TOP + REAR + over(C2) + over(C1) + 'L-560 112Z';
  // The second colour is swept on with one stroke: level along the door, then down in front of the rear wheel.
  const SWEEP = 'M-622 -4C-460 -20 -260 -20 -60 -8C60 0 150 20 196 60C214 78 224 96 226 112H-296A88 88 0 0 0 -470 86L-478 112H-560L-604 98C-622 92 -628 78 -626 60Z';
  const FIN = 'M250 -20C360 -34 470 -58 560 -92C596 -106 626 -114 650 -118C638 -92 624 -66 618 -34C560 -30 470 -26 380 -14C330 -8 280 -10 250 -20Z';
  const SCREEN = 'M-174 -43C-160 -84 -140 -116 -118 -136L-74 -132C-90 -100 -98 -70 -98 -42Z';
  const convertible = [
    // What is inside shows above the door: seats, wheel, and the folded top behind.
    {d: 'M178 -40C180 -66 214 -78 262 -72C300 -68 322 -56 326 -44L300 -40Z', role: 'dark', tier: 2}, {d: 'M190 -52C220 -66 270 -66 312 -52', role: 'line', tier: 3},
    {d: 'M-28 -38C-34 -76 -18 -96 6 -96C32 -96 42 -78 44 -38Z', role: 'mass', tint: 0.14, tier: 2}, {d: 'M96 -38C92 -70 106 -86 130 -86C154 -86 162 -70 164 -38Z', role: 'mass', tint: 0.14, tier: 2},
    {d: 'M-18 -40C-22 -66 -14 -84 4 -88M10 -40C10 -66 14 -84 22 -90M106 -40C104 -62 112 -76 126 -80M136 -40C136 -60 140 -74 146 -80', role: 'seam', tier: 2},
    {d: 'M-66 -40L-52 -72', role: 'thread', tier: 2}, {d: 'M-70 -58C-66 -84 -46 -94 -38 -88C-34 -78 -46 -56 -58 -50C-64 -48 -70 -50 -70 -58Z', role: 'seam', tier: 2},
  ];
  const shell = [
    {d: HULL, role: 'body', tier: 1}, {d: TOP + REAR, role: 'contour', tier: 1},
    {d: SWEEP, role: 'coat', tint: 0.90, tier: 2}, {d: SWEEP, role: 'dusk', tier: 2, o: 0.22},
    {d: FIN, role: 'mass', tint: 0.06, tier: 2}, {d: 'M380 -14C470 -26 560 -30 618 -34L620 -14C540 -10 450 -4 380 -14Z', role: 'shade', flat: true, tier: 2, o: 0.7},
    {d: 'M-292 84C-140 74 100 74 262 84L268 112H-296Z', role: 'dusk', tier: 2, o: 0.55}, {d: 'M-600 62C-560 58 -520 56 -478 56L-474 112H-560C-590 104 -604 88 -600 62Z', role: 'dusk', tier: 2, o: 0.5}, {d: 'M440 70C510 62 570 56 624 44C624 74 612 94 594 100L540 112H438C444 98 444 84 440 70Z', role: 'dusk', tier: 2, o: 0.5},
    {d: 'M-600 -30C-460 -48 -320 -50 -196 -38C-320 -40 -460 -36 -590 -16Z', role: 'glint', tier: 3, o: 2.2}, {d: 'M210 -34C330 -40 450 -64 540 -94C480 -66 350 -36 210 -28Z', role: 'glint', tier: 3, o: 2.2},
    // Chrome: the sweep, the sill, the edge of the fin.
    {d: 'M-620 -9C-460 -25 -260 -25 -60 -13C62 -5 154 15 201 56C219 74 230 94 232 112H224C222 96 212 80 194 64C148 25 60 5 -60 -3C-260 -15 -460 -15 -621 1Z', role: 'ledge', flat: true, tier: 1, tube: 'M-620 -4C-460 -20 -260 -20 -60 -8C62 0 154 20 198 60C216 78 226 96 228 112'},
    {d: 'M-286 100H258V109H-290Z', role: 'ledge', tier: 2, tube: ''}, {d: 'M560 -98C596 -110 626 -118 652 -121L650 -114C626 -110 598 -102 564 -90Z', role: 'ledge', tier: 2, tube: ''},
    // Doors, handles, bonnet and boot.
    {d: 'M-150 -40C-156 0 -156 60 -148 100M66 -42C76 0 78 50 74 98M400 -22C404 0 404 20 400 36M-190 -46C-196 -30 -196 -24 -194 -18', role: 'seam', tier: 2}, {d: 'M26 -26H58', role: 'line', tier: 2},
    {d: 'M-560 -52C-500 -74 -470 -78 -430 -60M-548 -50L-516 -74', role: 'seam', tier: 3},
    {d: SCREEN, role: 'plane', tier: 2}, {d: 'M-154 -50C-146 -80 -132 -108 -116 -128L-100 -127C-120 -100 -132 -74 -136 -48Z', role: 'glint', tier: 3, o: 2}, {d: 'M-178 -42C-164 -86 -142 -120 -120 -141L-70 -136L-73 -129L-116 -133C-138 -112 -158 -80 -170 -42ZM-103 -41C-102 -72 -94 -102 -78 -134L-71 -131C-86 -100 -94 -70 -95 -41Z', role: 'ledge', tier: 2, tube: 'M-174 -42C-160 -84 -140 -116 -118 -138L-74 -132C-90 -100 -98 -70 -98 -42'},
    // Lamps under a chrome brow, and bumpers that go round the corner.
    {d: 'M-628 -12C-634 -26 -624 -40 -606 -42C-594 -40 -588 -30 -588 -16C-590 -4 -598 4 -608 4C-618 4 -626 -2 -628 -12Z', role: 'dark', tier: 2, tube: ''}, {d: 'M-634 -24C-632 -40 -618 -50 -600 -50C-580 -50 -560 -46 -548 -40L-560 -36C-580 -42 -600 -44 -612 -38C-622 -34 -628 -30 -634 -24Z', role: 'ledge', tier: 2, tube: ''},
    {d: 'M-640 52C-644 40 -634 34 -620 36L-520 44C-512 46 -512 60 -520 62L-618 66C-630 66 -638 62 -640 52ZM-646 76C-648 68 -640 64 -630 66C-622 68 -618 74 -620 82C-624 90 -642 88 -646 76Z', role: 'ledge', tier: 1}, {d: 'M646 40C652 50 648 64 634 66L520 70C510 70 510 54 520 52L626 38C636 36 642 34 646 40Z', role: 'ledge', tier: 1},
    {d: `M-150 -40C-156 0 -156 60 -148 100M66 -42C76 0 78 50 74 98M-622 -4C-460 -20 -260 -20 -60 -8C62 0 154 20 198 60C216 78 226 96 228 112M250 -20C360 -34 470 -58 560 -92M-174 -43C-160 -84 -140 -116 -118 -136L-74 -132C-90 -100 -98 -70 -98 -42M-28 -38C-34 -76 -18 -96 6 -96C32 -96 42 -78 44 -38M96 -38C92 -70 106 -86 130 -86C154 -86 162 -70 164 -38M178 -40C180 -66 214 -78 262 -72C300 -68 322 -56 326 -44M-640 52C-644 40 -634 34 -620 36L-520 44C-512 46 -512 60 -520 62L-618 66C-630 66 -638 62 -640 52Z`, role: 'contour', fine: true, tier: 1},
  ];
  // A dog on the back seat, nose in the wind. Its ears are what shows how fast they go.
  const dog = flap => bust([[104, -40], [102, -70], [92, -100], [78, -117], [60, -120], [47, -111], [30, -106], [28, -97], [44, -91], [58, -89], [58, -70], [52, -40]].map(([x, y]) => [x + 56, y])) + leaf(136, -116, 1.36 + 0.24 * flap, 40, 12, 0.24 * flap) + leaf(134, -112, 1.66 + 0.20 * flap, 34, 11, 0.20 * flap);

  Loom.forms.convertible = {
    kin: 'coupe', about: 'A long convertible with tail fins and its top down. It rocks on its springs with the beat, and the dog on the back seat has its ears in the wind.',
    box: [1330, 306], fill: [0.90, 0.74], at: 0.5, ground: 151,
    shots: [{}, {size: [1.9, 1.75], x: [0.20, 0.32], sun: {at: 0.72, size: 0.7}}, {size: 0.5, x: [0.24, 0.42], sun: {at: 0.64, size: 1.25}}],
    draw({turn: revs = 0, kick = 0, lean = 0, flow = 0, t = 0}) {
      const m = settle(kick, lean, 1.5), out = [{d: 'M-740 150H740', role: 'ground', tier: 1}, ...road(flow)];
      for (const w of [C1, C2]) out.push({d: `M${n(w.x - foot(w.y, w.arch) - 3)} ${SILL}A${w.arch + 3} ${w.arch + 3} 0 1 1 ${n(w.x + foot(w.y, w.arch) + 3)} ${SILL}Z`, role: 'dark', tier: 2, tube: ''});
      out.push(...convertible.map(p => ({...p, m})), {d: dog(Math.sin(t * 13) * 0.6 + Math.sin(t * 7.3) * 0.4), role: 'figure', tier: 1, m}, ...shell.map(p => ({...p, m})));
      out.push({d: 'M-622 -13C-626 -26 -616 -36 -604 -36C-594 -34 -592 -26 -593 -16C-596 -6 -602 -1 -609 -1C-616 -2 -620 -6 -622 -13Z', role: 'light', tint: 0.14, small: true, tier: 1, m, o: 0.75 + 0.25 * kick}, {d: 'M612 -58C618 -72 632 -78 640 -72C640 -60 632 -46 622 -42C612 -42 610 -50 612 -58Z', role: 'accent', tint: 0.02, tier: 1, m}, {d: 'M604 -30C614 -38 626 -36 628 -26C626 -16 612 -12 604 -18Z', role: 'accent', tint: 0.02, tier: 2, m});
      // A radio aerial that whips a little behind the beat.
      const whip = 16 * Math.sin(flow * 16 * Math.PI) * (0.4 + 0.6 * kick);
      out.push({d: `M-214 -48Q-212 -120 ${n(-200 + whip)} -186`, role: 'thread', tier: 1, m}, {d: circle(-200 + whip, -188, 4), role: 'accent', small: true, tier: 1, m});
      return [...out, ...wheel(C1, revs * 0.9), ...wheel(C2, revs * 0.9)];
    },
  };

  // ---- A little round car with a board on its roof.
  const B1 = {x: -226, y: 82, r: 68, arch: 78}, B2 = {x: 232, y: 82, r: 68, arch: 78};
  const ROOF = 'M-372 100C-392 94 -398 74 -392 50C-380 6 -342 -26 -284 -40C-248 -48 -212 -54 -184 -62C-152 -134 -100 -188 -14 -196C76 -202 160 -182 218 -124C262 -80 322 -58 362 -4C388 32 396 70 386 92C382 102 370 106 356 108';
  const SHELL = ROOF + 'L330 112' + over(B2) + over(B1) + 'L-352 112Z';
  const FENDERS = ['M-384 96C-386 34 -330 -22 -236 -24C-160 -24 -116 24 -104 104L-150 112A78 78 0 0 0 -302 108L-352 112C-372 110 -384 106 -384 96Z', 'M110 104C122 18 172 -26 246 -26C326 -24 386 34 388 92C384 104 366 110 330 112L308 108A78 78 0 0 0 156 112Z'];
  const PANES = ['M-158 -66C-134 -120 -100 -160 -52 -174L-34 -70C-76 -68 -118 -66 -158 -66Z', 'M-34 -177C-2 -182 34 -182 66 -176L76 -72C44 -72 8 -71 -20 -70Z', 'M84 -172C128 -162 168 -138 196 -104C204 -92 208 -80 206 -74C166 -73 128 -72 94 -72Z'];
  const bubble = [
    {d: SHELL, role: 'body', tier: 1}, {d: ROOF, role: 'contour', tier: 1},
    {d: 'M-174 -62C-100 -58 100 -60 232 -70C262 -80 300 -70 330 -44C200 -36 -60 -28 -300 -24C-260 -44 -210 -56 -174 -62Z', role: 'glint', tier: 3, o: 1.2},
    {d: 'M-108 60C-40 52 60 52 116 60L112 112H-104Z', role: 'dusk', tier: 2, o: 0.5},
    {d: PANES.join(''), role: 'plane', tier: 2}, {d: 'M-132 -82C-112 -120 -88 -148 -62 -160L-50 -120C-76 -112 -104 -98 -132 -82ZM-24 -168L58 -168L62 -132C34 -134 4 -132 -18 -128Z', role: 'glint', tier: 3, o: 2},
    {d: FENDERS.join(''), role: 'coat', tint: 0.88, tier: 2}, {d: FENDERS.join(''), role: 'mass', tint: 0.70, tier: 2, tube: ''}, {d: 'M-378 70C-372 26 -320 -10 -240 -12C-186 -12 -150 16 -132 52C-156 24 -190 6 -236 6C-300 8 -352 34 -378 70ZM132 54C148 14 188 -14 244 -14C312 -12 362 28 378 70C350 34 306 8 246 6C196 6 160 24 132 54Z', role: 'glint', tier: 3, o: 2.2},
    // Louvres over the engine at the back, a handle, a hinge, a badge.
    {d: 'M-86 -68C-96 -20 -96 50 -88 104M80 -70C98 -30 104 20 100 60M-84 -28C-20 -34 40 -36 90 -36', role: 'seam', tier: 2}, {d: 'M50 -14H76M-80 -12V0M-80 34V46', role: 'line', tier: 2}, {d: 'M262 -66L282 -52M278 -66L298 -50M294 -62L314 -44', role: 'seam', tier: 2},
    {d: 'M-112 98H118V108H-108Z', role: 'ledge', tier: 2, tube: ''}, {d: 'M-408 72C-410 62 -402 58 -392 60L-338 66V78L-394 84C-404 84 -408 80 -408 72ZM404 74C408 64 400 58 390 60L340 66V78L392 86C400 86 404 82 404 74Z', role: 'ledge', tier: 1},
    {d: circle(-336, 6, 30, 32), role: 'ledge', tier: 1},
    {d: FENDERS.map(d => d.split('L')[0]).join('') + 'M-86 -68C-96 -20 -96 50 -88 104M80 -70C98 -30 104 20 100 60' + PANES.join(''), role: 'contour', fine: true, tier: 1},
  ];
  // Rack, board and case, on straps.
  const BOARD = 'M-292 -232C-240 -254 -120 -262 20 -258C150 -254 250 -244 306 -226C250 -222 130 -222 0 -224C-130 -224 -240 -226 -292 -232Z';
  const load = [
    {d: 'M-116 -120V-212H-104V-120ZM172 -120V-212H184V-120ZM-20 -170V-212H-9V-170ZM86 -170V-212H97V-170Z', role: 'dark', tier: 2, tube: ''}, {d: 'M-128 -218H202V-209H-128Z', role: 'dark', tier: 2, tube: 'M-128 -214H202'},
    {d: BOARD, role: 'accent', tint: 0.08, tier: 1}, {d: 'M-268 -236C-140 -248 130 -246 282 -230C130 -238 -140 -238 -268 -231Z', role: 'ledge', flat: true, tier: 1, tube: ''}, {d: BOARD, role: 'contour', fine: true, tier: 1}, {d: 'M206 -226C214 -212 232 -204 250 -204C244 -214 240 -222 240 -228Z', role: 'dark', tier: 2},
    {d: 'M-70 -256C-72 -240 -72 -224 -70 -208M112 -256C114 -240 114 -224 112 -208', role: 'seam', tier: 2},
  ];
  Loom.forms.bubble = {
    kin: 'coupe', about: 'A little round car with a surfboard on its roof. It bounces on every kick, and the load follows a moment later.',
    box: [960, 420], fill: [0.80, 0.80], at: 0.5, ground: 151,
    shots: [{}, {size: [1.6, 1.5], x: [0.80, 0.70], sun: {at: 0.26, size: 0.8}}, {size: 0.48, x: [0.22, 0.40], sun: {at: 0.64, size: 1.3}}],
    draw({turn: revs = 0, kick = 0, lean = 0, flow = 0, sound, t = 0}) {
      const m = settle(kick, lean, 2), late = sound ? 0.6 * kick : kick, top = [...m]; top[5] += 3.5 * Math.sin(flow * 16 * Math.PI - 1) * late;
      const out = [{d: 'M-640 150H640', role: 'ground', tier: 1}, ...road(flow * 0.9)];
      for (const w of [B1, B2]) out.push({d: `M${n(w.x - foot(w.y, w.arch) - 3)} ${SILL}A${w.arch + 3} ${w.arch + 3} 0 1 1 ${n(w.x + foot(w.y, w.arch) + 3)} ${SILL}Z`, role: 'dark', tier: 2, tube: ''});
      out.push(...load.map(p => ({...p, m: top})), ...bubble.map(p => ({...p, m})));
      out.push({d: circle(-339, 6, 22, 24), role: 'light', tint: 0.14, small: true, tier: 1, m, o: 0.75 + 0.25 * kick}, {d: circle(352, 12, 12, 17), role: 'accent', tint: 0.02, tier: 1, m}, {d: 'M-400 40L-372 26', role: 'line', tier: 3, m});
      // Puffs from the exhaust, one on each beat.
      out.push({d: Array.from({length: 4}, (_, i) => { const q = (flow * 4 + i / 4) % 1; return circle(404 + 130 * q, 104 - 34 * q, (5 + 17 * q) * (1 - ease(0.7, 1, q)) + 0.2); }).join(''), role: 'ledge', flat: true, small: true, tier: 2, o: 0.55});
      return [...out, ...wheel(B1, revs * 1.1), ...wheel(B2, revs * 1.1)];
    },
  };
})();
