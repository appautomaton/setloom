<!-- SPDX-License-Identifier: AGPL-3.0-only -->

# Gate 1 and delivery: Real instruments, solo calibration, and double-blind audits

Load this reference only after Gate 0 passes visual score verification on disk. Gate 1 turns verified per-timbre MIDI tracks into living instrument performances and three-dimensional space.

## 1. Lock signature slices before rendering the full arrangement

Never spend minutes rendering a full 6-minute track while core drum samples, drop synths, or climax blooms are still unproven.

1. Build a fast slice renderer covering 2 to 3 signature windows (`25–40 s` each): always include `0:00` (kick, sub-bass pocket, hats, and opening pluck/arp), the signature hook or gritty drop riff with its exit transition, and the main climax build across its pre-drop breath into the drop.
2. Iterate on those slices until dry solo checks, zoomed waveform/spectrogram comparisons, unfolded dynamic curves, and stereo blind listening all hold up on the served slice audition page.
3. Expand to the full song with `setloom.surge.render_surge_segments` (which renders only active note spans across multi-bar rests) and cache gain-staged dry stems so full-song section rebalancing runs in seconds without re-running synthesizers.

## 2. Choose real instruments and run headless VST3s through `setloom.surge`

Bare 30-line oscillator sketches tend to sound nasal when bright and lifeless when low-passed. Inspect real instruments installed on the workstation before writing custom offline oscillators:

- **Headless Surge XT (`setloom.surge`) and AU/VST3 plug-ins**: use `setloom.surge` (`load_surge_patch`, `set_surge_param`, `probe_surge_patch`, `render_surge_window`, `render_surge_segments`) rather than raw `pedalboard` parameter assignments. `setloom.surge` sandboxes `CFFIXED_USER_HOME` and `SURGE_DATA_HOME` inside the repo (zero writes to `~/Music` or `~/Library`), canonicalizes `ms` vs `s` strings so `"2.5 ms"` never snaps to `"2.50 s"` and `" s"` never matches `" semitones"`, self-heals Pedalboard's cached parameter map when oscillator models switch across patches, and mirrors `Stereo`/`Wide` dual filters and `Dual` scenes automatically.
  - Call `probe_surge_patch` on unfamiliar `.fxp` presets to check actual fundamental pitch (catching hidden `±12 st` octave shifts) and 50%-peak attack rise time before rendering.
  - Distinguish `bypass_time_fx=True` (disables internal reverbs and delays while keeping chorus/phaser tone) from `bypass_all_fx=True`. Pass `bypass_all_fx=True` whenever a preset's internal `Distortion` or `Waveshaper` FX slot smears discrete harmonic partials into a flat broadband clipping wall on zoomed spectrograms.
- **Installed DAWs and `.adg` multi-samplers**: inspect **Ableton Live** native devices and Factory Packs, **Logic Pro** instruments (see [DAW control](../../../../docs/daw-control.md)), and `.adg` multi-sample racks. Always inspect `.adg` chains first (`[c.name for c in load_ableton_preset(p).chains]`) and filter to one articulation via `MultiSampler(p, use=r"^Sustain$")` (or `xfade=`) so `Legato`, `Mute`, `Sforzando`, and `Staccato` chains never fire together and smear phase.
- **Offline SuperCollider (`setloom.sc_nrt`) quality bar**: when custom synthesis in SuperCollider genuinely fits best, build velocity-coupled pre/post-filter saturation, intentional even-vs-odd harmonic balance, subtle pitch drift, stereo detuning, and continuous phrase automation.
- **Zero audio splicing**: generate every sound from editable MIDI, patches, and studio one-shots/samplers, never by splicing original audio or separated stems into the replay. Route vocals to [`setloom-vocal-reconstruction`](../../setloom-vocal-reconstruction/SKILL.md).

## 3. Match kicks against the original full mix, never `estimates/kick.mp3`

1. **Measure on the raw original recording**: neural drum separators low-pass `estimates/kick.mp3` above `1 kHz`, stripping `-30` to `-50 dB` of beater click and misleading automated sample matchers into dull kicks. Always inspect an exposed kick directly in the **original full mix** (for example `0:00` during the first `115 ms` before the offbeat bass enters) using single-beat waveform and spectrogram stacks (`setloom inspect --view wave` and `--view spectrogram`, `0.03–0.55 s`).
2. **Use one phase-coherent studio sample**: scan real studio kick one-shots for cycle-for-cycle sub period (`45–160 ms`), high body harmonic purity (`32–88 Hz` fundamental minus `95–320 Hz` upper-bass harmonics, typically `>20 dB` on clean club kicks), full body sustain (`60–180 ms`), and matching `0–20 ms` beater transient. Avoid hand-coded `np.sin` exponential pitch sweeps (which produce synthetic psytrance laser-zap chirps and boxy `160–400 Hz` weight) and avoid layering two full-range kicks with different pitch sweeps (which cancel phase in the first `30 ms`).
3. **Verify kick-to-bass crest visually**: stack `0:00` single-beat waveforms (`--view wave --compare-layout stack`) to verify that the kick body towers cleanly over the offbeat sub-bass pocket rather than getting swallowed by an over-loud rolling sub.

## 4. Diagnose and audition core synth timbre solo before judging full-mix bands

Broadband 6-band or 7-band full-mix deltas (`±1 dB`) routinely hide a completely wrong synth timbre when kick, sub-bass, and hats dominate the outer octaves.

1. **Read oscillator geometry with `harmonic_comb_profile`**: when a drop bass, pluck, or lead never plays solo in the full mix, isolate its separated stem (`estimates/synth.mp3` or `bass.mp3`) over the active bars and call `setloom.anatomy.comparison.harmonic_comb_profile(seg, sr, f0_hz=...)`. High `hnr_db` (`>20 dB`) points to a clean harmonic oscillator rather than fuzzy distortion, `odd_minus_even_db` separates symmetric square/hollow waves from sawtooth waves, and periodic `notched_harmonics` (such as `[8, 16, 24]`) reveal narrow-pulse PWM duty-cycle zeros (`duty ≈ 1 / first_notch`) or phaser notches. Measure the intra-note `900–4500 Hz` drop across the first `100–150 ms` to lock filter-envelope snap speed.
2. **Blind-audition solo against the isolated stem first**: match loudness and compare your dry synth **solo against the isolated stem** until both sound like the same physical instrument and attack envelope.
3. **Calibrate air and stereo width against the original full mix**: once solo identity matches, restore `>2 kHz` transient sheen and `mid_side_balance` against the **original full mix**, since neural stems attenuate upper air and diffuse room width. Confirm quiet `hh` or `percussion` stems on `--fft-size 512 --hop-size 64` full-mix spectrograms before scoring them so bright synth bleed never turns into fake hi-hats.

## 5. Automate multi-axis phrase blooms and contrast-driven space

- **Multi-axis climax blooms**: when staccato poly-plucks or chords build into a massive climax wall, opening filter cutoff alone leaves choppy gaps between hits. Automate filter cutoff, filter EG decay, amp sustain, amp release, MIDI note duration, and wet hall send together so individual attacks gradually melt into a sustained stereo wall, then cut dry voices cleanly into any suspended pre-drop reverb breath.
- **Gate dry signals before wet tails at section drops**: when an aggressive riff cuts out on beat 1 of a stripped groove while its dark room tail floats across the next bar, gate the **dry** synth before feeding the hall/room send (and fade any dedicated release wash in right at beat 1) instead of hard-gating the post-reverb stem or letting the wash stack `+4` to `+6 dB` onto the preceding turnaround beat.
- **Protect foreground transients and Mid clarity**: keep the first `20–40 ms` of foreground attacks crisp and causal (avoid zero-phase `sosfiltfilt` across silence-to-attack drops), high-pass reverb inputs (`180–350 Hz`) behind `50–90 ms` pre-delays, carve excess Mid out of wide spatial returns so center punch stays clear, and keep midrange synth sidechain ducking shallow and fast (`~2–3 dB`, `25–35 ms` release) when already high-passed above `100 Hz` so notes never swell backwards after beat downbeats.

## 6. Audit unfolded dynamics and verify actual served files

1. **Unfolded dynamic contour (`bar_step_dynamics`)**: run `setloom.anatomy.comparison.bar_step_dynamics` alongside `micro_slice_audit`, `mid_side_balance`, `spectral_gaps`, and `groove_grid`. Because `groove_grid` averages bars together, use `bar_step_dynamics` to catch multi-bar build slopes that start too quiet, fourth-bar turnaround spikes, post-drop midrange holes, and `backwards_swells` (where over-deep sidechain ducking inverts a note's natural decay). Use metrics strictly to locate defects, never dulling crisp attacks or flooding silent rests with haze to shrink dB numbers.
2. **Verify the actual served audition files visually and audibly**: cut zoomed `setloom inspect --compare` waveform/spectrogram stacks and double-blind stereo clips (`48 kHz / 128 kbps` stereo under randomized neutral names `clip_a.mp3`, `clip_b.mp3` via a fresh disposable `audio-inspect` subagent) directly from the **actual served preview files** (`audition/replay.mp3` vs `audition/reference.mp3` or `.m4a`). Never report a fix based only on intermediate scratch WAVs or numeric tables, and never give the blind auditor spoilers or ask for numeric scores.
3. **Two-pass root-cause pivot and clean workspace**: if two passes fail to fix an audible rhythm, timbre, or dynamic flaw, stop tweaking EQ and faders and fix the MIDI score, solo oscillator architecture, or instrument engine. Keep one directory per song under `tmp/<track>/`, delete temporary check clips immediately, and verify the [`setloom-audition`](../../setloom-audition/SKILL.md) room (`setloom audition verify ... --reconstruction`) opening paused on `Replay` (`default_edition="play"`).
