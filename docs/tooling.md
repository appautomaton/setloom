<!-- SPDX-License-Identifier: CC-BY-SA-4.0 -->

# Tooling

Tool interfaces, analysis units and local runtimes on macOS. Use
[Workflow](workflow.md) for production stages and
[setloom-reference-reconstruction](../.agents/skills/setloom-reference-reconstruction/SKILL.md)
for transcription and replay playbooks.

## The stack

Core Python tools:

| Package | Role |
| --- | --- |
| `soundfile` | Read and write audio as NumPy arrays. |
| `scipy.signal` | Deterministic DSP: filters, resampling, envelopes, convolution. |
| `pedalboard` | Scriptable effects chains, plus headless AU/VST3 effects and MIDI instrument rendering via `pedalboard.load_plugin` (`plugin(midi_messages, duration=..., sample_rate=...)`). |
| `pyloudnorm` | LUFS measurement and loudness normalization. |
| `librosa` | Analysis: tempo, onset, chroma, spectral features. |
| `mido` | MIDI read and write for every part. |

SoX and FFmpeg handle conversion and export. `setloom.soundfont.render_soundfont`
plays a `mido.MidiFile` through a SoundFont with FluidSynth and returns the samples.
SuperCollider renders programmed instruments: enable `--group supercollider` (`supriya`) when a track synthesizes
voices offline via `scsynth`, keeping `SynthDef` design and CC mappings in the
track's own source. For sample-rate trajectory synthesis (such as multi-band
channel vocoders or continuous formant modulation), `setloom.sc_nrt.render_scsynth_nrt`
streams a float32 CAF control matrix and timed OSC events through headless
`scsynth -N`, with optional `active_window_s` or `gate_channels` trimming and
`cache=True` memoization across mix passes. For polyphonic note events reading
shared control/audio buffers, `setloom.sc_nrt.render_scsynth_events` writes
NRT-epoch (`realtime=False`) OSC bundles and tears down active nodes cleanly.
SuperCollider can only exchange audio through files. Set `SETLOOM_SCRATCH_DIR`
to a folder in memory, such as a RAM disk, to keep those files off the SSD. If
the folder cannot be used, the render warns once and uses the system temporary
folder.

For multi-sampled acoustic and electric instruments, `setloom.sampler` parses
open gzipped XML Ableton presets (`.adg` / `.adv`) into melodic chains
(`MultiSampler`) and velocity-matched, round-robin Drum Racks (`VelocityDrumKit`)
with 4-point Hermite constant and time-varying pitch resampling (`repitch`,
`repitch_curve`). Installed library container readers stay under gitignored
`local/samplers/`; proprietary samples never enter Git. Where installed, the
optional offline catalog in `local/samplers/ableton.py` can search Factory Packs,
Core Library and Combined sample regions without starting Live. See the local
sampler README for indexing and clip export. Always inspect chains first via `[c.name for c in load_ableton_preset(p).chains]`
and select only the intended articulation with `MultiSampler(p, use=..., xfade=...)`
so multi-articulation racks (`Legato`, `Mute`, `Sforzando`, `Staccato`) do not
fire simultaneously by mistake, then audition the instrument dry and solo with
the intended notes. Access to its samples alone does not reproduce a rack's
modulation or effects. When offline scripted synthesis lacks analog life, prefer
real installed DAW instruments or plug-ins over flat hand-coded oscillators.

For local headless Surge XT VST3 rendering (`models/plugins/surge-xt/`), `setloom.surge`
sandboxes `CFFIXED_USER_HOME` and `SURGE_DATA_HOME` inside repo-local paths so macOS
user folders stay untouched, wraps `.fxp` patches into VST3 preset containers
(`wrap_fxp_as_vstpreset`, `load_surge_patch`), snaps quantized physical-unit strings
across `ms` and `s` without range collisions (`set_surge_param`), self-heals
Pedalboard's cached parameter map when oscillator types change across patches, mirrors
`Stereo`/`Wide` dual filters and `Dual` scenes, probes actual pitch and 50%-peak attack
time (`probe_surge_patch`), distinguishes `bypass_time_fx` from `bypass_all_fx`
(disabling internal `Distortion` and `Waveshaper` FX slots), and renders windowed or
gap-segmented MIDI with block-rate parameter automation and 14-bit pitch bend
(`render_surge_window`, `render_surge_segments`).

Pedalboard holds one value per controller in each block. Pass `buffer_size=64` when
you send CC or pitch bend straight to the plug-in. At the default of 8,192 samples,
a filter sweep or glide moves in steps of about 0.2 s. `render_surge_window` updates
its automation every 15 ms, and a smaller `block_s` follows faster moves. Surge starts
notes on 32-sample boundaries, so a hit can land up to 0.7 ms late. When a kick has to
line up with a recording's waveform, render one hit and place it at the exact sample.

`setloom.surge_patch.SurgePatch` writes your own `.fxp` presets with modulation. Set
oscillators, filters and envelopes by host name with `from_params`, route velocity,
envelopes, LFOs, the wheel or expression with `modulate`, draw a one-shot curve such as a
kick's pitch fall with `draw_lfo`, then `save`. Saving loads the file back into Surge and
raises if an edit did not survive.

Use `patch.wavetable_oscillator(2, frames, position=0.2)` to embed a bank of
single-cycle waves in scene A's second oscillator. Pass a signed integer array with
one cycle per row and samples in −16384…16383. Add modulation to
`a_osc2_param0` after installing the table to scan through it. Saving checks the
embedded samples against the plug-in's copy.

`setloom.midi.read_parts` reads any `.mid` file into named parts, each with its notes in
seconds, its controllers and bend, and the text or lyric written at a note.
`setloom.midi_check.check_midi_drives_sound` plays a part three times: as written, with the
notes removed, and with the notes moved up. It raises when the sound ignores either edit.

For spatial convolution,
`setloom.audio.load_impulse_response` and `convolve_stereo_ir` decode and
RMS-normalize WAV, AIFF, FLAC, or Logic Space Designer `.SDIR` impulse responses.

For original sound design, persist authored synthesis controls with
`setloom.resynthesis.save_controls` and `load_controls`, which pack uniform time
grids, zero sub-floor mantissa dust, quantize bounded envelopes to `float16` in
compressed `.npz` archives, and refuse raw complex STFT dumps. During
[reconstruction](../.agents/skills/setloom-reference-reconstruction/SKILL.md),
use the reference for transcription and evaluation only. A playable instrument
must handle new MIDI without reading reference-derived spectra or envelopes.

`setloom.formants` segments speech modulators with Schmitt-trigger
periodicity hysteresis, coarticulated formant warping, open-vowel
stretchability with optional water-filled strict stretch caps
(`open_vowel_stretchability`, `warp_open_vowels`), articulation-locked pitch
snapping with asymmetric leap bend scaling, post-unvoiced vocal-fold settle
tails and continuous passing-note arches (`snap_pitch_to_articulation`), and
nine-class deterministic pre-audition vocal checks
(`audit_vocal_performance`).
`setloom.vocal_tuning` pairs with `setloom.formants` for full-rate `44.1 kHz`
waveform-domain vocal performance: octave-repaired F0 and heterodyne glottal
pulse analysis (`analyze_vocal_take`), single-period TD-PSOLA with coupled
downward formant/window relaxation and `1:1` unvoiced consonant preservation
(`render_psola_phrase`), zero-DC syllabic micro-inflection
(`extract_syllabic_micro_inflection`), floor-only voiced prosody riding
(`apply_floor_prosody_rider`), formant-coupled open-glottis aspiration air
(`add_formant_coupled_aspiration`), and content-addressed per-phrase caching
that assembles full-song RAM timelines without full-stem disk rewrites
(`IncrementalVocalRenderer`, `PhraseRenderSpec`).

## Artwork storage

Keep covers and source images outside Git, in a compact, high-quality format
such as WebP. Preserve dimensions/color profiles and inspect lettering
and detail after conversion. Do not keep permanent PNG/JPEG equivalents or
pre-generate upload variants. Convert in scratch only when a selected destination
actually requires another format.

## Audio files and write amplification

Call `setloom.audition.encode_preview_array` to pipe `f32le` arrays in RAM directly into
FFmpeg `.mp3` (`vbr_quality=0` for full mixes, `vbr_quality=2` for solo stems) or `.m4a`
files. Keep intermediate audio in memory, and pass rendered parts to the mixer as arrays. When a
part is too slow to render on every pass, keep it as `vbr_quality=0` MP3 while revising and render
it again for the final export. Reserve `PCM_24` `.flac`
(`setloom.audio.write_audio(path, audio, sample_rate=sr, subtype="PCM_24")`) strictly for
explicit opt-in lossless master exports when requested. Never unpack compressed
`estimates/*.mp3` into full-length `.wav` folders, and never dump uncompressed `.wav` or
scratch `.flac` probe folders onto disk just to mix, inspect, or transcode audition
previews. Wrap any short-lived diagnostic probe that requires a filesystem audio path in
`tempfile.TemporaryDirectory()` so scratch files disappear automatically. The SSD can still
receive those bytes before the folder is deleted, so keep the probe short. Reserve
`subtype="FLOAT"` WAV strictly for transient signals exceeding `0 dBFS` when an external
tool cannot accept in-memory arrays.

Check allocated disk use with `du -sh` (`_SparseWavIO` holes do not shrink logical
byte size, and plain file copies can expand holes). Keep one working set per track
under `tmp/<track>/`, test edits on the affected phrase or section first, share
unchanged backing assets via hardlinks, and remove superseded reproducible scratch.
Run `setloom audition prune-cache` (add `--delete` to remove files) to reclaim unused
preview cache files along with `projections` and `sc_nrt` cache files older than
`--max-age-days` (default 7 days).

### Short listening clips

Use `setloom audition clip input.flac --start 42 --duration 2 --mono --out tmp/study/check.mp3`
to hear one gesture. For stereo and high frequencies, drop `--mono` and use
`--sample-rate 48000 --bitrate 128k`. The command writes up to five seconds of
MP3 or M4A. The defaults are three seconds and 24 kHz. The size limit starts at
64 KiB and scales up for bitrates above 96 kb/s.

For MP3 below 32 kHz, Setloom uses the `lame` executable when available.
Some FFmpeg builds leave 529 extra samples at the front of a 24 kHz clip,
shifting the attack by 22 ms. If FFmpeg is the only encoder available and
the decoded MP3 length is wrong, use 44.1 or 48 kHz.

Keep decoded audio and full renders local. Send one short compressed excerpt at
a time through an audio-capable tool. Audio input limits can apply across clips,
even when each file is small. After a size error, resume with plots and local
measurements instead of resubmitting the batch. Use a Booth
for longer comparisons.

### Mastering loudness

Set `target_lufs` and `ceiling_dbtp` explicitly against relevant reference
recordings, reporting Integrated LUFS, true peak (`dBTP`), and loudness range
(`LU`) together on full-song scope.

`setloom.audio.measure_loudness(path)` and `measure_loudness_array(audio, sample_rate=sr)`
supply consistent FFmpeg EBU R128 measurements (`192 kHz` true peak) for files and
in-memory buffers: `integrated_lufs`, `true_peak_dbtp`, and `loudness_range_lu`
(`None` when below gate). `write_master` meters the PCM24-quantized signal in
memory before writing disk once. Processing-side `integrated_lufs(array)` uses
pyloudnorm, so use the FFmpeg meter on both sides of an A/B. For stems with
varying song density, `scale_window_lufs(audio, start_s, end_s, target_lufs)`
calibrates level over an active ensemble window in BS.1770 K-weighted LUFS.

For explicit mastering chains, `gain_db(audio, drive)` followed by
`limit_peak_lookahead(...)` runs stereo-linked, delay-compensated FFmpeg limiting
at 4x sample rate. `limit_peak()` and `master()` provide array-based gain-smoothed
limiting for existing productions that specify them.

## Visual audio inspection

`setloom inspect` runs on CPU and reads only the selected audio frames (rhythm
analysis also reads bounded filter/smoothing context). It can
show waveform, spectrogram, spectrum, stereo correlation/width, and aligned A/B
views. Images default to `tmp/inspection/`; use `--out` to put them in the current
track's working directory. For example:

```bash
uv run --no-sync setloom inspect synth.mp3 --start 200 --end 204 \
  --view spectrogram --signal left --grid off \
  --min-freq 100 --max-freq 5000 --fft-size 8192 --hop-size 256 \
  --pitch-labels --out tmp/inspection/synth-partials.png
```

The spectrogram defaults to a logarithmic frequency axis. Use
`--spectrogram-scale linear` for equal spacing in Hz when following harmonic
ladders. The single and comparison views use the same FFT bins. To include
DC, use `--min-freq 0` on a linear spectrogram or waveform/spectrogram pair
without pitch labels. The separate spectrum panel uses a log axis.

Use a longer FFT window to distinguish nearby partials, and a shorter one
(for example 1024 samples at 44.1 kHz) to inspect fast attacks. A small hop gives
more frame positions; it does not undo the window's time smearing. Tiny audio
windows shorten the FFT window automatically. Pitch labels are frequency
references at A4=440 Hz: a ridge can be a harmonic or effect, not a played note.

Spectrum and spectrogram levels are window-normalized, one-sided **bin amplitude
in dBFS**, not LUFS or a power spectral density. A bin-centered sine of peak 0.1
reads -20 dBFS. Noise floors and off-bin peaks still depend on resolution. A/B
spectrograms share their color scale; individual plots autoscale, so compare
colorbar values rather than colors across separately generated images. For
`--compare` on spectrograms, pass `--compare-layout stack`, `side`, or `diff`
(`diff` plots compare minus primary in dB without automatic loudness matching,
while `overlay` applies only to wave, spectrum, and rhythm). `--pitch-labels`
draws every semitone when the `--min-freq`..`--max-freq` span is 16 semitones or
narrower (`max_freq / min_freq <= 2.5`), minor thirds up to 48 semitones, and
octaves above 48 semitones.

Time labels are absolute file seconds. No tempo is assumed: grids need an
explicit `--bpm`. Set `--grid-origin` to the known beat-zero time in seconds;
it defaults to file zero. `--grid subdivisions --subdivisions 4` draws sixteenth
notes. `--bar-start` and `--bar-end` require BPM and count zero-based 4/4 bars
from that origin. Grid alignment does not move or quantize the audio. Mid/side
views are derived signals and should be cross-checked with left/right; they do
not isolate musical voices.

### Rhythm evidence

`--view rhythm` shows per-band RMS envelopes and independent envelope maxima.
With `--bpm`, it also measures pre-attack, attack, tail, and local-peak timing
around each subdivision. `--report` saves those measurements and their input
timing and settings as JSON. For example, after establishing
a 150 BPM grid whose beat zero is at 0.234 seconds:

```bash
uv run --no-sync setloom inspect reference.mp3 --compare rebuilt.mp3 \
  --compare-label-a Original --compare-label-b Rebuilt --view rhythm \
  --start 0.2 --end 3.5 --bpm 150 --grid-origin 0.234 \
  --grid subdivisions --subdivisions 4 --band high:6500:14000 \
  --out tmp/inspection/intro-rhythm.png --report tmp/inspection/intro-rhythm.json
```

Use `overlay` or `stack` comparison. A/B uses the same absolute file window;
align cropped excerpts to their source timeline before comparing. The command
does not align, loudness-match, export, or play audio. Labels include filenames.
`--grid off` hides lines only; a supplied BPM still enables JSON grid sampling.

When two attacks match but one rings longer, use the spectrogram to find the
band that lingers. Run the same rhythm comparison with `--signal mid` and
`--signal side` in that band. The plot and JSON identify the signal. Compare
the fall from each attack to its tail. If the strokes fall off the grid or
the next one lands inside the tail window, read the envelope at the actual
stroke times.

The Python API is `setloom.rhythm.analyze_rhythm(audio, start=..., end=...,
bpm=..., grid_origin=..., signal="side", bands=(FrequencyBand("high", 6500, 14000),))`.
Both `analyze_rhythm` and `FrequencyBand` are imported from `setloom.rhythm`.
It returns a JSON-ready dictionary without creating files or loading ML models.
Use this API in per-track scripts instead of copying DSP from scratch reports.
Both it and `setloom.render_audio_inspection` take a path or
`(samples, sample_rate)` from memory, so a script can look at a render without
saving it first. Audio in memory starts at second zero, and its picture needs
an explicit `out`.

Interpretation limits:

- Default bands are low (30–150 Hz), low-mid (150–700), mid (700–6000), and high
  (6500–14000). They are observation ranges, not instrument identities. Defaults
  truncate/omit bands above 95% of Nyquist; reports record the actual bounds.
  Repeat `--band NAME:LOW:HIGH` to specify other ranges explicitly.
- By default, rhythm analysis averages channel power, preserving energy that
  could cancel in a mono fold-down. Use `--channel N` for one file channel or
  `--signal left|right|mid|side|mono` to select a signal before filtering.
  Mid is (L + R) / 2, Side is (L − R) / 2 and mono averages all channels.
  A mono file supplies the same samples to L and R, so its Side is silent.
  Levels are **RMS dBFS**, not spectrogram bin amplitude or LUFS. A
  peak-0.1 sine in a flat passband has approximately -23.01 dBFS RMS.
- The order-3 causal bandpass has frequency-dependent delay. Its maxima are
  acoustic landmarks, not exact onsets. The centered envelope defaults to 8 ms
  with a 2 ms sampling hop; change these with `--envelope-ms` and
  `--envelope-hop-ms`. A small hop does not remove smoothing.
- `--peak-distance-ms` defaults to 30 ms. Peak prominence/floor use fractions of
  the selected envelope's 95th percentile, so changing the inspection window can
  change the detected maxima. No instrument, confidence score, or MIDI is inferred.
- Grid measurements use -30 to -8 ms before the grid position, 0–40 ms for the
  attack, and 40–90 ms for the tail. These fixed observation windows can overlap
  neighboring events at dense tempos. Incomplete windows are `null`, not silence.
  A continuing voice or effect can produce a maximum without a fresh note.

### Compare rhythmic and spectral differences

- **`setloom.anatomy.comparison.groove_grid(reference, replay, sample_rate, *, bpm=..., grid_origin_s=0.0, start_s=0.0)`**:
  averages bar-folded subdivision power across bands (relative to each band's peak
  slot) to diagnose off-beat pocket deficits, sub decay spilling into rest slots
  and dry mid-high gaps.
- **`setloom.anatomy.comparison.mid_side_balance(reference, replay, sample_rate)`**:
  loudness-matches aligned stereo arrays by default. Use `match_loudness=False`
  to preserve a fixed comparison gain across successive windows. The report
  includes Mid crest factor, Mid/Side levels and Side-to-Mid width. Overall
  and per-band `right_minus_left_ref_db` and `right_minus_left_replay_db`
  give right minus left RMS in dB. Positive values indicate more right-channel
  energy. `right_minus_left_diff_db` is replay minus reference. A channel swap
  reverses balance while preserving width. Check audibility before interpreting
  ratios near the measurement floor. Pass `bands` as a sequence of
  `setloom.rhythm.FrequencyBand` objects to isolate a register.
- **`setloom.rhythm.compare_rhythm_grid(reference, replay, *, cycle_steps, field="attack_rms_dbfs")`**
  pairs measurements at the same grid positions and groups them by slot in
  the cycle you specify. Use matching signals, bands, grids and windows.
  Choose `tail_vs_attack_db` to compare decay. A positive delta means the
  replay retains more level relative to its attack. Each slot includes the
  median delta and the signed difference and time of the largest deviation.
- **`setloom.anatomy.triage.spectral_residual_audit(reference, replay, sample_rate)`**:
  flags time windows where the replay lacks broadband or band energy (channel-power
  averaged; inspect shorter windows for transient fills and check Mid/Side width
  separately).
- **`setloom.anatomy.comparison.micro_slice_audit(reference, replay, sample_rate, *, window_s=0.5)`**:
  computes sub-second bucket total/Mid-Side/6-band (`sub`, `low`, `mid`, `hi_mid`,
  `presence`, `air`) diffs with outlier flags and `1–6 kHz` peak-to-valley diffuseness
  (`p95 - p10` dB) to expose localized drop/onset defects, upper-band tilts and
  synthetic laser-line harmonics masked by long-window averages.
- **`setloom.anatomy.comparison.spectral_gaps(reference, replay, sample_rate)`**:
  compares phase-invariant local pitch-bin power on aligned, level-matched arrays
  (`nearby_s` distinguishes slight onset/envelope offsets from missing notes or
  harmonics).
- **`setloom.anatomy.comparison.harmonic_comb_profile(audio, sample_rate, *, f0_hz, max_harmonics=24)`**:
  measures relative harmonic levels (`H1..H_N`), harmonic-to-noise ratio (`hnr_db`
  against inter-harmonic valleys), odd-minus-even balance, and periodic comb notches
  (`notched_harmonics`, such as narrow-pulse PWM duty-cycle zeros) on an isolated note
  or separated synth stem before patch selection.
- **`setloom.anatomy.comparison.bar_step_dynamics(reference, replay, sample_rate, *, bpm, grid_origin_s=0.0, start_s=0.0, band_hz=(250.0, 5500.0))`**:
  audits unfolded bar-by-bar and 16th-step RMS envelopes without bar-folding, exposing
  multi-bar crescendo errors, fourth-bar turnaround spikes, transition cliffs, and
  `backwards_swells` caused by over-deep slow sidechain ducking.

## Reference surfaces

See [DAW control](daw-control.md) for the locally checked Ableton and Logic
interfaces, their current gaps, and the division between scripting and UI work.

## Separation and transcription

Magenta remains an opt-in local generation experiment. The reference tools
offer these separate paths in the shared `uv` environment:

| Path | Dependency groups | Output and limits |
| --- | --- | --- |
| `transcribe --engine muscriptor` | `transcription` | Native MLX GPU FP16 stem-conditioned multi-instrument, synth, bass, and drum note decoder (`MT3_FULL_PLUS` groups auto-inferred from BS-RoFormer stem names, `--instruments`, `--grid-origin` onset-lag alignment, stem-audio velocity recovery). Primary discrete-note engine across synths and drums, no pitch bends or pedal, CC BY-NC 4.0 local weights. |
| `transcribe --engine basic-pitch` | `transcription` | Native MLX GPU FP32 continuous activation, pitch-bend, and polyphonic note decoder on Apple Silicon (`--start`/`--end` windowing directly on `.mp3` files, plus in-memory `np.ndarray` + `sample_rate` in Python). Complements `muscriptor` for continuous pitch glides and quiet sustained drones or shimmers. |
| `separate audio --out directory` | `anatomy` | Native MLX separation with `53stem` (default) or `6stem`. Writes MP3 directly from memory. |

For a broad search or full-arrangement transcription, run `--review` (default
`--format mp3`) so triage, overlap analysis and six-second checks of excluded
heads finish in one GPU pass. For a targeted re-extraction of one or two heads,
decode only those heads with `--stems`.

```bash
uv run --no-sync setloom separate reference.mp3 --review --out tmp/track/stems
uv run --no-sync setloom separate reference.mp3 --stems bass,kick --out tmp/track/stems
```

- `--stems` skips unused heads. Check names against the selected model.
  `6stem` has `drums` and `vocals` where `53stem` also offers individual
  drums and `lead-vocal` or `back-vocal`.
- `--triage` screens the decoded estimates in memory, writes selected audio
  and saves `triage.json`. With `--report PATH` alone, the CLI still writes
  every decoded estimate. Check `written_stems` for this run. Existing files
  from earlier runs can remain in the directory.
- Read `strongest_window_s` and `strongest_dbfs` for short events. A one-second
  window advances every 50 ms. At the default `--local-dbfs -40`, a window
  reaching −40 dBFS RMS can rescue an estimate even if the rest is silent.
  The threshold supplements the whole-track percentiles. Check shared
  waveforms and local differences before treating an estimate as bleed or
  a duplicate. Inspect disputed windows against the original. If necessary,
  recover just that head with `--stems` and omit `--triage`.
- MP3 exports use 44.1 kHz stereo variable bitrate. When peaks need headroom,
  the encoder applies the same attenuation to the selected stems and records
  `output_gain_db` in the report. Keep estimates in `.mp3` for lossy inputs
  (converting an `.mp3` source or neural estimate to `.wav` recovers no extra
  signal precision and inflates storage roughly 80x), and inspect sub-millisecond
  beater transients directly on the original full mix rather than separated drum
  stems. A separated kick can lose 30 to 50 dB of its click above 1 kHz, so
  matching a sample to the stem picks a dull drum. Reserve `--format flac` or `--format wav` on `--stems` for lossless
  inputs requiring unscaled float analysis.

The separation model reuses converted MLX weights.

### Review separated parts

Use `setloom separate reference.mp3 --review --out tmp/track/stems` as the
default first pass for multi-layer transcription. The same separation pass
supplies full selected tracks and up to six seconds around each excluded
estimate's strongest window. Excluded checks are MP3 even with `--format wav`,
and hot excerpts are attenuated to avoid MP3 clipping (`excerpt_gain_db` is
recorded when `--format wav` attenuates excerpts separately from the float WAVs).
`triage.json` records the relative paths and song offsets in `excerpts`, and
orders stems by `max(p99_dbfs, strongest_dbfs)` so rescued short parts surface
near their true prominence. Use short checks to decide which heads warrant a
full export.

`overlaps` compares the selected tracks in memory before encoding with
`setloom.anatomy.comparison.stem_overlaps`. By default it counts half-second
windows above −52 dBFS in both tracks with absolute waveform cosine similarity
of at least 0.86. Each denominator counts active windows in the selected
track. Listen at `start_s` and `unmatched_s` in both directions. A kick
might explain almost all of a drum bus until a fill enters. Delays or a
split across non-overlapping frequency bands produce low waveform cosine even
for one shared synthesizer. Compare the attacks, pitch motion, register,
envelope and stereo position before assigning independent parts.

To build an offline index, place a listening copy of the reference inside
the output directory and run `setloom audition estimates` (or call
`build_estimate_page` from Python). When `--mix-gain` / `mix_gain` is omitted
on an MP3 or FLAC separation run, Reference is attenuated by `output_gain_db` so it
plays at the same level as the separated stems. Pass `--mix-gain 1` if you
supply an already loudness-matched preview. Add inferred routes as the
arrangement develops. An empty mapping leaves every selection open.

```bash
uv run --no-sync setloom audition estimates tmp/track/stems --mix reference.mp3
```

```python
import json
from pathlib import Path
from setloom.audition import build_estimate_page

root = Path("tmp/track/stems")
build_estimate_page(
    root, title="Source estimates", mix="reference.mp3",
    report=json.loads((root / "triage.json").read_text()),
    routes={"kick": ["kick"], "drums": ["kick", "hats"]},
    performance_parts={"kick": "Kick", "hats": "Hi-hats"},
)
```

Model loading and inference run one at a time per machine. Separation, Basic
Pitch, and MuScriptor entry points hold `setloom.gpu.exclusive_gpu`,
the same file lock (`~/.cache/skiaphon/model.lock`, overridable with
`SETLOOM_GPU_LOCK`) that the `mlx-speech` bridge holds, so a second model process
waits instead of competing for unified memory. Parallelize CPU work only, such as
sampler parts, DSP and encoders.

Basic Pitch exposes raw activations through Python (`predict_activations` and
`transcribe_audio` accept either file paths with `start_s`/`end_s` or in-memory
`np.ndarray` buffers with `sample_rate`, so band-filtered inner voices never need
intermediate `.wav` files). Its default 127.7 ms minimum
note duration exceeds a 100 ms sixteenth at 150 BPM, so inspect raw evidence when
decoded MIDI appears incomplete and pass `--min-note-ms 55` for fast 16th-note
lines. Use local source evidence on zoomed spectrograms to resolve candidates,
since changing a threshold alone does not validate the resulting score.

`supercollider` and `ableton-mcp` support specific local experiments or
integrations. Enable them only when the corresponding source needs them. Basic
Pitch's `transcription` group contains MLX and safetensors.
Model locations and hardware limits live in [AGENTS.md](../AGENTS.md).

## Native Basic Pitch on MLX

`transcribe` defaults to `basic-pitch`, now native FP32 inference on the Apple
Silicon GPU. `basic-pitch-mlx` remains an alias for the same path. Public
`BasicPitchModel`, activation queries, and per-stem poly transcription
all use this runtime with the existing windowing, decoder, pitch bends and file
writers. CoreML packages and `compute_units` are no longer accepted by these
APIs. The native runtime requires GPU access; it does not silently fall back.

The `transcription` dependency group provides runtime dependencies. The
compatibility group `transcription-mlx` includes it plus ONNX and ONNX Runtime
for conversion/validation. Inference loads local `.safetensors` weights without
CoreML or ONNX Runtime. BF16 experiments remain confined to
`scripts/validate_basic_pitch_mlx.py` and are not promoted.

Convert the upstream ONNX asset from the read-only reference checkout, then
run transcription:

```bash
uv run --no-sync python scripts/convert_basic_pitch_mlx.py \
  --source .references/basic-pitch/basic_pitch/saved_models/icassp_2022/nmp.onnx \
  --output models/basic-pitch-mlx/icassp_2022
MLX_ENABLE_TF32=0 uv run --no-sync setloom transcribe input.mp3 \
  --out tmp/transcription/input.mid --events tmp/transcription/input.json
```

Use `--model-path` or `--model-root` to select another converted MLX model
directory; `--model-path` takes precedence. Existing threshold, frequency-range,
onset-inference, and pitch-bend CLI options also apply to MLX. Weights stay in
gitignored `models/`; scratch audio, MIDI, and validation reports stay in `tmp/`.

The FP32 baseline requires `MLX_ENABLE_TF32=0` before importing MLX. On GPUs with
dedicated matrix-multiplication units, MLX can otherwise use reduced-precision
arithmetic for FP32 convolutions and matrix multiplication; FP32 tensor storage alone does not
guarantee FP32 computation. See the official
[MLX numerical precision documentation](https://ml-explore.github.io/mlx/build/html/usage/precision.html).
The native runner, RoFormer separator, and MuScriptor runner all set the flag
before importing MLX when it is unset, and Basic Pitch rejects an explicitly
conflicting flag or an earlier third-party MLX import that occurred without it.
For standalone Python scripts and notebooks that import `mlx.core` directly
before Setloom, launch with `MLX_ENABLE_TF32=0 uv run --no-sync python analysis.py`.

For runtime or conversion changes, use
[`validate_basic_pitch_mlx.py`](../scripts/validate_basic_pitch_mlx.py) and
[`convert_basic_pitch_mlx.py`](../scripts/convert_basic_pitch_mlx.py).

## Voice Box

`setloom voicebox` renders a beat-based score from isolated spoken or sung
phrases. It needs no speech model or reference song. Use recorded takes or
generate dry speech separately, then reuse those files while editing the score.
The instrument estimates a monophonic voice in roughly the 60–475 Hz range.
Use separate takes for overlapping speakers. Room sound, heavy backing and
breathy vowels can interfere with the pitch estimate.

For example, put a dry phrase in `tmp/hook/line.wav` and save this score in
`tmp/hook/score.json`. The second voice enters one beat later.

```json
{
  "bpm": 120,
  "phrases": [
    {"audio": "line.wav", "start_beat": 0, "notes": [[57, 1], [60, 0.5], [64, 1.5]]},
    {"audio": "line.wav", "start_beat": 1, "part": "reply", "notes": [[52, 1], [55, 2]],
     "pan": 0.35, "gain_db": -5, "glide_ms": 55, "formant_ratio": 0.94}
  ]
}
```

```sh
uv run --no-sync setloom voicebox tmp/hook/score.json --out tmp/hook/mix.mp3 --stems tmp/hook/parts
```

- Paths resolve relative to the score. Each note is `[MIDI pitch, beats]`.
  Fractional pitches are allowed. Contiguous notes share one carrier and move
  through the take once. Leave gaps or overlap by placing separate phrases.
- By default the take fills the phrase. To preserve an attack and extend a
  vowel, set `time_map` to pairs of phrase-relative beats and source seconds.
  For a three-beat phrase from a one-second take, `[[0, 0], [0.2, 0.1],
  [2.8, 0.9], [3, 1]]` gives the first and last 100 ms their natural durations
  at 120 BPM. The map must span the phrase. Source times can hold or advance.
- `formant_ratio` moves vowel resonances independently of pitch.
  `tilt_db_per_octave` adjusts harmonic brightness. `noise_gain` controls
  breath and consonants. `seed` repeats phase and noise choices. Pan runs
  from −1 (left) to 1 (right).
- Audio analysis and phrase renders are cached within one invocation.
  Editing a take affects the next run. The mix and optional stems share the
  same start, length and peak trim. The extension of `--out` sets the format of
  both. `.mp3` is encoded at a variable bitrate, and `.flac` or `.wav` keeps
  24-bit samples for a master. Files are stereo at 44,100 Hz unless the score
  sets `sample_rate`. Keep input and output paths distinct.

For continuous control, call `VoiceBox.from_audio(samples, sample_rate)` from
`setloom.voicebox` once per take. Its `render(pitch_hz, duration_s=...)` accepts
a constant frequency or evenly spaced Hz values over the output duration.
Both columns of the Python `time_map` use seconds. The returned mono float32
signal is unmastered. Set levels in the track's mix.

### Sing a MIDI melody

Start with a dry take and the word times for that exact recording. The local
batch speech bridge supplies both. For other sources, a minimal manifest for
a one-second take looks like this.

```json
{
  "phrases": [{
    "id": "call",
    "clip": "call.wav",
    "words": [
      {"word": "drive", "start_s": 0.0, "end_s": 0.40},
      {"word": "slow", "start_s": 0.40, "end_s": 1.0}
    ]
  }]
}
```

```sh
uv run --no-sync setloom voicebox tmp/hook/manifest.json --midi tmp/hook/melody.mid \
  --save-score tmp/hook/aligned.json --out tmp/hook/vocals.mp3
```

The importer reads one monophonic track from a type 0 or 1 MIDI file. Use
`--track 1` for track index 1 when the file has several melodic tracks.
Drums on channel 10 are excluded. Use separate melody tracks for harmony.
Global tempo changes are converted to elapsed time on the first tempo's beat
grid. Velocities shape the level. Rests stop the voice without consuming the
next syllable. Pitch bend and pedal events are outside this importer.

By default the takes follow manifest order. Repeat `--phrase ID` to select,
reorder or reuse them. The importer estimates phrase boundaries from duration
and rests, then distributes syllables using the spoken timing and note lengths.
It uses the first CMUdict pronunciation for known English words, vowel groups
for unknown words and one syllable per Han character. A word can supply a
positive integer `syllables` to override its count. Acoustic dips suggest
internal boundaries. These estimates do not encode the songwriter's intended
stress or slurs.

For authored arrangements where the composer chooses exact melismas and pickups,
bind syllables to notes explicitly in either of two ways:

- Add standard MIDI `lyrics` meta events on the selected melodic track (one
  entry per syllable, or one per whole word when unhyphenated). Following notes
  without a new lyric, or marked with `_`, `+`, `-`, `~`, or `*`, extend the
  current syllable as a melisma.
- Add `"notes": <count>` on a word entry in the speech manifest (or
  `"note_counts": [<c1>, <c2>, ...]` with one positive integer per syllable) to
  assign exact consecutive MIDI note counts. Unannotated words in an annotated
  phrase default to one note per syllable.

Pass `--p-center` (`align_midi(..., p_center=True)`) to align each syllable's
vowel onset (`P-center`) to its MIDI note onset instead of its consonant start.
Phrase-initial consonants pre-roll into the preceding rest (up to 120 ms,
clamped so phrases stay non-overlapping and never start before beat 0), and
internal consonants borrow smoothly from the preceding syllable's tail without
crossing rests.

For a long arrangement with known line positions, pass `--use-score-times`.
Each selected take then needs `score_start` and `score_end` in seconds from
the start of this MIDI file. These windows must be ordered and non-overlapping.
Each take sings only the notes inside its window, including the intersecting
parts of sustained notes. Notes outside all windows stay silent. Omit the flag
when reusing takes on a different timeline.

Check the pickup, held vowels and releases against the played melody. Edit
`time_map` in the saved score to adjust diction, then render that JSON
directly. It references the original dry files and no longer needs the MIDI,
alignment model or speech engine. Keep clip paths and timing data private
when they refer to private performances.

## Vocal words and phrasing

Use [mlx-speech](https://github.com/appautomaton/mlx-speech), maintained separately,
when a study needs speech-to-text, forced word alignment, or dry source speech.
Choose a model after identifying the language and checking its singing behavior;
Setloom does not require a speech-recognition dependency or its model weights.
Keep reviewed transcripts and available timing data with the study. Analyze vocal
pitch, note duration and articulation against the recording separately: speech
recognition does not produce a musical score. For passage work, retain the
original-file offset. Existing historical word-timing files remain usable.
