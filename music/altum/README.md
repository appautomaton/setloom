<!-- SPDX-License-Identifier: CC-BY-SA-4.0 -->

# ALTUM

[Listen to the performance](https://altum.setloom.pages.dev/) · [Download the ensemble MIDI](source/score/ensemble.mid) · [Browse all 32 parts](source/score/)

**appautomaton · G minor · 124 BPM · 176 bars · 5:41**

A bell strikes D and A. At 1:48 the horn supplies B♭, completing the opening
call. Listen for the paired sixteenths that keep turning above the bass when
the brass drops away at 2:19. At 3:52 the viola holds D over a new E♭ bass.
The same D now sounds like a major seventh. The last bell leaves the third
note unanswered.

The [stage](show/) follows the recording. Scroll down to listen to the
instruments and six effect returns separately, with the playhead held in
place. [Build the page from the published mix and stems](show/README.md)
without installing the studio instruments.

## Read and edit the score

The numbered MIDI files are the performance inputs. Each has its own tempo
and time signature. Open the type 1 [ensemble](source/score/ensemble.mid) for
the full arrangement, with one conductor track and 32 parts at 960 ticks per
quarter. Assign instruments by track when importing into a DAW. Several parts
share MIDI channels.

| What to follow | Source |
| --- | --- |
| Drums, harmony and the return of the bell | [Score](source/code/score.py) |
| The rolling upper line | [Part 27](source/score/27_current.mid) and [voicings](source/code/current.py) |
| Pitch bends, expression (CC11) and brightness (CC74) | [Part 19](source/score/19_copper_line.mid), [phrasing](source/code/phrasing.py) and [performance](source/code/copper.py) |
| Oscillators, native filter envelopes and modulation routing | [Surge programs](source/code/patches.py), [filter rides](source/code/motion.py) and [gain trims](source/patches/levels.json) |
| Acoustic layers | [Percussion](source/code/drums.py) and [multisamples](source/code/players.py) |
| Stereo returns, sidechain and master | [Mix](source/code/room.py), [mastering](source/code/master.py) and [export](source/code/deliver.py) |

Run these examples from the Setloom root. Each command creates a fresh
directory under `tmp/` and refuses to replace an existing one.

```sh
uv sync
uv run --no-sync python music/altum/rebuild.py score --work altum-score
uv run --no-sync python music/altum/rebuild.py score --compose --work altum-composed
```

The first command after setup assembles the numbered MIDI files. The second
writes a new performance from the composition code. To hear manual edits,
pass `--parts tmp/altum-score/score` to the render command below. Edit the
numbered files, as the ensemble is assembled again on each build.

## Rebuild the sound

The score works without plugins. The next stages have increasing requirements.

- **patches** builds 16 instruments for parts 12–27. Install Surge XT (tested
  with 1.3.4 on Apple Silicon) and point `SETLOOM_SURGE_VST3` at its VST3
  bundle and `SETLOOM_SURGE_DATA` at its data directory. The patch authoring
  code starts from the Surge Synth Team's CC0 Init Saw template. The native
  bank retains the working name *Sounding Line*.
- **check** also plays silence and new MIDI through all 32 instruments.
  It requires the installed Ableton Live 12 Factory Packs used by the score.
  Set `ABLETON_PACKS` if they are outside `~/Music/Ableton/Factory Packs`.
  The players use Beat Tools, Build and Drop, Drive and Glow, Drum Essentials,
  Drum Machines, Orchestral Brass, Orchestral Mallets and Orchestral Strings.
  Some installations require a compatible [sample reader](../../docs/tooling.md#the-stack)
  for the local containers. Samples, licensed decoders and plugin binaries
  are not distributed here.
- **render** also needs FFmpeg, the Bricasti M7 impulses in the Convolution
  Reverb pack and enough memory for the full stereo mix and 38 contributions.
  It generates the audio and checks the decoded master. Oscillator drift and
  unison can vary slightly between renders.

```sh
uv run --no-sync python music/altum/rebuild.py patches --work altum-bank
uv run --no-sync python music/altum/rebuild.py check --work altum-check
uv run --no-sync python music/altum/rebuild.py render --work altum-render
```

Each stage includes the earlier steps. A full render puts the stereo master
and stems in `tmp/altum-render/room/audio/`. See the [show builder](show/README.md)
to use them in the player.
