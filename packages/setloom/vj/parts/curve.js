/* SPDX-License-Identifier: AGPL-3.0-only */
// The few functions with which every scene says how something changes over time.
globalThis.Curve = (() => {
  const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
  const mix = (a, b, k) => a + (b - a) * k;
  const soft = x => { x = clamp(x); return x * x * (3 - 2 * x); };

  // A curve through points [second, value] that never swings past them. `log` is for what doubles and does not add, `line` for what runs evenly.
  function curve({at, log = false, line = false}) {
    const x = at.map(p => p[0]), y = at.map(p => log ? Math.log(p[1]) : p[1]), n = x.length;
    const slope = y.slice(1).map((v, i) => (v - y[i]) / (x[i + 1] - x[i]));
    const lean = y.map((_, i) => !i || i === n - 1 || slope[i - 1] * slope[i] <= 0 ? 0 : 2 / (1 / slope[i - 1] + 1 / slope[i]));
    return t => {
      let v;
      if (t <= x[0]) v = y[0];
      else if (t >= x[n - 1]) v = y[n - 1];
      else {
        let i = 0; while (t > x[i + 1]) i++;
        const h = x[i + 1] - x[i], u = (t - x[i]) / h;
        v = line ? mix(y[i], y[i + 1], u)
          : y[i] * (2 * u ** 3 - 3 * u * u + 1) + h * lean[i] * (u ** 3 - 2 * u * u + u) + y[i + 1] * (3 * u * u - 2 * u ** 3) + h * lean[i + 1] * (u ** 3 - u * u);
      }
      return log ? Math.exp(v) : v;
    };
  }
  return {clamp, mix, soft, curve};
})();
