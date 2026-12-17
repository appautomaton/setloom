---
name: setloom-expressive-arrangement
description: Compose or revise electronic music from a motif, performance, sound or listening feedback. Use for arrangement, harmony, instrument character, expressive motion and space, including vocoder hooks, talkbox lines and piano-led music.
---

<!-- SPDX-License-Identifier: AGPL-3.0-only -->

# Expressive Electronic Arrangement

Ground decisions in the brief, actual musical material, and scoped listening feedback. Translate impressions into concrete musical and production choices without requiring technical vocabulary from the user.

- **Build living scores and form development**: write evolving harmony, voice-leading, inner counter-lines, rhythmic subdivisions, and micro-dynamics in editable MIDI, developing motifs through tension, return, and contrast across sections rather than pasting identical 1-bar loops across a whole track.
- **Give every distinct timbre its own track**: place every independent sound source on its own editable MIDI track and soloable audio stem (separate sub-bass from mid-bass, closed hats from open hats, shakers, and tambourines, sustained pads from high strings or shimmer beds, and individual crashes or risers). Keep multi-layer vertical depth explicit instead of bundling unrelated sounds together.
- **Choose the instrument engine for musical life**: automation serves the music and never justifies settling for thin or lifeless tone. Check what real instruments exist on the workstation first (Ableton Live native synths via `ableton-mcp`, Logic Pro, headless AU/VST3 plug-ins via `pedalboard`, and verified single-chain multi-sampled libraries) before defaulting to bare hand-coded oscillators. When programming SuperCollider, design real nonlinear harmonic evolution, balanced even and odd partials, velocity-coupled filter motion, and subtle analog drift.
- **Shape three-dimensional space from contrast**: keep foreground attacks crisp, close, and dry with clean silence between hits, and let pre-delayed, sidechain-ducked reverbs (`50–90 ms` pre-delay on large halls) and rhythmic delays bloom into rests. Drowning the mix in constant reverb or shaving off transients to hit dB targets wipes out depth.
- **Verify notes visually, then audit solo and ensemble tone blindly**: check pitches, rhythmic subdivisions, and harmonic partials on zoomed time-frequency plots (`setloom inspect`), then audition each main voice dry and solo before evaluating the ensemble through double-blind stereo listening checks (`audio-inspect`) for sample realism, timbre, groove feel, and spatial depth.

Read only what the current question needs:

- [Musical revision](references/musical-revision.md): interpret feedback, locate causes in the score, instrument, or mix, and evaluate the full arrangement.
- [Sound, gesture and control](references/expressive-controls.md): design instruments, articulation, nonlinear motion, and spatial depth.
- [Electronic vocals](../setloom-vocal-reconstruction/references/electronic-vocals.md): write a new vocal hook, shape a carrier with speech, and keep words and tune independently editable.
- [Reference reconstruction](../setloom-reference-reconstruction/SKILL.md): transcribe a recording faithfully into an editable score before performing it.

Keep notes, controls, patches, routing, and effect automation editable in the song's source. Deliver the commissioned audio scope.
