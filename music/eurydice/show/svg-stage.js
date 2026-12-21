/* SPDX-License-Identifier: AGPL-3.0-only */
/* EURYDICE — Authentic ALTUM-Lineage Blown-Glass Light Table (1600x720 Continuous Stage).
 *
 * Exposes window.EurydiceSVGStage = { create(svgEl, options) }
 * create(svgEl, { onSoloToggle }) -> { render(state), destroy() }
 *
 * Four unified blown-glass layers sharing ONE dual-sigma phosphor bloom pass (#bloom-stage):
 *   Layer A (g#morph-field)   : 24-tube pre-allocated pool driven by SetloomAudition.tubeMorph
 *   Layer B (g#rotary-arcs)   : 4 floating artistic rotary glass crescents (WEIGHT/SWEEP/BRASS/VOICE)
 *   Layer C (g#space-threads) : 6 slim vertical spatial return glass light filaments (#41..#46)
 *   Layer D (g#track-pads)    : 12 ALTUM-grade part-by-part articulated kinetic glass pads
 */
(function (global) {
  'use strict';

  var SVG_NS = 'http://www.w3.org/2000/svg';
  var PI = Math.PI;
  var TAU = PI * 2;
  var POOL_SIZE = 24;

  // Fallback blown-glass 3-stop palettes [outerGas, neonBody, hotCore] if SHOW omits a key.
  var DEFAULT_PALETTE = {
    paper: '#090B0D',
    glass: '#30363B',
    type: '#f2efe9',
    chrome: '#a7b0b6',
    ice: ['#38ccf0', '#94e6f5', '#e6ffff'],
    iris: ['#647eff', '#aabaff', '#e8ecff'],
    lilac: ['#a474fc', '#cfaaff', '#f6e8ff'],
    jade: ['#24d8ae', '#7ef2d2', '#e0fff3'],
    rose: ['#f66698', '#ffa3c0', '#ffe6ee'],
    pearl: ['#c8ab8a', '#f7e1c2', '#fffaf0'],
    amber: ['#f59b4c', '#ffd099', '#fff7d6'],
    ivory: ['#d8be98', '#f5e4c6', '#fffbf0'],
  };

  var DEFAULT_HERO_PADS = [1, 15, 20, 22, 24, 25, 26, 27, 28, 29, 31, 46];

  var DEFAULT_PAD_NAMES = {
    1: 'IMPACT',
    15: 'LADDER',
    20: 'BRASS',
    22: 'VOWEL',
    24: 'ANSWER',
    25: 'UPRIGHT',
    26: 'SLIPSTREAM',
    27: 'HIGH SWEEP',
    28: 'LOW SWEEP',
    29: 'REV VOWEL',
    31: 'KNOCK',
    46: 'UPPER AIR',
  };

  var DEFAULT_PAD_COLORS = {
    1: 'amber',
    15: 'amber',
    20: 'rose',
    22: 'lilac',
    24: 'pearl',
    25: 'ivory',
    26: 'ice',
    27: 'jade',
    28: 'iris',
    29: 'lilac',
    31: 'amber',
    46: 'ice',
  };

  var DEFAULT_SIGNS = {
    1: 'M54 17A21 21 0 1 0 61 35M42 30L60 14M34 31A5 5 0 1 1 44 31A5 5 0 1 1 34 31',
    15: 'M8 44H19V22H33V44H47V22H60V44H72',
    20: 'M61 12Q45 29 30 22C10 14 4 45 24 50C44 55 50 26 31 28Q21 28 23 38Q29 44 37 39M48 31Q59 30 69 37L61 12',
    22: 'M12 40C22 14 34 14 40 32C46 50 58 50 68 24M24 48Q40 56 56 48',
    24: 'M66 16H28C8 16 8 44 28 44H58M49 35L60 44L49 53M30 26H52',
    25: 'M14 20H20V48H14ZM29 14H35V44H29ZM45 12H51V40H45ZM60 16H66V44H60Z',
    26: 'M8 32C16 10 29 10 40 32C51 54 64 54 72 32M8 32C16 54 29 54 40 32C51 10 64 10 72 32',
    27: 'M10 46Q28 42 40 24Q52 10 70 14M16 54Q36 48 52 28Q60 20 70 22',
    28: 'M10 20Q28 24 40 42Q52 54 70 48M16 12Q36 18 52 36Q60 44 70 40',
    29: 'M68 42C56 14 44 16 38 34C32 50 20 48 12 24M56 16Q40 8 24 16',
    31: 'M16 44Q40 54 64 44M20 12L38 35M60 12L42 35',
    46: 'M10 38Q26 16 40 28Q54 40 70 18M18 48Q40 32 62 46M40 12Q42 20 50 22Q42 24 40 32Q38 24 30 22Q38 20 40 12',
  };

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

  function fix(v) {
    return Math.round(v * 10) / 10;
  }

  function fix3(v) {
    return Math.round(v * 1000) / 1000;
  }

  function elt(tag, parent, attrs) {
    var e = document.createElementNS(SVG_NS, tag);
    if (attrs) {
      for (var k in attrs) {
        if (Object.prototype.hasOwnProperty.call(attrs, k)) {
          e.setAttribute(k, String(attrs[k]));
        }
      }
    }
    if (parent) parent.appendChild(e);
    return e;
  }

  function set(node, k, v) {
    node.setAttribute(k, String(v));
  }

  function group(parent, x, y) {
    var attrs = x || y ? { transform: 'translate(' + fix(x || 0) + ' ' + fix(y || 0) + ')' } : null;
    return elt('g', parent, attrs);
  }

  function drawPath(parent, d, stroke, width, opacity) {
    return elt('path', parent, {
      d: d,
      fill: 'none',
      stroke: stroke,
      'stroke-width': width === undefined ? 1 : width,
      'stroke-linejoin': 'round',
      'stroke-linecap': 'round',
      opacity: opacity === undefined ? 1 : opacity,
    });
  }

  function polarPt(cx, cy, r, a) {
    return fix(cx + r * Math.cos(a)) + ' ' + fix(cy + r * Math.sin(a));
  }

  function arcPath(cx, cy, r, a0, a1) {
    var span = a1 - a0;
    if (span <= 0.002) return 'M' + polarPt(cx, cy, r, a0);
    var large = span > PI ? 1 : 0;
    return 'M' + polarPt(cx, cy, r, a0) + 'A' + fix(r) + ' ' + fix(r) + ' 0 ' + large + ' 1 ' + polarPt(cx, cy, r, a1);
  }

  function parseColorRgb(str) {
    if (!str || typeof str !== 'string') return [245, 228, 198];
    if (str.charCodeAt(0) === 35) {
      var m = str.match(/[0-9a-f]{2}/gi);
      if (m && m.length >= 3) {
        return [parseInt(m[0], 16), parseInt(m[1], 16), parseInt(m[2], 16)];
      }
    }
    var nums = str.match(/\d+(\.\d+)?/g);
    if (nums && nums.length >= 3) {
      return [Number(nums[0]), Number(nums[1]), Number(nums[2])];
    }
    return [245, 228, 198];
  }

  function rgbToHex(r, g, b) {
    var hr = clamp(Math.round(r), 0, 255).toString(16).padStart(2, '0');
    var hg = clamp(Math.round(g), 0, 255).toString(16).padStart(2, '0');
    var hb = clamp(Math.round(b), 0, 255).toString(16).padStart(2, '0');
    return '#' + hr + hg + hb;
  }

  function isTriplet(v) {
    return Array.isArray(v) && v.length >= 3 && typeof v[0] === 'string';
  }

  function hasNum(activeNums, n) {
    if (!activeNums) return false;
    if (typeof activeNums.has === 'function') return activeNums.has(n);
    if (Array.isArray(activeNums)) return activeNums.indexOf(n) !== -1;
    return false;
  }

  function firstActiveNum(activeNums) {
    if (!activeNums) return null;
    if (typeof activeNums.values === 'function') {
      var it = activeNums.values().next();
      return it.done ? null : Number(it.value);
    }
    if (Array.isArray(activeNums) && activeNums.length) return Number(activeNums[0]);
    return null;
  }

  // Fallback widescreen blown-glass Harp sculpture if SHOW.frame isn't supplied yet.
  function fallbackHarpFrame(phase, mixLvl, voiceLvl) {
    var out = [];
    var t = phase * TAU;
    for (var i = 0; i < 12; i++) {
      var q = (i - 5.5) / 5.5;
      var x = 800 + q * 390;
      var topY = 86 + Math.abs(q) * 52 + 12 * Math.sin(t + q * 2.4);
      var botY = 492 - Math.abs(q) * 34 + 10 * Math.cos(t * 0.8 + q * 1.9);
      var bow = (18 + 22 * mixLvl + 18 * voiceLvl) * Math.sin(t * 1.2 + q * 3.1);
      var midY = (topY + botY) * 0.5;
      var d = 'M' + fix(x) + ' ' + fix(topY) + 'Q' + fix(x + bow) + ' ' + fix(midY) + ' ' + fix(x) + ' ' + fix(botY);
      out.push({
        d: d,
        c: i % 3 === 0 ? 'ice' : i % 3 === 1 ? 'pearl' : 'lilac',
        w: i === 5 || i === 6 ? 2.6 : 1.95,
        l: 0.48 + 0.42 * (0.5 + 0.5 * Math.cos(t - q * 2.2)),
      });
    }
    // Sweeping horizontal harmonic wave binding the harp threads.
    var wave = '';
    for (var k = 0; k <= 36; k++) {
      var u = k / 36;
      var wx = 310 + u * 980;
      var env = Math.sin(u * PI);
      var wy = 290 + env * (46 * Math.sin(u * TAU * 1.5 - t) + 18 * Math.cos(u * TAU * 3 + t * 1.5) * (0.4 + mixLvl));
      wave += (k ? 'L' : 'M') + fix(wx) + ' ' + fix(wy);
    }
    out.push({ d: wave, c: 'amber', w: 2.8, l: 0.78 + 0.2 * mixLvl });
    return out;
  }

  // Convert H/V or relative commands? Only sanitize empty/malformed paths cleanly.
  function cleanPathD(d) {
    if (!d || typeof d !== 'string') return 'M0 0';
    var trimmed = d.trim();
    if (!trimmed || trimmed.indexOf('NaN') !== -1) return 'M0 0';
    return trimmed;
  }

  // Parse rough bounding box of a stroke array to auto-calibrate coordinate space once.
  function measureGeomBounds(geom) {
    var minX = Infinity;
    var maxX = -Infinity;
    var minY = Infinity;
    var maxY = -Infinity;
    var count = 0;
    for (var i = 0; i < geom.length; i++) {
      var d = geom[i] && geom[i].d;
      if (!d || d === 'M0 0') continue;
      var tokens = d.match(/[MLQCAZ]|-?(?:\d+\.?\d*|\.\d+)/gi);
      if (!tokens) continue;
      var n = 0;
      var cmd = '';
      while (n < tokens.length) {
        var tk = tokens[n];
        if (/^[A-Za-z]$/.test(tk)) {
          cmd = tk.toUpperCase();
          n++;
          if (cmd === 'Z') continue;
        }
        if (cmd === 'M' || cmd === 'L') {
          var x = parseFloat(tokens[n++]);
          var y = parseFloat(tokens[n++]);
          if (Number.isFinite(x) && Number.isFinite(y)) {
            if (x < minX) minX = x;
            if (x > maxX) maxX = x;
            if (y < minY) minY = y;
            if (y > maxY) maxY = y;
            count++;
          }
        } else if (cmd === 'Q') {
          n += 2;
          var qx = parseFloat(tokens[n++]);
          var qy = parseFloat(tokens[n++]);
          if (Number.isFinite(qx) && Number.isFinite(qy)) {
            if (qx < minX) minX = qx;
            if (qx > maxX) maxX = qx;
            if (qy < minY) minY = qy;
            if (qy > maxY) maxY = qy;
            count++;
          }
        } else if (cmd === 'C') {
          n += 4;
          var cx = parseFloat(tokens[n++]);
          var cy = parseFloat(tokens[n++]);
          if (Number.isFinite(cx) && Number.isFinite(cy)) {
            if (cx < minX) minX = cx;
            if (cx > maxX) maxX = cx;
            if (cy < minY) minY = cy;
            if (cy > maxY) maxY = cy;
            count++;
          }
        } else if (cmd === 'A') {
          n += 5;
          var ax = parseFloat(tokens[n++]);
          var ay = parseFloat(tokens[n++]);
          if (Number.isFinite(ax) && Number.isFinite(ay)) {
            if (ax < minX) minX = ax;
            if (ax > maxX) maxX = ax;
            if (ay < minY) minY = ay;
            if (ay > maxY) maxY = ay;
            count++;
          }
        } else {
          n++;
        }
      }
    }
    if (!count || !Number.isFinite(minX)) return null;
    return { minX: minX, maxX: maxX, minY: minY, maxY: maxY, cx: (minX + maxX) * 0.5, cy: (minY + maxY) * 0.5 };
  }

  // ---------------------------------------------------------------------------
  // Public Factory: window.EurydiceSVGStage.create(svgEl, options)
  // ---------------------------------------------------------------------------
  function create(svgEl, options) {
    if (!svgEl) {
      return { render: function () {}, destroy: function () {} };
    }

    var opts = options || {};
    var onSoloToggle = typeof opts.onSoloToggle === 'function' ? opts.onSoloToggle : function () {};
    var SHOW = global.EURYDICE_SHOW || {};
    var SL = global.SetloomAudition || {};

    // Build unified blown-glass palette dictionary (all 3-stop hex triplets for tubeMorph).
    var P = {};
    var k;
    for (k in DEFAULT_PALETTE) {
      if (Object.prototype.hasOwnProperty.call(DEFAULT_PALETTE, k)) {
        P[k] = DEFAULT_PALETTE[k];
      }
    }
    if (SHOW.palette) {
      for (k in SHOW.palette) {
        if (Object.prototype.hasOwnProperty.call(SHOW.palette, k)) {
          P[k] = SHOW.palette[k];
        }
      }
    }
    // Extract strictly 3-stop hex palettes for SetloomAudition.tubeMorph.
    var morphPalette = {};
    for (k in P) {
      if (Object.prototype.hasOwnProperty.call(P, k) && isTriplet(P[k])) {
        morphPalette[k] = [P[k][0], P[k][1], P[k][2]];
      }
    }
    var defaultNeutralKey = morphPalette.pearl ? 'pearl' : morphPalette.ivory ? 'ivory' : 'amber';

    function getTriplet(key) {
      if (isTriplet(key)) return key;
      if (typeof key === 'string' && morphPalette[key]) return morphPalette[key];
      return morphPalette[defaultNeutralKey];
    }

    // Bleach-safe color resolution: zero violet/lilac/iris/cool blue lingers once bleach > 0.5!
    var bleachKeyTargets = {
      lilac: 'ivory',
      iris: 'pearl',
      violet: 'ivory',
      plum: 'amber',
      purple: 'ivory',
      rose: 'pearl',
      petal: 'amber',
      coral: 'amber',
      ice: 'ivory',
      jade: 'pearl',
      opal: 'ivory',
      amber: 'amber',
      pearl: 'pearl',
      ivory: 'ivory',
    };

    var bleachCache = new Map();
    function blendTripletsBleach(srcTrip, dstTrip, bleach) {
      var b = clamp(bleach, 0, 1);
      var t = smoothstep(0.0, 0.85, b);
      var out = new Array(3);
      for (var i = 0; i < 3; i++) {
        var a = parseColorRgb(srcTrip[i]);
        var z = parseColorRgb(dstTrip[i]);
        var r = mix(a[0], z[0], t);
        var g = mix(a[1], z[1], t);
        var bl = mix(a[2], z[2], t);
        if (b > 0.5) {
          var lock = smoothstep(0.5, 0.72, b);
          var cap = Math.min(r * 0.96, g * 0.98);
          if (bl > cap) bl = mix(bl, cap, lock);
          if (g < bl) g = mix(g, Math.min(r * 0.97, bl * 1.03), lock);
        }
        out[i] = rgbToHex(r, g, bl);
      }
      return out;
    }

    function resolveBleachedKey(key, bleach) {
      var baseKey = typeof key === 'string' && morphPalette[key] ? key : defaultNeutralKey;
      if (bleach <= 0.01) return morphPalette[baseKey];
      var q = Math.round(clamp(bleach, 0, 1) * 20);
      var ck = baseKey + ':' + q;
      var cached = bleachCache.get(ck);
      if (cached) return cached;
      var targetKey = bleachKeyTargets[baseKey] || 'ivory';
      var res = blendTripletsBleach(morphPalette[baseKey], getTriplet(targetKey), q / 20);
      bleachCache.set(ck, res);
      return res;
    }

    function resolveBleachedInk(ink, fallbackKey, bleach) {
      if (!ink) return resolveBleachedKey(fallbackKey, bleach);
      if (typeof ink === 'string') return resolveBleachedKey(ink, bleach);
      if (bleach <= 0.01) return ink;
      var targetKey = bleachKeyTargets[fallbackKey] || 'ivory';
      return blendTripletsBleach(ink, getTriplet(targetKey), bleach);
    }

    // Configure continuous widescreen 1600x720 SVG stage ONCE.
    svgEl.innerHTML = '';
    set(svgEl, 'viewBox', '0 0 1600 720');
    set(svgEl, 'preserveAspectRatio', 'xMidYMid meet');

    // Shared dual-sigma phosphor bloom filter (#bloom-stage) — exact ALTUM lineage.
    var defs = elt('defs', svgEl);
    var glow = elt('filter', defs, {
      id: 'bloom-stage',
      x: '-25%',
      y: '-25%',
      width: '150%',
      height: '150%',
      'color-interpolation-filters': 'sRGB',
    });
    elt('feGaussianBlur', glow, { in: 'SourceGraphic', stdDeviation: '3.4', result: 'soft' });
    elt('feGaussianBlur', glow, { in: 'SourceGraphic', stdDeviation: '1.15', result: 'tight' });
    var merge = elt('feMerge', glow);
    elt('feMergeNode', merge, { in: 'soft' });
    elt('feMergeNode', merge, { in: 'soft' });
    elt('feMergeNode', merge, { in: 'tight' });

    // Root layer stack: unlit -> shared bloom halo -> lit blown-glass tubes -> pad hit targets.
    var unlitRoot = elt('g', svgEl, { id: 'stage-unlit', 'pointer-events': 'none' });
    var bloomHalo = elt('use', svgEl, {
      id: 'stage-bloom-halo',
      href: '#stage-tubes',
      filter: 'url(#bloom-stage)',
      opacity: '0.46',
      'pointer-events': 'none',
    });
    var tubesRoot = elt('g', svgEl, {
      id: 'stage-tubes',
      'data-glass': '',
      'pointer-events': 'none',
    });
    var hitsRoot = elt('g', svgEl, { id: 'pad-hits' });

    // Exact 3-layer blown-glass tube primitive (ALTUM signs.js architecture):
    //   outer gas stroke: w * 1.55, stroke-opacity 0.42
    //   neon body stroke: w,        stroke-opacity 1
    //   hot core  stroke: w * 0.52, stroke-opacity 1
    var serial = 0;
    function glass(parent, d, colorKey, width, strength) {
      var w = width === undefined ? 2.4 : width;
      var pal = getTriplet(colorKey);
      var id = 'eu-tube-' + serial++;
      var g = elt('g', parent, {
        stroke: pal[0],
        'stroke-width': fix3(w * 1.55),
        'stroke-opacity': '0.42',
        opacity: '0',
      });
      // Base path carries NO stroke/width/opacity so <use> overrides cleanly.
      var base = elt('path', g, {
        id: id,
        d: cleanPathD(d),
        fill: 'none',
        'stroke-linecap': 'round',
        'stroke-linejoin': 'round',
      });
      var body = elt('use', g, {
        href: '#' + id,
        stroke: pal[1],
        'stroke-width': fix3(w),
        'stroke-opacity': '1',
      });
      var core = elt('use', g, {
        href: '#' + id,
        stroke: pal[2],
        'stroke-width': fix3(w * 0.52),
        'stroke-opacity': '1',
      });

      var lastOp = -1;
      var lastD = cleanPathD(d);
      var lastW = w;
      var lastC0 = pal[0];
      var lastC1 = pal[1];
      var lastC2 = pal[2];

      function light(n) {
        var v = Math.round(clamp(n, 0, 1) * 100);
        if (v !== lastOp) {
          lastOp = v;
          g.setAttribute('opacity', (v / 100).toFixed(2));
        }
      }

      function paint(triplet, nextW) {
        var p = isTriplet(triplet) ? triplet : getTriplet(triplet);
        if (p[0] !== lastC0) {
          lastC0 = p[0];
          g.setAttribute('stroke', p[0]);
        }
        if (p[1] !== lastC1) {
          lastC1 = p[1];
          body.setAttribute('stroke', p[1]);
        }
        if (p[2] !== lastC2) {
          lastC2 = p[2];
          core.setAttribute('stroke', p[2]);
        }
        if (nextW !== undefined && Math.abs(nextW - lastW) > 0.02) {
          lastW = nextW;
          g.setAttribute('stroke-width', fix3(nextW * 1.55));
          body.setAttribute('stroke-width', fix3(nextW));
          core.setAttribute('stroke-width', fix3(nextW * 0.52));
        }
      }

      function shape(nextD) {
        var clean = cleanPathD(nextD);
        if (clean !== lastD) {
          lastD = clean;
          base.setAttribute('d', clean);
        }
      }

      light(strength === undefined ? 1 : strength);
      return { g: g, base: base, body: body, core: core, light: light, paint: paint, shape: shape };
    }

    // -------------------------------------------------------------------------
    // LAYER A: Central Continuous SetloomAudition.tubeMorph Sculpture
    // Spanning x: 240..1360, y: 40..540 (24 pre-allocated reusable glass tubes)
    // -------------------------------------------------------------------------
    var morphField = elt('g', tubesRoot, { id: 'morph-field' });
    var morphPool = new Array(POOL_SIZE);
    for (var pi = 0; pi < POOL_SIZE; pi++) {
      morphPool[pi] = glass(morphField, 'M0 0', defaultNeutralKey, 2.2, 0);
    }
    // Delicate traveling incandescent chase spark on hero stroke when steady (ALTUM reels.js).
    var morphSpark = glass(morphField, 'M0 0', defaultNeutralKey, 2.5, 0);
    set(morphSpark.base, 'pathLength', '100');
    set(morphSpark.g, 'stroke-dasharray', '6.5 93.5');

    // Resolve scene library & normalized timeline from window.EURYDICE_SHOW.
    var lib = SHOW.library || SHOW;
    var rawFrameFn =
      typeof SHOW.frame === 'function'
        ? SHOW.frame
        : typeof lib.frame === 'function'
          ? lib.frame
          : typeof SHOW.sceneFrame === 'function'
            ? SHOW.sceneFrame
            : null;

    var rawScenes = Array.isArray(SHOW.scenes) && SHOW.scenes.length ? SHOW.scenes : [[1, 'harp', 1.2]];
    var scenes = rawScenes.map(function (entry) {
      if (Array.isArray(entry)) {
        var bar = Number(entry[0]);
        var name = String(entry[1] || 'harp');
        var dur =
          typeof entry[2] === 'number'
            ? entry[2]
            : typeof entry[3] === 'number'
              ? entry[3]
              : 1.25;
        return { bar: Number.isFinite(bar) ? bar : 1, name: name, duration: Math.max(0, dur) };
      }
      return {
        bar: Number(entry.bar !== undefined ? entry.bar : entry.startBar || 1),
        name: String(entry.name || entry.scene || entry.id || 'harp'),
        duration: Math.max(0, Number(entry.duration !== undefined ? entry.duration : entry.morphBars || 1.25)),
      };
    });

    // Detect rawFrameFn signature once (state-object vs ALTUM positional args).
    var frameCallMode = 'fallback'; // 'state' | 'positional' | 'fallback'
    function isValidGeomList(list) {
      return Array.isArray(list) && list.length > 0 && typeof list[0] === 'object' && typeof list[0].d === 'string' && list[0].d.indexOf('NaN') === -1;
    }

    var probeState = {
      t: 0.8,
      wallT: 0.8,
      bar: 1.4,
      phase: 0.14,
      u: 0.14,
      beatPhase: 0.25,
      idle: false,
      playing: true,
      mix: 0.5,
      onset: 0.2,
      kick: 0.4,
      bass: 0.45,
      slipstream: 0.3,
      highSweep: 0.35,
      brass: 0.3,
      voice: 0.4,
      piano: 0.35,
      upperAir: 0.3,
      rearMist: 0.25,
      knockA: 0,
      knockB: 0,
      harmonyPlanes: [0.5, 0.5, 0.5],
      profileReveal: 0,
      profileNoteStep: 0,
      turnSever: 0,
      afterimageA: 0,
      afterimageB: 0,
      missingGSlack: 0,
      daylightMirror: 0,
      daylightNoteStep: 0,
      bleach: 0,
      codaLoneThread: 0,
      curve: { c15: 0.5, c20: 0.5, c21: 0.5, c24: 0.5, c26: 0.5, c27: 0.5, c28: 0.5, c34: 0.5, c35: 0.5 },
      env: new Float32Array(47),
      glow: new Float32Array(47),
      soloMode: false,
      activeNums: new Set(),
    };

    if (rawFrameFn) {
      var testName = scenes[0].name;
      if (rawFrameFn.length >= 3) {
        try {
          if (isValidGeomList(rawFrameFn(testName, 0.14, 0.5, 0.5, 0, probeState))) {
            frameCallMode = 'positional';
          }
        } catch (_) {}
      }
      if (frameCallMode === 'fallback') {
        try {
          if (isValidGeomList(rawFrameFn(testName, probeState))) {
            frameCallMode = 'state';
          }
        } catch (_) {}
      }
      if (frameCallMode === 'fallback') {
        try {
          if (isValidGeomList(rawFrameFn(testName, 0.14, 0.5, 0.5, 0, probeState))) {
            frameCallMode = 'positional';
          }
        } catch (_) {}
      }
    }

    function normalizeStrokes(raw, defaultColors) {
      var out = [];
      if (!Array.isArray(raw)) return out;
      var len = raw.length;
      for (var i = 0; i < len; i++) {
        var s = raw[i];
        if (!s || typeof s.d !== 'string') continue;
        var d = cleanPathD(s.d);
        var cKey = s.c && morphPalette[s.c] ? s.c : defaultColors[i % defaultColors.length];
        out.push({
          d: d,
          c: cKey,
          w: Number.isFinite(s.w) ? s.w : len <= 8 ? 2.45 : 2.0,
          l: Number.isFinite(s.l) ? clamp(s.l, 0, 1) : 0.8,
        });
      }
      return out;
    }

    var DEFAULT_SCENE_CYCLE = ['ice', 'pearl', 'iris', 'amber'];

    function evalScene(name, st, phase, accent, open, bendVal) {
      var raw = null;
      try {
        if (frameCallMode === 'state') {
          raw = rawFrameFn(name, st);
        } else if (frameCallMode === 'positional') {
          raw = rawFrameFn(name, phase, accent, open, bendVal, st);
        }
      } catch (_) {
        raw = null;
      }
      if (!isValidGeomList(raw)) {
        raw = fallbackHarpFrame(phase, st.mix, st.voice);
      }
      return normalizeStrokes(raw, DEFAULT_SCENE_CYCLE);
    }

    // Neutral pose generator for SetloomAudition.tubeMorph partner matching.
    function neutralScene(name) {
      if (typeof SHOW.neutral === 'function') {
        try {
          var nat = SHOW.neutral(name);
          if (isValidGeomList(nat)) return normalizeStrokes(nat, DEFAULT_SCENE_CYCLE);
        } catch (_) {}
      }
      return evalScene(name, probeState, 0.14, 0.5, 0.55, 0);
    }

    // Auto-calibrate morphField coordinate transform ONCE based on neutral scene bounds
    // so the sculpture always spans cleanly inside x: 240..1360, y: 40..540!
    var baseMorphTransform = '';
    if (typeof SHOW.sceneTransform === 'string' && SHOW.sceneTransform) {
      baseMorphTransform = SHOW.sceneTransform;
    } else {
      var bnd = measureGeomBounds(neutralScene(scenes[0].name));
      if (bnd) {
        var spanX = Math.max(1, bnd.maxX - bnd.minX);
        var spanY = Math.max(1, bnd.maxY - bnd.minY);
        if (bnd.cx > 420 && bnd.cx < 1180 && bnd.minX >= 80) {
          // Already emitted in stage-native 1600x720 coordinates (x: 240..1360, y: 40..540).
        } else if (Math.abs(bnd.cx) < 180 && bnd.minX < -20) {
          // Origin-centered coordinates -> center into (800, 290), scaling compact reels gently.
          var sc = spanX <= 460 ? clamp(Math.min(920 / spanX, 440 / spanY), 1.0, 1.8) : 1.0;
          baseMorphTransform = sc === 1 ? 'translate(800 290)' : 'translate(800 290) scale(' + fix3(sc) + ')';
        } else if (bnd.minX >= -20 && bnd.maxX <= 1180 && bnd.cx < 620) {
          // Local 1120x500 box -> shift into x: 240..1360, y: 40..540.
          baseMorphTransform = 'translate(' + fix(800 - bnd.cx) + ' ' + fix(290 - bnd.cy) + ')';
        }
      }
    }
    if (baseMorphTransform) {
      set(morphField, 'transform', baseMorphTransform);
    }

    // Instantiate real @appautomaton/setloom@0.1.0 tubeMorph engine.
    var tubeMorphFn = typeof SL.tubeMorph === 'function' ? SL.tubeMorph : typeof global.tubeMorph === 'function' ? global.tubeMorph : null;
    var bindings = SHOW.bindings || lib.bindings || {};
    var guides = SHOW.guides || lib.guides || {};
    var bendMorph = tubeMorphFn ? tubeMorphFn(morphPalette, bindings, guides) : null;

    // -------------------------------------------------------------------------
    // LAYER B: 4 Floating Artistically Evolved Rotary Glass Arcs (g#rotary-arcs)
    // Swiss-instrument etched micro-ticks + sleek inward radial glass needle (zero circular bezels!)
    //   Landscape — Left (x=112): WEIGHT (y=195), SWEEP (y=405); Right (x=1488): BRASS (y=195), VOICE (y=405)
    //   Portrait  — Balanced horizontal row at y=505, x=[114, 278, 442, 606], scale(1.06)
    // -------------------------------------------------------------------------
    var rotaryUnlitGroup = elt('g', unlitRoot, { id: 'rotary-arcs-unlit' });
    var rotaryLitGroup = elt('g', tubesRoot, { id: 'rotary-arcs' });
    var ARC_R = 48;
    var ARC_START = 0.76 * PI;
    var ARC_END = 2.24 * PI;
    var PORTRAIT_ARC_X = [114, 278, 442, 606];
    var PORTRAIT_ARC_Y = 505;
    var DEFAULT_ARC_SPECS = [
      { name: 'WEIGHT', x: 112, y: 195, curveKey: 'c15', color: 'amber', soloIds: [14, 15, 16, 17] },
      { name: 'SWEEP', x: 112, y: 405, curveKey: 'c27', color: 'ice', soloIds: [26, 27, 28] },
      { name: 'BRASS', x: 1488, y: 195, curveKey: 'c20', color: 'lilac', soloIds: [18, 19, 20, 21] },
      { name: 'VOICE', x: 1488, y: 405, curveKey: 'c24', color: 'rose', soloIds: [22, 23, 24, 25, 29] },
    ];
    var ARC_SPECS = DEFAULT_ARC_SPECS.map(function (def, idx) {
      var d = Array.isArray(SHOW.dials) && SHOW.dials[idx] ? SHOW.dials[idx] : null;
      return {
        name: d && d.label ? String(d.label).toUpperCase() : def.name,
        x: def.x,
        y: def.y,
        px: PORTRAIT_ARC_X[idx],
        py: PORTRAIT_ARC_Y,
        curveKey: (d && d.curve) || def.curveKey,
        color: (d && d.color && morphPalette[d.color]) ? d.color : def.color,
        soloIds: def.soloIds,
      };
    });

    var rotaryArcs = ARC_SPECS.map(function (spec) {
      var uG = group(rotaryUnlitGroup, spec.x, spec.y);
      var lG = group(rotaryLitGroup, spec.x, spec.y);

      // Sleek open unlit glass ghost rail (#262b30) + 13 subtle etched Swiss-instrument perimeter micro-ticks.
      drawPath(uG, arcPath(0, 0, ARC_R, ARC_START, ARC_END), '#262b30', 3.1, 0.85);
      var minorTicks = '';
      var majorTicks = '';
      for (var ti = 0; ti < 13; ti++) {
        var ta = ARC_START + ((ARC_END - ARC_START) * ti) / 12;
        var isMajor = ti === 0 || ti === 6 || ti === 12;
        var seg =
          'M' + polarPt(0, 0, ARC_R + 4.5, ta) + 'L' + polarPt(0, 0, isMajor ? ARC_R + 9.0 : ARC_R + 7.2, ta);
        if (isMajor) majorTicks += seg;
        else minorTicks += seg;
      }
      drawPath(uG, minorTicks, '#7d858d', 0.85, 0.34);
      drawPath(uG, majorTicks, '#939ca5', 1.0, 0.42);

      // Crisp quiet-authority uppercase mono label underneath (10.5px desktop, 13.5px portrait).
      var label = elt('text', uG, {
        x: '0',
        y: '65',
        'text-anchor': 'middle',
        fill: '#b0b6bc',
        'font-family': 'ui-monospace, "SF Mono", Menlo, Consolas, monospace',
        'font-size': '10.5',
        'letter-spacing': '0.16em',
      });
      label.textContent = spec.name;

      // Lit variable 3-layer blown-glass crescent + secondary crest aura tube + sleek inward radial glass needle (r: 45 -> 29).
      var arcTube = glass(lG, arcPath(0, 0, ARC_R, ARC_START, ARC_START + 0.2), spec.color, 2.8, 0.5);
      var crestTube = glass(lG, arcPath(0, 0, ARC_R - 5.5, ARC_START, ARC_START + 0.2), 'pearl', 2.2, 0);
      var needle = glass(lG, 'M0 -45L0 -29', 'pearl', 2.15, 0.65);

      return {
        spec: spec,
        uG: uG,
        lG: lG,
        label: label,
        arcTube: arcTube,
        crestTube: crestTube,
        needle: needle,
        lastDeg: '',
        lastLabelOp: -1,
        lastLabelFill: '#b0b6bc',
      };
    });

    // -------------------------------------------------------------------------
    // LAYER C: 6 Slim Spatial Return Glass Light Filaments (g#space-threads)
    //   Landscape — Left: x=24/34/44, Right: x=1556/1566/1576, y: 160..440
    //   Portrait  — Left: x=16/25/34, Right: x=686/695/704,    y: 85..385
    // -------------------------------------------------------------------------
    var spaceUnlitGroup = elt('g', unlitRoot, { id: 'space-threads-unlit' });
    var spaceLitGroup = elt('g', tubesRoot, { id: 'space-threads' });
    var LANDSCAPE_SPACE_Y0 = 160;
    var LANDSCAPE_SPACE_Y1 = 440;
    var PORTRAIT_SPACE_Y0 = 85;
    var PORTRAIT_SPACE_Y1 = 385;
    var spaceY0 = LANDSCAPE_SPACE_Y0;
    var spaceY1 = LANDSCAPE_SPACE_Y1;
    var spaceSpan = spaceY1 - spaceY0;
    var SPACE_SPECS = [
      { id: 41, x: 24, px: 16, color: 'ice' },
      { id: 42, x: 34, px: 25, color: 'jade' },
      { id: 43, x: 44, px: 34, color: 'iris' },
      { id: 44, x: 1556, px: 686, color: 'amber' },
      { id: 45, x: 1566, px: 695, color: 'lilac' },
      { id: 46, x: 1576, px: 704, color: 'pearl' },
    ];

    var spaceThreads = SPACE_SPECS.map(function (spec) {
      var trackColor = (SHOW.trackColors && SHOW.trackColors[spec.id]) || spec.color;
      var rail = drawPath(
        spaceUnlitGroup,
        'M' + spec.x + ' ' + spaceY0 + 'L' + spec.x + ' ' + spaceY1,
        '#20252b',
        1.25,
        0.62
      );
      var filament = glass(
        spaceLitGroup,
        'M' + spec.x + ' ' + spaceY1 + 'L' + spec.x + ' ' + (spaceY1 - 24),
        trackColor,
        1.8,
        0.2
      );
      var tip = glass(
        spaceLitGroup,
        'M' + spec.x + ' ' + (spaceY1 - 26) + 'L' + spec.x + ' ' + (spaceY1 - 22),
        'pearl',
        2.3,
        0.2
      );
      return {
        id: spec.id,
        x: spec.x,
        px: spec.px,
        curX: spec.x,
        colorKey: trackColor,
        rail: rail,
        filament: filament,
        tip: tip,
      };
    });

    // -------------------------------------------------------------------------
    // LAYER D: 12 Dreamy Track-Lit Kinetic Glass Pads (g#track-pads)
    //   y = 588..672, spanning x: 74..1526 (106 x 72 floating tiles, rx=9)
    //   Authentic ALTUM signs.js + motion.js part-by-part sub-path articulation!
    // -------------------------------------------------------------------------
    var padsUnlitGroup = elt('g', unlitRoot, { id: 'track-pads-unlit' });
    var padsLitGroup = elt('g', tubesRoot, { id: 'track-pads' });

    var heroIds =
      Array.isArray(SHOW.heroPads) && SHOW.heroPads.length === 12 ? SHOW.heroPads.slice() : DEFAULT_HERO_PADS.slice();

    var PAD_W = 106;
    var PAD_H = 72;
    var PAD_Y = 588;
    var PAD_X0 = 74;
    var PAD_X1 = 1526;
    var PAD_STEP = (PAD_X1 - PAD_X0 - PAD_W) / Math.max(1, heroIds.length - 1);

    // Map each hero pad to an authentic ALTUM part-by-part kinetic rig!
    function resolvePadKind(id) {
      var explicit = (SHOW.padMotions && SHOW.padMotions[id]) || (SHOW.motions && SHOW.motions[id]);
      if (explicit) return explicit;
      switch (id) {
        case 1: return 'beater';
        case 15: return 'step';
        case 20: return 'horn';
        case 22: return 'reed';
        case 24: return 'reply';
        case 25: return 'bars';
        case 26: return 'weave';
        case 27: return 'tide';
        case 28: return 'drops';
        case 29: return 'inhale';
        case 31: return 'mallets';
        case 46: return 'air';
        default: return 'flow';
      }
    }

    function padLabelText(id) {
      if (SHOW.padNames && SHOW.padNames[id]) return String(SHOW.padNames[id]).toUpperCase();
      if (SHOW.names && SHOW.names[id]) return String(SHOW.names[id]).toUpperCase();
      return DEFAULT_PAD_NAMES[id] || ('TR ' + String(id).padStart(2, '0'));
    }

    function buildKineticPad(id, index) {
      var x = PAD_X0 + index * PAD_STEP;
      var colorKey =
        (SHOW.trackColors && SHOW.trackColors[id]) ||
        (SHOW.colors && SHOW.colors[id]) ||
        DEFAULT_PAD_COLORS[id] ||
        'ice';
      var sw = getTriplet(colorKey);
      var signD = cleanPathD((SHOW.signs && SHOW.signs[id]) || DEFAULT_SIGNS[id] || 'M12 32Q40 12 68 32Q40 52 12 32');
      var parts = signD.match(/M[^M]*/g) || [signD];
      var kind = resolvePadKind(id);
      var labelName = padLabelText(id);

      // Unlit resting shell (dark recessed glass so silent pads sit genuinely quiet).
      var shell = group(padsUnlitGroup, x, PAD_Y);
      var tileRect = elt('rect', shell, {
        width: PAD_W,
        height: PAD_H,
        rx: '9',
        fill: '#101317',
        stroke: '#282e34',
        'stroke-width': '1.05',
      });
      var washRect = elt('rect', shell, {
        x: '1',
        y: '1',
        width: PAD_W - 2,
        height: PAD_H - 2,
        rx: '8',
        fill: sw[0],
        stroke: sw[1],
        'stroke-width': '1.5',
        opacity: '0.02',
      });

      // 80x64 sign scaled cleanly into the 106x72 tile.
      var iconScale = 'translate(' + fix(PAD_W * 0.5) + ' ' + fix(PAD_H * 0.49) + ') scale(0.84) translate(-40 -32)';
      var ghostGroup = elt('g', shell, { transform: iconScale });
      drawPath(ghostGroup, signD, '#394047', 4.2, 0.72);

      // Subtle uppercase mono track label cleanly tucked inside y=588..672 band.
      var labelEl = elt('text', shell, {
        x: fix(PAD_W * 0.5),
        y: '84',
        'text-anchor': 'middle',
        fill: '#5e6770',
        'font-family': 'ui-monospace, "SF Mono", Menlo, Consolas, monospace',
        'font-size': '8.5',
        'letter-spacing': '0.11em',
      });
      labelEl.textContent = labelName;

      // Lit blown-glass pad layer (participates in shared #bloom-stage phosphor halo!).
      var lit = group(padsLitGroup, x, PAD_Y);
      set(lit, 'data-pad', id);
      set(lit, 'data-motion', kind);

      var soloOutline = elt('rect', lit, {
        x: '-1.5',
        y: '-1.5',
        width: PAD_W + 3,
        height: PAD_H + 3,
        rx: '10.5',
        fill: 'none',
        stroke: sw[2],
        'stroke-width': '1.9',
        opacity: '0',
      });

      var iconContainer = elt('g', lit, { transform: iconScale });
      var body = elt('g', iconContainer);

      // Glowing bottom edge filament (ALTUM signs.js signature).
      var edgeFilament = glass(lit, 'M' + fix(PAD_W * 0.39) + ' ' + (PAD_H - 3) + 'L' + fix(PAD_W * 0.61) + ' ' + (PAD_H - 3), colorKey, 1.35, 0);

      // Helper: create a traveling hot-core spark along a specific glyph sub-path.
      var subTubes = [];
      function makeSubTube(d, w, colKey, startLit) {
        var t = glass(body, d, colKey || colorKey, w === undefined ? 3.2 : w, startLit || 0);
        subTubes.push({ tube: t, colKey: colKey || colorKey, isNeutral: colKey === 'pearl' || colKey === 'ivory' });
        return t;
      }

      function makeTraveler(pathD, segLen, w, colKey) {
        var t = makeSubTube(pathD, w || 2.4, colKey || 'pearl', 0);
        set(t.base, 'pathLength', '100');
        set(t.g, 'stroke-dasharray', segLen + ' ' + (100 - segLen));
        return function driveTravel(distFrac, strength) {
          var wrapped = ((distFrac % 1) + 1) % 1;
          var offset = -100 * wrapped + segLen * 0.5;
          t.g.setAttribute('stroke-dashoffset', offset.toFixed(1));
          t.light(strength);
        };
      }

      // Build authentic per-instrument kinetic articulation rig from actual sub-paths!
      var articulate;

      if (kind === 'beater' && parts.length >= 2) {
        // #01 Impact: static drumhead + swinging beater arm & mallet head + expanding impact ripple ring.
        var shellPart = makeSubTube(parts[0], 3.25, colorKey, 0);
        var beaterParts = parts.slice(1).map(function (pd) {
          return makeSubTube(pd, 3.2, colorKey, 0);
        });
        var impactRing = makeSubTube('M0 0', 1.85, 'pearl', 0);
        articulate = function (ctx) {
          shellPart.light(ctx.bright);
          var swing = -22 * ctx.hit;
          var pose = ctx.reduced ? '' : 'rotate(' + fix(swing) + ' 60 14)';
          for (var bi = 0; bi < beaterParts.length; bi++) {
            beaterParts[bi].g.setAttribute('transform', pose);
            beaterParts[bi].light(ctx.bright);
          }
          if (!ctx.reduced && ctx.pulseAge < 0.34 && ctx.energy > 0.06) {
            var q = clamp(ctx.pulseAge / 0.34, 0, 1);
            var rx = 3 + q * 16;
            var ry = rx * 0.68;
            impactRing.shape('M' + fix(39 - rx) + ' 33A' + fix(rx) + ' ' + fix(ry) + ' 0 1 0 ' + fix(39 + rx) + ' 33');
            impactRing.light(ctx.energy * (1 - q) * 0.85);
          } else {
            impactRing.light(0);
          }
          body.setAttribute('transform', ctx.reduced ? '' : 'translate(40 32) scale(' + fix3(1 + 0.06 * ctx.hit) + ' ' + fix3(1 - 0.07 * ctx.hit) + ') translate(-40 -32)');
        };
      } else if (kind === 'mallets' || kind === 'knock' || kind === 'sticks') {
        // #31 Knock: resonant beam + box + twin striking mallets driven directly by knockA & knockB (360ms apart!) + ripple.
        var hasSticks = parts.length >= 2;
        var baseBody = hasSticks && parts.length >= 3 ? makeSubTube(parts.slice(0, parts.length - 2).join(''), 3.15, colorKey, 0) : null;
        var stickA = makeSubTube(hasSticks ? parts[parts.length - 2] : parts[0], 3.25, colorKey, 0);
        var stickB = hasSticks ? makeSubTube(parts[parts.length - 1], 3.25, colorKey, 0) : null;
        var knockRing = makeSubTube('M0 0', 1.9, 'pearl', 0);
        articulate = function (ctx) {
          var kA = ctx.idle ? Math.max(0, Math.sin(ctx.wallT * 1.9)) * ctx.idleAmt : Math.max(ctx.knockA, ctx.hit * 0.65);
          var kB = ctx.idle ? Math.max(0, Math.sin(ctx.wallT * 1.9 - 1.15)) * ctx.idleAmt : Math.max(ctx.knockB, ctx.hit * 0.45);
          if (baseBody) baseBody.light(ctx.bright);
          stickA.g.setAttribute('transform', ctx.reduced ? '' : 'rotate(' + fix(25 * kA) + ' 19 10)');
          stickA.light(clamp(ctx.bright + kA * 0.45, 0, 1));
          if (stickB) {
            stickB.g.setAttribute('transform', ctx.reduced ? '' : 'rotate(' + fix(-25 * kB) + ' 60 10)');
            stickB.light(clamp(ctx.bright + kB * 0.45, 0, 1));
          }
          var kPeak = Math.max(kA, kB);
          if (!ctx.reduced && kPeak > 0.08) {
            var q = clamp(1 - kPeak, 0, 1);
            var rx = 3 + q * 15;
            var cx = kB > kA ? 46 : 35;
            knockRing.shape('M' + fix(cx - rx) + ' 33A' + fix(rx) + ' ' + fix(rx * 0.58) + ' 0 1 0 ' + fix(cx + rx) + ' 33');
            knockRing.light(kPeak * 0.84);
          } else {
            knockRing.light(0);
          }
        };
      } else if (kind === 'bars' && parts.length >= 2) {
        // #25 Upright: 4 articulated piano hammers/keys bobbing cleanly in harmonic cadence!
        var keys = parts.map(function (pd) {
          return makeSubTube(pd, 3.15, colorKey, 0);
        });
        var keySpark = makeTraveler(parts[0], 24, 2.2, 'pearl');
        articulate = function (ctx) {
          var n = keys.length;
          var phase = ctx.idle ? ctx.wallT * 1.3 : ctx.t * 3.4;
          var activeKey = Math.floor(Math.abs(phase)) % n;
          for (var ki = 0; ki < n; ki++) {
            var wave = Math.max(0, Math.sin(phase * 1.4 - ki * 1.05));
            var accent = ki === activeKey ? 1 : 0.32;
            var dy = ctx.reduced ? 0 : (ki % 2 === 0 ? -5.5 : 4.5) * wave * accent * Math.max(ctx.energy, ctx.idleAmt);
            keys[ki].g.setAttribute('transform', dy ? 'translate(0 ' + fix(dy) + ')' : '');
            keys[ki].light(clamp(ctx.bright * (0.72 + 0.35 * wave * accent) + wave * 0.25 * ctx.energy, 0, 1));
          }
          keySpark(phase * 0.28, ctx.reduced ? 0 : Math.max(ctx.energy, ctx.idleAmt) * 0.78);
        };
      } else if (kind === 'drops' && parts.length >= 2) {
        // #28 Low sweep: two falling low notes bobbing gently above the quiet open basin for the missing third!
        var dropTubes = parts.map(function (pd) {
          return makeSubTube(pd, 3.15, colorKey, 0);
        });
        var dropChase = makeTraveler(parts[0], 22, 2.25, 'pearl');
        articulate = function (ctx) {
          var amt = Math.max(ctx.energy, ctx.idleAmt * 0.7);
          var clk = ctx.idle ? ctx.wallT * 1.4 : ctx.t * 2.8;
          for (var di = 0; di < dropTubes.length; di++) {
            if (di < 2) {
              var bob = Math.max(0, Math.sin(clk - di * 1.45)) * amt;
              var dy = ctx.reduced ? 0 : 5.5 * bob;
              dropTubes[di].g.setAttribute('transform', dy ? 'translate(0 ' + fix(dy) + ')' : '');
              dropTubes[di].light(clamp(ctx.bright * (0.76 + 0.3 * bob) + bob * 0.28, 0, 1));
            } else {
              // Third sub-path is the quiet receptive basin.
              dropTubes[di].light(ctx.bright * 0.78);
            }
          }
          dropChase(clk * 0.16, ctx.reduced ? 0 : amt * 0.8);
        };
      } else if (kind === 'horn') {
        // #20 Dark Brass: backward-flowing inner coil filament + dual bell breath pressure arcs!
        var hornTube = makeSubTube(signD, 3.2, colorKey, 0);
        var hornChase = makeTraveler(parts[0], 20, 2.55, 'pearl');
        var breathA = makeSubTube('M0 0', 2.0, colorKey, 0);
        var breathB = makeSubTube('M0 0', 1.55, 'pearl', 0);
        articulate = function (ctx) {
          hornTube.light(ctx.bright);
          var amt = Math.max(ctx.energy, ctx.idleAmt * 0.7);
          var q = (ctx.idle ? ctx.wallT * 0.42 : ctx.t * 0.72) % 1;
          var swell = amt * (0.52 + 0.48 * Math.sin(TAU * q));
          if (!ctx.reduced) {
            body.setAttribute('transform', 'translate(' + fix(-1.8 * swell) + ' 0) rotate(' + fix(-3.6 * swell) + ' 32 33)');
            hornChase(1 - q, amt * 0.92);
            var breaths = [breathA, breathB];
            for (var bi = 0; bi < 2; bi++) {
              var u = (q + 0.45 - bi * 0.3 + 2) % 1;
              var bx = 65 + u * 11;
              var by = 23 - u * 3;
              var bh = 5 + 11 * u;
              breaths[bi].shape(
                'M' + fix(bx - bh * 0.3) + ' ' + fix(by - bh) +
                'Q' + fix(bx + 4 + u * 5) + ' ' + fix(by - 1.5) + ' ' + fix(bx + bh * 0.3) + ' ' + fix(by + bh)
              );
              breaths[bi].light(Math.sin(PI * u) * amt * (bi ? 0.56 : 0.85));
            }
          } else {
            body.setAttribute('transform', '');
            hornChase(0, 0);
            breathA.light(0);
            breathB.light(0);
          }
        };
      } else if ((kind === 'weave' || kind === 'tide' || kind === 'reed') && parts.length >= 2) {
        // #26 Slipstream (weave), #27 High sweep (tide), #22 Vowel (reed):
        // Multi-strand traveling hot-core pulses along EVERY sub-path (exact ALTUM motion.js!).
        var multiBody = makeSubTube(signD, 3.1, colorKey, 0);
        var strands = parts.map(function (pd, idx) {
          return makeTraveler(pd, kind === 'weave' ? 24 : 20, idx === 0 ? 2.45 : 2.15, idx === 0 ? 'pearl' : colorKey);
        });
        articulate = function (ctx) {
          multiBody.light(ctx.bright);
          var amt = Math.max(ctx.energy, ctx.idleAmt * 0.75);
          if (!ctx.reduced && amt > 0.03) {
            var rate = kind === 'weave' ? 1.55 : kind === 'tide' ? 1.25 : 0.9;
            var flow = (ctx.idle ? ctx.wallT * 0.48 : ctx.t * rate);
            for (var si = 0; si < strands.length; si++) {
              var dir = kind === 'weave' && si % 2 === 1 ? -1 : 1;
              strands[si](dir * flow + si * 0.24, amt * (si === 0 ? 0.94 : 0.74));
            }
            if (kind === 'weave') {
              var sy = 1 + 0.11 * amt * Math.sin(flow * TAU);
              body.setAttribute('transform', 'translate(40 32) scale(1 ' + fix3(sy) + ') translate(-40 -32)');
            } else if (kind === 'tide') {
              body.setAttribute('transform', 'translate(0 ' + fix(-3.2 * amt - 2.0 * ctx.curveVal) + ') rotate(' + fix(4.0 * amt * Math.sin(flow * 2.8)) + ' 40 32)');
            } else {
              var vSwell = 0.5 + 0.5 * Math.sin(flow * 3.1);
              body.setAttribute('transform', 'translate(40 32) scale(' + fix3(1 + 0.06 * amt * vSwell) + ' ' + fix3(1 + 0.10 * amt * vSwell) + ') translate(-40 -32)');
            }
          } else {
            for (var sj = 0; sj < strands.length; sj++) strands[sj](0, 0);
            body.setAttribute('transform', '');
          }
        };
      } else {
        // Flowing / Sweeping / Sustained Tracks:
        // #15 Ladder (step), #24 Answer (reply), #29 Rev Vowel (inhale), #46 Upper Air (air)
        var mainTube = makeSubTube(signD, 3.2, colorKey, 0);
        var segLen = kind === 'step' ? 24 : kind === 'air' ? 22 : 18;
        var primaryTravel = makeTraveler(parts[0], segLen, 2.45, 'pearl');
        var secondaryTravel = parts.length >= 2 ? makeTraveler(parts[1], 16, 2.0, colorKey) : null;
        var tertiaryTravel = parts.length >= 3 ? makeTraveler(parts[2], 16, 1.9, 'pearl') : null;

        articulate = function (ctx) {
          mainTube.light(ctx.bright);
          var amt = Math.max(ctx.energy, ctx.idleAmt * 0.75);
          if (ctx.reduced || amt <= 0.03) {
            primaryTravel(0, 0);
            if (secondaryTravel) secondaryTravel(0, 0);
            if (tertiaryTravel) tertiaryTravel(0, 0);
            body.setAttribute('transform', '');
            return;
          }
          var clk = ctx.idle ? ctx.wallT * 0.45 : ctx.t * 0.85;
          var reverseDir = kind === 'inhale' || kind === 'reverse' || kind === 'reply';
          var speed = kind === 'step' ? 1.55 : kind === 'air' ? 0.72 : 0.95;
          var pos = reverseDir ? 1 - ((clk * speed) % 1) : (clk * speed) % 1;
          primaryTravel(pos, amt * 0.92);
          if (secondaryTravel) {
            secondaryTravel(reverseDir ? 1 - ((clk * speed * 0.85 + 0.22) % 1) : (clk * speed * 0.85 + 0.22) % 1, amt * 0.70);
          }
          if (tertiaryTravel) {
            tertiaryTravel(reverseDir ? 1 - ((clk * speed * 0.7 + 0.45) % 1) : (clk * speed * 0.7 + 0.45) % 1, amt * 0.62);
          }

          var pose = '';
          if (kind === 'step') {
            var bounce = Math.sin(ctx.beatPhase * TAU * 2);
            pose = 'translate(0 ' + fix(2.8 * ctx.hit + 1.6 * amt * bounce) + ') translate(40 32) scale(' + fix3(1 + 0.04 * amt) + ' ' + fix3(1 + 0.09 * amt * Math.cos(clk * 4)) + ') translate(-40 -32)';
          } else if (kind === 'reply') {
            pose = 'translate(' + fix(-4.8 * ctx.hit) + ' 0)';
          } else if (kind === 'inhale' || kind === 'reverse') {
            var rSwell = 0.5 - 0.5 * Math.cos(clk * 2.8);
            pose = 'translate(40 32) scale(' + fix3(1 - 0.16 * amt * rSwell) + ' ' + fix3(1 + 0.08 * amt * rSwell) + ') translate(-40 -32)';
          } else if (kind === 'air') {
            pose = 'translate(0 ' + fix(-3.0 * Math.sin(clk * 2.4) * amt) + ') rotate(' + fix(5.5 * amt * Math.sin(clk * 1.9)) + ' 40 32)';
          } else {
            pose = 'translate(40 32) scale(' + fix3(1 + 0.07 * ctx.hit) + ') translate(-40 -32)';
          }
          body.setAttribute('transform', pose);
        };
      }

      // Interactive top-level hit target (.pad-hit) so clicking solos the track cleanly!
      var hovered = false;
      var hitRect = elt('rect', hitsRoot, {
        class: 'pad-hit',
        'data-track-num': id,
        x: fix(x),
        y: fix(PAD_Y),
        width: PAD_W,
        height: PAD_H + 16,
        rx: '9',
        fill: 'transparent',
        'pointer-events': 'all',
        role: 'button',
        tabindex: '0',
        'aria-label': 'Solo ' + labelName,
        'aria-pressed': 'false',
      });
      hitRect.style.cursor = 'pointer';

      function triggerSolo(ev) {
        if (ev) ev.stopPropagation();
        onSoloToggle(id);
      }
      hitRect.addEventListener('click', triggerSolo);
      hitRect.addEventListener('keydown', function (ev) {
        if (ev.key === 'Enter' || ev.key === ' ') {
          ev.preventDefault();
          triggerSolo(ev);
        }
      });
      hitRect.addEventListener('pointerenter', function () {
        hovered = true;
      });
      hitRect.addEventListener('pointerleave', function () {
        hovered = false;
      });

      var prevEnv = 0;
      var lastStrikeT = -99;

      return {
        id: id,
        index: index,
        x: x,
        colorKey: colorKey,
        shell: shell,
        lit: lit,
        tileRect: tileRect,
        washRect: washRect,
        ghostGroup: ghostGroup,
        labelEl: labelEl,
        soloOutline: soloOutline,
        edgeFilament: edgeFilament,
        subTubes: subTubes,
        hitRect: hitRect,
        articulate: articulate,
        getHovered: function () { return hovered; },
        trackTransient: function (envVal, nowT) {
          var rise = envVal - prevEnv;
          if (rise > 0.14 && envVal > 0.28) {
            lastStrikeT = nowT;
          }
          prevEnv = envVal;
          var age = nowT - lastStrikeT;
          if (age < 0 || age > 4) age = 4;
          var hit = age < 0.35 ? Math.exp(-age * 9.0) * Math.cos(age * 15) * clamp(envVal * 1.4, 0.25, 1) : Math.max(0, rise * 2.2);
          return { hit: clamp(hit, -0.4, 1), pulseAge: age };
        },
        lastWashOp: -1,
        lastGhostOp: -1,
        lastSoloOp: -1,
        lastPressed: '',
      };
    }

    var pads = heroIds.map(buildKineticPad);

    // -------------------------------------------------------------------------
    // Responsive Portrait Reflow Pass (ZERO DOM duplication!)
    //   Landscape: 1600x720 (existing stage geometry)
    //   Portrait : 720x1080 (commanding hero sculpture + 1x4 rotary row + 3x4 tactile pad grid)
    // -------------------------------------------------------------------------
    var PORTRAIT_MORPH_TX = 'translate(360 225) scale(0.56) translate(-800 -305)';
    var PORTRAIT_PAD_COLS = [26, 198, 370, 542];
    var PORTRAIT_PAD_ROWS = [605, 745, 885];
    var PORTRAIT_PAD_SCALE = 1.434; // 106 * 1.434 = 152.0 SVG units (~76px on 390px phone)
    var portraitMQ =
      typeof global.matchMedia === 'function'
        ? global.matchMedia('(max-width: 720px) and (orientation: portrait), (max-aspect-ratio: 4/5) and (min-height: 700px)')
        : null;
    var stageBox = svgEl.parentElement || null;
    var lastPortraitLayout = null;
    var lastFullscreenLayout = null;
    var lastRenderState = null;

    function syncStageBoxStyle(isPortrait, isFullscreen) {
      if (!stageBox) return;
      if (isPortrait && !isFullscreen) {
        stageBox.style.aspectRatio = '720 / 1080';
        stageBox.style.height = 'auto';
        stageBox.style.minHeight = '0';
        stageBox.style.maxHeight = 'min(64svh, 680px)';
        stageBox.style.maxWidth = 'min(100%, calc(min(64svh, 680px) * 720 / 1080))';
      } else {
        stageBox.style.aspectRatio = '';
        stageBox.style.height = '';
        stageBox.style.minHeight = '';
        stageBox.style.maxHeight = '';
        stageBox.style.maxWidth = '';
      }
    }

    function applyLayout() {
      var isPortrait = Boolean(portraitMQ && portraitMQ.matches);
      var isFullscreen = Boolean(
        stageBox &&
          typeof document !== 'undefined' &&
          (document.fullscreenElement === stageBox || document.webkitFullscreenElement === stageBox)
      );
      if (isPortrait === lastPortraitLayout && isFullscreen === lastFullscreenLayout) return;
      var portraitChanged = isPortrait !== lastPortraitLayout;
      lastPortraitLayout = isPortrait;
      lastFullscreenLayout = isFullscreen;

      syncStageBoxStyle(isPortrait, isFullscreen);
      if (!portraitChanged) return;

      if (isPortrait) {
        set(svgEl, 'viewBox', '0 0 720 1080');
        set(
          morphField,
          'transform',
          baseMorphTransform ? PORTRAIT_MORPH_TX + ' ' + baseMorphTransform : PORTRAIT_MORPH_TX
        );

        for (var ai = 0; ai < rotaryArcs.length; ai++) {
          var arc = rotaryArcs[ai];
          var arcTx = 'translate(' + arc.spec.px + ' ' + arc.spec.py + ') scale(1.06)';
          set(arc.uG, 'transform', arcTx);
          set(arc.lG, 'transform', arcTx);
          set(arc.label, 'font-size', '13.5');
          set(arc.label, 'y', '66');
        }

        spaceY0 = PORTRAIT_SPACE_Y0;
        spaceY1 = PORTRAIT_SPACE_Y1;
        spaceSpan = spaceY1 - spaceY0;
        for (var si = 0; si < spaceThreads.length; si++) {
          var th = spaceThreads[si];
          th.curX = th.px;
          set(th.rail, 'd', 'M' + th.curX + ' ' + spaceY0 + 'L' + th.curX + ' ' + spaceY1);
          th.filament.shape('M' + th.curX + ' ' + spaceY1 + 'L' + th.curX + ' ' + (spaceY1 - 24));
          th.tip.shape('M' + th.curX + ' ' + (spaceY1 - 26) + 'L' + th.curX + ' ' + (spaceY1 - 22));
        }

        for (var pi = 0; pi < pads.length; pi++) {
          var pad = pads[pi];
          var colX = PORTRAIT_PAD_COLS[pi % 4];
          var rowY = PORTRAIT_PAD_ROWS[Math.floor(pi / 4)];
          var padTx = 'translate(' + colX + ' ' + rowY + ') scale(' + PORTRAIT_PAD_SCALE + ')';
          set(pad.shell, 'transform', padTx);
          set(pad.lit, 'transform', padTx);
          set(pad.labelEl, 'y', '86.5');
          set(pad.labelEl, 'font-size', '11.8');
          set(pad.labelEl, 'letter-spacing', '0.06em');
          set(pad.hitRect, 'x', colX);
          set(pad.hitRect, 'y', rowY);
          set(pad.hitRect, 'width', '152');
          set(pad.hitRect, 'height', '128');
          set(pad.hitRect, 'rx', '13');
        }
      } else {
        set(svgEl, 'viewBox', '0 0 1600 720');
        if (baseMorphTransform) set(morphField, 'transform', baseMorphTransform);
        else morphField.removeAttribute('transform');

        for (var aj = 0; aj < rotaryArcs.length; aj++) {
          var arcL = rotaryArcs[aj];
          var arcLTx = 'translate(' + fix(arcL.spec.x) + ' ' + fix(arcL.spec.y) + ')';
          set(arcL.uG, 'transform', arcLTx);
          set(arcL.lG, 'transform', arcLTx);
          set(arcL.label, 'font-size', '10.5');
          set(arcL.label, 'y', '65');
        }

        spaceY0 = LANDSCAPE_SPACE_Y0;
        spaceY1 = LANDSCAPE_SPACE_Y1;
        spaceSpan = spaceY1 - spaceY0;
        for (var sj = 0; sj < spaceThreads.length; sj++) {
          var thL = spaceThreads[sj];
          thL.curX = thL.x;
          set(thL.rail, 'd', 'M' + thL.curX + ' ' + spaceY0 + 'L' + thL.curX + ' ' + spaceY1);
          thL.filament.shape('M' + thL.curX + ' ' + spaceY1 + 'L' + thL.curX + ' ' + (spaceY1 - 24));
          thL.tip.shape('M' + thL.curX + ' ' + (spaceY1 - 26) + 'L' + thL.curX + ' ' + (spaceY1 - 22));
        }

        for (var pj = 0; pj < pads.length; pj++) {
          var padL = pads[pj];
          var padLTx = 'translate(' + fix(padL.x) + ' ' + fix(PAD_Y) + ')';
          set(padL.shell, 'transform', padLTx);
          set(padL.lit, 'transform', padLTx);
          set(padL.labelEl, 'y', '84');
          set(padL.labelEl, 'font-size', '8.5');
          set(padL.labelEl, 'letter-spacing', '0.11em');
          set(padL.hitRect, 'x', fix(padL.x));
          set(padL.hitRect, 'y', fix(PAD_Y));
          set(padL.hitRect, 'width', PAD_W);
          set(padL.hitRect, 'height', PAD_H + 16);
          set(padL.hitRect, 'rx', '9');
        }
      }

      if (lastRenderState) {
        render(lastRenderState);
      }
    }

    if (portraitMQ) {
      if (typeof portraitMQ.addEventListener === 'function') {
        portraitMQ.addEventListener('change', applyLayout);
      } else if (typeof portraitMQ.addListener === 'function') {
        portraitMQ.addListener(applyLayout);
      }
    }
    if (typeof global.addEventListener === 'function') {
      global.addEventListener('resize', applyLayout);
    }
    if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
      document.addEventListener('fullscreenchange', applyLayout);
    }

    // Pre-allocated derived scene state object (zero per-frame heap allocation).
    var sceneState = {};
    var padCtx = {
      t: 0,
      wallT: 0,
      beatPhase: 0,
      idle: true,
      idleAmt: 0,
      reduced: false,
      bright: 0,
      energy: 0,
      hit: 0,
      pulseAge: 4,
      knockA: 0,
      knockB: 0,
      curveVal: 0,
    };

    var lastSceneAttr = '';
    var lastMorphAttr = '';
    var lastHaloOp = -1;
    var lastRotaryFade = -1;
    var lastSpaceFade = -1;

    // -------------------------------------------------------------------------
    // Main 60fps Render Loop (ZERO DOM node creation!)
    // -------------------------------------------------------------------------
    function render(state) {
      lastRenderState = state;
      var s = state || {};
      var t = Number(s.t) || 0;
      var wallT = Number.isFinite(s.wallT) ? s.wallT : t;
      var bar = Number(s.bar) || 1;
      var beatPhase = Number(s.beatPhase) || 0;
      var idle = Boolean(s.idle);
      var reduced = Boolean(s.reducedMotion);
      var soloMode = Boolean(s.soloMode);
      var activeNums = s.activeNums;
      var env = s.env || probeState.env;
      var glowEnv = s.glow || env;
      var curve = s.curve || probeState.curve;
      var mixLvl = clamp(Number(s.mix) || 0, 0, 1);
      var onset = clamp(Number(s.onset) || 0, 0, 1);
      var kick = clamp(Number(s.kick) || 0, 0, 1);
      var bass = clamp(Number(s.bass) || 0, 0, 1);
      var slipstream = clamp(Number(s.slipstream) || 0, 0, 1);
      var highSweep = clamp(Number(s.highSweep) || 0, 0, 1);
      var brass = clamp(Number(s.brass) || 0, 0, 1);
      var voice = clamp(Number(s.voice) || 0, 0, 1);
      var piano = clamp(Number(s.piano !== undefined ? s.piano : s.pianoWarmth) || 0, 0, 1);
      var upperAir = clamp(Number(s.upperAir) || 0, 0, 1);
      var rearMist = clamp(Number(s.rearMist) || 0, 0, 1);
      var knockA = clamp(Number(s.knockA) || 0, 0, 1);
      var knockB = clamp(Number(s.knockB) || 0, 0, 1);
      var missingG = clamp(Number(s.missingGSlack) || 0, 0, 1);
      var daylight = clamp(Number(s.daylightMirror) || 0, 0, 1);
      var bleach = clamp(Number(s.bleach) || 0, 0, 1);
      var coda = clamp(Number(s.codaLoneThread) || 0, 0, 1);

      // Modulate shared dual-sigma phosphor halo subtly around 0.46 (0.38..0.52).
      var haloTarget = (0.44 + 0.08 * mixLvl + 0.04 * onset) * (1 - 0.16 * coda) * (1 - 0.12 * missingG);
      var haloQ = Math.round(clamp(haloTarget, 0.30, 0.56) * 100);
      if (haloQ !== lastHaloOp) {
        lastHaloOp = haloQ;
        bloomHalo.setAttribute('opacity', (haloQ / 100).toFixed(2));
      }

      // =======================================================================
      // LAYER A: Central Continuous tubeMorph Sculpture (24-tube pool)
      // =======================================================================
      var sceneIdx = 0;
      if (!idle) {
        for (var si = scenes.length - 1; si >= 0; si--) {
          if (bar >= scenes[si].bar) {
            sceneIdx = si;
            break;
          }
        }
      }
      var curScene = scenes[sceneIdx];
      var prevScene = scenes[Math.max(0, sceneIdx - 1)];
      var curName = curScene.name;
      var prevName = prevScene.name;
      var u =
        idle || reduced || prevName === curName || !curScene.duration
          ? 1
          : clamp((bar - curScene.bar) / curScene.duration, 0, 1);

      // In idle (0:00), breathe & ripple harp smoothly via wallT so opening frame is unmistakably alive!
      var idleRipple = 0.5 + 0.5 * Math.sin(wallT * 0.72);
      var phase = idle
        ? ((reduced ? wallT * 0.015 : wallT * 0.082) % 1 + 1) % 1
        : (((bar - 1) / 4) % 1 + 1) % 1;

      sceneState.t = idle ? wallT * 0.65 : t;
      sceneState.wallT = wallT;
      sceneState.bar = idle ? 1 + (reduced ? wallT * 0.04 : wallT * 0.34) : bar;
      sceneState.phase = phase;
      sceneState.u = phase;
      sceneState.beatPhase = idle ? (wallT * 0.65) % 1 : beatPhase;
      sceneState.idle = idle;
      sceneState.playing = Boolean(s.playing);
      sceneState.reducedMotion = reduced;
      sceneState.soloMode = soloMode;
      sceneState.activeNums = activeNums;
      sceneState.env = env;
      sceneState.glow = glowEnv;
      sceneState.curve = curve;
      sceneState.c15 = Number.isFinite(curve.c15) ? curve.c15 : 0.5;
      sceneState.c20 = Number.isFinite(curve.c20) ? curve.c20 : 0.5;
      sceneState.c24 = Number.isFinite(curve.c24) ? curve.c24 : 0.5;
      sceneState.c27 = Number.isFinite(curve.c27) ? curve.c27 : 0.5;
      sceneState.mix = idle ? 0.44 + 0.18 * idleRipple : mixLvl;
      sceneState.onset = idle ? 0.16 + 0.12 * Math.sin(wallT * 1.45) : onset;
      sceneState.kick = idle ? 0.28 + 0.14 * Math.sin(wallT * 0.9) : kick;
      sceneState.bass = idle ? 0.36 + 0.16 * Math.cos(wallT * 0.64) : bass;
      sceneState.slipstream = idle ? 0.32 + 0.18 * Math.sin(wallT * 1.1) : slipstream;
      sceneState.highSweep = idle ? 0.35 + 0.15 * Math.cos(wallT * 0.85) : highSweep;
      sceneState.brass = idle ? 0.30 + 0.14 * Math.sin(wallT * 0.55) : brass;
      sceneState.voice = idle ? 0.46 + 0.18 * Math.sin(wallT * 0.78 + 0.6) : voice;
      sceneState.piano = idle ? 0.38 + 0.12 * Math.cos(wallT * 0.62) : piano;
      sceneState.upperAir = idle ? 0.34 + 0.14 * Math.sin(wallT * 0.5) : upperAir;
      sceneState.rearMist = idle ? 0.24 + 0.12 * Math.cos(wallT * 0.44) : rearMist;
      sceneState.knockA = knockA;
      sceneState.knockB = knockB;
      sceneState.harmonyPlanes = s.harmonyPlanes || probeState.harmonyPlanes;
      sceneState.profileReveal = clamp(Number(s.profileReveal) || 0, 0, 1);
      sceneState.profileNoteStep = Number(s.profileNoteStep) || 0;
      sceneState.turnSever = clamp(Number(s.turnSever) || 0, 0, 1);
      sceneState.afterimageA = clamp(Number(s.afterimageA) || 0, 0, 1);
      sceneState.afterimageB = clamp(Number(s.afterimageB) || 0, 0, 1);
      sceneState.missingGSlack = missingG;
      sceneState.daylightMirror = daylight;
      sceneState.daylightNoteStep = Number(s.daylightNoteStep) || 0;
      sceneState.bleach = bleach;
      sceneState.codaLoneThread = coda;

      var accentArg = idle ? 0.42 + 0.18 * idleRipple : Math.max(kick, onset, slipstream * 0.8);
      var openArg = idle ? 0.52 + 0.18 * Math.cos(wallT * 0.48) : Math.max(curve.c27 || 0, curve.c15 || 0, highSweep);
      var bendArg = idle ? 0.25 * Math.sin(wallT * 0.6) : (curve.c24 || 0.5) - 0.5;

      var targetGeom = evalScene(curName, sceneState, phase, accentArg, openArg, bendArg);
      var geom = targetGeom;
      var isMorphing = u > 0.002 && u < 0.998 && bendMorph !== null;

      if (isMorphing) {
        var beforeGeom = evalScene(prevName, sceneState, phase, accentArg, openArg, bendArg);
        try {
          geom = bendMorph(prevName, curName, beforeGeom, targetGeom, u, neutralScene);
        } catch (_) {
          geom = u < 0.5 ? beforeGeom : targetGeom;
          isMorphing = false;
        }
      }

      if (curName !== lastSceneAttr) {
        lastSceneAttr = curName;
        morphField.setAttribute('data-scene', curName);
      }
      var morphTag = isMorphing ? prevName + '>' + curName : '';
      if (morphTag !== lastMorphAttr) {
        lastMorphAttr = morphTag;
        if (morphTag) morphField.setAttribute('data-morph', morphTag);
        else morphField.removeAttribute('data-morph');
      }

      // Solo modulation profile so soloing #26, #27, #46, #22, #28, #20, #25, #31, etc.
      // visibly isolates that voice's signature light energy, stroke selection, and color!
      var soloNum = soloMode ? firstActiveNum(activeNums) : null;
      var soloColorKey =
        soloNum !== null
          ? (SHOW.trackColors && SHOW.trackColors[soloNum]) || DEFAULT_PAD_COLORS[soloNum] || defaultNeutralKey
          : null;
      var soloEnergy =
        soloNum !== null ? clamp(Math.max(env[soloNum] || 0, (glowEnv[soloNum] || 0) * 0.78), 0, 1) : 1;

      // Choose up to POOL_SIZE active non-empty strokes cleanly.
      var renderCount = Math.min(POOL_SIZE, geom.length);
      var heroSparkD = 'M0 0';
      var heroSparkScore = -1;

      for (var gi = 0; gi < POOL_SIZE; gi++) {
        var tube = morphPool[gi];
        if (gi >= renderCount) {
          tube.shape('M0 0');
          tube.light(0);
          continue;
        }
        var stItem = geom[gi];
        var dStr = stItem && stItem.d ? cleanPathD(stItem.d) : 'M0 0';
        if (dStr === 'M0 0') {
          tube.shape('M0 0');
          tube.light(0);
          continue;
        }

        var rawW = Number.isFinite(stItem.w) ? stItem.w : 2.15;
        var rawL = Number.isFinite(stItem.l) ? stItem.l : 0.78;
        // Strictly honor intentionally silent scene strokes (rupture bridges, released brass tiers, folded coda threads).
        if (rawL <= 0.002) {
          tube.shape('M0 0');
          tube.light(0);
          continue;
        }
        var cKey = stItem.c || defaultNeutralKey;
        var paintTrip = resolveBleachedInk(stItem.ink, cKey, bleach);

        // Apply distinct solo visual voice sculpt when a stem is soloed!
        if (soloMode && soloNum !== null) {
          var soloTrip = resolveBleachedKey(soloColorKey, bleach);
          var soloPearl = resolveBleachedKey('pearl', bleach);
          var frac = gi / Math.max(1, renderCount - 1);

          if (soloNum === 26) {
            // #26 Slipstream: crisp electric pulsing filaments, every 3rd accented!
            var hit3 = gi % 3 === 0;
            paintTrip = hit3 ? soloTrip : resolveBleachedKey('jade', bleach);
            rawL = (hit3 ? 0.34 + 0.66 * soloEnergy : 0.08 + 0.38 * soloEnergy) * (0.75 + 0.25 * Math.sin(beatPhase * TAU * 3 + gi));
            rawW = hit3 ? rawW * 1.18 : rawW * 0.72;
          } else if (soloNum === 27) {
            // #27 High Sweep: airy lifted upper arcs opening with curve.c27, lower pared away!
            var upperMask = smoothstep(0.25, 0.85, frac);
            paintTrip = frac > 0.6 ? soloTrip : soloPearl;
            rawL = (0.06 + 0.92 * upperMask) * (0.28 + 0.72 * Math.max(soloEnergy, curve.c27 || 0));
            rawW = rawW * (0.75 + 0.45 * upperMask);
          } else if (soloNum === 46) {
            // #46 Upper Air: ethereal shimmering outer halo filaments & crystalline breath!
            var outerMask = Math.abs(frac - 0.5) * 2;
            paintTrip = outerMask > 0.45 ? soloPearl : soloTrip;
            rawL = (0.14 + 0.82 * outerMask) * (0.32 + 0.68 * soloEnergy);
            rawW = rawW * (0.68 + 0.42 * outerMask);
          } else if (soloNum === 22 || soloNum === 24) {
            // #22 Vowel / #24 Answer: glowing central vocal contour!
            var centerMask = 1 - Math.abs(frac - 0.5) * 1.4;
            paintTrip = soloTrip;
            rawL = clamp(centerMask, 0.12, 1) * (0.28 + 0.76 * soloEnergy);
            rawW = rawW * (0.9 + 0.32 * clamp(centerMask, 0, 1));
          } else if (soloNum === 20 || soloNum === 18 || soloNum === 19) {
            // #20 Dark Brass / strings: broad weighted harmonic planes!
            paintTrip = gi % 2 === 0 ? soloTrip : resolveBleachedKey('amber', bleach);
            rawL = (0.22 + 0.78 * soloEnergy) * (gi % 2 === 0 ? 1 : 0.62);
            rawW = rawW * 1.24;
          } else if (soloNum === 28 || soloNum === 15 || soloNum === 14) {
            // #28 Low Sweep / #15 Rolling Ladder: grounded low weighted strokes!
            var lowMask = 1 - smoothstep(0.15, 0.85, frac);
            paintTrip = soloTrip;
            rawL = (0.10 + 0.88 * lowMask) * (0.24 + 0.76 * soloEnergy);
            rawW = rawW * (0.85 + 0.42 * lowMask);
          } else if (soloNum === 31 || soloNum === 1 || soloNum === 25) {
            // #31 Knock / #01 Impact / #25 Upright: crisp attack-lit sparse focal threads!
            var sparse = gi % 4 === 0 || gi === Math.floor(renderCount * 0.5);
            paintTrip = soloTrip;
            rawL = (sparse ? 0.28 + 0.72 * Math.max(soloEnergy, knockA, knockB) : 0.05 + 0.22 * soloEnergy);
            rawW = sparse ? rawW * 1.22 : rawW * 0.65;
          } else {
            // General track solo: shift pigment cleanly toward track color & energy!
            paintTrip = gi % 2 === 0 ? soloTrip : soloPearl;
            rawL = (0.16 + 0.84 * soloEnergy) * (0.55 + 0.45 * rawL);
          }
        } else if (coda > 0.15 && curName !== 'thread') {
          // Non-thread coda safety guard: pare back peripheral strokes so the lone warm thread stands austere.
          var keepCoda = gi <= 2 || gi === renderCount - 1;
          rawL *= keepCoda ? 1 - 0.18 * coda : 1 - 0.82 * coda;
        }

        // Preserve exact scene luminance on austere choreographed acts (rupture/tiers/thread).
        var austereScene = curName === 'rupture' || curName === 'tiers' || curName === 'thread';
        var finalL = clamp(rawL * (idle ? 0.92 : austereScene ? 1.0 : 0.88 + 0.16 * mixLvl), 0, 1);

        tube.shape(dStr);
        tube.paint(paintTrip, rawW);
        tube.light(finalL);

        var score = finalL * rawW;
        if (score > heroSparkScore && dStr.length > 18) {
          heroSparkScore = score;
          heroSparkD = dStr;
        }
      }

      // Traveling incandescent chase spark on central sculpture when steady (off during austere acts).
      if (!isMorphing && !reduced && heroSparkD !== 'M0 0' && curName !== 'rupture' && curName !== 'thread' && coda < 0.6 && missingG < 0.5) {
        var sparkSpeed = soloMode && soloNum === 26 ? 3.2 : soloMode && soloNum === 27 ? 2.4 : 1.35;
        var sparkPos = ((idle ? wallT * 0.28 : t * 0.36 * sparkSpeed) % 1 + 1) % 1;
        morphSpark.shape(heroSparkD);
        morphSpark.paint(resolveBleachedKey('pearl', bleach), 2.5);
        morphSpark.g.setAttribute('stroke-dashoffset', (-100 * sparkPos + 3.2).toFixed(1));
        morphSpark.light(
          clamp((idle ? 0.46 : 0.22 + 0.72 * Math.max(onset, mixLvl * 0.8, soloMode ? soloEnergy : 0)) * (1 - coda) * (1 - missingG), 0, 0.92)
        );
      } else {
        morphSpark.light(0);
      }

      // =======================================================================
      // LAYER B: 4 Floating Artistically Evolved Rotary Glass Arcs
      //   Fades cleanly to 0.06 during missingGSlack and 0 during codaLoneThread!
      // =======================================================================
      var arcFade = (1 - 0.94 * missingG) * (1 - coda);
      var arcFadeQ = Math.round(clamp(arcFade, 0, 1) * 100);
      if (arcFadeQ !== lastRotaryFade) {
        lastRotaryFade = arcFadeQ;
        var opStr = (arcFadeQ / 100).toFixed(2);
        rotaryUnlitGroup.setAttribute('opacity', opStr);
        rotaryLitGroup.setAttribute('opacity', opStr);
      }

      var arcEnergies = [bass, highSweep, brass, voice];
      for (var ai = 0; ai < rotaryArcs.length; ai++) {
        var arcObj = rotaryArcs[ai];
        var aSpec = arcObj.spec;
        var rawAmt = Number(curve[aSpec.curveKey]);
        if (!Number.isFinite(rawAmt)) rawAmt = idle ? 0.48 + 0.22 * Math.sin(wallT * 0.45 + ai * 1.4) : 0.5;
        var amt = clamp(rawAmt, 0, 1);

        // Check solo relevance for this rotary crescent.
        var arcSoloMatch = true;
        if (soloMode) {
          arcSoloMatch = false;
          for (var si2 = 0; si2 < aSpec.soloIds.length; si2++) {
            if (hasNum(activeNums, aSpec.soloIds[si2])) {
              arcSoloMatch = true;
              break;
            }
          }
        }

        var isSweepDial = ai === 1 || aSpec.name === 'SWEEP';
        var isSolo26Sweep = soloMode && isSweepDial && soloNum === 26;
        var isSolo27Sweep = soloMode && isSweepDial && soloNum === 27;

        var energy = arcEnergies[ai];
        var litStr = idle
          ? 0.54 + 0.16 * Math.sin(wallT * 0.55 + ai * 1.5)
          : (0.24 + 0.72 * Math.max(energy, amt * 0.55)) * (arcSoloMatch ? 1 : 0.18);

        var arcPal = resolveBleachedKey(aSpec.color, bleach);
        var tipPal = resolveBleachedKey('pearl', bleach);
        var arcWidth = arcSoloMatch && soloMode ? 3.2 : 2.8;
        var needleWidth = arcSoloMatch && soloMode ? 2.4 : 2.15;

        if (isSolo26Sweep) {
          // #26 Slipstream solo: tight, pulse-accented crisp cyan rim driven by 3/16 slipstream pulse.
          var c26Amt = Number.isFinite(curve.c26) ? clamp(curve.c26, 0, 1) : amt;
          var pulse3 = 0.5 + 0.5 * Math.sin(beatPhase * TAU * 3);
          amt = clamp(0.24 + 0.30 * Math.max(slipstream, c26Amt * 0.65) + 0.14 * pulse3, 0.22, 0.62);
          arcPal = resolveBleachedKey('ice', bleach);
          litStr = clamp(0.68 + 0.32 * pulse3, 0.62, 1.0);
          arcWidth = 2.35;
          needleWidth = 2.15;
        } else if (isSolo27Sweep) {
          // #27 High Sweep solo: wide sweeping bright luminous crest with full-arc double-layer glow.
          amt = clamp(Math.max(rawAmt, 0.84 + 0.14 * Math.max(highSweep, soloEnergy)), 0.84, 0.99);
          arcPal = resolveBleachedKey('ice', bleach);
          litStr = 1.0;
          arcWidth = 3.9;
          needleWidth = 2.6;
        }

        var aAngle = ARC_START + (ARC_END - ARC_START) * (0.05 + 0.92 * amt);
        var deg = fix((aAngle * 180) / PI + 90);
        arcObj.arcTube.shape(arcPath(0, 0, ARC_R, ARC_START, aAngle));
        if (deg !== arcObj.lastDeg) {
          arcObj.lastDeg = deg;
          arcObj.needle.g.setAttribute('transform', 'rotate(' + deg + ')');
        }

        arcObj.arcTube.paint(arcPal, arcWidth);
        arcObj.arcTube.light(litStr);

        if (isSolo27Sweep) {
          arcObj.crestTube.shape(arcPath(0, 0, ARC_R - 5.5, ARC_START, aAngle));
          arcObj.crestTube.paint(tipPal, 2.45);
          arcObj.crestTube.light(0.92);
        } else if (isSolo26Sweep) {
          var rimStart = Math.max(ARC_START, aAngle - 0.36);
          arcObj.crestTube.shape(arcPath(0, 0, ARC_R + 0.2, rimStart, aAngle));
          arcObj.crestTube.paint(tipPal, 2.55);
          arcObj.crestTube.light(0.65 + 0.35 * (0.5 + 0.5 * Math.sin(beatPhase * TAU * 3)));
        } else {
          arcObj.crestTube.light(0);
        }

        arcObj.needle.paint(tipPal, needleWidth);
        arcObj.needle.light(clamp(litStr * 1.12, 0, 1));

        // Lift dial label opacity floor to 0.48 (still fades cleanly via rotaryUnlitGroup in missingG/coda).
        var lblOp = Math.round(clamp(0.48 + 0.48 * litStr, 0.48, 0.96) * 20);
        if (lblOp !== arcObj.lastLabelOp) {
          arcObj.lastLabelOp = lblOp;
          arcObj.label.setAttribute('opacity', (lblOp / 20).toFixed(2));
        }
        var lblFill = soloMode && arcSoloMatch ? '#e4e9ee' : '#b0b6bc';
        if (lblFill !== arcObj.lastLabelFill) {
          arcObj.lastLabelFill = lblFill;
          arcObj.label.setAttribute('fill', lblFill);
        }
      }

      // =======================================================================
      // LAYER C: 6 Slim Spatial Return Glass Light Filaments (#41..#46)
      //   Disappears cleanly during codaLoneThread!
      // =======================================================================
      var spaceFade = (1 - 0.94 * missingG) * (1 - coda);
      var spaceFadeQ = Math.round(clamp(spaceFade, 0, 1) * 100);
      if (spaceFadeQ !== lastSpaceFade) {
        lastSpaceFade = spaceFadeQ;
        var sfStr = (spaceFadeQ / 100).toFixed(2);
        spaceUnlitGroup.setAttribute('opacity', sfStr);
        spaceLitGroup.setAttribute('opacity', sfStr);
      }

      for (var fi = 0; fi < spaceThreads.length; fi++) {
        var th = spaceThreads[fi];
        var thSoloed = soloMode && hasNum(activeNums, th.id);
        var thRaw = idle
          ? 0.20 + 0.22 * (0.5 + 0.5 * Math.sin(wallT * 0.62 + fi * 1.15))
          : Math.max(env[th.id] || 0, (glowEnv[th.id] || 0) * 0.84);
        if (soloMode && !thSoloed) thRaw *= 0.12;
        var level = clamp(thRaw, 0, 1);

        var yTop = spaceY1 - Math.max(4, spaceSpan * level);
        th.filament.shape('M' + th.curX + ' ' + spaceY1 + 'L' + th.curX + ' ' + fix(yTop));
        th.filament.paint(resolveBleachedKey(th.colorKey, bleach), thSoloed ? 2.45 : 1.8);
        th.filament.light(idle ? 0.36 + 0.24 * level : level > 0.02 ? 0.18 + 0.82 * level : 0);

        th.tip.shape('M' + th.curX + ' ' + fix(yTop - 2.5) + 'L' + th.curX + ' ' + fix(yTop + 1.5));
        th.tip.paint(resolveBleachedKey('pearl', bleach), thSoloed ? 2.9 : 2.3);
        th.tip.light(level > 0.05 ? clamp(0.32 + 0.68 * level, 0, 1) : 0);
      }

      // =======================================================================
      // LAYER D: 12 Dreamy Track-Lit Kinetic Glass Pads (ALTUM Articulation!)
      // =======================================================================
      // In idle (0:00), let 3 jewel pads gently breathe & sweep a traveling filament
      // while the remaining 9 rest genuinely dark and quiet!
      var idleWaveCenter = ((wallT * 0.22) % 12 + 12) % 12;

      for (var pj = 0; pj < pads.length; pj++) {
        var pad = pads[pj];
        var pid = pad.id;
        var isSoloed = soloMode && hasNum(activeNums, pid);
        var isHovered = pad.getHovered();
        var isCodaEmber = pid === 31 || pid === 25;

        // Resolve bleached 3-stop palette for this pad (strictly zero violet post-4:08!).
        var padPal = resolveBleachedKey(pad.colorKey, bleach);
        var padPearl = resolveBleachedKey('pearl', bleach);

        // Energy & brightness calculation.
        var rawEnv = env[pid] || 0;
        var rawGlow = glowEnv[pid] || 0;
        var energy = clamp(Math.max(rawEnv, rawGlow * 0.84), 0, 1);
        if (pid === 31) energy = clamp(Math.max(energy, knockA, knockB), 0, 1);

        var idleAmt = 0;
        if (idle) {
          // Always softly highlight 2–3 rotating signature pads (#31, #25, #22 + slow travelling wave)
          var dCirc = Math.min(Math.abs(pj - idleWaveCenter), 12 - Math.abs(pj - idleWaveCenter));
          var waveSpot = Math.max(0, 1 - dCirc / 1.75);
          var signatureBreath =
            pid === 31 || pid === 25 || pid === 22
              ? 0.24 + 0.24 * (0.5 + 0.5 * Math.sin(wallT * 0.85 + pj * 1.3))
              : 0;
          idleAmt = clamp(Math.max(waveSpot * 0.64, signatureBreath), 0, 0.78);
        }

        var codaMul = 1;
        if (coda > 0.01) {
          if (isCodaEmber) {
            // #31 Knock & #25 Upright glow softly like warm dying embers!
            codaMul = 1;
            energy = Math.max(energy, (0.28 + 0.14 * Math.sin(wallT * 1.1 + pj)) * coda);
          } else {
            codaMul = 1 - 0.90 * coda;
          }
        }

        var missingMul = 1 - 0.76 * missingG;
        var soloMul = soloMode ? (isSoloed ? 1.08 : 0.14) : 1;

        // Genuine dark resting state when silent (making active tracks POP like jewels!).
        var bright;
        if (idle) {
          bright = idleAmt > 0.05 ? 0.16 + 0.72 * idleAmt : 0.05;
        } else {
          var activeLit = energy > 0.03 ? 0.10 + 0.95 * energy : 0.02;
          bright = activeLit * codaMul * missingMul * soloMul;
          if (isSoloed) bright = Math.max(bright, 0.42 + 0.58 * energy);
        }
        if (isHovered) bright = Math.max(bright, 0.45);
        bright = clamp(bright, 0, 1);

        // Update transient strike impulse for percussive / hammer tracks.
        var tr = pad.trackTransient(energy, t);

        // Paint all pad sub-tubes with bleach-safe pigment!
        for (var stIdx = 0; stIdx < pad.subTubes.length; stIdx++) {
          var stEntry = pad.subTubes[stIdx];
          stEntry.tube.paint(stEntry.isNeutral ? padPearl : padPal);
        }

        // Run ALTUM-grade part-by-part icon articulation!
        padCtx.t = t;
        padCtx.wallT = wallT;
        padCtx.beatPhase = beatPhase;
        padCtx.idle = idle;
        padCtx.idleAmt = idleAmt;
        padCtx.reduced = reduced;
        padCtx.bright = bright;
        padCtx.energy = idle ? idleAmt : energy * codaMul * missingMul * soloMul;
        padCtx.hit = idle ? 0 : tr.hit * codaMul * soloMul;
        padCtx.pulseAge = tr.pulseAge;
        padCtx.knockA = knockA;
        padCtx.knockB = knockB;
        padCtx.curveVal = Number(curve['c' + pid]) || 0;
        pad.articulate(padCtx);

        // Dim recessed ghost slightly when active glass blazes brightly (ALTUM motion.js).
        var ghostOp = Math.round(clamp(0.76 - bright * 0.48, 0.18, 0.76) * 50);
        if (ghostOp !== pad.lastGhostOp) {
          pad.lastGhostOp = ghostOp;
          pad.ghostGroup.setAttribute('opacity', (ghostOp / 50).toFixed(2));
        }

        // Inner colored phosphor gas wash (0.02 quiet dark -> 0.24 rich neon jewel wash!).
        var washTarget = idle
          ? 0.018 + 0.14 * idleAmt
          : clamp((0.016 + 0.20 * energy + 0.06 * Math.max(0, energy - 0.52)) * codaMul * missingMul * soloMul, 0.015, 0.25);
        if (isSoloed) washTarget = Math.max(washTarget, 0.16);
        if (isHovered) washTarget = Math.max(washTarget, 0.10);
        var washQ = Math.round(washTarget * 100);
        pad.washRect.setAttribute('fill', padPal[0]);
        pad.washRect.setAttribute('stroke', padPal[1]);
        if (washQ !== pad.lastWashOp) {
          pad.lastWashOp = washQ;
          pad.washRect.setAttribute('opacity', (washQ / 100).toFixed(2));
        }

        // Bottom edge glowing glass filament.
        var edgeLit = idle
          ? idleAmt > 0.2 ? (idleAmt - 0.15) * 0.82 : 0
          : clamp(Math.max(0, (energy - 0.22) * 1.15) * codaMul * missingMul * soloMul, 0, 1);
        if (isSoloed) edgeLit = Math.max(edgeLit, 0.85);
        pad.edgeFilament.paint(padPal);
        pad.edgeFilament.light(edgeLit);

        // Bright neon solo outline + tile border + label highlight.
        var soloOp = isSoloed ? 95 : isHovered ? 45 : 0;
        if (soloOp !== pad.lastSoloOp) {
          pad.lastSoloOp = soloOp;
          pad.soloOutline.setAttribute('opacity', (soloOp / 100).toFixed(2));
          pad.tileRect.setAttribute('stroke', isSoloed ? padPal[1] : isHovered ? '#4c5661' : '#282e34');
        }
        if (soloOp > 0) {
          pad.soloOutline.setAttribute('stroke', padPal[2]);
        }

        var pressedStr = isSoloed ? 'true' : 'false';
        if (pressedStr !== pad.lastPressed) {
          pad.lastPressed = pressedStr;
          pad.hitRect.setAttribute('aria-pressed', pressedStr);
        }

        // Label color illuminates gently with pad activity, hover, or solo.
        if (isSoloed) {
          pad.labelEl.setAttribute('fill', padPal[2]);
        } else if (bright > 0.36 || isHovered) {
          pad.labelEl.setAttribute('fill', padPal[1]);
        } else {
          pad.labelEl.setAttribute('fill', coda > 0.5 && !isCodaEmber ? '#2b3036' : '#7e8792');
        }
      }
    }

    // Apply initial landscape or portrait layout immediately.
    applyLayout();

    function destroy() {
      if (portraitMQ) {
        if (typeof portraitMQ.removeEventListener === 'function') {
          portraitMQ.removeEventListener('change', applyLayout);
        } else if (typeof portraitMQ.removeListener === 'function') {
          portraitMQ.removeListener(applyLayout);
        }
      }
      if (typeof global.removeEventListener === 'function') {
        global.removeEventListener('resize', applyLayout);
      }
      if (typeof document !== 'undefined' && typeof document.removeEventListener === 'function') {
        document.removeEventListener('fullscreenchange', applyLayout);
      }
      syncStageBoxStyle(false, false);
      svgEl.innerHTML = '';
    }

    return { render: render, destroy: destroy };
  }

  global.EurydiceSVGStage = { create: create };
})(typeof window !== 'undefined' ? window : globalThis);
