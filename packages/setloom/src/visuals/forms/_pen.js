/* SPDX-License-Identifier: AGPL-3.0-only */
// Outline helpers shared by the forms. All closed shapes wind the same way, so
// overlapping parts of one path fuse instead of cutting holes in each other.
Loom.pen = (function () {
  const n = v => (Math.round(v * 10) / 10).toString();
  const circle = (x, y, r, ry = r) => `M${n(x + r)} ${n(y)}A${n(r)} ${n(ry)} 0 1 0 ${n(x - r)} ${n(y)}A${n(r)} ${n(ry)} 0 1 0 ${n(x + r)} ${n(y)}Z`;
  const box = (x, y, w, h) => `M${n(x)} ${n(y)}V${n(y + h)}H${n(x + w)}V${n(y)}Z`;
  // A limb: round at both ends, thicker at one.
  function bar(x, y, u, v, r, q = r) {
    const k = Math.hypot(u - x, v - y) || 1, a = -(v - y) / k, b = (u - x) / k;
    return `M${n(x + a * r)} ${n(y + b * r)}L${n(u + a * q)} ${n(v + b * q)}A${n(q)} ${n(q)} 0 0 0 ${n(u - a * q)} ${n(v - b * q)}L${n(x - a * r)} ${n(y - b * r)}A${n(r)} ${n(r)} 0 0 0 ${n(x + a * r)} ${n(y + b * r)}Z`;
  }
  // A smooth stroke through points.
  function through(points, closed = false, start = 'M') {
    const N = points.length, at = i => closed ? points[(i + N) % N] : points[Math.max(0, Math.min(N - 1, i))];
    let d = `${start}${n(points[0][0])} ${n(points[0][1])}`;
    for (let i = 0; i < (closed ? N : N - 1); i++) {
      const [a, b, c, e] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
      d += `C${n(b[0] + (c[0] - a[0]) / 6)} ${n(b[1] + (c[1] - a[1]) / 6)} ${n(c[0] - (e[0] - b[0]) / 6)} ${n(c[1] - (e[1] - b[1]) / 6)} ${n(c[0])} ${n(c[1])}`;
    }
    return closed ? d + 'Z' : d;
  }
  // Points in the order that winds like the rest, whichever way they were listed.
  const wound = points => points.reduce((sum, [x, y], i) => { const [u, v] = points[(i + 1) % points.length]; return sum + x * v - u * y; }, 0) > 0 ? [...points].reverse() : points;
  const blob = points => through(wound(points), true);                                       // Smooth all the way round.
  const bust = points => through(wound(points)) + 'Z';                                       // Smooth, and cut straight from the last point to the first.
  const cut = points => `M${wound(points).map(p => p.map(n).join(' ')).join('L')}Z`;         // Straight sides.
  // A brush stroke through points, as wide at each one as `widths` says. Arms, tails, smoke and stems.
  function ribbon(points, widths) {
    const last = points.length - 1, p = i => points[Math.max(0, Math.min(last, i))], line = [];
    for (let i = 0; i < last; i++) for (let k = i ? 1 : 0; k <= 7; k++) {
      const s = k / 7, [a, b, c, d] = [p(i - 1), p(i), p(i + 1), p(i + 2)];
      line.push([...[0, 1].map(j => 0.5 * (2 * b[j] + (c[j] - a[j]) * s + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * s * s + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * s ** 3)), (widths[i] + (widths[i + 1] - widths[i]) * s) / 2]);
    }
    const sides = [[], []];
    line.forEach(([x, y, r], i) => {
      const [a, b] = [line[Math.max(0, i - 1)], line[Math.min(line.length - 1, i + 1)]], k = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, u = -(b[1] - a[1]) / k * r, v = (b[0] - a[0]) / k * r;
      sides[0].push(`${n(x + u)} ${n(y + v)}`);
      sides[1].unshift(`${n(x - u)} ${n(y - v)}`);
    });
    const [r, q] = [line[0][2], line.at(-1)[2]].map(v => n(Math.max(v, 0.1)));
    return `M${sides[0].join('L')}A${q} ${q} 0 0 0 ${sides[1][0]}L${sides[1].slice(1).join('L')}A${r} ${r} 0 0 0 ${sides[0][0]}Z`;
  }
  // A leaf or a petal from its stem: `bend` curls the tip over.
  function leaf(x, y, a, long, wide, bend = 0) {
    const tip = [x + long * Math.sin(a + bend), y - long * Math.cos(a + bend)], mid = [x + long * 0.5 * Math.sin(a), y - long * 0.5 * Math.cos(a)], u = wide * Math.cos(a), v = wide * Math.sin(a);
    return `M${n(x)} ${n(y)}Q${n(mid[0] + u)} ${n(mid[1] + v)} ${n(tip[0])} ${n(tip[1])}Q${n(mid[0] - u)} ${n(mid[1] - v)} ${n(x)} ${n(y)}Z`;
  }
  const about = (x, y, a, k = 1) => { const c = k * Math.cos(a), s = k * Math.sin(a); return [c, s, -s, c, x - c * x + s * y, y - s * x - c * y]; };
  const rand = i => { const s = Math.sin(i * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
  const ease = (a, b, x) => { const k = Math.max(0, Math.min(1, (x - a) / (b - a))); return k * k * (3 - 2 * k); };
  // How present a part is around `t`, smooth over a few seconds.
  const present = (sound, part, t, before = 2.4, after = 1.6) => {
    let sum = 0;
    for (let i = 0; i < 10; i++) sum += sound.level(part, t - before + (before + after) * i / 9);
    return sum / 10;
  };
  return {n, circle, box, bar, through, blob, bust, cut, ribbon, leaf, about, rand, ease, present};
})();
