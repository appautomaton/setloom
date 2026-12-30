/* SPDX-License-Identifier: AGPL-3.0-only */
// The hours of the day by name. kit.js explains the values. The sun of an hour stands where the creation puts it.
Tokyo.HOURS = (() => {
  const {day, blue, night} = Tokyo.LIGHT, clear = {lit: 0, eve: 0, band: [1.3, .95, .6, .02], steep: 9, nook: 1, night: 0};
  return {
    // Mist before the sun. One lamp still burns.
    dawn: {
      ...clear, sunC: [.45, .34, .22], zenith: [.50, .68, .98], horizon: [.80, .84, .90], fill: [.46, .53, .64], bounce: [.26, .25, .23], haze: [.80, .84, .90, .0012],
      expo: 1.08, lamp: 1.7, sign: .25, led: 1.0, shine: 1,
    },
    // The sun breaks through, low and warm along the concrete.
    low: {
      ...clear, sunC: [6.6, 4.25, 2.25], zenith: [.26, .50, 1.02], horizon: [.92, .98, 1.06], fill: [.52, .60, .74], bounce: [.46, .38, .28], haze: [.80, .84, .90, .0010],
      expo: 1.10, lamp: 1.6, sign: .28, led: 1.2, shine: 0,
    },
    morning: {
      ...clear, sunC: [4.6, 3.55, 2.35], zenith: [.15, .42, 1.18], horizon: [.55, .86, 1.45], fill: [.42, .53, .74], bounce: [.33, .30, .25], haze: [.62, .84, 1.14, .0008],
      expo: 1.10, lamp: 1.2, sign: .30, led: 1.6, shine: 0,
    },
    day: {...day, ...clear, sign: .32, shine: 0},
    gold: {
      ...clear, sunC: [4.6, 2.55, 1.10], zenith: [.090, .29, .95], horizon: [.62, .72, 1.02], fill: [.42, .49, .72], bounce: [.28, .22, .17], haze: [.66, .54, .50, .0009],
      expo: 1.16, lamp: 2.0, sign: .45, led: 1.6, eve: .12, shine: .4, band: [2.2, 1.3, .62, .02], steep: 13, nook: .9,
    },
    dusk: {
      ...clear, sunC: [0, 0, 0], zenith: [.085, .24, .72], horizon: [.48, .64, 1.02], fill: [.42, .56, .92], bounce: [.19, .175, .18], haze: [.34, .44, .70, .0011],
      expo: 1.2, lamp: 3.0, sign: 1.15, led: 1.5, eve: .82, shine: 1, band: [2.2, 1.35, .74, .02], steep: 20, nook: .65,
    },
    blue: {...blue, sunC: [0, 0, 0], night: 0},
    // Long after midnight. It has programs of its own, so it begins and ends with a cut and does not grow out of another hour.
    night,
  };
})();
