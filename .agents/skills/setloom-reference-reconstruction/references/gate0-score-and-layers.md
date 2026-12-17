<!-- SPDX-License-Identifier: AGPL-3.0-only -->

# Gate 0: Score transcription, layer inventory, and visual verification

Finish and verify the complete multi-track score before writing any synthesizer patch, sampler chain, reverb send, or mix script. Every step below feeds the Gate 0 disk checkpoint.

## 1. Fit tempo and beat zero across the full song

Rounded BPM estimates (`124` vs `124.02`) or a `25 ms` MP3 encoder-delay offset on `grid_origin_s` accumulate `30–80 ms` of sixteenth-note drift by the outro.

1. Measure low-band (`30–150 Hz`) attack peaks in an early drum passage and a late drum passage with `setloom.rhythm.analyze_rhythm(ref_path, start=..., end=..., bands=(FrequencyBand("low", 30, 150),))`.
2. Pair kick peaks to integer beat indices `k` across at least `64–128` bars and fit `t_k = grid_origin_s + k * (60.0 / bpm)` by ordinary least squares.
3. Confirm alignment on both an early bar and a late bar with `setloom inspect ref_path --view rhythm --bpm <bpm> --grid-origin <t0> --grid subdivisions --subdivisions 4` before extracting or quantizing MIDI.

## 2. Build a per-section Sound Inventory outward from 53 stems

Run `setloom separate ref.mp3 --review --out tmp/<track>/estimates` (`53stem`) as the default first pass on every full-arrangement reconstruction.

1. Read `triage.json` ordered by `max(p99_dbfs, strongest_dbfs)`. Audition excluded 6-second clips in `excerpts/` around `strongest_window_s` to rescue one-bar risers, crashes, reverse breaths, vocal throws, and transitional ear-candy.
2. Write `tmp/<track>/gate0/sound_inventory.json` before creating MIDI tracks. Walk the full arrangement section by section against the original full mix and every active stem, listing each audible voice with its active bar ranges, register, envelope role, stereo placement, and source stem(s).
3. Decompose broad separator buckets outward rather than compressing them downward:
   - **One timbre, one track**: every distinct sound source gets its own editable MIDI track and soloable audio stem. Keep closed hats, open hats, rides, shakers, tambourines, rim clicks, and fills on separate lanes, even when hits share a drum kit or Drum Rack. Keep intro drones, low pads, chord stabs, high shimmer or string layers, counter-arps, leads, sub-bass, mid-bass, and individual crashes, risers, or downlifters on separate tracks. Even a two-bar transition sound gets its own track.
   - **Expect track counts to grow outward**: a 53-stem separator still packs many electronic sounds into broad heads. `synth` alone often holds 10–20 distinct parts across a track, `hh` mixes closed hats, open hats, and rides, and `percussion` mixes shakers, tambourines, clicks, and fills. A faithful score for layered electronic music normally has **more** editable MIDI tracks than active separator heads, never fewer.
   - **Recover buried percussion from `drums`**: score isolated kit pieces from `kick`, `snare`, `hh`, `toms`, and `percussion` onto their own lanes, then inspect `drums` minus those hits to recover room hits, ghost shakers, rim clicks, and micro-grooves that isolated heads drop.
   - **Merge only true separator duplicates and screen cross-genre bleed**: one wide analog synth or blooming supersaw stack routinely spills across `synth`, `keys`, `organ`, `accordion`, `clarinet`, `dobro`, or `strings` at the same time. Merge two heads when waveform cosine reaches `>= 0.86` across `-52 dBFS` active half-second windows and onsets, pitches, and filter sweeps move identically as one physical voice. When an unexpected acoustic head (`organ`, `accordion`, `clarinet`, `dobro`) lights up only during a dense electronic climax, check the original full mix for an independent acoustic attack before adding an acoustic instrument, because filter-swept or chorus-widened synths often split across separator heads with lower waveform cosine. Keep true layered stacks (sub vs mid bass, midrange chords vs high-octave counter-arps, dry pluck vs wide pad, synth wall vs real orchestral strings) on separate tracks.

## 3. Clean raw decoder events bar by bar

Choose the primary decoder by musical behavior and save raw outputs under `tmp/<track>/raw/` (`*.mid` and `--events *.json`) before any cleanup:

| Musical behavior | Primary decoder and representation |
| --- | --- |
| Drums, micro-percussion, and ghost hits | Separate per-piece MIDI lanes via `transcribe --engine muscriptor --bpm <bpm> --grid-origin <t0>`, cross-checked against `analyze_rhythm` and short-window `2–14 kHz` spectrograms |
| Melodic, bass, arp, chord, and inner voices | Separate per-timbre MIDI tracks via `transcribe --engine basic-pitch --min-note-ms 55` (or `predict_activations` when notes drop below `128 ms`), cleaned bar by bar against pitch-zoomed spectrograms |
| Solo or acoustic piano | MIDI and sustain pedal via `transcribe --engine kong` (Python API retains pedal) |
| Continuous filter sweeps and swells | Voiced MIDI paired with 100 Hz audio-measured control curves (`resynthesis.save_controls`) |

Guarding against ghost notes and delay echoes exists to recover real notes more accurately, never to excuse throwing away decoder output and stamping a hand-typed 1-bar loop across 100 bars. Derive every track `.mid` file from the decoded events in `tmp/<track>/raw/`:

- **Capture fast 16th-note subdivisions**: CLI `basic-pitch` defaults to `--min-note-ms 127.7`, whereas a 16th note lasts `125 ms` at `120 BPM` and `119 ms` at `126 BPM`. Pass `--min-note-ms 55` (or `transcribe_audio(..., minimum_note_length_ms=55)` in Python) so consecutive 16th notes never merge into 8ths or vanish.
- **Prune delay echoes without deleting counter-lines**: ping-pong delays produce candidate repeats at exact `1/8`, `3/16`, or `1/4` lags. Suppress a repeat only when it matches the exact prior pitch at a known delay lag, decays monotonically, and lacks an independent dry-center attack peak on the zoomed spectrogram. Keep any note that shifts pitch, brightens, or forms an upper counter-line.
- **Prune harmonic ghosts (`+12 st`, `+19 st`) cautiously**: bright saws and resonant basses emit parallel octave or twelfth candidates. Check a narrow `<= 16`-semitone `--pitch-labels` spectrogram before deleting an upper note, removing it only if it tracks the fundamental identically across the whole phrase with no independent rhythm, entrance, or voice-leading. Never bulk-delete an upper octave register across a breakdown where a high shimmer or counter-melody enters.
- **Separate held notes, filter sweeps, and articulated 16th/32nd riffs**: reverb, delay, and long FFT windows smear rapid same-pitch retriggers into what looks like one sustained foghorn note. Measure 16th-step and 32nd-step upper-mid (`600–4500 Hz`) energy on both the isolated stem and the Mid channel of the original full mix (`--signal mid --fft-size 512` or `1024 --hop-size 64`) to see which steps re-attack with a fresh filter transient, which steps hold and decay, and where turnaround rolls accelerate into 16th or 32nd stabs.
- **Preserve bar-to-bar evolution on full-song expansion**: clear Gate 0 on two representative 20–45 second slices first (always covering the `0:00` opening groove and the densest breakdown or climax). When expanding to the full song, clean full-timeline decoded events for every remaining bar so chord inversions, fills, kick dropouts, bar-9 percussion lifts, push-pull micro-timing, and velocity arcs stay intact. Never tile slice MIDI across the arrangement.

## 4. Verify dry probes visually and stop at the Gate 0 checkpoint

1. **Render loudness-matched dry probes**: play every melodic and harmonic lane through a clean, unwashed dry probe (neutral piano or crisp pluck) and every percussion lane through dry individual hits, with zero hall reverb, zero chorus wash, and zero bus EQ. Match dry-probe loudness per window with `setloom.audio.scale_window_lufs` before calling `--compare-layout diff` (which subtracts raw bin amplitudes without loudness matching).
2. **Run pitch-zoom passes (`<= 16` semitones, `max_freq / min_freq <= 2.5x`)**: `setloom inspect --pitch-labels` draws every semitone only up to a 16-semitone span (above 48 semitones it drops to octaves only). Inspect narrow bands with `--fft-size 8192` for sub and bass (`35–85 Hz`, `80–190 Hz`) and `--fft-size 4096 --hop-size 128` for chords, inner voices, and leads (`180–440 Hz`, `420–1050 Hz`, `1000–2500 Hz`), comparing **stem-grouped dry probes against separated stems** (`dry_bass` vs `bass`, `dry_synths` vs `synth`/`keys`) so drums and vocals do not obscure inner voicings. Because `setloom inspect` defaults to Left channel (`--signal channel --channel 0`), pass `--signal mid` whenever comparing a dry probe against a wide stereo synth stem carrying ping-pong delays so side-panned echoes never masquerade as dry MIDI notes.
3. **Run attack-zoom passes (short FFT window)**: stack `1–4 s` windows of the full dry sum against the **original full mix** (`--compare-layout stack`, `--grid subdivisions --subdivisions 4 --bpm <bpm> --grid-origin <t0>`), using `--fft-size 1024 --hop-size 64` for kick, bass, and pluck timing and **`--fft-size 512 --hop-size 64`** (`11.6 ms` window) across `2000–14000 Hz` for closed hats, open hats, shakers, tambourines, and rim clicks.
4. **Audit visually with a zero-spoiler disposable subagent**: send `3+` zoomed `<= 4 s` stack/diff PNGs (covering `0:00`, section entrances, breakdowns, and climax builds) alongside `spectral_gaps` and `groove_grid` JSON to a fresh read-only `visual-inspect` subagent (`Model: "inherit"`). Never tell the visual auditor which edits you just made or expect a pass, because spoiler prompts hide real dropouts and stuck chords behind confirmation bias. Require a bar-by-bar list of every missing pitch line, false sustained note, missing rhythmic attack, or timing shift (`>10 ms`), fix the MIDI, and re-verify visually.
5. **Confirm rhythmic feel and stop at the checkpoint**: once spectrograms confirm complete notes and attacks, run one brief blind stereo `audio-inspect` check on the dry probe strictly for groove swing and phrase flow. Persist the complete Gate 0 checkpoint on disk (`tmp/<track>/raw/`, `tmp/<track>/gate0/sound_inventory.json`, `tmp/<track>/midi/*.mid`, `ensemble.mid`, dry probe audio, `spectral_gaps`/`groove_grid` JSON, and zoomed PNGs) and stop for review before entering Gate 1.
