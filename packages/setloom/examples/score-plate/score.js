/* SPDX-License-Identifier: AGPL-3.0-only */
// Shared synthesis score for the D Minor Study example.
// generate-audio.mjs (WAV PCM), app.js (RMS waveforms + Multi-Solo file:// loader),
// and both scene templates all evaluate this exact source.
'use strict';
(root => {
  const TAU = Math.PI * 2;
  const DURATION = 8.0;
  const MASTER_SCALE = 0.45;

  // [startSec, endSec, freqHz, gain] — rhythmic low pulse with real rests.
  const BASS_NOTES = [
    [0.05, 0.62, 73.42, 0.92],  // D2
    [0.80, 1.32, 73.42, 0.80],  // D2
    [1.55, 2.15, 87.31, 0.88],  // F2
    [2.30, 2.82, 82.41, 0.78],  // E2
    // Bridge (3.0–6.0s): firmer syncopated support
    [3.04, 3.58, 87.31, 1.00],  // F2
    [3.80, 4.32, 87.31, 0.90],  // F2
    [4.54, 5.10, 98.00, 0.96],  // G2
    [5.30, 5.84, 82.41, 0.88],  // E2
    // Coda (6.0–8.0s): pedal D2 then clean final rest
    [6.04, 7.05, 73.42, 0.86],  // D2
  ];

  // [startSec, endSec, freqHz, gain] — includes real opening and closing rests for the reed.
  const REED_NOTES = [
    [1.05, 1.48, 293.66, 0.85], // D4
    [1.52, 1.96, 349.23, 0.90], // F4
    [2.05, 2.55, 440.00, 0.95], // A4
    [2.60, 2.94, 392.00, 0.80], // G4
    // Bridge (3.0–6.0s): denser lifted figure
    [3.04, 3.44, 349.23, 0.95], // F4
    [3.48, 3.88, 440.00, 1.00], // A4
    [3.92, 4.38, 523.25, 1.00], // C5
    [4.44, 4.86, 440.00, 0.92], // A4
    [4.92, 5.36, 392.00, 0.95], // G4
    [5.40, 5.92, 329.63, 0.90], // E4
    // Coda (6.0–8.0s): resolving cadence followed by rest
    [6.06, 6.96, 293.66, 0.82], // D4
  ];

  const CHORD_SPANS = [
    [0.0, 3.0, 'Dm7'],
    [3.0, 6.0, 'Fmaj7'],
    [6.0, 8.0, 'Dm'],
  ];

  const bassEnvelope = (age, span) => Math.min(1, age / .025) * Math.exp(-age * 2.6) *
    Math.min(1, Math.max(0, (span - age) / Math.min(.08, span * .25)));
  const reedEnvelope = u => Math.min(1, u / .12) * Math.min(1, (1 - u) / .18);
  const padEnvelope = t => Math.min(1, t / .45, Math.max(0, (DURATION - t) / .95));
  function bridgeBlend(t) {
    const lift = Math.min(1, Math.max(0, (Math.min(t - 3, 6 - t) + .04) / .08));
    return (1 - Math.cos(Math.PI * lift)) / 2;
  }

  function cuesAt(t, activeStems = []) {
    const audible = id => !activeStems.length || activeStems.includes(id);
    const bass = audible('bass-pulse') && BASS_NOTES.find(([a,z]) => a <= t && t < z);
    const reed = audible('reed-solo') && REED_NOTES.find(([a,z]) => a <= t && t < z);
    const sustain = audible('pad-stem') ? padEnvelope(t) : 0;
    return {
      sustain,
      lift: sustain * bridgeBlend(t),
      pulse: bass ? bass[3] * bassEnvelope(t - bass[0], bass[1] - bass[0]) : 0,
      voice: reed ? reed[3] * reedEnvelope((t - reed[0]) / (reed[1] - reed[0])) : 0,
      pitch: reed ? Math.log2(reed[2] / 293.66) : 0,
    };
  }

  function bassPulse(t) {
    let out = 0;
    for (let i = 0; i < BASS_NOTES.length; i++) {
      const [a, z, freq, amp] = BASS_NOTES[i];
      if (t < a || t > z) continue;
      const age = t - a;
      const span = z - a;
      const phase = TAU * freq * age;
      out += amp * bassEnvelope(age, span) * (0.76 * Math.sin(phase) + 0.24 * Math.sin(2 * phase));
    }
    return out;
  }

  function reedVoice(t) {
    let out = 0;
    for (let i = 0; i < REED_NOTES.length; i++) {
      const [a, z, freq, amp] = REED_NOTES[i];
      if (t < a || t > z) continue;
      const age = t - a;
      const u = age / (z - a);
      const env = reedEnvelope(u);
      // Integrate a 5.2 Hz pitch oscillation so its depth stays at ±0.3% throughout the phrase.
      const phase = TAU * freq * age + (0.003 * freq / 5.2) * (1 - Math.cos(TAU * 5.2 * age));
      out += amp * env * (0.64 * Math.sin(phase) + 0.24 * Math.sin(2 * phase) + 0.10 * Math.sin(3 * phase));
    }
    return out;
  }

  const opening = [146.83, 220.0, 261.63];
  const bridge = [174.61, 220.0, 329.63];
  const coda = [146.83, 220.0, 293.66];

  function chord(notes, t) {
    let sum = 0;
    for (const hz of notes) sum += Math.sin(TAU * hz * t);
    return sum / notes.length;
  }

  function padChord(t) {
    if (t < 0 || t > DURATION) return 0;
    // Crossfade the changing voices over 80 ms at each boundary.
    const mix = bridgeBlend(t);
    const outer = t < 4.5 ? opening : coda;
    return 0.42 * padEnvelope(t) *
      ((1 - mix) * 0.82 * chord(outer, t) + mix * 1.15 * chord(bridge, t));
  }

  function sampleTrack(id, t) {
    if (id === 'bass-pulse') return 0.52 * bassPulse(t);
    if (id === 'pad-stem') return padChord(t);
    if (id === 'reed-solo') return 0.85 * reedVoice(t);
    if (id === 'bridge-cut') {
      return 0.52 * bassPulse(t + 3.0) + padChord(t + 3.0) + 0.62 * reedVoice(t + 3.0);
    }
    return 0.52 * bassPulse(t) + padChord(t) + 0.62 * reedVoice(t);
  }

  function renderPcm(id, sampleRate = 22050, durationSec = DURATION) {
    const count = Math.round(durationSec * sampleRate);
    const samples = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      const t = i / sampleRate;
      const edge = Math.min(1, t / 0.025, (durationSec - t) / 0.035);
      const val = Math.max(-1, Math.min(1, sampleTrack(id, t) * Math.max(0, edge)));
      samples[i] = val * MASTER_SCALE;
    }
    return {samples, sampleRate};
  }

  function rmsBins(id, count = 128, sampleRate = 4000) {
    const total = Math.round(DURATION * sampleRate);
    const raw = new Float64Array(count);
    let peak = 0;
    for (let i = 0; i < count; i++) {
      const a = Math.floor((i / count) * total);
      const b = Math.max(a + 1, Math.floor(((i + 1) / count) * total));
      let sumSq = 0;
      for (let k = a; k < b; k++) {
        const s = sampleTrack(id, k / sampleRate);
        sumSq += s * s;
      }
      const rms = Math.sqrt(sumSq / (b - a));
      raw[i] = rms;
      if (rms > peak) peak = rms;
    }
    if (peak <= 1e-9) return Array(count).fill(0);
    return Array.from(raw, v => Number((v / peak).toFixed(4)));
  }

  const api = {
    DURATION,
    MASTER_SCALE,
    BASS_NOTES,
    REED_NOTES,
    CHORD_SPANS,
    cuesAt,
    padEnvelope,
    bassPulse,
    padChord,
    reedVoice,
    sampleTrack,
    renderPcm,
    rmsBins,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.ScorePlate = api;
})(globalThis);
