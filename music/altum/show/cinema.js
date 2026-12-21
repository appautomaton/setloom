/* SPDX-License-Identifier: AGPL-3.0-only */
// Deterministic cinema driver for ALTUM.
// Exposes the Skiaphon render.mjs contract: window.Clock, window.TIMELINE, window.seek(t).
(() => {
  'use strict';
  const payload = JSON.parse(document.getElementById('cinema-data').textContent);
  const track = payload.presentation;
  const config = payload.cinema;
  const params = new URLSearchParams(location.search);
  const themeParam = params.get('show');
  const theme = ['miami', 'altum'].includes(themeParam)
    ? themeParam
    : (config.theme || track.defaultTheme || 'miami');
  const cutsParam = params.get('cuts') || config.cuts || 'on';

  const root = document.documentElement;
  root.dataset.show = theme;
  if (theme === 'miami') {
    Object.assign(SHOW.palette, MIAMI.palette);
    Object.assign(SHOW, {
      library: MIAMI,
      reels: MIAMI.scenes,
      marquee: MIAMI.marquee,
      left: ['guava', 'sorbet', 'papaya'],
      right: ['lagoon', 'pool', 'dusk'],
      center: 'sorbet',
    });
  }

  const decode = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  const series = (obj) => Object.fromEntries(Object.entries(obj).map(([k, v]) => [k, decode(v)]));
  const stems = series(track.energy);
  const sweeps = series(track.sweeps);
  const bend = decode(track.bend);
  const duration = Number(config.duration);
  const barSec = 240 / track.bpm;

  const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
  const smooth = (x, a, b) => {
    const k = clamp((x - a) / (b - a));
    return k * k * (3 - 2 * k);
  };
  function interp(arr, t) {
    const k = Math.max(0, Math.min(arr.length - 1.001, t / track.interval));
    const j = Math.floor(k);
    return (arr[j] + (arr[j + 1] - arr[j]) * (k - j)) / 255;
  }
  function curve(rows, x) {
    const n = rows.findIndex((r) => r[0] >= x);
    if (n <= 0) return rows[n === 0 ? 0 : rows.length - 1].slice(1);
    const l = rows[n - 1];
    const r = rows[n];
    const k = smooth(x, l[0], r[0]);
    return l.slice(1).map((v, j) => v + (r[j + 1] - v) * k);
  }

  function score(t) {
    const clock = t * track.bpm / 240;
    const bar = clock + 1;
    const e = [];
    const v = {};
    for (const [id, arr] of Object.entries(stems)) e[id] = interp(arr, t);
    for (const [k, ids] of Object.entries(SHOW.signals)) v[k] = Math.max(...ids.map((id) => e[id]));
    const [power, left, right, bridge, register] = curve(SHOW.scenes, bar);
    const [a, b, c, d] = SHOW.held;
    const held = smooth(bar, a, b) * (1 - smooth(bar, c, d));
    const filter = SHOW.filters.map((id) => interp(sweeps[id], t));
    const rides = curve(SHOW.rides, bar);
    const value = (f, k) => Math.min(1, power * f * (0.78 + 0.66 * k));
    const rings = (track.rings || []).filter((x) => x <= t && x > t - 2.36).slice(-3).map((x) => t - x);
    return {
      t,
      clock,
      bar,
      e,
      v,
      held,
      idle: false,
      rides,
      filter,
      rings,
      gestures: track.gestures,
      reduce: false,
      register,
      bend: (interp(bend, t) * 255 - 127) / 126,
      l: value(left, Math.max(v.kick, v.bass, v.hats, v.skin)),
      r: value(right, Math.max(v.bow, v.current, v.horn, v.bell, v.hold, v.air)),
      m: value(bridge, Math.max(v.space, 0.47)),
      power,
    };
  }

  // Continuous neon marquee color progression across the entire track.
  const tones = (SHOW.marquee || [[1, SHOW.center, SHOW.neutral, SHOW.right[0]]]).map(([at, ...colors]) => [
    at,
    ...colors.flatMap((k) => SHOW.palette[k].flatMap((hex) => hex.match(/[0-9a-f]{2}/gi).map((n) => parseInt(n, 16)))),
  ]);
  const roles = ['warm', 'middle', 'cool'];
  const frameEl = document.getElementById('frame');

  function applyPalette(bar) {
    const tone = curve(tones, bar);
    for (let i = 0; i < 9; i++) {
      const name = '--' + roles[Math.floor(i / 3)] + '-' + (i % 3);
      const color = 'rgb(' + tone.slice(i * 3, i * 3 + 3).map(Math.round).join(' ') + ')';
      frameEl.style.setProperty(name, color);
    }
  }

  // Bar-locked layout choreography. Pads appear only during sections where all
  // unique Miami Beach neon signs still get their own spotlight on Decks.
  const PAD_WINDOWS = [
    [65.0, 72.7],
    [129.0, 136.27],
  ];
  const CUT_HALF_SEC = 0.28;

  function layoutAt(bar, t) {
    if (cutsParam === 'decks') return { mode: 'decks', dip: 1 };
    if (cutsParam === 'pads') return { mode: 'pads', dip: 1 };
    let mode = 'decks';
    let minEdgeDist = Infinity;
    for (const [startBar, endBar] of PAD_WINDOWS) {
      if (bar >= startBar && bar < endBar) mode = 'pads';
      const startSec = (startBar - 1) * barSec;
      const endSec = (endBar - 1) * barSec;
      minEdgeDist = Math.min(minEdgeDist, Math.abs(t - startSec), Math.abs(t - endSec));
    }
    const dip = minEdgeDist < CUT_HALF_SEC
      ? 0.05 + 0.95 * smooth(minEdgeDist, 0, CUT_HALF_SEC)
      : 1;
    return { mode, dip };
  }

  // Subtle deterministic camera breathing aligned to the structural turns.
  function cameraAt(bar) {
    // Slow push-in across the deceleration (bars 113-120.5), opening wide on the bar 121 Eb turn.
    const coastPush = smooth(bar, 113.0, 120.4) * (1 - smooth(bar, 120.95, 121.65));
    // Gentle forward presence across the bar 137-145 climax crest.
    const crestLift = smooth(bar, 136.8, 139.0) * (1 - smooth(bar, 145.0, 153.0));
    const scale = 1 + 0.036 * coastPush + 0.024 * crestLift;
    const y = -4 * coastPush - 2 * crestLift;
    return { scale, y };
  }

  const desk = lightTable(document.getElementById('instrument'), SHOW);
  let mountedMode = '';

  function renderFrame(rawT) {
    const t = clamp(Number(rawT) || 0, 0, duration);
    const s = score(t);
    const { mode, dip } = layoutAt(s.bar, t);
    if (mode !== mountedMode) {
      desk.mount(mode);
      mountedMode = mode;
    }

    applyPalette(s.bar);
    desk.paint(s);

    // Opening fade-in and final black fade-out.
    const openIn = smooth(t, 0.0, 0.75);
    const finalOut = 1 - smooth(t, duration - 1.15, duration);
    const masterFade = openIn * finalOut;

    const { scale, y } = cameraAt(s.bar);
    frameEl.style.setProperty('--cam-scale', scale.toFixed(5));
    frameEl.style.setProperty('--cam-y', y.toFixed(2) + 'px');

    // Gently quiet the instrument rig during the finale end-card window so YouTube End Screen cards sit cleanly.
    const finaleQuiet = 1 - 0.14 * smooth(s.bar, 171.0, 174.0);
    frameEl.style.setProperty('--rig-opacity', (masterFade * dip * finaleQuiet).toFixed(4));

    // Marquee stays iconic in opening and finale, dips gently only during the pre-drop breath (bar 120.3-120.9),
    // and reignites cleanly at bar 121.0 for the Eb turn.
    const openingCredit = 1 - smooth(s.bar, 8.2, 11.8);
    const endingCredit = smooth(s.bar, 169.5, 172.0);
    const breathWindow = smooth(s.bar, 120.25, 120.52) * (1 - smooth(s.bar, 120.82, 121.02));
    const hushDim = 1 - 0.28 * breathWindow;
    const marqueeOpacity = masterFade * (0.84 + 0.16 * Math.max(openingCredit, endingCredit)) * hushDim;
    const artistOpacity = masterFade * (0.58 + 0.38 * Math.max(openingCredit, endingCredit)) * hushDim;
    const colophonOpacity = smooth(s.bar, 170.8, 172.8) * (1 - smooth(t, duration - 1.35, duration - 0.15));

    frameEl.style.setProperty('--marquee-opacity', marqueeOpacity.toFixed(4));
    frameEl.style.setProperty('--artist-opacity', artistOpacity.toFixed(4));
    frameEl.style.setProperty('--colophon-opacity', colophonOpacity.toFixed(4));

    // Living studio wall light spill behind the twin neon glass panes.
    const ambLeft = masterFade * (0.045 + 0.145 * s.l);
    const ambRight = masterFade * (0.045 + 0.145 * s.r);
    const ambCenter = masterFade * (0.025 + 0.075 * s.m);
    frameEl.style.setProperty('--ambient-left', ambLeft.toFixed(4));
    frameEl.style.setProperty('--ambient-right', ambRight.toFixed(4));
    frameEl.style.setProperty('--ambient-center', ambCenter.toFixed(4));
  }

  // Expose Skiaphon render.mjs contract without hard-linking external repo scripts.
  window.TIMELINE = {
    duration,
    fps: Number(config.fps || 60),
    audio: config.audioSrc ? [{ src: config.audioSrc, at: 0, gain: 1 }] : [],
  };

  window.Clock = {
    now: 0,
    stage() {
      const [width, height] = (root.dataset.stage || '1920x1080').split('x').map(Number);
      const scale = Number(root.dataset.renderScale || 1);
      if (!Number.isSafeInteger(scale) || scale < 1) {
        throw new Error('data-render-scale must be a positive integer');
      }
      return { width, height, scale, fps: window.TIMELINE.fps };
    },
    motion() {
      return null;
    },
    holds() {
      return [];
    },
    seek(t) {
      this.now = t;
      renderFrame(t);
    },
  };

  window.seek = (t) => window.Clock.seek(t);
  window.cues = () => [];

  // Allow direct preview in a normal browser with ?t=108.4 if desired.
  const initialT = Number(params.get('t') || 0);
  window.seek(Number.isFinite(initialT) ? initialT : 0);
})();
