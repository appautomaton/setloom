/* SPDX-License-Identifier: AGPL-3.0-only */
/* EURYDICE — Subtle Reactive Dark-Room Phosphor Atmosphere (WebGL 1 + Canvas 2D Parity).
 *
 * Exposes window.EurydiceGLStage = { create(canvas) }
 * create(canvas) -> { resize(w, h, dpr), render(state), mode: 'webgl' | '2d', destroy() }
 *
 * Restrained obsidian dark-room light table atmosphere (#090B0D ground):
 *   - Whisper-soft indirect phosphor wall-bloom strictly tinted by live marqueeRgb
 *     (clamped strictly to warm bone-ivory / amber with zero violet once bleach > 0.5).
 *   - 36 crisp drifting microscopic bokeh light motes across parallax depth.
 *   - Clean parted alabaster-ivory optical shaft during Daylight Mirror (4:08–4:21).
 *   - Collapses to austere pitch obsidian (#07090B) at Missing G (3:31) and Coda (5:23).
 *   - Ultra-fine triangular-PDF film grain (~0.008) to prevent dark-field banding.
 */
(function (global) {
  'use strict';

  var TAU = Math.PI * 2;
  var MOTE_COUNT = 36;

  // Deep obsidian studio ground (#090B0D) and austere void (#07090B).
  var GROUND_BASE = [9 / 255, 11 / 255, 13 / 255];
  var GROUND_VOID = [7 / 255, 9 / 255, 11 / 255];

  // Calcified Daylight / Coda warm alabaster-ivory targets (strictly zero violet).
  var DAY_WARM = [0.91, 0.72, 0.48];
  var DAY_MID = [0.96, 0.90, 0.80];
  var DAY_COOL = [0.93, 0.85, 0.72];

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function mix(a, b, t) {
    return a + (b - a) * t;
  }

  function smoothstep(e0, e1, x) {
    if (e1 <= e0) return x >= e1 ? 1 : 0;
    var t = clamp((x - e0) / (e1 - e0), 0, 1);
    return t * t * (3 - 2 * t);
  }

  function fract(x) {
    return x - Math.floor(x);
  }

  function hash1(n) {
    return fract(Math.sin(n * 127.1 + 311.7) * 43758.5453123);
  }

  function hasNum(activeNums, n) {
    if (!activeNums) return false;
    if (typeof activeNums.has === 'function') return activeNums.has(n);
    if (Array.isArray(activeNums)) return activeNums.indexOf(n) !== -1;
    return false;
  }

  function countActive(activeNums) {
    if (!activeNums) return 0;
    if (typeof activeNums.size === 'number') return activeNums.size;
    if (Array.isArray(activeNums)) return activeNums.length;
    return 0;
  }

  // Bleach-safe RGB resolver: blends marqueeRgb toward warm ivory/amber as bleach -> 1,
  // and enforces a strict zero-violet blue ceiling whenever bleach > 0.5.
  function sanitizeColor(src, dayTarget, bleach, out) {
    var sr = src && src.length >= 3 ? clamp(src[0], 0, 1) : dayTarget[0];
    var sg = src && src.length >= 3 ? clamp(src[1], 0, 1) : dayTarget[1];
    var sb = src && src.length >= 3 ? clamp(src[2], 0, 1) : dayTarget[2];
    var b = clamp(bleach, 0, 1);
    // Accelerate warmth shift past 0.5 so no cool violet residue leaks into Daylight/Coda.
    var shift = smoothstep(0.0, 0.85, b);
    var r = mix(sr, dayTarget[0], shift);
    var g = mix(sg, dayTarget[1], shift);
    var bl = mix(sb, dayTarget[2], shift);
    if (b > 0.5) {
      var lock = smoothstep(0.5, 0.72, b);
      var warmCap = Math.min(r * 0.94, g * 0.96);
      if (bl > warmCap) {
        bl = mix(bl, warmCap, lock);
      }
      // Also prevent magenta-violet bias where blue approaches red while green dips.
      if (g < bl) {
        g = mix(g, Math.min(r * 0.96, bl * 1.04), lock);
      }
    }
    out[0] = clamp(r, 0, 1);
    out[1] = clamp(g, 0, 1);
    out[2] = clamp(bl, 0, 1);
  }

  // Pre-allocated frame packet (zero per-frame heap allocations).
  function createPacket() {
    return {
      wallT: 0,
      driftT: 0,
      idle: 1,
      reducedMotion: 0,
      soloMode: 0,
      soloFocus: 0, // -1 bass/low, 0 center, +1 air/high
      mix: 0,
      onset: 0,
      beatPhase: 0,
      kick: 0,
      bass: 0,
      slipstream: 0,
      highSweep: 0,
      upperAir: 0,
      rearMist: 0,
      pianoWarmth: 0,
      knockA: 0,
      knockB: 0,
      profileReveal: 0,
      turnSever: 0,
      missingGSlack: 0,
      daylightMirror: 0,
      bleach: 0,
      codaLoneThread: 0,
      warm: [0.22, 0.80, 0.94],
      middle: [0.97, 0.88, 0.77],
      cool: [0.40, 0.50, 1.0],
    };
  }

  function updatePacket(pkt, state) {
    var s = state || {};
    var idle = s.idle ? 1 : 0;
    var reduced = s.reducedMotion ? 1 : 0;
    var wallT = Number.isFinite(s.wallT) ? s.wallT : Number.isFinite(s.t) ? s.t : 0;
    var bleach = clamp(Number(s.bleach) || 0, 0, 1);
    var missingG = clamp(Number(s.missingGSlack) || 0, 0, 1);
    var coda = clamp(Number(s.codaLoneThread) || 0, 0, 1);
    var daylight = clamp(Number(s.daylightMirror) || 0, 0, 1);

    pkt.wallT = wallT;
    // Always tick gently in idle; slow drift gracefully under prefers-reduced-motion.
    pkt.driftT = reduced ? wallT * 0.12 : wallT;
    pkt.idle = idle;
    pkt.reducedMotion = reduced;
    pkt.soloMode = s.soloMode ? 1 : 0;

    // Determine gentle vertical/spatial bias when soloing a specific register.
    var focus = 0;
    if (s.soloMode && countActive(s.activeNums) > 0) {
      var lowHit = hasNum(s.activeNums, 1) || hasNum(s.activeNums, 2) || hasNum(s.activeNums, 14) || hasNum(s.activeNums, 15) || hasNum(s.activeNums, 16) || hasNum(s.activeNums, 17);
      var highHit = hasNum(s.activeNums, 26) || hasNum(s.activeNums, 27) || hasNum(s.activeNums, 43) || hasNum(s.activeNums, 45) || hasNum(s.activeNums, 46);
      if (lowHit && !highHit) focus = -1;
      else if (highHit && !lowHit) focus = 1;
    }
    pkt.soloFocus = focus;

    pkt.mix = clamp(Number(s.mix) || 0, 0, 1);
    pkt.onset = clamp(Number(s.onset) || 0, 0, 1);
    pkt.beatPhase = fract(Number(s.beatPhase) || 0);
    pkt.kick = clamp(Number(s.kick) || 0, 0, 1);
    pkt.bass = clamp(Number(s.bass) || 0, 0, 1);
    pkt.slipstream = clamp(Number(s.slipstream) || 0, 0, 1);
    pkt.highSweep = clamp(Number(s.highSweep) || 0, 0, 1);
    pkt.upperAir = clamp(Number(s.upperAir) || 0, 0, 1);
    pkt.rearMist = clamp(Number(s.rearMist) || 0, 0, 1);
    pkt.pianoWarmth = clamp(Number(s.pianoWarmth !== undefined ? s.pianoWarmth : s.piano) || 0, 0, 1);
    pkt.knockA = clamp(Number(s.knockA) || 0, 0, 1);
    pkt.knockB = clamp(Number(s.knockB) || 0, 0, 1);
    pkt.profileReveal = clamp(Number(s.profileReveal) || 0, 0, 1);
    pkt.turnSever = clamp(Number(s.turnSever) || 0, 0, 1);
    pkt.missingGSlack = missingG;
    pkt.daylightMirror = daylight;
    pkt.bleach = bleach;
    pkt.codaLoneThread = coda;

    var mrgb = s.marqueeRgb || null;
    sanitizeColor(mrgb && mrgb.warm, DAY_WARM, bleach, pkt.warm);
    sanitizeColor(mrgb && mrgb.middle, DAY_MID, bleach, pkt.middle);
    sanitizeColor(mrgb && mrgb.cool, DAY_COOL, bleach, pkt.cool);
  }

  // Deterministic mote descriptors shared between Canvas 2D fallback and GLSL formulas.
  function buildMoteTable() {
    var list = new Array(MOTE_COUNT);
    for (var i = 0; i < MOTE_COUNT; i++) {
      var fi = i + 1;
      var depth = i < 14 ? 0.35 : i < 27 ? 0.68 : 1.0; // 3 parallax layers
      list[i] = {
        x0: hash1(fi * 1.37 + 0.13),
        y0: hash1(fi * 2.91 + 0.47),
        vx: (hash1(fi * 4.19 + 0.71) - 0.5) * 0.011 * (0.55 + depth * 0.65),
        vy: -(0.0045 + hash1(fi * 5.63 + 0.29) * 0.0095) * (0.5 + depth * 0.7),
        phase: hash1(fi * 7.13 + 0.83) * TAU,
        twinkle: 0.45 + hash1(fi * 9.07 + 0.19) * 1.15,
        radius: (0.0018 + hash1(fi * 11.41 + 0.61) * 0.0048) * (0.72 + depth * 0.62),
        depth: depth,
        tintIdx: i % 3, // 0 warm, 1 middle, 2 cool
      };
    }
    return list;
  }

  var MOTES = buildMoteTable();

  // ---------------------------------------------------------------------------
  // WebGL 1 Shaders (GLSL ES 1.00)
  // ---------------------------------------------------------------------------
  var VERT_SRC = [
    'attribute vec2 aPos;',
    'varying vec2 vUv;',
    'void main() {',
    '  vUv = aPos * 0.5 + 0.5;',
    '  gl_Position = vec4(aPos, 0.0, 1.0);',
    '}',
  ].join('\n');

  var FRAG_SRC = [
    '#ifdef GL_FRAGMENT_PRECISION_HIGH',
    'precision highp float;',
    '#else',
    'precision mediump float;',
    '#endif',
    '',
    'varying vec2 vUv;',
    '',
    'uniform vec4 uRes;     // width, height, aspect, driftT',
    'uniform vec4 uFlow;    // wallT, idle, reducedMotion, soloFocus',
    'uniform vec4 uAudioA;  // mix, onset, kick, bass',
    'uniform vec4 uAudioB;  // slipstream, highSweep, upperAir, rearMist',
    'uniform vec4 uAudioC;  // pianoWarmth, knockA, knockB, beatPhase',
    'uniform vec4 uDramaA;  // profileReveal, turnSever, missingGSlack, daylightMirror',
    'uniform vec4 uDramaB;  // bleach, codaLoneThread, soloMode, 0.0',
    'uniform vec3 uWarm;',
    'uniform vec3 uMid;',
    'uniform vec3 uCool;',
    '',
    'float hash11(float p) {',
    '  return fract(sin(p * 127.1 + 311.7) * 43758.5453123);',
    '}',
    '',
    'float hash21(vec2 p) {',
    '  vec3 p3 = fract(vec3(p.xyx) * 0.1031);',
    '  p3 += dot(p3, p3.yzx + 33.33);',
    '  return fract((p3.x + p3.y) * p3.z);',
    '}',
    '',
    'float ellipGauss(vec2 uv, vec2 center, vec2 radii) {',
    '  vec2 d = (uv - center) / radii;',
    '  return exp(-0.5 * dot(d, d));',
    '}',
    '',
    'void main() {',
    '  // Standard top-down stage UV: (0,0) top-left, (1,1) bottom-right.',
    '  vec2 uv = vec2(vUv.x, 1.0 - vUv.y);',
    '  float aspect = max(uRes.z, 0.5);',
    '  float driftT = uRes.w;',
    '  float wallT = uFlow.x;',
    '  float idle = uFlow.y;',
    '  float soloFocus = uFlow.w;',
    '',
    '  float mixLvl = uAudioA.x;',
    '  float onset = uAudioA.y;',
    '  float kick = uAudioA.z;',
    '  float bass = uAudioA.w;',
    '  float slipstream = uAudioB.x;',
    '  float highSweep = uAudioB.y;',
    '  float upperAir = uAudioB.z;',
    '  float rearMist = uAudioB.w;',
    '  float pianoWarmth = uAudioC.x;',
    '  float knockA = uAudioC.y;',
    '  float knockB = uAudioC.z;',
    '',
    '  float profileReveal = uDramaA.x;',
    '  float turnSever = uDramaA.y;',
    '  float missingG = uDramaA.z;',
    '  float daylight = uDramaA.w;',
    '  float bleach = uDramaB.x;',
    '  float coda = uDramaB.y;',
    '  float soloMode = uDramaB.z;',
    '',
    '  // Austere dark collapse for Missing G (3:31) and Coda (5:23).',
    '  float silence = clamp(max(missingG * 0.94, coda * 0.95), 0.0, 0.97);',
    '  float airGate = 1.0 - silence;',
    '',
    '  // Base obsidian studio ground (#090B0D -> #07090B in austere dark moments).',
    '  vec3 groundBase = vec3(0.03529, 0.04314, 0.05098);',
    '  vec3 groundVoid = vec3(0.02745, 0.03529, 0.04314);',
    '  vec3 col = mix(groundBase, groundVoid, silence);',
    '',
    '  // Gentle ambient breath even when paused at 0:00.',
    '  float breath = 0.5 + 0.5 * sin(driftT * 0.42);',
    '  float swayX = 0.034 * sin(driftT * 0.19);',
    '  float swayY = 0.020 * cos(driftT * 0.23);',
    '  // Shift focal bloom gently upward in portrait aspect so it stays centered behind the hero sculpture.',
    '  float portraitShift = (1.0 - smoothstep(0.72, 0.95, aspect)) * 0.14;',
    '',
    '  // 1. Ultra-localized central phosphor bloom right behind the active morph sculpture.',
    '  vec2 cCenter = vec2(0.50 + swayX * 0.50, 0.42 - portraitShift + swayY * 0.50 - soloFocus * 0.04);',
    '  float gCenter = ellipGauss(uv, cCenter, vec2(0.24, 0.20));',
    '  float cStrength = mix(0.028 + 0.026 * mixLvl + 0.016 * pianoWarmth + 0.011 * onset, 0.032 + 0.010 * breath, idle);',
    '  cStrength *= (1.0 - 0.18 * turnSever) * (1.0 - 0.42 * soloMode);',
    '',
    '  // 2. Restrained warm lower-left phosphor pool (responds to kick, bass, warm marquee).',
    '  vec2 wCenter = vec2(0.28 + 0.038 * cos(driftT * 0.17), 0.50 - portraitShift * 0.8 + 0.028 * sin(driftT * 0.21));',
    '  float gWarm = ellipGauss(uv, wCenter, vec2(0.21, 0.18));',
    '  float wStrength = mix(0.014 + 0.026 * bass + 0.018 * kick + 0.012 * pianoWarmth, 0.018 + 0.006 * sin(driftT * 0.37), idle);',
    '  wStrength *= (1.0 - 0.36 * soloMode) * (1.0 - 0.45 * soloMode * max(0.0, soloFocus));',
    '',
    '  // 3. Restrained cool upper-right phosphor pool (responds to slipstream, highSweep, upperAir, rearMist).',
    '  vec2 kCenter = vec2(0.72 - 0.038 * sin(driftT * 0.16), 0.36 - portraitShift * 0.8 + 0.028 * cos(driftT * 0.22));',
    '  float gCool = ellipGauss(uv, kCenter, vec2(0.22, 0.18));',
    '  float kStrength = mix(0.012 + 0.024 * highSweep + 0.020 * upperAir + 0.014 * slipstream + 0.010 * rearMist, 0.016 + 0.006 * cos(driftT * 0.31), idle);',
    '  kStrength *= (1.0 - 0.32 * soloMode) * (1.0 - 0.45 * soloMode * max(0.0, -soloFocus));',
    '',
    '  // 4. Whisper-soft reflection shelf behind the active track pads (pulled well inside canvas edges).',
    '  float gShelf = ellipGauss(uv, vec2(0.50, 0.85), vec2(0.35, 0.062));',
    '  float shelfStrength = mix(0.007 + 0.014 * mixLvl, 0.009 + 0.004 * breath, idle) * (1.0 - 0.55 * soloMode);',
    '',
    '  vec3 bloom = vec3(0.0);',
    '  bloom += uMid * (gCenter * cStrength);',
    '  bloom += uWarm * (gWarm * wStrength);',
    '  bloom += uCool * (gCool * kStrength);',
    '  bloom += mix(uWarm, uCool, smoothstep(0.22, 0.78, uv.x)) * (gShelf * shelfStrength);',
    '',
    '  // 5. Intimate central vocal halo during Profile Reveal (2:51-2:59).',
    '  if (profileReveal > 0.001) {',
    '    float pHalo = ellipGauss(uv, vec2(0.50, 0.40 - portraitShift), vec2(0.15, 0.17));',
    '    vec3 pearlTint = mix(uMid, vec3(0.97, 0.92, 0.85), 0.55);',
    '    bloom += pearlTint * (pHalo * 0.052 * profileReveal);',
    '  }',
    '',
    '  // 6. Subtle localized twin knock pressure breaths (never flashbangs).',
    '  if (knockA > 0.002 || knockB > 0.002) {',
    '    float gKA = ellipGauss(uv, vec2(0.43, 0.43 - portraitShift), vec2(0.15, 0.16));',
    '    float gKB = ellipGauss(uv, vec2(0.57, 0.43 - portraitShift), vec2(0.16, 0.17));',
    '    vec3 kTint = mix(uWarm, vec3(0.95, 0.87, 0.74), 0.45);',
    '    bloom += kTint * ((gKA * knockA + gKB * knockB) * 0.024);',
    '  }',
    '',
    '  col += bloom * airGate;',
    '',
    '  // Coda dying ember breath softly warming the hearth behind Knock & Upright.',
    '  if (coda > 0.01) {',
    '    float gEmber = ellipGauss(uv, vec2(0.50, 0.45 - portraitShift), vec2(0.15, 0.14));',
    '    float gPadEmber = ellipGauss(uv, vec2(0.66, 0.85), vec2(0.17, 0.075));',
    '    float emberAmt = coda * (0.018 + 0.022 * pianoWarmth + 0.026 * max(knockA, knockB));',
    '    col += vec3(0.92, 0.77, 0.55) * (gEmber * emberAmt + gPadEmber * emberAmt * 0.65);',
    '  }',
    '',
    '  // 7. Daylight Mirror (4:08-4:21): brighter luminous milky alabaster-ivory optical aura',
    '  //    strictly reserved for Daylight, parting gracefully around the empty center hollow.',
    '  if (daylight > 0.002) {',
    '    vec2 sCoord = uv - vec2(0.50, 0.43 - portraitShift * 0.85);',
    '    float slant = sCoord.x + sCoord.y * 0.17;',
    '    float beamEnv = exp(-0.5 * (slant / 0.23) * (slant / 0.23));',
    '    float vertEnv = smoothstep(-0.08, 0.26, uv.y) * (1.0 - smoothstep(0.62, 0.94, uv.y));',
    '    vec2 hDelta = (uv - vec2(0.50, 0.43 - portraitShift * 0.85)) / vec2(0.125, 0.155);',
    '    float hollowCore = exp(-0.5 * dot(hDelta, hDelta));',
    '    float parted = beamEnv * (1.0 - 0.84 * hollowCore);',
    '    float shoulderL = ellipGauss(uv, vec2(0.36, 0.39 - portraitShift * 0.85), vec2(0.12, 0.24));',
    '    float shoulderR = ellipGauss(uv, vec2(0.64, 0.41 - portraitShift * 0.85), vec2(0.12, 0.24));',
    '    float milkyAura = ellipGauss(uv, vec2(0.50, 0.42 - portraitShift * 0.85), vec2(0.30, 0.26)) * (1.0 - 0.65 * hollowCore);',
    '    float shaft = clamp(parted * 0.72 + (shoulderL + shoulderR) * 0.38, 0.0, 1.0) * vertEnv;',
    '    vec3 alabaster = vec3(0.96, 0.91, 0.81);',
    '    col += alabaster * ((shaft * 0.165 + milkyAura * 0.042) * daylight * airGate);',
    '  }',
    '',
    '  // Keep wall-bloom restrained (studio dark room: peak haze ~17–21% luminance).',
    '  vec3 excess = max(col - groundBase, vec3(0.0));',
    '  col = groundBase + excess / (1.0 + excess * 2.15);',
    '',
    '  // 8. 36 crisp drifting microscopic bokeh light motes floating gently across depth.',
    '  float moteGate = mix(0.85, 0.62, idle) * (1.0 - missingG * 0.92) * (1.0 - coda * 0.90);',
    '  float sweepLift = highSweep * 0.032 + upperAir * 0.026;',
    '  vec3 motesCol = vec3(0.0);',
    '',
    '  for (int i = 0; i < 36; i++) {',
    '    float fi = float(i) + 1.0;',
    '    float depth = i < 14 ? 0.35 : (i < 27 ? 0.68 : 1.0);',
    '    float x0 = hash11(fi * 1.37 + 0.13);',
    '    float y0 = hash11(fi * 2.91 + 0.47);',
    '    float vx = (hash11(fi * 4.19 + 0.71) - 0.5) * 0.011 * (0.55 + depth * 0.65);',
    '    float vy = -(0.0045 + hash11(fi * 5.63 + 0.29) * 0.0095) * (0.5 + depth * 0.7);',
    '    float phase = hash11(fi * 7.13 + 0.83) * 6.2831853;',
    '    float twinkleRate = 0.45 + hash11(fi * 9.07 + 0.19) * 1.15;',
    '    float rad = (0.0018 + hash11(fi * 11.41 + 0.61) * 0.0048) * (0.72 + depth * 0.62);',
    '',
    '    // Smooth toroidal wrap with gentle air current meander.',
    '    float mx = fract(x0 + driftT * vx + 0.012 * sin(driftT * 0.32 + phase) * depth);',
    '    float my = fract(y0 + driftT * vy - sweepLift * depth + 0.008 * cos(driftT * 0.27 + phase) * depth);',
    '',
    '    // Aspect-corrected radial distance for perfectly round bokeh discs.',
    '    vec2 d = (uv - vec2(mx, my)) * vec2(aspect, 1.0);',
    '    float dist = length(d);',
    '',
    '    // Crisp optical bokeh disc + soft inner filament halo.',
    '    float core = smoothstep(rad, rad * 0.18, dist);',
    '    float halo = exp(-dist * dist / max(rad * rad * 6.5, 0.000004)) * 0.24;',
    '    float twinkle = 0.48 + 0.52 * sin(driftT * twinkleRate + phase);',
    '',
    '    // Fade motes softly near the extreme frame perimeter.',
    '    float edgeFade = smoothstep(0.02, 0.12, mx) * smoothstep(0.98, 0.88, mx)',
    '                   * smoothstep(0.03, 0.14, my) * smoothstep(0.96, 0.84, my);',
    '',
    '    // Tint strictly by warm / middle / cool marquee glass colors.',
    '    float mod3 = mod(float(i), 3.0);',
    '    vec3 tint = mod3 < 0.5 ? uWarm : (mod3 < 1.5 ? uMid : uCool);',
    '    tint = mix(tint, vec3(0.98, 0.95, 0.89), 0.34);',
    '',
    '    float energy = (0.14 + 0.18 * depth) * (0.72 + 0.55 * highSweep + 0.45 * upperAir + 0.25 * mixLvl);',
    '    // In coda, keep only the final 3 subtle warm dust specks.',
    '    float codaKeep = (coda > 0.2 && i >= 33) ? 0.26 * coda : 0.0;',
    '    float alpha = (moteGate + codaKeep) * edgeFade * twinkle * energy;',
    '    motesCol += tint * ((core * 0.78 + halo) * alpha);',
    '  }',
    '',
    '  col += motesCol;',
    '',
    '  // Full zero-seam elliptical fade to exact groundBase (#090B0D) so zero rectangular box seam appears.',
    '  vec2 vigD = (uv - vec2(0.50, 0.46)) * vec2(1.88, 1.98);',
    '  float vig = 1.0 - smoothstep(0.16, 0.94, dot(vigD, vigD));',
    '  col = mix(groundBase, col, vig);',
    '',
    '  // Post-bleach hard zero-violet safeguard on final pixel color.',
    '  if (bleach > 0.5) {',
    '    float lock = smoothstep(0.5, 0.72, bleach);',
    '    float warmMax = min(col.r, col.g) + 0.012;',
    '    col.b = mix(col.b, min(col.b, warmMax), lock);',
    '  }',
    '',
    '  // Ultra-fine triangular-PDF film grain (~0.008), gated by vig so perimeter stays bit-exact #090B0D.',
    '  vec2 px = gl_FragCoord.xy;',
    '  float frameSeed = fract(wallT * 17.31) * 97.0;',
    '  float n1 = hash21(px + frameSeed);',
    '  float n2 = hash21(px + frameSeed + vec2(43.17, 19.83));',
    '  float triNoise = (n1 - n2) * 0.0082;',
    '  col = clamp(col + vec3(triNoise * vig), 0.0, 1.0);',
    '',
    '  gl_FragColor = vec4(col, 1.0);',
    '}',
  ].join('\n');

  function compileShader(gl, type, src) {
    var sh = gl.createShader(type);
    if (!sh) return null;
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      gl.deleteShader(sh);
      return null;
    }
    return sh;
  }

  function createProgram(gl) {
    var vs = compileShader(gl, gl.VERTEX_SHADER, VERT_SRC);
    var fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAG_SRC);
    if (!vs || !fs) {
      if (vs) gl.deleteShader(vs);
      if (fs) gl.deleteShader(fs);
      return null;
    }
    var prog = gl.createProgram();
    if (!prog) return null;
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      gl.deleteProgram(prog);
      return null;
    }
    return prog;
  }

  // ---------------------------------------------------------------------------
  // WebGL 1 Renderer
  // ---------------------------------------------------------------------------
  function createWebGLRenderer(canvas, gl) {
    var prog = null;
    var vbo = null;
    var locs = null;
    var width = Math.max(1, canvas.width || 1600);
    var height = Math.max(1, canvas.height || 720);
    var contextLost = false;
    var destroyed = false;

    function initResources() {
      prog = createProgram(gl);
      if (!prog) return false;
      vbo = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
      gl.bufferData(
        gl.ARRAY_BUFFER,
        new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
        gl.STATIC_DRAW
      );
      locs = {
        aPos: gl.getAttribLocation(prog, 'aPos'),
        uRes: gl.getUniformLocation(prog, 'uRes'),
        uFlow: gl.getUniformLocation(prog, 'uFlow'),
        uAudioA: gl.getUniformLocation(prog, 'uAudioA'),
        uAudioB: gl.getUniformLocation(prog, 'uAudioB'),
        uAudioC: gl.getUniformLocation(prog, 'uAudioC'),
        uDramaA: gl.getUniformLocation(prog, 'uDramaA'),
        uDramaB: gl.getUniformLocation(prog, 'uDramaB'),
        uWarm: gl.getUniformLocation(prog, 'uWarm'),
        uMid: gl.getUniformLocation(prog, 'uMid'),
        uCool: gl.getUniformLocation(prog, 'uCool'),
      };
      return true;
    }

    if (!initResources()) return null;

    function onLost(ev) {
      ev.preventDefault();
      contextLost = true;
    }
    function onRestored() {
      contextLost = false;
      initResources();
    }
    canvas.addEventListener('webglcontextlost', onLost, false);
    canvas.addEventListener('webglcontextrestored', onRestored, false);

    return {
      mode: 'webgl',
      resize: function (w, h, dpr) {
        var scale = clamp(Number(dpr) || 1, 1, 2);
        width = Math.max(1, Math.round(Math.max(1, w) * scale));
        height = Math.max(1, Math.round(Math.max(1, h) * scale));
        if (canvas.width !== width) canvas.width = width;
        if (canvas.height !== height) canvas.height = height;
      },
      draw: function (pkt) {
        if (destroyed || contextLost || !prog || !locs) return;
        gl.viewport(0, 0, width, height);
        gl.useProgram(prog);
        gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
        gl.enableVertexAttribArray(locs.aPos);
        gl.vertexAttribPointer(locs.aPos, 2, gl.FLOAT, false, 0, 0);

        gl.uniform4f(locs.uRes, width, height, width / Math.max(1, height), pkt.driftT);
        gl.uniform4f(locs.uFlow, pkt.wallT, pkt.idle, pkt.reducedMotion, pkt.soloFocus);
        gl.uniform4f(locs.uAudioA, pkt.mix, pkt.onset, pkt.kick, pkt.bass);
        gl.uniform4f(locs.uAudioB, pkt.slipstream, pkt.highSweep, pkt.upperAir, pkt.rearMist);
        gl.uniform4f(locs.uAudioC, pkt.pianoWarmth, pkt.knockA, pkt.knockB, pkt.beatPhase);
        gl.uniform4f(
          locs.uDramaA,
          pkt.profileReveal,
          pkt.turnSever,
          pkt.missingGSlack,
          pkt.daylightMirror
        );
        gl.uniform4f(locs.uDramaB, pkt.bleach, pkt.codaLoneThread, pkt.soloMode, 0);
        gl.uniform3f(locs.uWarm, pkt.warm[0], pkt.warm[1], pkt.warm[2]);
        gl.uniform3f(locs.uMid, pkt.middle[0], pkt.middle[1], pkt.middle[2]);
        gl.uniform3f(locs.uCool, pkt.cool[0], pkt.cool[1], pkt.cool[2]);

        gl.drawArrays(gl.TRIANGLES, 0, 6);
      },
      destroy: function () {
        destroyed = true;
        canvas.removeEventListener('webglcontextlost', onLost, false);
        canvas.removeEventListener('webglcontextrestored', onRestored, false);
        if (vbo) gl.deleteBuffer(vbo);
        if (prog) gl.deleteProgram(prog);
        vbo = null;
        prog = null;
        locs = null;
      },
    };
  }

  // ---------------------------------------------------------------------------
  // Canvas 2D Visual-Parity Fallback Renderer (for environments without WebGL)
  // ---------------------------------------------------------------------------
  function rgb255(c, a) {
    var r = Math.round(clamp(c[0], 0, 1) * 255);
    var g = Math.round(clamp(c[1], 0, 1) * 255);
    var b = Math.round(clamp(c[2], 0, 1) * 255);
    return 'rgba(' + r + ',' + g + ',' + b + ',' + clamp(a, 0, 1).toFixed(4) + ')';
  }

  function createGrainTile() {
    if (typeof document === 'undefined') return null;
    var size = 128;
    var tile = document.createElement('canvas');
    tile.width = size;
    tile.height = size;
    var tctx = tile.getContext('2d');
    if (!tctx) return null;
    var img = tctx.createImageData(size, size);
    var data = img.data;
    for (var i = 0; i < size * size; i++) {
      var n1 = hash1(i * 1.13 + 0.17);
      var n2 = hash1(i * 2.71 + 91.3);
      var tri = n1 - n2; // -1..+1 triangular PDF
      var v = tri >= 0 ? 255 : 0;
      var a = Math.min(255, Math.round(Math.abs(tri) * 255 * 0.016));
      var off = i * 4;
      data[off] = v;
      data[off + 1] = v;
      data[off + 2] = v;
      data[off + 3] = a;
    }
    tctx.putImageData(img, 0, 0);
    return tile;
  }

  function create2DRenderer(canvas) {
    var ctx = canvas.getContext('2d', { alpha: false }) || canvas.getContext('2d');
    var width = Math.max(1, canvas.width || 1600);
    var height = Math.max(1, canvas.height || 720);
    var grainTile = createGrainTile();
    var grainPattern = ctx && grainTile ? ctx.createPattern(grainTile, 'repeat') : null;
    var destroyed = false;

    function fillEllipseGlow(cx, cy, rx, ry, color, peakAlpha) {
      if (peakAlpha <= 0.001) return;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(rx, ry);
      var grad = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
      grad.addColorStop(0.0, rgb255(color, peakAlpha));
      grad.addColorStop(0.42, rgb255(color, peakAlpha * 0.45));
      grad.addColorStop(1.0, rgb255(color, 0));
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, 0, 1, 0, TAU);
      ctx.fill();
      ctx.restore();
    }

    return {
      mode: '2d',
      resize: function (w, h, dpr) {
        var scale = clamp(Number(dpr) || 1, 1, 2);
        width = Math.max(1, Math.round(Math.max(1, w) * scale));
        height = Math.max(1, Math.round(Math.max(1, h) * scale));
        if (canvas.width !== width) canvas.width = width;
        if (canvas.height !== height) canvas.height = height;
      },
      draw: function (pkt) {
        if (destroyed || !ctx) return;
        var w = width;
        var h = height;
        var silence = clamp(Math.max(pkt.missingGSlack * 0.94, pkt.codaLoneThread * 0.95), 0, 0.97);
        var airGate = 1 - silence;
        var driftT = pkt.driftT;
        var breath = 0.5 + 0.5 * Math.sin(driftT * 0.42);

        // Pure obsidian studio ground (#090B0D) matching page background seamlessly.
        var gr = 9;
        var gg = 11;
        var gb = 13;
        var aspect2d = w / Math.max(1, h);
        var portraitShift = (1 - smoothstep(0.72, 0.95, aspect2d)) * 0.14;
        ctx.globalCompositeOperation = 'source-over';
        ctx.fillStyle = 'rgb(9,11,13)';
        ctx.fillRect(0, 0, w, h);

        ctx.globalCompositeOperation = 'lighter';

        // 1-4. Ultra-localized dark-act phosphor wall-bloom pools (~45% reduced vs milky haze).
        if (airGate > 0.01) {
          var swayX = 0.034 * Math.sin(driftT * 0.19);
          var swayY = 0.02 * Math.cos(driftT * 0.23);

          var cStr = mix(
            0.028 + 0.026 * pkt.mix + 0.016 * pkt.pianoWarmth + 0.011 * pkt.onset,
            0.032 + 0.01 * breath,
            pkt.idle
          );
          cStr *= (1 - 0.18 * pkt.turnSever) * (1 - 0.42 * pkt.soloMode) * airGate;
          fillEllipseGlow(
            (0.5 + swayX * 0.5) * w,
            (0.42 - portraitShift + swayY * 0.5 - pkt.soloFocus * 0.04) * h,
            0.36 * w,
            0.32 * h,
            pkt.middle,
            Math.min(0.08, cStr)
          );

          var wStr =
            mix(
              0.014 + 0.026 * pkt.bass + 0.018 * pkt.kick + 0.012 * pkt.pianoWarmth,
              0.018 + 0.006 * Math.sin(driftT * 0.37),
              pkt.idle
            ) *
            (1 - 0.36 * pkt.soloMode) *
            (1 - 0.45 * pkt.soloMode * Math.max(0, pkt.soloFocus)) *
            airGate;
          fillEllipseGlow(
            (0.28 + 0.038 * Math.cos(driftT * 0.17)) * w,
            (0.5 - portraitShift * 0.8 + 0.028 * Math.sin(driftT * 0.21)) * h,
            0.32 * w,
            0.29 * h,
            pkt.warm,
            Math.min(0.07, wStr)
          );

          var kStr =
            mix(
              0.012 +
                0.024 * pkt.highSweep +
                0.02 * pkt.upperAir +
                0.014 * pkt.slipstream +
                0.01 * pkt.rearMist,
              0.016 + 0.006 * Math.cos(driftT * 0.31),
              pkt.idle
            ) *
            (1 - 0.32 * pkt.soloMode) *
            (1 - 0.45 * pkt.soloMode * Math.max(0, -pkt.soloFocus)) *
            airGate;
          fillEllipseGlow(
            (0.72 - 0.038 * Math.sin(driftT * 0.16)) * w,
            (0.36 - portraitShift * 0.8 + 0.028 * Math.cos(driftT * 0.22)) * h,
            0.33 * w,
            0.29 * h,
            pkt.cool,
            Math.min(0.07, kStr)
          );

          var shelfStr =
            mix(0.007 + 0.014 * pkt.mix, 0.009 + 0.004 * breath, pkt.idle) *
            (1 - 0.55 * pkt.soloMode) *
            airGate;
          fillEllipseGlow(0.37 * w, 0.85 * h, 0.32 * w, 0.1 * h, pkt.warm, shelfStr);
          fillEllipseGlow(0.63 * w, 0.85 * h, 0.32 * w, 0.1 * h, pkt.cool, shelfStr);

          if (pkt.profileReveal > 0.001) {
            fillEllipseGlow(
              0.5 * w,
              (0.4 - portraitShift) * h,
              0.23 * w,
              0.26 * h,
              DAY_MID,
              0.052 * pkt.profileReveal * airGate
            );
          }

          if (pkt.knockA > 0.002) {
            fillEllipseGlow(
              0.43 * w,
              (0.43 - portraitShift) * h,
              0.22 * w,
              0.24 * h,
              pkt.warm,
              0.024 * pkt.knockA * airGate
            );
          }
          if (pkt.knockB > 0.002) {
            fillEllipseGlow(
              0.57 * w,
              (0.43 - portraitShift) * h,
              0.24 * w,
              0.25 * h,
              pkt.warm,
              0.024 * pkt.knockB * airGate
            );
          }
        }

        // Coda ember breath behind Knock & Upright.
        if (pkt.codaLoneThread > 0.01) {
          var emberAmt =
            pkt.codaLoneThread * (0.018 + 0.022 * pkt.pianoWarmth + 0.026 * Math.max(pkt.knockA, pkt.knockB));
          fillEllipseGlow(0.5 * w, (0.45 - portraitShift) * h, 0.23 * w, 0.21 * h, [0.92, 0.77, 0.55], emberAmt);
          fillEllipseGlow(0.66 * w, 0.85 * h, 0.24 * w, 0.12 * h, [0.92, 0.77, 0.55], emberAmt * 0.65);
        }

        // Daylight Mirror parted alabaster-ivory optical shaft (bright luminous aura reserved strictly for Daylight).
        if (pkt.daylightMirror > 0.002 && airGate > 0.01) {
          var dl = pkt.daylightMirror * airGate;
          var alabaster = [0.96, 0.91, 0.81];
          var dShift = portraitShift * 0.85;
          fillEllipseGlow(0.36 * w, (0.4 - dShift) * h, 0.19 * w, 0.38 * h, alabaster, 0.13 * dl);
          fillEllipseGlow(0.64 * w, (0.42 - dShift) * h, 0.19 * w, 0.38 * h, alabaster, 0.13 * dl);
          fillEllipseGlow(0.5 * w, (0.18 - dShift * 0.5) * h, 0.25 * w, 0.2 * h, alabaster, 0.078 * dl);
          ctx.globalCompositeOperation = 'source-over';
          fillEllipseGlow(0.5 * w, (0.43 - dShift) * h, 0.16 * w, 0.2 * h, GROUND_BASE, 0.72 * dl);
          ctx.globalCompositeOperation = 'lighter';
        }

        // 36 crisp drifting microscopic bokeh light motes.
        var moteGate =
          mix(0.85, 0.62, pkt.idle) * (1 - pkt.missingGSlack * 0.92) * (1 - pkt.codaLoneThread * 0.9);
        var sweepLift = pkt.highSweep * 0.032 + pkt.upperAir * 0.026;
        var minDim = Math.min(w, h);

        for (var i = 0; i < MOTE_COUNT; i++) {
          var m = MOTES[i];
          var mx = fract(m.x0 + driftT * m.vx + 0.012 * Math.sin(driftT * 0.32 + m.phase) * m.depth);
          var my = fract(m.y0 + driftT * m.vy - sweepLift * m.depth + 0.008 * Math.cos(driftT * 0.27 + m.phase) * m.depth);
          var edgeFade =
            smoothstep(0.02, 0.12, mx) *
            smoothstep(0.98, 0.88, mx) *
            smoothstep(0.03, 0.14, my) *
            smoothstep(0.96, 0.84, my);
          var twinkle = 0.48 + 0.52 * Math.sin(driftT * m.twinkle + m.phase);
          var energy = (0.14 + 0.18 * m.depth) * (0.72 + 0.55 * pkt.highSweep + 0.45 * pkt.upperAir + 0.25 * pkt.mix);
          var codaKeep = pkt.codaLoneThread > 0.2 && i >= 33 ? 0.26 * pkt.codaLoneThread : 0;
          var alpha = (moteGate + codaKeep) * edgeFade * twinkle * energy;
          if (alpha < 0.003) continue;

          var baseTint = m.tintIdx === 0 ? pkt.warm : m.tintIdx === 1 ? pkt.middle : pkt.cool;
          var tr = mix(baseTint[0], 0.98, 0.34);
          var tg = mix(baseTint[1], 0.95, 0.34);
          var tb = mix(baseTint[2], 0.89, 0.34);
          var px = mx * w;
          var py = my * h;
          var radPx = Math.max(0.85, m.radius * minDim);

          var gM = ctx.createRadialGradient(px, py, 0, px, py, radPx * 3.0);
          gM.addColorStop(0.0, rgb255([tr, tg, tb], Math.min(0.65, alpha * 0.92)));
          gM.addColorStop(0.32, rgb255([tr, tg, tb], Math.min(0.4, alpha * 0.55)));
          gM.addColorStop(1.0, rgb255([tr, tg, tb], 0));
          ctx.fillStyle = gM;
          ctx.beginPath();
          ctx.arc(px, py, radPx * 3.0, 0, TAU);
          ctx.fill();
        }

        // Ultra-fine film grain dither pass (applied inside vignette so perimeter melts to pure #090B0D).
        ctx.globalCompositeOperation = 'source-over';
        if (grainPattern) {
          ctx.save();
          var ox = ((pkt.wallT * 29) % 128) | 0;
          var oy = ((pkt.wallT * 47) % 128) | 0;
          ctx.translate(-ox, -oy);
          ctx.fillStyle = grainPattern;
          ctx.fillRect(ox, oy, w + 128, h + 128);
          ctx.restore();
        }

        // Full zero-seam elliptical vignette fading to exact rgba(9,11,13,1.0) well inside canvas edges.
        ctx.save();
        ctx.globalCompositeOperation = 'source-over';
        ctx.translate(w * 0.5, h * 0.46);
        ctx.scale(w * 0.495, h * 0.455);
        var vGrad = ctx.createRadialGradient(0, 0, 0.34, 0, 0, 0.96);
        vGrad.addColorStop(0.0, 'rgba(9,11,13,0)');
        vGrad.addColorStop(0.55, 'rgba(9,11,13,0.48)');
        vGrad.addColorStop(0.88, 'rgba(9,11,13,0.94)');
        vGrad.addColorStop(1.0, 'rgba(' + gr + ',' + gg + ',' + gb + ',1.0)');
        ctx.fillStyle = vGrad;
        ctx.fillRect(-2.4, -2.4, 4.8, 4.8);
        ctx.restore();
      },
      destroy: function () {
        destroyed = true;
        ctx = null;
        grainPattern = null;
        grainTile = null;
      },
    };
  }

  // ---------------------------------------------------------------------------
  // Public Factory: window.EurydiceGLStage.create(canvas)
  // ---------------------------------------------------------------------------
  function create(canvas) {
    var pkt = createPacket();
    if (!canvas || typeof canvas.getContext !== 'function') {
      return {
        mode: 'none',
        resize: function () {},
        render: function () {},
        destroy: function () {},
      };
    }

    var backend = null;
    try {
      var gl =
        canvas.getContext('webgl', {
          alpha: false,
          antialias: false,
          depth: false,
          stencil: false,
          preserveDrawingBuffer: false,
          powerPreference: 'default',
        }) ||
        canvas.getContext('experimental-webgl', {
          alpha: false,
          antialias: false,
          depth: false,
          stencil: false,
        });
      if (gl) {
        backend = createWebGLRenderer(canvas, gl);
      }
    } catch (_) {
      backend = null;
    }

    if (!backend) {
      backend = create2DRenderer(canvas);
    }

    return {
      mode: backend.mode,
      resize: function (w, h, dpr) {
        backend.resize(w, h, dpr);
      },
      render: function (state) {
        updatePacket(pkt, state);
        backend.draw(pkt);
      },
      destroy: function () {
        backend.destroy();
      },
    };
  }

  global.EurydiceGLStage = { create: create };
})(typeof window !== 'undefined' ? window : globalThis);
