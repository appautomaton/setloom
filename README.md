<!-- SPDX-License-Identifier: CC-BY-SA-4.0 -->

# Setloom

Setloom, by AppAutomaton, is an open-source collection of music-production tools
and agent guidance. The agent is responsible for musical taste, creative
judgment and production quality. The human gives direction, hears the result
and decides whether it succeeds. Rejected work needs substantive revision.

**[Listen to ALTUM](https://altum.setloom.pages.dev/)** · [Explore the score and sound design](music/altum/)

## Working with music

Start with the intended effect and the actual recording or performance. Inspect
complete phrases, identify the relevant notes, articulation, modulation and
sound, then implement and evaluate a musical decision. Continue patiently across
the commissioned scope. Code makes understood operations repeatable; it does
not remove this work or turn a successful render into a successful song.

Keep musical decisions and editable performance data with each track. Shared
code supplies analysis, MIDI, DSP and rendering primitives. There is no required
sequence of CLI commands and no fixed arrangement template to complete first.

## Tools

Run `uv sync` for the core tools. On Apple Silicon, add native MLX separation and
transcription with `uv sync --group anatomy --group transcription`. See
[Tooling](docs/tooling.md) for model setup, dependencies and license terms.

| Operation | Available path |
| --- | --- |
| Inspect a passage | `setloom inspect`: waveform, spectra, rhythm, stereo and aligned comparisons. |
| Play speech as an instrument | [`setloom voicebox`](docs/tooling.md#voice-box) renders a vocal score and aligned stems from dry takes. |
| Query pitch and onset evidence | `setloom transcribe` uses Basic Pitch for pitch contours or `--engine muscriptor` for instrument-specific notes. |
| Separate reference audio | [`setloom separate`](docs/tooling.md#separation-and-transcription) writes MP3 by default. Use `--stems` for specific parts, `--triage` to screen estimates before export or `--format wav` for float32 audio. |
| Edit and perform music | Editable MIDI, [headless Surge XT](docs/tooling.md#the-stack), SuperCollider and DAW instruments. |
| Review a song | Setloom Booth, built with [`setloom audition`](docs/audition.md), is a page laid out like a DJ controller, with a pad for every part. It plays your own song, or compares a reconstruction with its reference, stem by stem. |
| Publish a song | Setloom Show, the [`page` command](packages/setloom/README.md#make-a-page-for-a-song) of the npm package, makes a web page whose picture moves with the song's own notes. |
| Play a requested file | `setloom play`; honor the user's playback preference. |

For example, when a particular passage needs inspection:

```bash
uv run --no-sync setloom inspect reference.wav --start 60 --end 68 \
  --view spectrogram --fft-size 8192 --hop-size 256 --grid off \
  --out tmp/study/partials.png
```

When note candidates will help answer a pitch or timing question:

```bash
MLX_ENABLE_TF32=0 uv run --no-sync setloom transcribe reference.wav \
  --out tmp/study/note-proposals.mid --events tmp/study/note-proposals.json
```

These operations do not determine which detections are independent voices,
harmonics, effects, retriggers or continuing modulation. That interpretation
belongs to the musical work. See [tooling](docs/tooling.md) for units, runtimes
and limits, and the [reference reconstruction skill](.agents/skills/setloom-reference-reconstruction/SKILL.md) for transcription and replay work.

## Files and stages

| Location | Purpose |
| --- | --- |
| `tmp/<track>/` | New source, MIDI, separated estimates, studies, renders and auditions. |
| `music/` | Editable original productions selected for public source distribution. |
| `local/` | Private recordings, studies, artwork, candidates and release assets. |
| `local/productions/` | Editable private productions, including arrangements based on other artists' work. |
| `local/reconstructions/` | Approved reconstruction notes/MIDI, patches, performances and supporting references. |
| `models/` | Gitignored model weights. |
| `src/setloom/` | Reusable audio, MIDI, analysis and runtime code. |
| `docs/` and project skills | Concise context and guidance for using the tools. |

Keep transcriptions of other artists' performances and arrangements based on
them private, including MIDI, scores and measured controls. Publishing a mix
does not authorize sharing its source. Supplied originals already in
`local/corpus/` keep their existing location. New derivatives begin in `tmp/`.
See [working stages](docs/workflow.md#working-stages).

## Existing productions

- [Potential Well](music/potential-well/) turns seven molecular energies into a melody and the electron cloud into a playable Surge XT wavetable.
- [ALTUM](music/altum/) pairs 32 editable MIDI parts and 16 Surge XT instruments with a [neon performance](https://altum.setloom.pages.dev/) and six spatial returns.
- [Umklapp](music/umklapp/): an original techno piece, synthesized entirely from its own source.
- [Palimpsest](music/palimpsest/): an original piece composed as one score file and rendered in two stages.

## License and credits

- Code, prompts, schemas and harness logic: AGPL-3.0-only.
- Documentation: CC BY-SA 4.0 unless marked otherwise.
- Music outputs belong to you, subject to the third-party samples, models and inputs used.
- Third-party software attribution: [NOTICE](LICENSES/NOTICE).

See [LICENSE](LICENSE), [CONTRIBUTING.md](CONTRIBUTING.md),
[license texts](LICENSES/) and [trademarks](LICENSES/TRADEMARKS.md).
Audio, artwork images, model weights and proprietary samples remain outside Git.
