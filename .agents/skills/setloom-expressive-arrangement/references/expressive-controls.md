<!-- SPDX-License-Identifier: AGPL-3.0-only -->

# Sound, gesture and control

## Give every distinct sound its own track

Identify what each sound contributes and how that contribution changes across the phrase. Place every distinct timbre and sound source on its own editable MIDI track and soloable audio stem. Keep sub foundation distinct from mid-range bass texture, and give closed hi-hats, open hats, shakers, tambourines, and rim clicks individual lanes even when hits draw from a shared drum kit or Drum Rack. Keep sustained pads distinct from high shimmer or string layers, and split crashes, risers, and downlifters onto their own tracks. A continuing carrier and its dedicated spatial send return can stay paired cleanly without duplicating the dry part in the mix. For uncertain source assignments in a recording, follow [reference reconstruction](../../setloom-reference-reconstruction/SKILL.md).

## Start with real installed instruments and verified multi-samplers

Find a phrase that exposes the attack, the sustained body, and the release. Use zoomed spectra (`setloom inspect --view spectrum` and `--view spectrogram`) to narrow the search. A bright woody attack that settles into a round fundamental calls for a different instrument than a sustained analog brass voice whose filter and saturation bloom through the note.

Automation and scriptability never justify settling for weak tone. Inspect the real instruments installed on the workstation before defaulting to bare hand-coded oscillator scripts:

- Check installed **Ableton Live** native synths and racks (`Wavetable`, `Analog`, `Drift`, `Operator`, and Drum Racks via `ableton-mcp` or Live export), **Logic Pro** instruments, headless Surge XT (`setloom.surge`, which sandboxes repo-local user/data paths, prevents `ms` vs `s` parameter collisions, probes actual pitch and attack rise time, and separates `bypass_time_fx` from `bypass_all_fx`), other AU/VST3 MIDI plug-ins (`pedalboard.load_plugin`), and real multi-sampled libraries (`local/samplers/ableton.py` and Factory Packs). See [DAW control](../../../../docs/daw-control.md) for current bridge limits and authorized controls.
- When loading `.adg` multi-sampler presets through `setloom.sampler.MultiSampler`, inspect the chains first (`[c.name for c in load_ableton_preset(p).chains]`) and pass explicit `use=` or `xfade=` filters so `Legato`, `Mute`, `Sforzando`, and `Staccato` chains never fire at the same time and smear phase.
- When you do program offline synthesis in SuperCollider (`setloom.sc_nrt`), avoid bare 30-line static `Saw` + `MoogFF` sketches that sound nasal when bright and dull, muffled, and lifeless when low-passed. Build real analog movement: nonlinear pre-filter and post-filter saturation coupled to velocity and filter opening, intentional even-vs-odd harmonic balance (check `H2/H4` warmth against `H3` nasal honk on zoomed spectra), subtle oscillator pitch drift and staggered stereo detuning, and legato glide or gentle vibrato on held tones.

Audition every lead, bass, brass, pad, or drum patch **dry and solo** against an exposed phrase before mixing it into the bus. Check a second phrase in another register and at a softer velocity before settling on the patch, since a sound that works on one note often collapses across a full line.

## Design living phrasing and micro-imperfection

Choose excitation, harmonic structure, envelopes, and modulation together. Identical repeated bars sound mechanical within seconds. Give real lines living articulation:

- **Micro-dynamics and filter breath**: couple velocity and phrase-level expression curves to filter cutoff, envelope decay, and harmonic drive so quiet notes whisper warmly and accented climax notes open into rich harmonic bite.
- **Subtle human imperfection**: use slight chord-note spread (a few milliseconds where keyboard or acoustic voicings call for it, while keeping intentional machine-tight stabs sample-locked), gentle stereo pitch detuning across wide unison voices, and evolving bar-to-bar filter and decay motion.
- **Bass punch and clarity**: balance mono sub weight (`<90–100 Hz`), tactile low-mid pluck (`120–400 Hz`), and clean kick-sidechain breathing. Never crush a rolling bassline with a sluggish attack (`>6 ms`), dead low resonance, and a flat `400 Hz` brickwall cutoff just to tame upper buzz, because that strips away rhythmic snap and leaves the low end muddy and late.
- **Percussion character**: shape strike weight, pitch sweep, transient-to-body ratio, decay length, and velocity swing around the bass groove. Real 16th-note shakers, closed hats, and ghost rim hits breathe in alternating light and accented waves rather than flat machine-gun grids.

## Build spatial depth from contrast

Three-dimensional space comes from contrast between a crisp, dry, close foreground and a deep, receding background, never from coating the mix in constant reverb mist.

- **Protect foreground sharpness and clean silence**: keep the first `20–40 ms` of foreground transients (kick, bass attack, clap, dry lead onset) clean and upfront, and preserve clean silence between hits so the ear perceives real room scale.
- **Pre-delay, high-pass, and duck large returns**: high-pass reverb inputs before convolution (`180–350 Hz`) so low mud never clogs the tail, set `50–90 ms` pre-delays on large halls or plates so dry articulation arrives first, and duck wet reverb and delay returns against the kick and dry lead envelope so cavernous tails surge into rests and phrase endings without washing out the front plane.
- **Prefer real impulse responses and intentional rhythmic echoes**: real hall, church, or plate impulse responses (`setloom.audio.load_impulse_response`) and tempo-synced stereo ping-pong delays (`3/16` or `1/8` lags, band-limited and stereo-separated from the dry center) build believable width and motion that static allpass chains rarely match.

## Use metrics to locate defects, never to pass a mix

- **Avoid dB-matching illusions**: `bar_step_dynamics`, `micro_slice_audit`, `mid_side_balance`, and LUFS checks locate unfolded bar/step dynamic inversions (such as backwards sidechain swells), spectral tilts, stereo collapses, and localized dropouts, while missing dropped inner voices and wrong core timbres. Never soften crisp transients or flood silent rests with haze solely to shrink a dB residual.
- **Watch for stem-bleed control contamination and double scaling**: never copy a separated stem's brightness envelope straight into a synth filter cutoff without checking whether another instrument leaked into that stem. Check how MIDI velocity, expression curves, amp envelopes, and gain stages interact so two controls never suppress quiet notes twice, and keep each control's source, units, and routing with the patch.
- **Check exposed full-mix references**: source separators routinely attenuate `2–14 kHz` transients and stereo air. Calibrate high-frequency tilt against exposed bars of the original full mix, and balance sparse and dense parts over active ensemble windows in K-weighted LUFS (`setloom.audio.scale_window_lufs`).
- **Use double-blind stereo audits**: when checking rendered solo voices or mixes with a disposable `audio-inspect` subagent, send loudness-matched `48 kHz / 128 kbps` stereo clips under neutral filenames (`clip_a.mp3`, `clip_b.mp3`), never reveal which edits you just made, and ask for a concrete defect list instead of a score.
- **Check mono phase and aliasing**: if a wide unison drifts out of tune, verify balanced detuning around a shared center and audition in mono. If a bright lead turns gritty in higher registers, compare band-limited oscillators and bypass saturation stages to isolate aliasing.
