/* SPDX-License-Identifier: AGPL-3.0-only */
/* EURYDICE — Kinetic Blown-Glass Sculpture Library & Track Iconography
 * Classic script (no ES module exports); attaches to window.EURYDICE_SHOW.
 * ViewBox: 1600 x 720, central morph stage centered at (800, 305), spanning ~x:240..1360, y:55..545.
 * Compatible with @appautomaton/setloom@0.1.0 SetloomAudition.tubeMorph (uppercase M/L/C/Q/Z only). */
(function (global) {
  'use strict';

  const PI = Math.PI;
  const TAU = PI * 2;
  const { sin, cos, pow, abs, max, min, sqrt } = Math;

  const CX = 800;
  const CY = 305;

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function smoothstep(e0, e1, x) {
    if (e1 <= e0) return x >= e1 ? 1 : 0;
    const t = clamp((x - e0) / (e1 - e0), 0, 1);
    return t * t * (3 - 2 * t);
  }

  function r1(v) {
    if (!Number.isFinite(v)) return 0;
    const n = Math.round(v * 10) / 10;
    return n === 0 ? 0 : n;
  }

  function pt(x, y) {
    return r1(x) + ' ' + r1(y);
  }

  // Sample a parametric curve into a single-M uppercase M/L(Z) path for tubeMorph.
  function polyPath(n, fn, closed) {
    let d = '';
    for (let i = 0; i <= n; i++) {
      const p = fn(i / n);
      d += (i ? 'L' : 'M') + pt(p[0], p[1]);
    }
    return closed ? d + 'Z' : d;
  }

  // True 3D perspective projection around (cx, cy) with Y-yaw, X-pitch, Z-roll.
  // Uses a telephoto lens (fov ~1650) for authentic 3D depth without near-plane fisheye clipping.
  function project3D(x, y, z, yaw, pitch, roll, fov, cx, cy) {
    const cyaw = cos(yaw), syaw = sin(yaw);
    const x1 = x * cyaw + z * syaw;
    const z1 = -x * syaw + z * cyaw;
    const cp = cos(pitch), sp = sin(pitch);
    const y2 = y * cp - z1 * sp;
    const z2 = y * sp + z1 * cp;
    const cr = cos(roll), sr = sin(roll);
    const x3 = x1 * cr - y2 * sr;
    const y3 = x1 * sr + y2 * cr;
    const f = fov || 1650;
    const scale = f / max(1080, f - z2);
    return [(cx === undefined ? CX : cx) + x3 * scale, (cy === undefined ? CY : cy) + y3 * scale, z2, scale];
  }

  // 10 jewel-like 3-stop blown-glass neon colors [outerGas, neonBody, whiteHotCore] on obsidian #090B0D.
  const PALETTE = {
    paper: '#090B0D',
    glass: '#2c3238',
    type: '#f2efe9',
    chrome: '#a7b0b6',
    pearl: ['#c8a98a', '#f7e1c4', '#fffaf0'],
    amber: ['#f59b4c', '#ffd099', '#fff7d6'],
    rose:  ['#f26a9c', '#ffa6c4', '#ffe8f0'],
    coral: ['#f5725c', '#ffa894', '#ffe7de'],
    jade:  ['#24d9b0', '#7df2d2', '#e0fff3'],
    ice:   ['#38ccf0', '#94e6f5', '#e6ffff'],
    iris:  ['#6680ff', '#aabbff', '#e8ecff'],
    lilac: ['#a675ff', '#cfaeff', '#f5e8ff'],
    opal:  ['#5cd4d8', '#b2f2f0', '#edffff'],
    frost: ['#7dbce0', '#b8dcf2', '#eef7ff'],
    ivory: ['#d8cbb8', '#f6f0e6', '#ffffff'],
  };

  // Permanent bleach color guard: once bleached (>= B129 Daylight), cool/violet hues map strictly to ivory/pearl/amber.
  const BLEACH_MAP = {
    pearl: 'pearl',
    amber: 'amber',
    ivory: 'ivory',
    rose: 'pearl',
    coral: 'amber',
    jade: 'pearl',
    ice: 'ivory',
    iris: 'pearl',
    lilac: 'ivory',
    opal: 'ivory',
    frost: 'ivory',
  };

  function tint(key, bleach) {
    if (bleach > 0.45) return BLEACH_MAP[key] || 'ivory';
    return PALETTE[key] ? key : 'pearl';
  }

  function makeStroke(d, c, w, l, bleach) {
    return {
      d,
      c: tint(c, bleach || 0),
      w: r1(clamp(w, 1.25, 3.6)),
      l: Math.round(clamp(l, 0, 1) * 1000) / 1000,
    };
  }

  // Dynamic 3-stop [bar, warmKey, middleKey, coolKey] marquee timeline across all 172 bars.
  // Permanent bleach from bar 128.5 to 173: ZERO violet/lilac/iris/ice.
  const MARQUEE = [
    [1,     'ice',   'pearl', 'iris'],
    [9,     'iris',  'lilac', 'ice'],
    [17,    'lilac', 'iris',  'jade'],
    [25,    'ice',   'opal',  'lilac'],
    [33,    'jade',  'ice',   'iris'],
    [41,    'iris',  'lilac', 'opal'],
    [49,    'ice',   'jade',  'amber'],
    [57,    'amber', 'opal',  'ice'],
    [65,    'lilac', 'rose',  'iris'],
    [73,    'iris',  'pearl', 'ice'],
    [88.5,  'rose',  'pearl', 'amber'],
    [96.5,  'amber', 'lilac', 'ice'],
    [104.8, 'ice',   'iris',  'frost'],
    [107,   'iris',  'ice',   'frost'],
    [112.8, 'iris',  'ice',   'frost'],
    [114.2, 'amber', 'iris',  'pearl'],
    [128.5, 'amber', 'pearl', 'ivory'],
    [137,   'ivory', 'amber', 'pearl'],
    [145,   'amber', 'ivory', 'pearl'],
    [161,   'ivory', 'pearl', 'amber'],
    [173,   'pearl', 'ivory', 'amber'],
  ];

  // 13-act kinetic morph timeline [entryBar, sceneName, morphBars].
  const SCENES = [
    [0,      'harp',     1.4],
    [8.6,    'spiral',   1.8],
    [16.6,   'loom',     1.8],
    [32.4,   'torus',    1.8],
    [48.4,   'current',  1.8],
    [64.5,   'canopy',   1.8],
    [88.4,   'eurydice', 2.0],
    [96.6,   'wings',    1.8],
    [104.85, 'rupture',  0.45],
    [112.7,  'monolith', 1.6],
    [128.5,  'daylight', 1.8],
    [144.4,  'tiers',    1.5],
    [160.4,  'thread',   1.8],
  ];

  const SCENE_NAMES = SCENES.map(s => s[1]);

  function normalizeParams(raw) {
    const p = raw || {};
    const neutral =
      raw == null ||
      p._neutral === true ||
      (p.bar === undefined && p.t === undefined && p.idle === undefined);
    const phase = Number.isFinite(p.phase) ? p.phase : 0.14;
    const idle = Boolean(p.idle);
    const bar = Number.isFinite(p.bar) ? p.bar : 1;
    const t = Number.isFinite(p.t) ? p.t : 0;
    const beatPhase = Number.isFinite(p.beatPhase) ? p.beatPhase : (phase * 4) % 1;
    const kick = Number.isFinite(p.kick) ? clamp(p.kick, 0, 1) : (neutral ? 0.35 : 0);
    const bass = Number.isFinite(p.bass) ? clamp(p.bass, 0, 1) : (neutral ? 0.35 : 0);
    const slipstream = Number.isFinite(p.slipstream) ? clamp(p.slipstream, 0, 1) : (neutral ? 0.42 : 0);
    const highSweep = Number.isFinite(p.highSweep) ? clamp(p.highSweep, 0, 1) : (neutral ? 0.40 : 0);
    const brass = Number.isFinite(p.brass) ? clamp(p.brass, 0, 1) : (neutral ? 0.45 : 0);
    const voice = Number.isFinite(p.voice) ? clamp(p.voice, 0, 1) : (neutral ? 0.45 : 0);
    const piano = Number.isFinite(p.piano) ? clamp(p.piano, 0, 1) : (neutral ? 0.35 : 0);
    const upperAir = Number.isFinite(p.upperAir) ? clamp(p.upperAir, 0, 1) : (neutral ? 0.40 : 0);
    const knockA = Number.isFinite(p.knockA) ? clamp(p.knockA, 0, 1) : 0;
    const knockB = Number.isFinite(p.knockB) ? clamp(p.knockB, 0, 1) : 0;
    const c27 = Number.isFinite(p.c27) ? clamp(p.c27, 0, 1) : 0.5;
    const c15 = Number.isFinite(p.c15) ? clamp(p.c15, 0, 1) : 0.5;
    const c20 = Number.isFinite(p.c20) ? clamp(p.c20, 0, 1) : 0.5;
    const c24 = Number.isFinite(p.c24) ? clamp(p.c24, 0, 1) : 0.5;
    const profileReveal = Number.isFinite(p.profileReveal) ? clamp(p.profileReveal, 0, 1) : (neutral ? 0.9 : 0);
    const profileNoteStep = Number.isFinite(p.profileNoteStep) ? clamp(p.profileNoteStep, 0, 3) : (neutral ? 2 : 0);
    const afterimageA = Number.isFinite(p.afterimageA) ? clamp(p.afterimageA, 0, 1) : 0;
    const afterimageB = Number.isFinite(p.afterimageB) ? clamp(p.afterimageB, 0, 1) : 0;
    const missingGSlack = Number.isFinite(p.missingGSlack) ? clamp(p.missingGSlack, 0, 1) : 0;
    const daylightMirror = Number.isFinite(p.daylightMirror) ? clamp(p.daylightMirror, 0, 1) : (neutral ? 0.85 : 0);
    const daylightNoteStep = Number.isFinite(p.daylightNoteStep) ? clamp(p.daylightNoteStep, 0, 4) : (neutral ? 2 : 0);
    const hpRaw = p.harmonyPlanes && typeof p.harmonyPlanes.length === 'number' && p.harmonyPlanes.length >= 3
      ? p.harmonyPlanes
      : null;
    const harmonyPlanes = hpRaw
      ? [clamp(+hpRaw[0] || 0, 0, 1), clamp(+hpRaw[1] || 0, 0, 1), clamp(+hpRaw[2] || 0, 0, 1)]
      : [0.88, 0.88, 0.88];
    const codaLoneThread = Number.isFinite(p.codaLoneThread) ? clamp(p.codaLoneThread, 0, 1) : 0;
    const bleach = Number.isFinite(p.bleach) ? clamp(p.bleach, 0, 1) : (bar >= 128.5 ? 1 : 0);
    return {
      neutral, phase, idle, bar, t, beatPhase,
      kick, bass, slipstream, highSweep, brass, voice, piano, upperAir,
      knockA, knockB, c27, c15, c20, c24,
      profileReveal, profileNoteStep, afterimageA, afterimageB, missingGSlack,
      daylightMirror, daylightNoteStep, harmonyPlanes, codaLoneThread, bleach,
    };
  }

  // ---------------------------------------------------------------------------
  // 13 KINETIC BLOWN-GLASS SCULPTURES (constant stroke count per scene, M/L/C/Q/Z only)
  // ---------------------------------------------------------------------------

  // 1. HARP (14 strokes) — Disciplined 3D hyperbolic optical glass harp & twin-knock acoustic aperture.
  // Ordered non-crossing catenary ribbons + 2 tensioned nodal strings + 2 focal resonance halos + 2 knock shockwaves.
  function sceneHarp(s) {
    const out = [];
    const ang = s.phase * TAU;
    const yaw = 0.14 * sin(ang * 0.55) + (s.c27 - 0.5) * 0.28;
    const pitch = 0.08 * cos(ang * 0.45) + s.bass * 0.10;
    const roll = 0.025 * sin(ang * 0.6);
    const kMax = max(s.knockA, s.knockB);
    const breath = 1 + 0.035 * sin(ang * 0.9) + 0.045 * s.kick + 0.05 * kMax;
    const yCenter = 298;

    // 8 mathematically ordered non-crossing hyperbolic glass catenary ribbons spanning x: 330..1270, y: 102..492.
    const ribCols = ['ice', 'opal', 'pearl', 'ivory', 'ivory', 'pearl', 'opal', 'ice'];
    for (let i = 0; i < 8; i++) {
      const q = (i - 3.5) / 3.5; // -1..1 strictly top-to-bottom
      const isOuter = i === 0 || i === 7;
      const halfW = (470 - abs(q) * 20) * (1 + 0.02 * s.kick);
      const yScale = 204 * breath;
      const zLayer = q * 48;
      // Subtle coherent shock resonance localized around twin knock nodes u=0.30 (A) and u=0.70 (B).
      out.push(makeStroke(
        polyPath(64, u => {
          const x = lerp(-halfW, halfW, u);
          const pinch = 1 - 0.54 * pow(sin(PI * u), 1.32);
          const env = sin(PI * u);
          const gA = Math.exp(-pow((u - 0.30) / 0.11, 2));
          const gB = Math.exp(-pow((u - 0.70) / 0.11, 2));
          const knockRipple =
            (s.knockA > 0.05 ? s.knockA * gA * sin(PI * 5 * u - ang * 7.5) : 0) +
            (s.knockB > 0.05 ? s.knockB * gB * sin(PI * 5 * u + ang * 8.5) : 0);
          const y = q * yScale * pinch + knockRipple * (12.5 * (1 - 0.30 * abs(q))) - 6 * s.voice * env * q;
          const z = zLayer * cos(PI * u) + 34 * env;
          return project3D(x, y, z, yaw, pitch, roll, 1740, CX, yCenter);
        }, false),
        isOuter && kMax > 0.45 ? 'pearl' : ribCols[i],
        isOuter ? (2.65 + 0.35 * max(s.kick, kMax)) : (1.65 + 0.45 * (1 - abs(q) * 0.5) + 0.25 * s.piano),
        clamp(
          (isOuter ? 0.76 : 0.48) +
          0.26 * (0.5 + 0.5 * cos(ang * 1.15 - abs(q) * 2.1)) +
          0.14 * s.piano +
          0.16 * kMax * (1 - abs(q) * 0.4),
          0.28, 0.98
        ),
        s.bleach
      ));
    }

    // 2 taut slightly-raked twin-knock focal harp strings anchored cleanly between the outer hyperbolic frame wings.
    const knockNodes = [
      { nx: -185, k: s.knockA, dir: 1, colCalm: 'ice', colHit: 'pearl' },
      { nx: 185,  k: s.knockB, dir: -1, colCalm: 'pearl', colHit: 'amber' },
    ];
    const frameHalfH = 204 * breath * (1 - 0.54 * pow(sin(PI * 0.30), 1.32)); // Exact outer frame height at u=0.30 / 0.70!
    for (let n = 0; n < 2; n++) {
      const nd = knockNodes[n];
      const struck = nd.k > 0.05;
      const topY = -frameHalfH;
      const botY = frameHalfH;
      out.push(makeStroke(
        polyPath(44, u => {
          const env = sin(PI * u);
          const rake = (u - 0.5) * 18 * nd.dir;
          // Crisp standing harmonic pluck bow when struck; dead-taut optical glass line at rest!
          const pluck = struck
            ? env * nd.k * (26 * nd.dir * sin(PI * u) + 11 * sin(3 * PI * u - ang * 11 * nd.dir))
            : 0;
          const x = nd.nx + rake + pluck;
          const y = lerp(topY, botY, u);
          const z = 24 + (struck ? 16 * nd.k * env : 0);
          return project3D(x, y, z, yaw, pitch, roll, 1740, CX, yCenter);
        }, false),
        struck ? (nd.k > 0.55 ? 'amber' : nd.colHit) : nd.colCalm,
        struck ? (1.85 + 1.45 * pow(nd.k, 0.65)) : 1.55,
        struck ? clamp(0.46 + 0.54 * pow(nd.k, 0.55), 0.4, 1.0) : (0.34 + 0.14 * (0.5 + 0.5 * sin(ang + n * PI))),
        s.bleach
      ));
    }

    // 2 luminous focal resonance halos centered on the twin-knock harmonic nodes:
    // serene calm optical rings in 00_still -> snap & expand radially outward on knockA / knockB!
    for (let n = 0; n < 2; n++) {
      const nd = knockNodes[n];
      const struck = nd.k > 0.05;
      const age = 1 - nd.k; // 0 right at strike -> 0.95 as knock rings out
      const rHalo = struck
        ? lerp(44, 142, pow(age, 0.72))
        : (38 + 3.5 * sin(ang * 1.1 + n * PI) + 5 * s.upperAir);
      out.push(makeStroke(
        polyPath(56, u => {
          const a = u * TAU;
          const x = nd.nx + rHalo * cos(a);
          const y = rHalo * sin(a) * 0.92;
          const z = 26 + 18 * sin(a + ang * 0.45 * nd.dir);
          return project3D(x, y, z, yaw, pitch, roll, 1740, CX, yCenter);
        }, true),
        struck ? (nd.k > 0.55 ? 'amber' : 'pearl') : (n ? 'opal' : 'ice'),
        struck ? (1.8 + 1.2 * pow(nd.k, 0.65)) : 1.75,
        struck ? clamp(0.32 + 0.68 * pow(nd.k, 0.58), 0.25, 1.0) : (0.44 + 0.18 * (0.5 + 0.5 * cos(ang * 1.2 + n * 1.6))),
        s.bleach
      ));
    }

    // 2 outer concentric blown-glass acoustic shockwave ripple rings radiating ahead of the focal halos:
    // strictly l = 0 in calm 00_still (invisible!), blazing expanding concentric ripples on knockA / knockB!
    for (let n = 0; n < 2; n++) {
      const nd = knockNodes[n];
      const struck = nd.k > 0.05;
      const age = 1 - nd.k;
      const rOuter = lerp(80, 196, pow(age, 0.78));
      out.push(makeStroke(
        polyPath(56, u => {
          const a = u * TAU;
          const x = nd.nx + rOuter * cos(a);
          const y = rOuter * sin(a) * 0.92;
          const z = 14 + 22 * cos(a - ang * 0.4 * nd.dir);
          return project3D(x, y, z, yaw, pitch, roll, 1740, CX, yCenter);
        }, true),
        nd.k > 0.55 ? 'ivory' : 'amber',
        1.55 + 0.95 * pow(nd.k, 0.7),
        struck ? clamp(pow(nd.k, 0.72) * 0.90, 0, 0.94) : 0,
        s.bleach
      ));
    }

    return out; // 14 strokes
  }

  // 2. SPIRAL (12 strokes) — B9 Underground: 6 spacious, airy concentric 3D helical blown-glass ribbons
  // split cleanly into 6 bright foreground half-turns + 6 deeply dimmed back-face half-turns (0.22..0.94 depth range).
  function sceneSpiral(s) {
    const out = [];
    const ang = s.phase * TAU;
    const yaw = 0.11 * sin(ang * 0.45) + (s.c27 - 0.5) * 0.18;
    // Negative pitch looks gently downward into the vortex so closer front arcs (z > 0) sit naturally lower & larger.
    const pitch = -0.28 - 0.045 * sin(ang * 0.5) - s.bass * 0.05;
    const roll = -0.03 + 0.04 * cos(ang * 0.45);
    const turns = 6;
    const stepY = 62;
    const y0 = -188;

    function helixRadii(tRev) {
      const f = clamp(tRev / turns, 0, 1);
      const taper = pow(f, 0.88);
      const swell = 1 + 0.035 * sin(f * TAU * 1.2 - ang * 1.4) + 0.035 * s.kick * (1 - f * 0.45);
      const rx = lerp(468, 152, taper) * swell;
      const rz = lerp(132, 52, taper) * (1 + 0.06 * s.bass);
      return [rx, rz];
    }

    // Strokes 0..5: 6 luminous foreground half-turns (z >= 0, parameterized left-to-right for smooth morphs).
    const frontCols = ['ice', 'iris', 'lilac', 'opal', 'ice', 'iris'];
    for (let j = 0; j < turns; j++) {
      const q = j / (turns - 1);
      const wavePulse = 0.5 + 0.5 * cos(q * 4.2 - ang * 1.8);
      out.push(makeStroke(
        polyPath(56, u => {
          const tRev = j + 1.0 - 0.5 * u; // left (j+1) -> right (j+0.5) along front face
          const a = lerp(PI, 0, u);       // cos: -1 -> +1 (L->R), sin >= 0 (FRONT z >= 0)
          const [rx, rz] = helixRadii(tRev);
          const x = rx * cos(a);
          const z = rz * sin(a);
          const y = y0 + tRev * stepY + 4.5 * s.bass * sin(a + ang * 1.1 + q * 2.0);
          return project3D(x, y, z, yaw, pitch, roll, 1680);
        }, false),
        frontCols[j],
        lerp(2.95, 2.05, q) + 0.30 * s.kick,
        clamp(lerp(0.84, 0.66, q) + 0.14 * wavePulse + 0.08 * s.kick, 0.64, 0.94),
        s.bleach
      ));
    }

    // Strokes 6..11: 6 shadow-dimmed receding back-face half-turns (z <= 0, joining front turns seamlessly at L/R edges).
    const backCols = ['iris', 'lilac', 'ice', 'iris', 'lilac', 'opal'];
    for (let j = 0; j < turns; j++) {
      const q = j / (turns - 1);
      const backGlow = 0.5 + 0.5 * sin(ang * 1.3 - q * 3.0);
      out.push(makeStroke(
        polyPath(56, u => {
          const tRev = j + 0.5 * u; // left (j) -> right (j+0.5) along back face
          const a = lerp(PI, TAU, u); // cos: -1 -> +1 (L->R), sin <= 0 (BACK z <= 0)
          const [rx, rz] = helixRadii(tRev);
          const x = rx * cos(a);
          const z = rz * sin(a);
          const y = y0 + tRev * stepY + 3.0 * s.bass * sin(a + ang * 1.1 + q * 2.0);
          return project3D(x, y, z, yaw, pitch, roll, 1680);
        }, false),
        backCols[j],
        lerp(1.52, 1.30, q) + 0.12 * s.highSweep,
        clamp(lerp(0.32, 0.22, q) + 0.05 * backGlow, 0.22, 0.38),
        s.bleach
      ));
    }

    return out; // 12 strokes (6 luminous front + 6 depth-dimmed back = 6 spacious 3D helical ribbons)
  }

  // 3. LOOM (12 strokes) — B17 A Shadow: disciplined counter-passing architectural glass silk weave.
  function sceneLoom(s) {
    const out = [];
    const ang = s.phase * TAU;
    const tilt = -0.08 + 0.08 * sin(ang * 0.55) + (s.c27 - 0.5) * 0.14;
    const cT = cos(tilt), sT = sin(tilt);
    const open = 1 + 0.16 * s.kick + 0.12 * s.c15;
    const warpCols = ['lilac', 'iris', 'jade', 'lilac', 'iris', 'jade'];
    const weftCols = ['ice', 'opal', 'lilac', 'ice', 'opal', 'pearl'];

    // 6 phase-locked forward silk ribbons + 6 anti-symmetric counter-passing silk ribbons (3 crisp woven nodes, ZERO spaghetti).
    for (let j = 0; j < 12; j++) {
      const counter = j >= 6;
      const idx = counter ? j - 6 : j;
      const q = (idx - 2.5) / 2.5; // -1..1 strictly ordered
      const dir = counter ? -1 : 1;
      const col = counter ? weftCols[idx] : warpCols[idx];
      out.push(makeStroke(
        polyPath(64, u => {
          const win = pow(sin(PI * u), 0.72);
          const rx = (u - 0.5) * (1040 + 34 * s.kick);
          // Coherent standing-traveling silk wave with gentle phase lamination (q * 0.26) — silky moiré pleat, zero tangles!
          const sheetWave = sin(u * TAU * 1.5 - dir * ang * 1.65 + q * 0.26);
          const ry = win * (
            q * (78 * open) +
            dir * sheetWave * (54 + 22 * s.highSweep + 18 * s.kick) * (1 - 0.16 * abs(q))
          );
          const px = CX + rx * cT - ry * sT;
          const py = CY + rx * sT + ry * cT;
          return [px, py];
        }, false),
        col,
        1.7 + 0.8 * (1 - abs(q) * 0.5) + 0.3 * s.kick,
        0.52 + 0.34 * (0.5 + 0.5 * cos(q * 2.8 + dir * ang * 1.9)) + 0.12 * s.slipstream,
        s.bleach
      ));
    }

    return out; // 12 strokes
  }

  // 4. TORUS (12 strokes) — B33 The Pact: silky high-resolution 3D geometric torus-lotus knot.
  function sceneTorus(s) {
    const out = [];
    const ang = s.phase * TAU;
    const yaw = 0.34 * sin(ang * 0.65) + (s.c27 - 0.5) * 0.48;
    const pitch = 0.24 * sin(ang * 0.55) + s.bass * 0.16;
    const roll = -0.10 + 0.12 * cos(ang * 0.55) + (s.c15 - 0.5) * 0.12;
    const pulse = 1 + 0.08 * s.kick + 0.06 * s.brass;

    // 6 braided 3D (2, 3) torus-knot glass cables sampled at 216 steps for melted-glass smoothness with ZERO faceting.
    const cableCols = ['jade', 'ice', 'iris', 'opal', 'jade', 'pearl'];
    for (let j = 0; j < 6; j++) {
      const q = (j - 2.5) / 2.5;
      const majorR = (242 + q * 22) * pulse;
      const minorR = (76 + 16 * s.highSweep + 12 * s.kick) * (1 - 0.08 * abs(q));
      out.push(makeStroke(
        polyPath(216, u => {
          const a = u * TAU;
          const warp = 3 * a + ang * 1.35 + q * 0.48;
          const r = majorR + minorR * cos(warp);
          const spin = 2 * a + ang * 0.45;
          const x = r * cos(spin) * 1.28;
          const y = r * sin(spin) * 0.54;
          const z = minorR * 0.92 * sin(warp) + q * 18;
          return project3D(x, y, z, yaw, pitch, roll, 1650);
        }, true),
        cableCols[j],
        2.0 + 0.65 * (1 - abs(q) * 0.5) + 0.35 * s.kick,
        0.58 + 0.30 * (0.5 + 0.5 * cos(q * 2.4 + ang * 1.5)) + 0.10 * s.kick,
        s.bleach
      ));
    }

    // 4 blooming lotus-petal meridian rings sampled at 144 steps opening radially on kick & brass.
    const petalCols = ['ice', 'jade', 'iris', 'lilac'];
    for (let k = 0; k < 4; k++) {
      const a0 = k * (PI / 4) + ang * 0.35;
      const rx = 330 + 22 * s.brass + 16 * s.kick;
      const ry = 132 + 14 * s.highSweep;
      out.push(makeStroke(
        polyPath(144, u => {
          const a = u * TAU + ang * 0.25 * (k % 2 ? -1 : 1);
          const bloom = 1 + 0.12 * pow(0.5 + 0.5 * cos(6 * a - ang * 2 + k), 1.4) * (0.5 + s.kick);
          const px = rx * bloom * cos(a);
          const py = ry * bloom * sin(a);
          const pz = 68 * sin(3 * a + ang + k);
          return project3D(px, py, pz, yaw * 0.8 + 0.18 * sin(a0), pitch * 0.7 + 0.10 * k, roll, 1650);
        }, true),
        petalCols[k],
        1.7 + 0.45 * s.brass,
        0.48 + 0.34 * (0.5 + 0.5 * sin(ang * 1.8 - k * 1.4)) + 0.14 * s.brass,
        s.bleach
      ));
    }

    // 2 wide widescreen orbital horizon rings sampled at 120 steps framing the knot.
    const haloCols = ['opal', 'pearl'];
    for (let h = 0; h < 2; h++) {
      const rx = 475 + h * 24 + 14 * s.kick;
      const ry = 152 - h * 18;
      out.push(makeStroke(
        polyPath(120, u => {
          const a = u * TAU + ang * 0.3 * (h ? -1 : 1);
          return project3D(rx * cos(a), ry * sin(a) * 0.58, 125 * sin(a), yaw * 0.5 + (h ? 0.16 : -0.16), 0.24 + h * 0.08, roll * 0.45, 1650);
        }, true),
        haloCols[h],
        1.65 + 0.35 * s.upperAir,
        0.46 + 0.28 * (0.5 + 0.5 * cos(ang + h * PI)) + 0.16 * s.upperAir,
        s.bleach
      ));
    }

    return out; // 12 strokes
  }

  // 5. CURRENT (10 strokes) — B49 Undertow: disciplined, phase-locked parallel laminar water-air streamlines
  // tilted gracefully at -13 deg with unified aerodynamic spindle taper, pierced smoothly by 2 radiant amber/pearl 3/16 velocity ribbons.
  function sceneCurrent(s) {
    const out = [];
    const ang = s.phase * TAU;
    const tilt = -0.227 + 0.032 * sin(ang * 0.48) + (s.c27 - 0.5) * 0.09; // ~ -13 deg diagonal laminar current
    const cT = cos(tilt), sT = sin(tilt);
    const halfW = 532 + 20 * s.kick;
    const laneSpread = 136 + 12 * s.kick + 10 * s.highSweep;
    const waveAmp = 34 + 14 * s.highSweep + 10 * s.kick;
    const cyCur = 296;

    // 10 strictly ordered bottom-to-top lanes (higher index = higher on screen for #27 High Sweep & #46 Upper Air solos):
    // 8 laminar ice / opal / jade water-air sheets + 2 radiant amber / pearl 3/16 velocity pulse ribbons.
    const laneCols = ['ice', 'opal', 'jade', 'amber', 'ice', 'opal', 'pearl', 'jade', 'ice', 'opal'];
    for (let i = 0; i < 10; i++) {
      const q = (4.5 - i) / 4.5; // +1 bottom -> -1 top (strictly monotonic, ZERO crossing spaghetti!)
      const col = laneCols[i];
      const isPulse = col === 'amber' || col === 'pearl';
      const pulseSign = col === 'amber' ? 1 : -1;
      out.push(makeStroke(
        polyPath(68, u => {
          const rx = (u - 0.5) * 2 * halfW;
          // Unified sleek aerodynamic spindle taper at both ends (zero jagged or clipped tips!).
          const taper = 0.08 + 0.92 * pow(sin(PI * u), 0.76);
          // Single coherent phase-locked laminar wave shared across all sheets (dy/dq > 0 everywhere!).
          const laminarWave = sin(u * TAU * 1.25 - ang * 1.75 + q * 0.22);
          // High-contrast radiant 3/16 velocity pulse gliding strictly within its own laminar corridor.
          const pulse316 = isPulse
            ? pow(sin(PI * u), 1.15) * (5.5 + 6.5 * s.slipstream) * sin(u * TAU * 2.0 - ang * 3.0 + (pulseSign > 0 ? 0 : PI))
            : 0;
          const ry = taper * (q * laneSpread + laminarWave * waveAmp * (1 - 0.14 * abs(q))) + pulse316;
          return [CX + rx * cT - ry * sT, cyCur + rx * sT + ry * cT];
        }, false),
        col,
        isPulse ? (2.55 + 0.45 * s.slipstream) : (1.60 + 0.55 * (1 - abs(q) * 0.45) + 0.25 * s.kick),
        isPulse
          ? clamp(0.76 + 0.16 * (0.5 + 0.5 * sin(ang * 2.8 + pulseSign)) + 0.14 * s.slipstream, 0.68, 0.98)
          : clamp(0.46 + 0.28 * (0.5 + 0.5 * cos(q * 2.6 - ang * 1.75)) + 0.14 * s.highSweep, 0.34, 0.88),
        s.bleach
      ));
    }

    return out; // 10 strokes (8 phase-locked laminar sheets + 2 radiant 3/16 velocity pulse ribbons)
  }

  // 6. CANOPY (12 strokes) — B65 Further Down & B73 Still Air: weightless monumental suspended glass vaults.
  // All 12 strokes are strictly open left-to-right curves aligned top-to-bottom for silky zero-kink morph into eurydice.
  function sceneCanopy(s) {
    const out = [];
    const ang = s.phase * TAU;
    const yaw = 0.18 * sin(ang * 0.40) + (s.c27 - 0.5) * 0.34;
    const pitch = 0.14 * cos(ang * 0.36) + s.bass * 0.14;
    const roll = 0.04 * sin(ang * 0.48);

    // Strokes 0..5: 6 wide vaulted upper cathedral canopy ribs floating serenely in still air (top-to-bottom, left-to-right).
    const upperCols = ['lilac', 'rose', 'iris', 'pearl', 'ice', 'lilac'];
    for (let j = 0; j < 6; j++) {
      const q = j / 5; // 0 highest outer vault -> 1 inner low vault
      const span = lerp(542, 348, q) + 16 * s.upperAir;
      const apex = lerp(-216, -68, q) - 16 * s.upperAir - 10 * s.voice;
      const baseY = lerp(82, 24, q);
      const zDepth = lerp(-112, 112, q);
      out.push(makeStroke(
        polyPath(56, u => {
          const x = lerp(-span, span, u);
          const dome = sin(PI * u);
          const breath = 6 * sin(ang * 0.85 + j * 0.55) * dome * (0.5 + 0.5 * s.upperAir);
          const y = lerp(baseY, apex, pow(dome, 0.88)) + breath;
          const z = zDepth + 40 * cos(PI * u + ang * 0.45);
          return project3D(x, y, z, yaw, pitch, roll, 1080);
        }, false),
        upperCols[j],
        1.85 + 0.72 * (1 - q * 0.4) + 0.28 * s.upperAir,
        0.54 + 0.30 * (0.5 + 0.5 * cos(ang * 1.05 - q * 2.9)) + 0.14 * s.upperAir,
        s.bleach
      ));
    }

    // Strokes 6..9: 4 mirrored weightless suspended lower catenary reflections (left-to-right).
    const lowerCols = ['ice', 'iris', 'pearl', 'rose'];
    for (let j = 0; j < 4; j++) {
      const q = j / 3;
      const span = lerp(486, 318, q);
      const dip = lerp(206, 94, q) + 14 * s.bass;
      const edgeY = lerp(44, 22, q);
      out.push(makeStroke(
        polyPath(52, u => {
          const x = lerp(-span, span, u);
          const cat = pow(sin(PI * u), 0.92);
          const breath = 5 * cos(ang * 0.8 + j * 0.7) * cat * (0.4 + s.piano);
          const y = lerp(edgeY, dip, cat) + breath;
          const z = lerp(86, -86, q) + 28 * sin(PI * u + ang * 0.5);
          return project3D(x, y, z, yaw, pitch, roll, 1080);
        }, false),
        lowerCols[j],
        1.65 + 0.45 * (1 - q * 0.4) + 0.25 * s.piano,
        0.46 + 0.28 * (0.5 + 0.5 * sin(ang * 1.15 + j * 1.3)) + 0.16 * s.piano,
        s.bleach
      ));
    }

    // Strokes 10..11: 2 open weightless central horizon crescent arcs (strictly left-to-right, ZERO closed-loop morph kinks!).
    for (let h = 0; h < 2; h++) {
      const sgn = h ? 1 : -1;
      const span = 290 - h * 46 + 14 * s.voice;
      const bow = sgn * (52 - h * 10 + 8 * s.upperAir);
      out.push(makeStroke(
        polyPath(48, u => {
          const x = lerp(-span, span, u);
          const env = sin(PI * u);
          const y = sgn * 8 + bow * pow(env, 0.9);
          const z = 48 * cos(PI * u + ang * 0.55 + h * PI);
          return project3D(x, y, z, yaw, pitch + 0.12, roll, 1080);
        }, false),
        h ? 'pearl' : 'iris',
        1.75 + 0.35 * s.voice,
        0.52 + 0.30 * (0.5 + 0.5 * cos(ang * 1.2 + h * 1.8)) + 0.14 * s.voice,
        s.bleach
      ));
    }

    return out; // 12 strokes
  }

  // 7. EURYDICE (11 strokes) — B89 / 2:51: HIGH-FASHION 32-DEG UPTURNED CLASSICAL PROFILE + 9 ANCHORED SILK TRESSES!
  // Sculpted directly from eurydice-cover.png in molten ivory/amber rim + clustered rose/pearl/amber silk tresses (strictly y:58..496).
  // Strokes 0..8 are strictly left-to-right, top-to-bottom open silk tresses anchored directly onto the profile/temple curve
  // (x_start: 578..715, ZERO 40px cheek gap!), aligned with canopy 0..7 for silky < 12-deg zero-kink tubeMorph!
  function sceneEurydice(s) {
    const out = [];
    const ang = s.phase * TAU;
    const rev = s.neutral ? 0.92 : clamp(0.48 + 0.52 * max(s.profileReveal, s.voice * 0.85, s.idle ? 0.78 : 0.42), 0.40, 1);
    const step = s.neutral ? 2.2 : s.profileNoteStep;
    const breathY = 2.4 * sin(ang * 0.85) - 3.4 * s.voice;
    const breathX = 1.6 * cos(ang * 0.65);
    const drift = 1 + 0.20 * s.voice + 0.14 * s.upperAir;

    // Centered horizontally across both 1600px desktop and 720px portrait phone (-68px shift).
    function fx(x) { return x - 68 + breathX; }
    function fy(y) { return y + breathY; }

    // Lush, billowing windswept silk S-wave anchored strictly ON the profile contour at u=0.
    function silkTress(x0, y0, c1x, c1y, c2x, c2y, x1, y1, waveAmp, waveFreq, ph) {
      return polyPath(52, u => {
        const g = 1 - u;
        const bx = g * g * g * x0 + 3 * g * g * u * c1x + 3 * g * u * u * c2x + u * u * u * x1;
        const by = g * g * g * y0 + 3 * g * g * u * c1y + 3 * g * u * u * c2y + u * u * u * y1;
        const free = pow(u, 1.55);
        const w1 = sin(u * TAU * waveFreq - ang * (1.05 + 0.12 * waveFreq) + ph);
        const w2 = cos(u * TAU * (waveFreq * 1.35) - ang * 1.32 + ph * 1.1);
        const y = by + free * drift * (waveAmp * w1 + waveAmp * 0.22 * w2);
        return [fx(bx), fy(y)];
      }, false);
    }

    // Strokes 0..8: 9 luminous billowing silk tresses (rose / pearl / amber), EVERY strand anchored
    // strictly ON the actual crown, forehead, temple, jaw, or arched throat contour (ZERO detached
    // cheek/mouth floating starts, ZERO slashing brow elbow, genuine sweeping S-wave silk!).
    const tresses = [
      // [x0, y0, c1x, c1y, c2x, c2y, x1, y1, amp, freq, ph, color, width, baseLum, stepThresh]
      // Upper crown billowing cascade (sweeping upward-right in lush braided S-curves)
      [742,  82,  892,  34, 1086, 134, 1326,  64, 14, 1.05, 0.0, 'rose',  2.55, 0.78, 0.0], // 0: hero crown crest
      [702,  96,  858,  52, 1038, 152, 1244,  92, 15, 1.08, 0.3, 'pearl', 1.78, 0.56, 0.4], // 1: crown inner companion
      [660, 118,  824,  76, 1020, 178, 1296, 126, 16, 1.12, 0.8, 'amber', 2.28, 0.72, 0.8], // 2: upper forehead amber silk
      [626, 145,  786, 110,  966, 206, 1164, 166, 14, 1.06, 1.2, 'rose',  1.42, 0.46, 1.1], // 3: temple gossamer veil
      // Mid-billow silk waves lifting gracefully off upper temple/brow (leaving cheek/lips pure obsidian!)
      [604, 172,  796, 148, 1022, 238, 1318, 198, 17, 1.14, 1.7, 'rose',  2.42, 0.72, 1.4], // 4: soaring brow-tress ribbon
      [604, 172,  774, 186,  984, 264, 1212, 238, 14, 1.08, 2.2, 'pearl', 1.52, 0.50, 1.7], // 5: nestled secondary veil
      // Lower sweeping silk tresses anchored cleanly onto the lifted jawline & arched throat
      [598, 336,  778, 378, 1026, 294, 1298, 316, 16, 1.10, 2.7, 'amber', 2.40, 0.76, 2.0], // 6: iconic jawline molten amber thread
      [624, 374,  792, 412,  998, 344, 1218, 366, 14, 1.04, 3.2, 'rose',  1.88, 0.58, 2.3], // 7: upper throat rose ribbon
      [656, 422,  796, 456,  948, 408, 1094, 434, 11, 1.00, 3.6, 'pearl', 1.32, 0.44, 2.6], // 8: fine tapered lower throat echo
    ];

    for (let i = 0; i < tresses.length; i++) {
      const [x0, y0, c1x, c1y, c2x, c2y, x1, y1, amp, freq, ph, col, w, baseL, thr] = tresses[i];
      const waveGlow = 0.5 + 0.5 * sin(ang * 1.25 - i * 0.48);
      const stepBoost = 0.14 * smoothstep(thr - 0.5, thr + 0.45, step);
      const isKey = i === 0 || i === 2 || i === 4 || i === 6;
      out.push(makeStroke(
        silkTress(x0, y0, c1x, c1y, c2x, c2y, x1, y1, amp, freq, ph),
        col,
        w + (isKey ? 0.18 * s.voice : 0.10 * s.voice),
        clamp((baseL + 0.16 * waveGlow + stepBoost) * rev, 0.36, 0.94),
        s.bleach
      ));
    }

    // Stroke 9: Secondary luminous molten-gold upper crown wind-crest (ZERO diagonal brow slash!).
    // Flows smoothly off crown-forehead junction (682, 106) into an airy upper harmonic ribbon.
    out.push(makeStroke(
      silkTress(682, 106, 852, 46, 1062, 148, 1272, 86, 14, 1.06, 0.55),
      'amber',
      1.62 + 0.18 * s.voice,
      clamp((0.64 + 0.18 * s.voice) * rev, 0.38, 0.88),
      s.bleach
    ));

    // Stroke 10: MOLTEN IVORY RAPTUROUSLY UPTURNED (~32-DEG) FEMININE PROFILE RIM (strictly y: 74..486).
    // Tilted gracefully skyward toward the left backlight (matching eurydice-cover.png):
    // Crown (742,82) -> sloping forehead (626,145) -> brow (604,172) -> delicate nose bridge (590,192)
    // -> slender upturned nose tip (542,216, LEFTMOST!) -> short philtrum (560,238)
    // -> gently parted upper lip (546,254) / breath cleft (560,266) / lower lip (550,280)
    // -> crisp concave mentolabial hollow (568,295) -> lifted upturned petite chin (556,312)
    // -> graceful sweeping jawline (598,336) -> long arched concave throat (656,422) -> (712,486).
    const pD =
      'M' + pt(fx(742), fy(82)) +
      'C' + pt(fx(696), fy(88)) + ' ' + pt(fx(652), fy(112)) + ' ' + pt(fx(626), fy(145)) +
      'C' + pt(fx(614), fy(158)) + ' ' + pt(fx(608), fy(165)) + ' ' + pt(fx(604), fy(172)) +
      'C' + pt(fx(598), fy(180)) + ' ' + pt(fx(596), fy(186)) + ' ' + pt(fx(590), fy(192)) +
      'C' + pt(fx(576), fy(204)) + ' ' + pt(fx(554), fy(209)) + ' ' + pt(fx(542), fy(216)) +
      'C' + pt(fx(540), fy(222)) + ' ' + pt(fx(552), fy(231)) + ' ' + pt(fx(560), fy(238)) +
      'C' + pt(fx(560), fy(244)) + ' ' + pt(fx(550), fy(248)) + ' ' + pt(fx(546), fy(254)) +
      'C' + pt(fx(545), fy(259)) + ' ' + pt(fx(554), fy(263)) + ' ' + pt(fx(560), fy(266)) +
      'C' + pt(fx(556), fy(271)) + ' ' + pt(fx(548), fy(274)) + ' ' + pt(fx(550), fy(280)) +
      'C' + pt(fx(553), fy(286)) + ' ' + pt(fx(568), fy(289)) + ' ' + pt(fx(568), fy(295)) +
      'C' + pt(fx(568), fy(301)) + ' ' + pt(fx(556), fy(305)) + ' ' + pt(fx(556), fy(312)) +
      'C' + pt(fx(556), fy(323)) + ' ' + pt(fx(574), fy(331)) + ' ' + pt(fx(598), fy(336)) +
      'C' + pt(fx(624), fy(344)) + ' ' + pt(fx(642), fy(386)) + ' ' + pt(fx(656), fy(422)) +
      'C' + pt(fx(670), fy(452)) + ' ' + pt(fx(688), fy(472)) + ' ' + pt(fx(712), fy(486));
    out.push(makeStroke(pD, 'ivory', 3.15 + 0.25 * s.voice, clamp((0.92 + 0.08 * s.voice) * rev, 0.45, 1.0), s.bleach));

    return out; // 11 strokes (10 contour-anchored billowing silk tresses + 1 upturned molten ivory profile)
  }

  // 8. WINGS (12 strokes) — B97 The Ascent: soaring cathedral glass wings tangentially docked into ONE slender central light-spine!
  function sceneWings(s) {
    const out = [];
    const ang = s.phase * TAU;
    const flap = sin(ang * 1.15) * (0.16 + 0.09 * s.kick) + 0.11 * s.highSweep;
    const rise = -8 * s.voice - 6 * s.kick;
    const wingCols = ['amber', 'lilac', 'ice', 'pearl', 'amber'];

    // 5 paired left + right soaring wing arcs (10 strokes), every arc docking TANGENTIALLY (rootX = c1x = CX)
    // into the central glass quill at x = 800 with ZERO hollow center pod and ZERO blunt X-piercing stubs!
    for (let side = -1; side <= 1; side += 2) {
      for (let i = 0; i < 5; i++) {
        const q = i / 4; // 0 outermost soaring pinion -> 1 lower inner cathedral wing arc
        const span = lerp(540, 316, q) + 14 * s.kick;
        const rootY = lerp(296, 438, q) + rise * 0.35;
        const c1y = lerp(170, 356, q) - flap * lerp(22, 8, q) + rise * 0.6;
        const c2x = CX + side * lerp(266, 162, q);
        const c2y = lerp(96, 312, q) - flap * lerp(48, 18, q) + rise;
        const tipX = CX + side * span;
        const tipY = lerp(108, 350, q) - flap * lerp(52, 18, q) + rise;
        const d =
          'M' + pt(CX, rootY) +
          'C' + pt(CX, c1y) + ' ' + pt(c2x, c2y) + ' ' + pt(tipX, tipY);
        out.push(makeStroke(
          d,
          wingCols[i],
          2.85 - q * 0.85 + 0.32 * s.kick,
          0.56 + 0.32 * (0.5 + 0.5 * cos(ang * 1.6 - i * 0.65)) + 0.12 * s.highSweep,
          s.bleach
        ));
      }
    }

    // Strokes 10..11: ONE slender vertical double-tapered central glass light-spine on x = 800 (y: 485 -> 75),
    // formed by a razor-fine full-height needle quill + coaxial glowing inner chest core (ZERO beetle pod!).
    const spineYBot = 485 + rise * 0.3;
    const spineYTop = 75 + rise * 0.4;
    out.push(makeStroke(
      'M' + pt(CX, spineYBot) + 'L' + pt(CX, spineYTop),
      'ivory',
      1.55 + 0.20 * s.upperAir,
      clamp(0.76 + 0.18 * s.upperAir + 0.06 * sin(ang * 1.8), 0.55, 0.98),
      s.bleach
    ));
    out.push(makeStroke(
      'M' + pt(CX, 412 + rise * 0.35) + 'L' + pt(CX, 152 + rise * 0.4),
      'amber',
      2.95 + 0.35 * s.voice,
      clamp(0.84 + 0.14 * s.voice + 0.06 * cos(ang * 1.6), 0.65, 1.0),
      s.bleach
    ));

    return out; // 12 strokes (10 tangentially docked wing ribs + 1 coaxial double-tapered central glass quill)
  }

  // 9. RUPTURE (10 strokes) — B105 The Turn (3:20-3:27) & B107 Afterimage (3:28-3:31)
  // 3:20-3:27 (pre-Afterimage): tragic architectural shattered-vault crystalline collapse (strokes 0..8, pure arctic ice/frost/iris)
  //   sheared violently along an asymmetric diagonal fault chasm (x~760..860) + relentless cyan 4/4 floor pulse line (stroke 9, y=520).
  // 3:27.75-3:32.08 (Afterimage): STRICTLY TWO luminous lilac/ice arcs (strokes 0..1, x:420..1180) sagging +118 SVG units
  //   under missingGSlack with ZERO 3rd arc (strokes 2..8 strictly l=0) + floor pulse wire (stroke 9, y=520).
  function sceneRupture(s) {
    const out = [];
    const ang = s.phase * TAU;
    const slack = s.missingGSlack;
    const slackCurve = slack * slack * (3 - 2 * slack);
    const hasAfterimage = s.afterimageA >= 0.01 || s.afterimageB >= 0.01;
    // Distinguish live rupture playback (>= B100 / >= 190s / active afterimage or slack) from neutral tubeMorph prepare poses.
    const live = !s.neutral && !s.idle && (s.bar >= 100 || s.t >= 190 || hasAfterimage || slack > 0);
    const postAfterimage = live && s.t > 212.0 && !hasAfterimage;
    const preFade = live ? (1 - smoothstep(206.6, 207.42, s.t)) : 1;
    const trem = 2.6 * s.kick * sin(ang * 5.2);

    // Helper: cubic Bezier arch fragment with optional crisp obtuse crystalline shear bevel.
    function shearedArch(p0, p1, p2, p3, bevelStart, bevelEnd) {
      let d = '';
      if (bevelStart) d += 'M' + pt(bevelStart[0], bevelStart[1]) + 'L' + pt(p0[0], p0[1]);
      else d += 'M' + pt(p0[0], p0[1]);
      d += 'C' + pt(p1[0], p1[1]) + ' ' + pt(p2[0], p2[1]) + ' ' + pt(p3[0], p3[1]);
      if (bevelEnd) d += 'L' + pt(bevelEnd[0], bevelEnd[1]);
      return d;
    }

    if (hasAfterimage) {
      // Stroke 0: AFTERIMAGE ARC A (x: 420..1180) — taut lilac arch (mid y=178) -> sags +119px into limp catenary (mid y=297)!
      const arcAEndY = 218 + 24 * slackCurve;
      const arcAL = s.afterimageA * lerp(0.95, 0.21, slackCurve);
      const arcAWobble = (1 - slackCurve) * (4.2 * sin(ang * 2.2));
      out.push(makeStroke(
        polyPath(36, u => {
          const x = lerp(420, 1180, u);
          const arch = -40 * sin(PI * u) * (1 - slackCurve);
          const catenary = 55 * pow(sin(PI * u), 1.25) * slackCurve;
          const y = arcAEndY + arch + catenary + arcAWobble * sin(PI * u);
          return [x, y];
        }, false),
        slackCurve > 0.55 ? 'ice' : 'lilac',
        lerp(3.15, 2.05, slackCurve),
        arcAL,
        s.bleach
      ));

      // Stroke 1: AFTERIMAGE ARC B (x: 420..1180) — taut ice arch (mid y=258) -> sags +117px into limp catenary (mid y=375),
      // leaving 145px of empty pitch-black void above the y=520 floor wire where the 3rd arc NEVER appears!
      const arcBEndY = 294 + 24 * slackCurve;
      const arcBL = s.afterimageB * lerp(0.92, 0.17, slackCurve);
      const arcBWobble = (1 - slackCurve) * (3.8 * cos(ang * 2.0));
      out.push(makeStroke(
        polyPath(36, u => {
          const x = lerp(420, 1180, u);
          const arch = -36 * sin(PI * u) * (1 - slackCurve);
          const catenary = 57 * pow(sin(PI * u), 1.28) * slackCurve;
          const y = arcBEndY + arch + catenary + arcBWobble * sin(PI * u);
          return [x, y];
        }, false),
        'ice',
        lerp(2.95, 1.85, slackCurve),
        arcBL,
        s.bleach
      ));

      // Strokes 2..8: strictly silent (l = 0) during Afterimage so ZERO 3rd arc or shard can appear!
      for (let i = 2; i <= 8; i++) {
        out.push(makeStroke('M800 300L801 300', 'ice', 1.5, 0, s.bleach));
      }
    } else {
      const shardMul = postAfterimage ? 0 : preFade;
      const kickSpec = 0.08 * s.kick;
      // Left Vault Half (strokes 0..3): 4 sleek curved-then-sheared blown-glass arch fragments sweeping upward from
      // (292..428, 424..352) and snapping cleanly along the diagonal fault line (x~686..770) in arctic frost/ice/iris.
      out.push(makeStroke(
        shearedArch([292, 418], [392, 192 - trem], [562, 108 + trem * 0.5], [744, 100 - trem * 0.5], null, [768, 136 - trem * 0.4]),
        'frost',
        2.85 + 0.25 * s.kick,
        (0.84 + kickSpec) * shardMul,
        s.bleach
      ));
      out.push(makeStroke(
        shearedArch([336, 380], [436, 216 + trem * 0.5], [580, 162 - trem * 0.5], [722, 168 + trem * 0.4], null, [744, 200 + trem * 0.4]),
        'ice',
        2.35 + 0.22 * s.kick,
        (0.72 + kickSpec) * shardMul,
        s.bleach
      ));
      out.push(makeStroke(
        shearedArch([384, 352], [488, 252 - trem * 0.4], [598, 232 + trem * 0.4], [702, 238 - trem * 0.3], null, null),
        'iris',
        1.95 + 0.18 * s.kick,
        (0.58 + kickSpec * 0.8) * shardMul,
        s.bleach
      ));
      out.push(makeStroke(
        shearedArch([428, 424], [524, 356 + trem * 0.3], [608, 326 - trem * 0.3], [686, 318 + trem * 0.3], null, null),
        'ice',
        1.65 + 0.15 * s.kick,
        (0.50 + kickSpec * 0.7) * shardMul,
        s.bleach
      ));

      // Right Vault Half (strokes 4..7): 4 asymmetrically dropped & tilted sheared counter-arch splinters
      // falling lower and rightward across the dark chasm (x~836..1288).
      out.push(makeStroke(
        shearedArch([878, 168 + trem * 0.5], [1056, 210 - trem * 0.5], [1196, 304 + trem * 0.4], [1288, 442], [854, 134 + trem * 0.4], null),
        'frost',
        2.75 + 0.25 * s.kick,
        (0.82 + kickSpec) * shardMul,
        s.bleach
      ));
      out.push(makeStroke(
        shearedArch([858, 244 - trem * 0.4], [1022, 268 + trem * 0.4], [1158, 338 - trem * 0.3], [1248, 422], [836, 216 - trem * 0.4], null),
        'ice',
        2.25 + 0.20 * s.kick,
        (0.70 + kickSpec) * shardMul,
        s.bleach
      ));
      out.push(makeStroke(
        shearedArch([840, 294 + trem * 0.3], [996, 318 - trem * 0.3], [1124, 376 + trem * 0.3], [1204, 436], null, null),
        'iris',
        1.90 + 0.18 * s.kick,
        (0.56 + kickSpec * 0.8) * shardMul,
        s.bleach
      ));
      out.push(makeStroke(
        shearedArch([876, 376 - trem * 0.3], [1004, 404 + trem * 0.3], [1092, 438 - trem * 0.2], [1152, 468], null, null),
        'ice',
        1.60 + 0.15 * s.kick,
        (0.48 + kickSpec * 0.7) * shardMul,
        s.bleach
      ));

      // Stroke 8: Slender diagonal crystalline cleavage flash sliver suspended in the dark fault chasm.
      out.push(makeStroke(
        shearedArch([824, 96 - trem * 0.5], [806, 188 + trem * 0.4], [784, 282 - trem * 0.4], [762, 374 + trem * 0.5], null, null),
        'frost',
        1.75 + 0.25 * s.kick,
        clamp((0.84 + 0.08 * s.kick) * shardMul, 0, 0.88),
        s.bleach
      ));
    }

    // Stroke 9: RELENTLESS 4/4 BOTTOM PULSE FLOOR WIRE (y = 520).
    const pulse44 = pow(max(0, 1 - s.beatPhase * 2.6), 2);
    const floorKick = max(s.kick, pulse44 * 0.85);
    out.push(makeStroke(
      polyPath(40, u => {
        const x = lerp(260, 1340, u);
        const env = sin(PI * u);
        const throb = env * (6 + 14 * floorKick) * sin(u * TAU * 4 - ang * 4.5);
        return [x, 520 + throb * 0.45];
      }, false),
      'ice',
      1.85 + 1.05 * floorKick,
      live ? (0.28 + 0.56 * floorKick) : 0.64,
      s.bleach
    ));

    return out; // 10 strokes
  }

  // 10. MONOLITH (12 strokes) — B113 Stone: architectural dark-brass glass ribs.
  function sceneMonolith(s) {
    const out = [];
    const ang = s.phase * TAU;
    const yaw = 0.22 * sin(ang * 0.48) + (s.c27 - 0.5) * 0.38;
    const pitch = 0.12 * cos(ang * 0.4) + s.bass * 0.12;
    const roll = 0.03 * sin(ang * 0.5);
    const weight = 1 + 0.09 * s.brass + 0.06 * s.kick;
    const ribCols = ['amber', 'iris', 'pearl', 'amber', 'amber', 'pearl', 'iris', 'amber'];

    // 8 tall sculptural dark-brass / stone glass ribs arranged across 3D cathedral depth.
    for (let j = 0; j < 8; j++) {
      const q = (j - 3.5) / 3.5; // -1..1
      const xBase = q * 440 * weight;
      const zDepth = -82 * cos(q * PI * 0.8) + 32 * sin(ang * 0.7 + j);
      const topY = -182 + 28 * abs(q) - 10 * s.brass;
      const botY = 186 - 20 * abs(q) + 10 * s.kick;
      const bow = -q * (38 + 18 * s.c20);
      out.push(makeStroke(
        polyPath(28, u => {
          const y = lerp(topY, botY, u);
          const arch = sin(PI * u);
          const x = xBase + bow * arch;
          const z = zDepth + 36 * arch;
          return project3D(x, y, z, yaw, pitch, roll, 1650);
        }, false),
        ribCols[j],
        2.15 + 0.8 * (1 - abs(q) * 0.45) + 0.35 * s.brass,
        0.54 + 0.30 * (0.5 + 0.5 * cos(q * 2.5 - ang * 1.2)) + 0.14 * s.brass,
        s.bleach
      ));
    }

    // 4 heavy horizontal entablature / stone lintel cross-beams.
    const beamY = [-152, -48, 58, 164];
    const beamCols = ['pearl', 'amber', 'iris', 'amber'];
    for (let b = 0; b < 4; b++) {
      const span = 468 - abs(b - 1.5) * 38 + 14 * s.kick;
      const zB = (b % 2 ? 46 : -46);
      out.push(makeStroke(
        polyPath(40, u => {
          const x = lerp(-span, span, u);
          const y = beamY[b] + (10 + 4 * s.bass) * sin(PI * u) * (b < 2 ? -1 : 1);
          const z = zB + 24 * cos(PI * u);
          return project3D(x, y, z, yaw, pitch, roll, 1650);
        }, false),
        beamCols[b],
        2.0 + 0.45 * s.brass,
        0.50 + 0.28 * (0.5 + 0.5 * sin(ang * 1.1 + b * 1.3)) + 0.16 * s.brass,
        s.bleach
      ));
    }

    return out; // 12 strokes
  }

  // 11. DAYLIGHT (12 strokes) — B129 / 4:08-4:21: BLINDING CALCIFIED CATHEDRAL PRISM RAYS
  // PARTED AROUND A CONSPICUOUSLY EMPTY HOLLOW CENTER VOID (x: 680..920, y: 120..480)!
  // STRICTLY ivory / pearl / amber ONLY (ZERO violet, ZERO iris, ZERO lilac, ZERO ice, ZERO face)!
  function sceneDaylight(s) {
    const out = [];
    const ang = s.phase * TAU;
    const rad = s.neutral ? 0.88 : clamp(0.56 + 0.44 * max(s.daylightMirror, s.brass, s.upperAir), 0.45, 1);
    const stepPulse = 0.08 * sin(s.daylightNoteStep * PI);
    const shimmer = 12 * s.kick + 10 * s.upperAir;
    const cols = ['ivory', 'pearl', 'amber', 'ivory', 'pearl'];

    // 5 left parted cathedral prism rays / silk curtains (strictly x <= 658 so x:680..920 stays 100% HOLLOW!).
    for (let i = 0; i < 5; i++) {
      const q = i / 4; // 0 innermost edge of hollow -> 1 outermost cathedral wall
      const xTop = lerp(632, 248, q);
      const xBot = lerp(642, 224, q);
      // Bows smoothly OUTWARD (leftward) away from the empty center void around y = 305!
      const partBow = lerp(-76, -24, q) - 12 * sin(ang * 0.8 + i * 0.7) - shimmer * 0.55;
      const yTop = lerp(66, 98, q);
      const yBot = lerp(528, 508, q);
      out.push(makeStroke(
        polyPath(44, u => {
          const env = sin(PI * u);
          const wave = 3.5 * sin(u * TAU * 1.2 - ang * 1.1 + i * 0.8) * env;
          const x = min(656, lerp(xTop, xBot, u) + partBow * env + wave);
          const y = lerp(yTop, yBot, u);
          return [x, y];
        }, false),
        cols[i],
        2.95 - q * 0.9 + 0.3 * s.kick,
        clamp((0.68 + 0.24 * (0.5 + 0.5 * cos(ang * 1.3 - i * 0.65)) + stepPulse) * rad, 0.35, 1),
        1
      ));
    }

    // 5 right parted cathedral prism rays / silk curtains (strictly x >= 942 so x:680..920 stays 100% HOLLOW!).
    for (let i = 0; i < 5; i++) {
      const q = i / 4;
      const xTop = lerp(968, 1352, q);
      const xBot = lerp(958, 1376, q);
      const partBow = lerp(76, 24, q) + 12 * sin(ang * 0.8 + i * 0.7) + shimmer * 0.55;
      const yTop = lerp(66, 98, q);
      const yBot = lerp(528, 508, q);
      out.push(makeStroke(
        polyPath(44, u => {
          const env = sin(PI * u);
          const wave = 3.5 * sin(u * TAU * 1.2 - ang * 1.1 + i * 0.8) * env;
          const x = max(944, lerp(xTop, xBot, u) + partBow * env - wave);
          const y = lerp(yTop, yBot, u);
          return [x, y];
        }, false),
        cols[i],
        2.95 - q * 0.9 + 0.3 * s.kick,
        clamp((0.68 + 0.24 * (0.5 + 0.5 * cos(ang * 1.3 - i * 0.65)) + stepPulse) * rad, 0.35, 1),
        1
      ));
    }

    // Stroke 10: Upper clerestory cathedral crown arch (strictly y <= 108, cleanly ABOVE the hollow void!).
    out.push(makeStroke(
      polyPath(36, u => {
        const x = lerp(290, 1310, u);
        const arch = -36 * sin(PI * u) - 8 * s.upperAir * sin(PI * u);
        const y = min(108, 102 + arch + 4 * sin(u * TAU * 2 - ang));
        return [x, y];
      }, false),
      'ivory',
      2.4 + 0.35 * s.upperAir,
      clamp((0.76 + 0.18 * s.upperAir) * rad, 0.4, 1),
      1
    ));

    // Stroke 11: Lower calcified stone threshold line (strictly y >= 496, cleanly BELOW the hollow void!).
    out.push(makeStroke(
      polyPath(36, u => {
        const x = lerp(275, 1325, u);
        const sag = 24 * sin(PI * u);
        const y = max(496, 502 + sag + 4 * cos(u * TAU * 2 + ang));
        return [x, y];
      }, false),
      'pearl',
      2.2 + 0.35 * s.kick,
      clamp((0.68 + 0.22 * s.kick) * rad, 0.35, 1),
      1
    ));

    return out; // 12 strokes (ZERO points inside x:680..920, y:120..480; ZERO cool/violet colors!)
  }

  // 12. TIERS (11 strokes) — B145 One Shadow / 4:36-4:40:
  // 3 stepped luminous bronze-ivory architectural tiers (y=435 low, y=305 mid, y=175 high),
  // 3 parallel filaments each, driven directly by harmonyPlanes[0], [1], [2]:
  // extinguished bottom stays as a whisper-faint l=0.11 dead-glass ghost trace, dying middle holds ~0.39-0.43 dim antique bronze,
  // still-sustaining top blazes full-width at ~0.92-1.0 radiant burnished ivory-amber (strictly ZERO violet!).
  function sceneTiers(s) {
    const out = [];
    const ang = s.phase * TAU;
    const hp = s.neutral ? [0.88, 0.88, 0.88] : s.harmonyPlanes;
    const maxPlane = max(hp[0], hp[1], hp[2]);
    // Perceptual survival presence so even as overall brass naturally decays (e.g. 0.26 at 4:38.5),
    // the sustaining tier still blazes full-width ivory-amber against the dying mid & dead-glass bottom!
    const presence = s.neutral ? 1 : smoothstep(0.012, 0.12, maxPlane);

    // 3 stepped full-width architectural tiers: [baseY, halfWidth, colors[3], planeLevel]
    const tiers = [
      [435, 530, ['pearl', 'amber', 'pearl'], hp[0]], // Bottom: dead-glass ghost trace once extinguished
      [305, 514, ['amber', 'pearl', 'amber'], hp[1]], // Middle: dim antique bronze while dying
      [175, 498, ['amber', 'ivory', 'amber'], hp[2]], // Top: full-width radiant burnished ivory-amber while sustaining
    ];

    for (let tIdx = 0; tIdx < 3; tIdx++) {
      const [baseY, halfW, cols, level] = tiers[tIdx];
      const active = clamp(level, 0, 1);
      const rel = maxPlane > 0.012 ? clamp(active / maxPlane, 0, 1) : 0;
      // Nonlinear perceptual extinction gamma: rel=1.0 -> 1.0, rel=0.69 -> 0.36 (0.39-0.43 dim bronze), rel=0 -> 0 (0.11 dead ghost)!
      const surv = s.neutral ? 0.88 : (active <= 0.004 ? 0 : presence * pow(rel, 2.75));
      const settle = (1 - surv) * 7;
      for (let f = -1; f <= 1; f++) {
        const isCore = f === 0;
        const yOff = baseY + f * 12 + settle;
        const wSpan = halfW - abs(f) * 20 + 12 * surv * s.kick;
        const ghostL = isCore ? 0.11 : 0.095;
        const peakL = isCore ? 0.99 : 0.92;
        const shimmer = surv * 0.025 * sin(ang * 1.2 + tIdx * 1.1 + f);
        const lum = clamp(lerp(ghostL, peakL, surv) + shimmer, 0.08, 1.0);
        const strokeW = lerp(isCore ? 1.65 : 1.38, isCore ? 3.25 : 2.42, surv) + 0.25 * surv * s.brass;
        out.push(makeStroke(
          polyPath(40, u => {
            const x = lerp(CX - wSpan, CX + wSpan, u);
            const env = sin(PI * u);
            const arch = -9 * env * (0.25 + 0.75 * surv);
            const vib = env * surv * (3.5 + 7 * s.brass) * sin(u * TAU * 1.2 - ang * (1.1 + tIdx * 0.2) + f * 0.6);
            return [x, yOff + arch + vib];
          }, false),
          cols[f + 1],
          strokeW,
          lum,
          1
        ));
      }
    }

    // 2 subtle stepped architectural bronze-ivory edge piers framing the 3 tiers.
    const pierL = clamp(0.14 + 0.34 * presence + 0.08 * s.kick * presence, 0.12, 0.56);
    for (let side = -1; side <= 1; side += 2) {
      const xBot = CX + side * 546;
      const xMid = CX + side * 530;
      const xTop = CX + side * 514;
      const d =
        'M' + pt(xBot, 456) +
        'L' + pt(xBot, 414) +
        'L' + pt(xMid, 326) +
        'L' + pt(xMid, 284) +
        'L' + pt(xTop, 196) +
        'L' + pt(xTop, 154);
      out.push(makeStroke(d, 'pearl', 1.75 + 0.25 * presence, pierL, 1));
    }

    return out; // 11 strokes (ZERO violet/cool colors!)
  }

  // 13. THREAD (10 strokes) — B161 Threshold / 5:23-5:30:
  // Morphs down to ONE solitary razor-sharp glowing bone-gold silk thread spanning (360, 320) -> (1380, 360),
  // vibrating gently with #25 piano + #31 knock at 5:23.17, cooling cleanly to pitch darkness by 5:30.24!
  // STRICTLY pearl / amber / ivory ONLY!
  function sceneThread(s) {
    const out = [];
    const ang = s.phase * TAU;
    const lone = s.neutral ? 0 : s.codaLoneThread;
    // Cool cleanly into obsidian darkness across 5:24.2 -> 5:29.9 (t = 324.2 -> 329.9).
    const coolOut = s.neutral || s.idle ? 1 : (1 - smoothstep(324.4, 329.95, s.t));
    const knock = max(s.knockA, s.knockB);
    const vibAmp = (2.2 + 12 * s.piano + 19 * knock) * max(0.15, coolOut);

    // Stroke 0: THE SOLITARY RAZOR-SHARP GLOWING BONE-GOLD SILK FILAMENT (360, 320) -> (1380, 360).
    const heroL = s.neutral
      ? 0.90
      : clamp((0.76 + 0.18 * s.piano + 0.20 * knock) * coolOut, 0, 1);
    out.push(makeStroke(
      polyPath(48, u => {
        const x = lerp(360, 1380, u);
        const yBase = lerp(320, 360, u);
        const env = sin(PI * u);
        const pianoVib = env * (2.5 + 11 * s.piano) * sin(PI * 2 * u - ang * 2.6);
        // Crisp traveling transverse pluck wave on #31 knock!
        const knockWave = env * (18 * knock) * sin(PI * 5 * u - ang * 6.5);
        return [x, yBase + (pianoVib + knockWave) * max(0.1, coolOut) + vibAmp * 0.12 * sin(PI * u + ang)];
      }, false),
      knock > 0.25 ? 'amber' : 'pearl',
      2.05 + 0.55 * knock + 0.25 * s.piano,
      heroL,
      1
    ));

    // Strokes 1..9: 9 converging gossamer threads that fold smoothly into the lone filament and vanish to l = 0 as codaLoneThread -> 1!
    const restGate = pow(1 - lone, 2) * coolOut;
    const echoCols = ['ivory', 'pearl', 'amber', 'ivory', 'pearl', 'amber', 'ivory', 'pearl', 'amber'];
    for (let i = 0; i < 9; i++) {
      const q = (i - 4) / 4; // -1..1
      const spread = (1 - 0.86 * lone);
      const y0 = 320 + q * 168 * spread;
      const y1 = 360 + q * 142 * spread;
      const x0 = lerp(310 + abs(q) * 40, 360, lone);
      const x1 = lerp(1340 - abs(q) * 35, 1380, lone);
      const echoL = s.neutral
        ? (0.48 + 0.24 * (1 - abs(q)))
        : (restGate <= 0.002 ? 0 : clamp((0.44 + 0.26 * (1 - abs(q)) + 0.14 * s.piano) * restGate, 0, 0.85));
      out.push(makeStroke(
        polyPath(28, u => {
          const x = lerp(x0, x1, u);
          const env = sin(PI * u);
          const y = lerp(y0, y1, u) + env * spread * (16 * sin(u * TAU + ang * 1.1 + i * 0.7) + q * 14);
          return [x, y];
        }, false),
        echoCols[i],
        1.55 + 0.35 * (1 - abs(q)),
        echoL,
        1
      ));
    }

    return out; // 10 strokes (ZERO violet/cool colors; strictly 1 lit filament when codaLoneThread === 1!)
  }

  function frame(name, params) {
    const s = normalizeParams(params);
    switch (name) {
      case 'harp':     return sceneHarp(s);
      case 'spiral':   return sceneSpiral(s);
      case 'loom':     return sceneLoom(s);
      case 'torus':    return sceneTorus(s);
      case 'current':  return sceneCurrent(s);
      case 'canopy':   return sceneCanopy(s);
      case 'eurydice': return sceneEurydice(s);
      case 'wings':    return sceneWings(s);
      case 'rupture':  return sceneRupture(s);
      case 'monolith': return sceneMonolith(s);
      case 'daylight': return sceneDaylight(s);
      case 'tiers':    return sceneTiers(s);
      case 'thread':   return sceneThread(s);
      default:
        throw new Error('Unknown EURYDICE scene: ' + name);
    }
  }

  // ---------------------------------------------------------------------------
  // 12 HERO STAGE PADS, ARTICULATION MOTIONS, DIALS, AND ALL 46 BESPOKE GLASS SIGNS (80 x 64)
  // ---------------------------------------------------------------------------

  const HERO_PADS = [1, 15, 20, 22, 24, 25, 26, 27, 28, 29, 31, 46];

  const PAD_MOTIONS = {
    1:  'beater',
    15: 'step',
    20: 'horn',
    22: 'reed',
    24: 'reply',
    25: 'bars',
    26: 'weave',
    27: 'tide',
    28: 'drops',
    29: 'inhale',
    31: 'mallets',
    46: 'air',
  };

  const DIALS = [
    { label: 'WEIGHT', curve: 'c15', color: 'amber', track: 15 },
    { label: 'SWEEP',  curve: 'c27', color: 'ice',   track: 27 },
    { label: 'BRASS',  curve: 'c20', color: 'lilac', track: 20 },
    { label: 'VOICE',  curve: 'c24', color: 'rose',  track: 24 },
  ];

  // Track color mapping (indices 1..46):
  // Pulse (1-13) -> coral/amber | Weight (14-17) -> amber/pearl | Harmony (18-21) -> iris/lilac
  // Voice (22-25) -> rose/pearl/amber | Orbit (26-32) -> ice/jade/opal | Air (33-40) -> opal/lilac/ice | Space (41-46) -> ice/iris/pearl
  const TRACK_COLORS = [
    '',
    // 01-13 Pulse
    'coral', 'coral', 'amber', 'coral', 'amber', 'amber', 'amber', 'coral', 'coral', 'coral', 'amber', 'amber', 'amber',
    // 14-17 Weight
    'amber', 'amber', 'pearl', 'pearl',
    // 18-21 Harmony
    'iris', 'lilac', 'lilac', 'iris',
    // 22-25 Voice
    'rose', 'pearl', 'rose', 'amber',
    // 26-32 Orbit
    'ice', 'ice', 'opal', 'jade', 'opal', 'jade', 'ice',
    // 33-40 Air
    'lilac', 'ice', 'lilac', 'opal', 'ice', 'opal', 'lilac', 'ice',
    // 41-46 Space
    'pearl', 'ice', 'iris', 'pearl', 'iris', 'pearl',
  ];

  // 46 hand-bent blown-glass signs on an 80 x 64 jig (indices 1..46).
  // Every hero pad [1, 15, 20, 22, 24, 25, 26, 27, 28, 29, 31, 46] has 2-4 crisp separate M sub-paths for sub-part articulation.
  const SIGNS = [
    '',
    // 01 Impact [HERO: beater — drumhead, beater arm, felt mallet head]
    'M54 16A21 21 0 1 0 60 36M60 14L41 31M43 32A5 5 0 1 1 33 32A5 5 0 1 1 43 32Z',
    // 02 Low heartbeat — concentric filtered felt pulse arcs
    'M15 36A25 25 0 0 1 65 36M24 36A16 16 0 0 1 56 36M33 36A7 7 0 0 1 47 36M24 47L56 47',
    // 03 Rim — dry wood rim & angled stick
    'M14 42Q40 56 66 42M18 34Q40 44 62 34M40 31L64 10M28 25L20 17',
    // 04 Split clap — two offset clapping hands
    'M20 14Q34 32 20 50M31 14Q45 32 31 50M60 14Q46 32 60 50M49 14Q35 32 49 50',
    // 05 Skin roll — snare shell, wire rattle, twin sticks
    'M15 29Q40 37 65 29M15 38L15 46Q40 56 65 46L65 38M26 35L33 44L40 37L47 44L54 35M19 10L41 23M61 10L45 20',
    // 06 Tight hat — closed cymbal pair + stand
    'M13 30L67 30M13 38L67 38M30 22Q40 13 50 22M40 44L40 54',
    // 07 Loose hat — tilted open top hat + pedal choke
    'M14 27L64 16M13 38L67 38M40 45L40 54M33 15L37 9',
    // 08 Hand shaker — angled capsule + shimmer trails
    'M29 47A10 10 0 0 1 15 33L36 12A10 10 0 0 1 50 26ZM30 21L41 32M43 48L59 32M54 50L66 38',
    // 09 Low drum — tuned low tom shell
    'M15 21Q40 10 65 21Q40 32 15 21M19 29L24 46Q40 54 56 46L61 29M32 32L32 42M48 32L48 42',
    // 10 Knuckles — syncopated conga + hand taps
    'M16 26Q40 37 64 26M20 33Q36 38 23 51L57 51Q44 38 60 33M32 22L26 13M40 21L40 9M48 22L54 13',
    // 11 Bronze — soft crash bell & radiating shimmer
    'M11 39Q26 38 36 18Q40 11 44 18Q54 38 69 39M21 46L59 46M40 39L40 29',
    // 12 Rod tap — metallic rod & acoustic ring
    'M16 44L64 20M26 24A14 14 0 0 1 54 24M32 48L56 48',
    // 13 Rosewood — cloth mallet over warm marimba bar
    'M14 38L66 38M14 46L66 46M22 14L44 31M46 31A4 4 0 1 1 38 31A4 4 0 1 1 46 31Z',

    // 14 Fundamental — deep mono sub trough
    'M8 29L16 29Q22 29 27 40Q40 60 53 40Q58 29 64 29L72 29M22 19Q40 36 58 19',
    // 15 Rolling ladder [HERO: step — two-bar Vintage Ladder stepped accents + resonance base + cap]
    'M8 44L19 44L19 22L33 22L33 44L47 44L47 17L61 17L61 44L72 44M14 53Q40 46 66 53M30 12Q46 8 64 12',
    // 16 Friction — round octave attack bow
    'M11 18Q12 49 40 51Q68 49 69 18M22 20Q24 40 40 40Q56 40 58 20M33 21Q35 31 40 31Q45 31 47 21',
    // 17 Underpull — sustained low horizon anchor
    'M10 38Q40 55 70 38M18 28Q40 41 62 28M28 19L52 19',

    // 18 Cello — waisted bowed cello + string + bow
    'M36 11C20 6 21 21 28 27C32 34 14 38 22 50Q33 60 48 49C55 39 41 33 43 26Q55 10 41 11M37 7L33 47M50 36L66 13',
    // 19 Viola — held bowed inner string & overtone halos
    'M9 32L71 32M17 23Q40 5 63 23M17 41Q40 59 63 41',
    // 20 Dark brass [HERO: horn — coiled horn spiral, flared bell, inner tone bar]
    'M62 11Q45 28 30 21C9 12 4 44 24 50C44 56 50 26 31 28Q21 28 23 38Q26 44 35 39M48 31Q59 30 69 37L62 11M24 34L36 34',
    // 21 Ninth — open cathedral chord arches
    'M12 47L12 31A22 22 0 0 1 56 31L56 47M24 47L24 35A22 22 0 0 1 68 35L68 47M36 47L36 33A4 4 0 0 1 44 33L44 47',

    // 22 Vowel [HERO: reed — Veronica C-Ab-G twin singing formant waves + upper turn]
    'M9 39C19 39 23 14 35 14C46 14 45 39 55 39C62 39 65 21 72 21M9 50C19 50 23 26 35 26C46 26 45 50 55 50C62 50 65 32 72 32M24 11Q38 4 52 12',
    // 23 Clarinet — low woodwind reed tube & keys
    'M20 52L56 12M47 11L63 22M33 30L39 36M26 38L32 44',
    // 24 Answer [HERO: reply — returning reply loop, chevron tip, 4-note inner contour]
    'M68 16L29 16C9 16 9 46 29 46L59 46M50 37L61 46L50 55M29 27L41 27L47 33L58 27',
    // 25 Upright [HERO: bars — 4 articulated upright piano hammers/keys]
    'M14 19L21 19L21 49L14 49ZM29 14L36 14L36 45L29 45ZM44 12L51 12L51 42L44 42ZM59 16L66 16L66 47L59 47Z',

    // 26 Slipstream [HERO: weave — counter-braiding 3/16 pulse filaments]
    'M8 32C18 8 30 8 40 32C50 56 62 56 72 32M8 32C18 56 30 56 40 32C50 8 62 8 72 32M16 32Q28 20 40 32Q52 44 64 32',
    // 27 High sweep [HERO: tide — 3 stacked bar-line filter crests]
    'M10 22Q25 8 40 22Q55 36 70 22M10 34Q25 20 40 34Q55 48 70 34M10 46Q25 32 40 46Q55 60 70 46',
    // 28 Low sweep [HERO: drops — two falling low notes + the open basin for a third]
    'M24 12C21 22 11 31 11 39A13 13 0 0 0 37 39C37 31 27 22 24 12ZM51 17C49 24 41 30 41 36A10 10 0 0 0 61 36C61 30 53 24 51 17ZM18 55Q40 59 64 53',
    // 29 Reversed vowel [HERO: inhale — Maike inward-drawn reversed breath plumes]
    'M10 51Q35 47 36 12M21 54Q40 48 40 24Q40 48 59 54M70 51Q45 47 44 12',
    // 30 Glass — alternate luminous chime prongs
    'M18 14L18 35M40 27L40 49M62 19L62 41M14 43L22 43M36 56L44 56M58 49L66 49',
    // 31 Knock [HERO: mallets — resonant beam, resonator box, two striking mallets 3/16 apart]
    'M14 34L66 34M24 38L24 50L56 50L56 38M19 10L36 26M60 10L46 24',
    // 32 Held light — high unbroken thread & radiant point
    'M8 32L72 32M40 16Q43 30 56 32Q43 34 40 48Q37 34 24 32Q37 30 40 16',

    // 33 Backwards mallet — reversed vibraphone bars & ascending arc
    'M16 44L16 32M32 44L32 24M48 44L48 18M64 44L64 12M14 50Q40 46 66 50',
    // 34 Wind — filtered air shear curves
    'M10 24Q32 14 52 24Q64 30 70 22M10 38Q34 28 56 38Q66 42 70 35M18 50Q40 44 62 50',
    // 35 Pressure — rising undertone vortex
    'M12 50Q26 48 40 32Q54 16 68 14M20 52Q36 46 46 32Q56 18 68 24M14 38Q30 34 40 20',
    // 36 Bowed sky — single high celestial bow line
    'M10 46Q28 12 70 16M16 52L68 24M32 24L44 44',
    // 37 Porcelain — prepared piano offbeat harmonics
    'M16 20L64 20M22 20L22 48M40 20L40 40M58 20L58 48M32 48L48 48',
    // 38 Water — gentle field-texture ripples
    'M10 28Q25 20 40 28Q55 36 70 28M14 40Q27 33 40 40Q53 47 66 40M22 51Q40 46 58 51',
    // 39 Overtone — upper resonance rings of the second knock
    'M40 14A18 18 0 1 1 39.9 14ZM40 22A10 10 0 1 1 39.9 22ZM24 52L56 52',
    // 40 Release — high filtered exhale descending
    'M10 14Q35 18 36 52M21 11Q40 17 40 40Q40 17 59 11M70 14Q45 18 44 52',

    // 41 Early walls — Bricasti early reflection chambers
    'M16 14L16 50M28 20L28 44M52 20L52 44M64 14L64 50M28 32L52 32',
    // 42 Orbit echo — dotted-eighth drifting delay rings
    'M14 32A12 12 0 1 0 38 32A12 12 0 1 0 14 32ZM34 32A10 10 0 1 0 54 32A10 10 0 1 0 34 32ZM52 32A7 7 0 1 0 66 32A7 7 0 1 0 52 32Z',
    // 43 Vowel throw — stereo phrase-end delay throw
    'M12 32Q26 14 40 32Q54 50 68 32M18 18Q40 8 62 18M18 46Q40 56 62 46',
    // 44 Plate — short digital plate plane
    'M16 18L64 18L64 46L16 46ZM24 26L56 26M24 38L56 38',
    // 45 Basilica — long dark vaulted vocal hall
    'M14 52L14 32Q40 6 66 32L66 52M24 52L24 36Q40 18 56 36L56 52M40 22L40 52',
    // 46 Upper air [HERO: air — high vaulted reflection arch, suspended shimmer halo, rising air filament]
    'M11 39Q26 36 36 16Q40 9 44 16Q54 36 69 39M21 48Q40 38 59 48M40 53L40 25',
  ];

  // Explicit stroke-partner bindings for SetloomAudition.tubeMorph where directional flow is hero-critical.
  const BINDINGS = {
    // All 8 primary open left-to-right canopy arches glide seamlessly into Eurydice's 8 sweeping hair rivers (zero kinks!).
    'canopy>eurydice': [
      ['0.0', '0.0'],
      ['1.0', '1.0'],
      ['2.0', '2.0'],
      ['3.0', '3.0'],
      ['4.0', '4.0'],
      ['5.0', '5.0'],
      ['6.0', '6.0'],
      ['7.0', '7.0'],
    ],
  };

  // Neutral pose helper for SetloomAudition.tubeMorph prepare() calls.
  function neutral(name) {
    return frame(name, { _neutral: true, phase: 0.14 });
  }

  global.EURYDICE_SHOW = {
    artist: 'appautomaton',
    title: 'EURYDICE',
    viewBox: [0, 0, 1600, 720],
    center: [CX, CY],
    neutralColor: 'pearl',
    palette: PALETTE,
    marquee: MARQUEE,
    scenes: SCENES,
    sceneNames: SCENE_NAMES,
    bindings: BINDINGS,
    frame,
    neutral,
    heroPads: HERO_PADS,
    padMotions: PAD_MOTIONS,
    dials: DIALS,
    signs: SIGNS,
    trackColors: TRACK_COLORS,
  };
})(typeof window !== 'undefined' ? window : globalThis);
