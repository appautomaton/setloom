<!-- SPDX-License-Identifier: AGPL-3.0-only -->

# Gate 1 and delivery: Real instruments, solo calibration, and double-blind audits

Load this reference only after Gate 0 passes visual score verification on disk. Gate 1 translates verified per-timbre MIDI tracks into living instrument performances and three-dimensional space.

## 1. Choose real workstation instruments before hand-coding oscillators

Bare 30-line SuperCollider `Saw` + `MoogFF` patches tend to sound nasal and brittle when bright, and dull or lifeless when low-passed. Check what real instruments run on the workstation before falling back to offline scripting:

- **Installed DAWs and plug-ins**: inspect **Ableton Live** native synths and Drum Racks (`Wavetable`, `Analog`, `Drift`, `Operator` via `ableton-mcp` or Live export), **Logic Pro** instruments, and headless AU/VST3 MIDI plug-ins via `pedalboard.load_plugin`. See [DAW control](../../../../docs/daw-control.md) for current bridge paths and export limits.
- **Multi-sampled libraries and `.adg` chain inspection**: many Ableton Factory Pack orchestral and synth `.adg` racks pack `Legato`, `Mute`, `Sforzando`, and `Staccato` chains into one file. Inspect chains first via `[c.name for c in load_ableton_preset(p).chains]` and select only the intended articulation via `setloom.sampler.MultiSampler(p, use=r"^Legato$")` (or `xfade=(...)`) so competing articulations never fire together and smear phase.
- **Offline SuperCollider (`setloom.sc_nrt`) quality bar**: when programming custom synths in SuperCollider, build nonlinear pre-filter and post-filter saturation coupled to velocity, intentional even-vs-odd harmonic balance (`H2/H4` warmth vs `H3` nasal bite), subtle oscillator pitch drift, staggered stereo detuning, and expressive filter motion across every phrase.
- **Zero audio splicing**: perform every instrument and transition FX from editable source, never by splicing original audio or separated stems into the replay. Route vocals to [`setloom-vocal-reconstruction`](../../setloom-vocal-reconstruction/SKILL.md).

## 2. Calibrate each main voice dry and solo before mixing

1. Pick exposed Reference bars where a target voice (lead, bass, brass, arp, pad, kick, or hi-hat) stands out clearly.
2. Compare the dry solo replay against the exposed Reference passage using both `setloom inspect --view spectrum --compare-layout overlay` (`H1–H8` harmonic balance and `12` vs `24 dB/oct` filter slope) and a double-blind stereo `audio-inspect` check before adding reverb or bus EQ. Never hide a thin, harsh, or dull patch behind heavy reverb.
3. Restore upper harmonics against the **original full mix**: mask-based separators attenuate `2–14 kHz` transients and stereo air to suppress bleed. Calibrate high-frequency presence, `mid_side_balance`, and window-matched levels (`setloom.audio.scale_window_lufs`) against exposed full-mix bars.
4. Guard against separator bleed on quiet percussion lanes: before keeping a faint `hh` or `percussion` track, confirm matching transient impulses on the original full mix (`--fft-size 512 --hop-size 64` spectrogram and `analyze_rhythm`), since bright synth harmonics often bleed into drum heads at `-55..-45 dBFS`.

## 3. Shape spatial depth through contrast, not dB averaging

- **Protect foreground transients and clean silence**: keep the first `20–40 ms` of foreground attacks (kick, bass pluck, clap, dry lead onset) sharp and close, and leave clean silence between hits so the ear perceives real room depth.
- **Pre-delay, high-pass, and duck large spaces**: high-pass reverb inputs before convolution (`180–350 Hz`), place large halls and plates behind `50–90 ms` pre-delays so dry diction arrives first, and duck wet returns against the kick and dry lead so tails swell into rests without washing out the front plane.
- **Keep onsets causal**: avoid zero-phase `sosfiltfilt` across silence-to-attack entrances (`t0` or drops). Use causal `sosfilt` or clean onset gating so pre-ring never leaks before true attacks.
- **Use metrics only as defect locators**: run `micro_slice_audit` (`0.5 s` 6-band buckets plus `1–6 kHz` `p95 - p10` diffuseness), `mid_side_balance`, `spectral_gaps`, and `groove_grid` across the active span (always covering `0:00` and section seams). Never dull crisp attacks, flatten bass filter cutoffs, or flood silent rests with constant reverb haze to shrink dB residuals.

## 4. Double-blind stereo audits, iteration cap, and delivery

1. **Double-blind stereo listening protocol**: isolate every listening review in a fresh disposable read-only `audio-inspect` subagent (`Model: "inherit"`), then kill it and delete temporary files. Transcode window-LUFS-matched **48 kHz / 128 kbps stereo** clips (never `24 kHz mono 48 kbps` for Gate 1 timbre or mix audits) under randomized neutral filenames (`clip_a.mp3`, `clip_b.mp3`). Never tell the auditor which clip is original or which edits you just made, and forbid numeric scores or PASS/FAIL labels. Require it to identify which clip sounds like a studio master and list every concrete defect across note completeness, transient punch, sample and synth realism, phrasing, and foreground-vs-reverb depth.
2. **Two-pass root-cause pivot**: if two passes fail to fix an audible note, groove, or timbre flaw, stop tweaking EQ and gain scalars. Revisit the MIDI score, track split, or instrument engine, and hand off cleanly to a fresh session before long-context tunnel vision sets in.
3. **Single-directory workspace and audition delivery**: keep one directory per song under `tmp/<track>/`, hardlink unchanged previews, pipe RAM mixes straight to VBR previews (`encode_preview_array`), persist continuous controls (`resynthesis.save_controls`), clean up scratch files immediately, and build a verified [`setloom-audition`](../../setloom-audition/SKILL.md) room opening paused on `Replay` (`default_edition="play"`).
