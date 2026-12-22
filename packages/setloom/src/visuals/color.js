/* SPDX-License-Identifier: AGPL-3.0-only */
// Colour that stays vivid. A brilliant palette is a ring of eight hues and a night colour; everything else is
// derived from where the song stands on the ring. All blending happens in OKLab, where halfway between two
// bright colours is still a bright colour.
Loom.color = (function () {
  const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
  const step = (a, b, x) => { const k = clamp((x - a) / (b - a)); return k * k * (3 - 2 * k); };
  const memo = make => { const kept = new Map(); return key => { if (!kept.has(key)) { if (kept.size > 4000) kept.clear(); kept.set(key, make(key)); } return kept.get(key); }; };
  const toLab = memo(hex => {
    const [r, g, b] = [1, 3, 5].map(i => { const v = parseInt(hex.slice(i, i + 2), 16) / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    return [0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s, 1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s];
  });
  const fromLab = ([L, a, b]) => {
    const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3, m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3, s = (L - 0.0894841775 * a - 1.2914855480 * b) ** 3;
    return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s];
  };
  // The nearest colour a screen can show: same lightness and hue, as much chroma as fits.
  function toHex([L, a, b]) {
    let k = 1;
    const fits = k => fromLab([L, a * k, b * k]).every(v => v > -0.002 && v < 1.002);
    if (!fits(1)) { let lo = 0; for (let i = 0; i < 9; i++) { const mid = (lo + k) / 2; if (fits(mid)) lo = mid; else k = mid; } k = lo; }
    return '#' + fromLab([L, a * k, b * k]).map(v => { v = clamp(v); return Math.round(255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055)).toString(16).padStart(2, '0'); }).join('');
  }
  const polar = (L, C, h) => [L, C * Math.cos(h * Math.PI / 180), C * Math.sin(h * Math.PI / 180)];
  const between = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);
  const mix = (a, b, k) => toHex(between(toLab(a), toLab(b), k));
  // A colour at any point of a ring, 0-1.
  function sample(labs, x) {
    const y = (x - Math.floor(x)) * labs.length, i = Math.floor(y), f = y - i;
    const p = labs[i], q = labs[(i + 1) % labs.length], k = f * f * (3 - 2 * f), [L, a, b] = between(p, q, k);
    // The straight way between two far hues runs through grey, so give back most of the chroma it loses there.
    const lift = 0.4 + 0.6 * (Math.hypot(p[1], p[2]) * (1 - k) + Math.hypot(q[1], q[2]) * k) / Math.max(1e-3, Math.hypot(a, b));
    return [L, a * lift, b * lift];
  }
  // The same colour at another lightness. `rich` scales its chroma. Yellow only lives in the light: taken down as it is
  // it turns olive and orange turns brown, so both lean to crimson on the way, and yellow-green leans to emerald, as a painter would mix them.
  function tone([L, a, b], light, rich = 1) {
    const h = Math.atan2(b, a) * 180 / Math.PI, C = Math.hypot(a, b) * rich, drop = clamp((L - light) / 0.35);
    const to = 20 + 147 * step(112, 124, h), reach = step(28, 58, h) * (1 - step(150, 166, h));
    return polar(light, C, h + (to - h) * drop * reach * 0.85);
  }

  // For large flat areas. Yellow keeps its light there: a wide field of mustard dulls everything around it.
  // `keep` 0-1 lets go of that where the area is meant to be dark, and yellow then leans to crimson like any other.
  function flat(lab, light, rich, keep = 1) {
    const h = Math.atan2(lab[2], lab[1]) * 180 / Math.PI, gold = step(60, 84, h) * (1 - step(114, 130, h));
    return tone(lab, light + (Math.max(light, 0.85) - light) * gold * keep, rich);
  }

  // Two inks for drawing. Of all the hues on the ring, the ones that are still a colour when they are almost black,
  // and that stand apart from the sun they are drawn against.
  function inks(labs, sun, light) {
    const angle = ([, a, b]) => Math.atan2(b, a) * 180 / Math.PI, apart = (p, q) => Math.abs(((angle(p) - angle(q)) % 360 + 540) % 360 - 180);
    const dark = labs.map(lab => toLab(toHex(tone(lab, light, 1.5)))), rate = lab => Math.hypot(lab[1], lab[2]) + 0.0006 * apart(lab, sun);
    const first = dark.reduce((best, lab) => rate(lab) > rate(best) ? lab : best);
    const near = lab => { const d = apart(lab, first); return rate(lab) - 0.0012 * Math.abs(d - 45); };
    return [first, dark.reduce((best, lab) => near(lab) > near(best) ? lab : best)].map(toHex);
  }

  // Six roles, a sky and a sun from a ring, standing at `turn`.
  function derive({ring, night, light = false}, turn) {
    const labs = ring.map(toLab), at = x => sample(labs, turn + x), lead = at(0), warm = at(0.16), far = at(0.45), dark = toLab(night);
    const hex = (lab, L, k) => toHex(tone(lab, L, k));
    const spread = Array.from({length: 8}, (_, i) => toHex(at(i / 8)));
    if (light) return {
      colors: [hex(far, 0.52, 0.9), hex(lead, 0.62, 1.1), hex(lead, 0.86, 1.3), hex(warm, 0.975, 0.4), hex(far, 0.82, 1.5), hex(warm, 0.92, 1)],
      ink: inks(labs, at(0.3), 0.40), ring: spread, sky: [hex(warm, 0.93, 1.1), hex(lead, 0.86, 1.3), hex(far, 0.78, 1.3)], sun: [hex(at(0.3), 0.97, 0.7), hex(warm, 0.88, 1.5)], rich: 1,
      rings: [0.94, 0.90, 0.86, 0.82, 0.78, 0.74].map((L, i) => hex(at(0.02 + 0.07 * i), L, 1.35)),
    };
    return {
      colors: [toHex(between(tone(dark, 0.10), tone(lead, 0.10, 0.3), 0.3)), toHex(between(tone(dark, 0.24), tone(lead, 0.27, 0.55), 0.6)), toHex(lead), hex(warm, 0.95, 0.28), toHex(far), toHex(warm)],
      ink: inks(labs, at(0.08), 0.33), ring: spread, sky: [hex(warm, Math.min(warm[0], 0.70)), hex(lead, 0.48, 0.95), toHex(between(tone(dark, 0.17), tone(far, 0.24, 0.6), 0.6))], sun: [hex(at(0.27), 0.88, 0.9), toHex(flat(at(0.08), 0.68, 1.05))], rich: 1,
      // From the sun outward, for materials that paint the sky in flat steps.
      rings: [0.80, 0.70, 0.60, 0.49, 0.38, 0.28].map((L, i) => toHex(flat(at(0.02 + 0.07 * i), Math.min(L, at(0.02 + 0.07 * i)[0]), 1.2, Math.max(0, 1 - i / 3)))),
    };
  }

  // The lightness at which a hue is most intense on a screen: high for yellow, low for blue.
  const brightest = memo(hue => {
    let best = 0, at = 0.7;
    for (let L = 0.4; L < 0.98; L += 0.02) {
      let C = 0;
      while (C < 0.34 && fromLab(polar(L, C, hue)).every(v => v > -0.002 && v < 1.002)) C += 0.005;
      if (C > best) { best = C; at = L; }
    }
    return at;
  });

  // Endless palettes, one per number. The rules keep each one in tune: neighbours on the ring stay close,
  // each hue sits near the lightness where it is most intense, and chroma is the most the screen can give.
  function invent(seed) {
    let n = seed >>> 0;
    const next = () => { n = (n + 0x6D2B79F5) >>> 0; let t = Math.imul(n ^ (n >>> 15), 1 | n); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    const home = next() * 360, side = next() < 0.5 ? -1 : 1, plan = Math.floor(next() * 4), wide = 90 + 80 * next(), leap = 140 + 50 * next(), crest = Math.floor(next() * 8);
    // Out and back along an arc; an arc with one bold opposite; two arcs facing each other; the whole wheel.
    const hues = [
      i => home + side * wide * Math.sin(Math.PI * i / 8),
      i => i === 5 ? home + leap : home + side * wide * Math.sin(Math.PI * i / 8),
      i => i < 4 ? home + side * wide * 0.4 * i / 3 : home + leap + side * wide * 0.4 * (i - 4) / 3,
      i => home + side * 45 * i,
    ][plan];
    const ring = Array.from({length: 8}, (_, i) => toHex(polar(0.8 * brightest(hues(i)) + 0.15 + 0.05 * Math.cos((i - crest) * Math.PI / 4), 0.32, hues(i))));
    return {label: `Mix ${seed}`, ring, night: toHex(polar(0.13, 0.04, home + leap)), turns: [0, 0.25, 0.625, 0.375].map(t => t + next() * 0.06)};
  }
  const toLinear = memo(hex => fromLab(toLab(hex)));
  return {toLab, toHex, toLinear, mix, sample, derive, invent, darker: (hex, L, rich = 1.1) => toHex(tone(toLab(hex), Math.min(L, toLab(hex)[0]), rich))};
})();
