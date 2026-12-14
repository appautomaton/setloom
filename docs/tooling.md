<!-- SPDX-License-Identifier: CC-BY-SA-4.0 -->

# Tooling

Tool interfaces, analysis units and local runtimes. The active workstation is
macOS; use [Workflow](workflow.md) for production stages and
[Reconstruction](reconstruction.md) for musical interpretation.

## The stack

Core Python tools:

| Package | Role |
| --- | --- |
| `soundfile` | Read and write audio as NumPy arrays. |
| `scipy.signal` | Deterministic DSP: filters, resampling, envelopes, convolution. |
| `pedalboard` | Scriptable effects chains, and optional plug-in hosting. |
| `pyloudnorm` | LUFS measurement and loudness normalization. |
| `librosa` | Analysis: tempo, onset, chroma, spectral features. |
| `mido` | MIDI read and write for every part. |

SoX and FFmpeg handle conversion and export. SuperCollider renders programmed
instruments: enable `--group supercollider` (`supriya`) when a track synthesizes
voices offline via `scsynth`, keeping `SynthDef` design and CC mappings in the
track's own source. For sample-rate trajectory synthesis (such as multi-band
channel vocoders or continuous formant modulation), `setloom.sc_nrt.render_scsynth_nrt`
streams a float32 CAF control matrix and timed OSC events through headless
`scsynth -N`.

For multi-sampled acoustic and electric instruments, `setloom.sampler` parses
open gzipped XML Ableton presets (`.adg` / `.adv`) into melodic chains
(`MultiSampler`) and velocity-matched, round-robin Drum Racks (`VelocityDrumKit`)
with 4-point Hermite constant and time-varying pitch resampling (`repitch`,
`repitch_curve`). Installed library container readers stay under gitignored
`local/samplers/`; proprietary samples never enter Git. Where installed, the
optional offline catalog in `local/samplers/ableton.py` can search Factory Packs,
Core Library and Combined sample regions without starting Live. See the local
sampler README for indexing and clip export. Check key and velocity zones and
audition the instrument with the intended notes. Access to its samples alone
does not reproduce a rack's modulation or effects.

For spatial convolution,
`setloom.audio.load_impulse_response` and `convolve_stereo_ir` decode and
RMS-normalize WAV, AIFF, FLAC, or Logic Space Designer `.SDIR` impulse responses.

For acoustic studies, `setloom.resynthesis` recreates percussion and textures
from measured band energies, stereo coherence and modal frequencies. Those
measurements can carry an entire phrase. To check a transcription, [play the
score](reconstruction.md#representation-and-provenance) with an instrument.

`setloom.formants` segments speech modulators with Schmitt-trigger
periodicity hysteresis, coarticulated formant warping, open-vowel
stretchability with optional water-filled strict stretch caps
(`open_vowel_stretchability`, `warp_open_vowels`), articulation-locked pitch
snapping with asymmetric leap bend scaling, post-unvoiced vocal-fold settle
tails and continuous passing-note arches (`snap_pitch_to_articulation`), and
eight-class deterministic pre-audition vocal checks
(`audit_vocal_performance`).
`setloom.dls` reads RIFF Downloadable Sounds (`.dls`) sample banks such as
macOS CoreAudio's `gs_instruments.dls` in pure Python, which works best as a
lightweight utility rather than a default orchestral sound.

## Artwork storage

Keep covers and source images outside Git, in a compact, high-quality format
such as WebP. Preserve dimensions/color profiles and inspect lettering
and detail after conversion. Do not keep permanent PNG/JPEG equivalents or
pre-generate upload variants. Convert in scratch only when a selected destination
actually requires another format.

## Audio files

Use `setloom.audio.write_audio(path, audio, sample_rate=sr, subtype="FLOAT")`
for float32 working renders. The `PCM_24` default suits delivery renders. WAV
writes automatically leave exact zero-byte regions sparse where the filesystem
supports it. Dense audio keeps the native writer. Samples, headroom, duration
and ordinary audio readers are unchanged; no silence threshold or extra codec
is involved. Separation uses this writer only for explicit WAV export.

Sparse allocation reduces disk use, not the size of a fully decoded array or
model computation. Logical file size stays unchanged; check allocated size when
measuring disk use. Copies may expand the holes. Keep using bounded reads and
remove obsolete reproducible scratch instead of retaining duplicate renders.

### Working files for transcription

Keep one working set in `tmp/<track>/`. Before a costly run, check allocated
space with `du -sh` and compare the existing inputs, model, settings and time
range with what you need. Reuse compatible stems and note candidates. The
standalone CLI reruns inference when invoked. A patch change needs neither
separation nor transcription.

Keep the score, patches, routing and source takes editable. Test edits on the
affected phrase with enough lead-in and decay for the effects. Rebuild changed
parts and dependent buses, then check the full requested form. Reference the
same unchanged files across trials. Check audition links, feedback and rebuild
inputs before removing reproducible scratch.

### Short listening clips

Use `setloom audition clip input.flac --start 42 --duration 2 --mono --out tmp/study/check.mp3`
to inspect one gesture. The command writes a 24 kHz MP3 or M4A to disk and prints
only the time range, size and path. It defaults to three seconds and limits each
file to five seconds and 64 KiB. Omit `--mono` when judging stereo placement.

Keep decoded audio and full renders local. Send one short compressed excerpt at
a time through an audio-capable tool. Audio input limits can apply across clips,
even when each file is small. After a size error, resume with plots and local
measurements instead of resubmitting the batch. Use an offline listening room
for longer comparisons.

### Mastering loudness

Set `target_lufs` and the true-peak ceiling explicitly in each production. Choose
loudness against relevant reference recordings and the intended musical dynamics;
a previous render's level is not an implicit project standard. Use the same meter
and full-song scope for reference/output comparisons, and distinguish the requested
target from the achieved level after limiting. Report Integrated LUFS, true peak
and loudness range together when evaluating a master. Decoded MP3 peaks are not
a delivery ceiling to copy. Raising gain alone does not establish a good louder mix.

`setloom.audio.measure_loudness(path)` supplies consistent whole-file FFmpeg
measurements for references and encoded exports: `integrated_lufs`,
`true_peak_dbtp`, and `loudness_range_lu`. Below-gate loudness or silent peaks
are `None`. Processing-side `integrated_lufs(array)` still uses pyloudnorm;
small meter differences are expected, so use the file meter on both sides of an A/B.
When balancing stems whose active density varies across a song (such as solos or
sparse intros), `scale_window_lufs(audio, start_s, end_s, target_lufs)` calibrates
each stem's in-mix pocket over a dense ensemble section in BS.1770 K-weighted LUFS
rather than whole-song RMS.

For explicit mastering chains, `gain_db(audio, drive)` followed by
`limit_peak_lookahead(...)` provides stereo-linked, delay-compensated FFmpeg
limiting at 4x sample rate with a post-resampling peak check. Input gain,
lookahead and release are production choices; the limiter does not chase LUFS.
`limit_peak()` uses array-based gain smoothing; `master()` combines loudness
normalization with that stage. Current retained productions still use them.
Their hold window is not equivalent to lookahead: changing the limiter is a
per-production mastering revision, not a mechanical parameter rename.

`write_master(path, audio, **settings)` combines that explicit drive/limiter chain,
PCM24 export, encoded-file measurement and target/ceiling checks.
The [Umklapp renderer](../music/umklapp/source/render.py) keeps mix preparation
and level choices in the production. No hash ledger or stem cache is
required by this delivery path.

## Visual audio inspection

`setloom inspect` runs on CPU and reads only the selected audio frames (rhythm
analysis also reads bounded filter/smoothing context). It can
show waveform, spectrogram, spectrum, stereo correlation/width, and aligned A/B
views. Images default to `tmp/inspection/`; use `--out` to put them in the current
track's working directory. For example:

```bash
uv run --no-sync setloom inspect synth.wav --start 200 --end 204 \
  --view spectrogram --signal left --grid off \
  --min-freq 100 --max-freq 5000 --fft-size 8192 --hop-size 256 \
  --pitch-labels --out tmp/inspection/synth-partials.png
```

Use a longer FFT window to distinguish nearby partials, and a shorter one
(for example 1024 samples at 44.1 kHz) to inspect fast attacks. A small hop gives
more frame positions; it does not undo the window's time smearing. Tiny audio
windows shorten the FFT window automatically. Pitch labels are frequency
references at A4=440 Hz: a ridge can be a harmonic or effect, not a played note.

Spectrum and spectrogram levels are window-normalized, one-sided **bin amplitude
in dBFS**, not LUFS or a power spectral density. A bin-centered sine of peak 0.1
reads -20 dBFS. Noise floors and off-bin peaks still depend on resolution. A/B
spectrograms share their color scale; individual plots autoscale, so compare
colorbar values rather than colors across separately generated images.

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
uv run --no-sync setloom inspect reference.wav --compare rebuilt.wav \
  --compare-label-a Original --compare-label-b Rebuilt --view rhythm \
  --start 0.2 --end 3.5 --bpm 150 --grid-origin 0.234 \
  --grid subdivisions --subdivisions 4 --band high:6500:14000 \
  --out tmp/inspection/intro-rhythm.png --report tmp/inspection/intro-rhythm.json
```

Use `overlay` or `stack` comparison. A/B uses the same absolute file window;
align cropped excerpts to their source timeline before comparing. The command
does not align, loudness-match, export, or play audio. Labels include filenames.
`--grid off` hides lines only; a supplied BPM still enables JSON grid sampling.

The Python API is `setloom.rhythm.analyze_rhythm(path, start=..., end=...,
bpm=..., grid_origin=..., bands=(FrequencyBand("high", 6500, 14000),))`.
Both `analyze_rhythm` and `FrequencyBand` are imported from `setloom.rhythm`.
It returns a JSON-ready dictionary without creating files or loading ML models.
Use this API in per-track scripts instead of copying DSP from scratch reports.

Interpretation limits:

- Default bands are low (30–150 Hz), low-mid (150–700), mid (700–6000), and high
  (6500–14000). They are observation ranges, not instrument identities. Defaults
  truncate/omit bands above 95% of Nyquist; reports record the actual bounds.
  Repeat `--band NAME:LOW:HIGH` to specify other ranges explicitly.
- Channels are averaged in power, preserving energy that could cancel in a mono
  fold-down. Levels are **RMS dBFS**, not spectrogram bin amplitude or LUFS. A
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

### Compare rhythmic patterns

For a repeating accent pattern, pass aligned audio arrays to
`setloom.anatomy.comparison.groove_grid`. It averages power over complete
bars and reports each slot relative to the loudest slot in its band. Check
the absolute levels too. A whole band can be too quiet with the right accents.

For stereo reverb air, boxy midrange buildup and dynamic punch against the full
original mix, pass aligned stereo arrays to
`setloom.anatomy.comparison.mid_side_balance`. It matches integrated loudness
and reports band-by-band Mid and Side levels, Side-to-Mid differences, and Mid
crest factor across low, chest, box, presence and air ranges.

For a missing fill, late attack or lingering tail, use `compare_rhythm_grid`
on the inspection reports. It keeps the time of the largest difference.
The two measurements use different filters and windows. Compare like with like.

When the main beats line up but the groove feels different, compare the
subdivisions at matched loudness. Use the same clock and bands for both
recordings. Choose a cycle that fits the phrase. For a bar of 4/4 at four
subdivisions per beat, use 16 steps. If the percussion answers on alternate
bars, compare at least 32 steps so the two patterns stay distinct. With the two-source report above,
compare the tail of each hit as follows.

```python
from setloom.rhythm import compare_rhythm_grid

original, replay = [s["evidence"] for s in report["sources"]]
rows = compare_rhythm_grid(original, replay, cycle_steps=16, field="tail_rms_dbfs")
```

Each row gives the band, zero-based position in the cycle, paired count,
median difference and the largest signed discrepancy with its song time.
Positive values mean more energy in the replay. Check `attack_rms_dbfs`
for a missed accent and `tail_rms_dbfs` for a hit that masks the next
one. Include several repeats and inspect isolated differences at their
timestamps. A high-frequency tick and a floor tom can share a beat but
need different notes, timing or releases. Listen before assigning a cause.

The measurement-to-performance workflow is in [reconstruction.md](reconstruction.md).

## Reference surfaces

See [DAW control](daw-control.md) for the locally checked Ableton and Logic
interfaces, their current gaps, and the division between scripting and UI work.

## Separation and transcription

Magenta remains an opt-in local generation experiment. The reference tools
offer these separate paths in the shared `uv` environment:

| Path | Dependency groups | Output and limits |
| --- | --- | --- |
| `transcribe --engine basic-pitch` | `transcription` | Native MLX GPU FP32 note candidates and pitch bends on Apple Silicon; no sustain pedal. |
| `transcribe --engine muscriptor` | `transcription` | Native MLX GPU FP16 stem-conditioned multi-instrument and drum note candidates (`MT3_FULL_PLUS` groups auto-inferred from BS-RoFormer stem names, `--instruments`, `--grid-origin` onset-lag alignment, stem-audio velocity recovery); no pitch bends or pedal, CC BY-NC 4.0 local weights. |
| `transcribe --engine kong` | `kong` | Piano note candidates; the CLI exports notes only. T7 calls Kong directly to retain pedal. |
| `transcribe --engine fusion` | `kong`, `transcription` | Experimental note fusion; merges nearby attacks and suppresses suspected octave artifacts. Candidates require independent timing and pitch review. |
| `separate audio --out directory` | `anatomy` | Native MLX separation with `53stem` (default) or `6stem`. Writes MP3 directly from memory. |

For a broad search or full-arrangement transcription, run `--review` so triage,
overlap analysis and six-second checks of excluded heads finish in one GPU pass.
For a specific re-extraction (such as float WAV on one head), decode only the
relevant heads with `--stems`.

```bash
uv run --no-sync setloom separate reference.mp3 --review --out tmp/track/stems
uv run --no-sync setloom separate reference.mp3 --stems bass,kick --format wav --out tmp/track/stems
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
  the encoder applies the same attenuation to the selected stems. The report
  records `output_gain_db`. For phase, fine transients or weak partials that
  compression obscures, use `--format wav` on the relevant heads to preserve
  float32 samples. Keep both formats local.

The separation model reuses converted MLX weights. The legacy diagnostic
pipeline caches some results separately. Use the CLI for production work.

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
on an MP3 separation run, Reference is attenuated by `output_gain_db` so it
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
Pitch, MuScriptor, Kong and torchfcpe entry points hold `setloom.gpu.exclusive_gpu`,
the same file lock (`~/.cache/skiaphon/model.lock`, overridable with
`SETLOOM_GPU_LOCK`) that the `mlx-speech` bridge holds, so a second model process
waits instead of competing for unified memory. Parallelize CPU work only, such as
sampler parts, DSP and encoders.

Basic Pitch exposes raw activations through Python. Its default 127.7 ms minimum
note duration exceeds a 100 ms sixteenth at 150 BPM; inspect raw evidence when
decoded MIDI appears incomplete and choose settings for the actual material.
Fusion's duration, velocity, timing and octave heuristics can also remove valid
events. Use local source evidence to resolve candidates; changing a threshold
does not validate the resulting score.

`supercollider` and `ableton-mcp` support specific local experiments or
integrations. Enable them only when the corresponding source needs them. Basic
Pitch's `transcription` group contains MLX and safetensors.
Model locations and hardware limits live in [AGENTS.md](../AGENTS.md).

## Native Basic Pitch on MLX

`transcribe` defaults to `basic-pitch`, now native FP32 inference on the Apple
Silicon GPU. `basic-pitch-mlx` remains an alias for the same path. Public
`BasicPitchModel`, activation queries, fusion, and per-stem poly transcription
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
MLX_ENABLE_TF32=0 uv run --no-sync setloom transcribe input.wav \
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
The native runner sets the flag before its lazy MLX import when it is unset.
The anatomy pipeline sets it before separation when transcription is requested.
It rejects an explicitly conflicting flag, or an MLX import that already
occurred without the flag. For Python scripts and notebooks that use other
MLX packages, launch a fresh process with the flag set, for example
`MLX_ENABLE_TF32=0 uv run --no-sync python analysis.py`.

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
uv run --no-sync setloom voicebox tmp/hook/score.json --out tmp/hook/mix.wav --stems tmp/hook/parts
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
  same start, length and peak trim. They are stereo 24-bit WAVs at 44,100 Hz
  unless the score sets `sample_rate`. Keep input and output paths distinct.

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
  --save-score tmp/hook/aligned.json --out tmp/hook/vocals.wav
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
