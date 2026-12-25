<!-- SPDX-License-Identifier: CC-BY-SA-4.0 -->

# Potential Well · 势阱

**appautomaton · G minor · 128 BPM · 132 bars · 4:07.49**

[Ensemble MIDI](source/score/Potential%20Well.mid) · [Individual parts](source/score/) · [Surge XT presets](source/patches/)

At 0:30, the melody drops from C6 through D5 to G4, then climbs back up through
C5 and F5 to two G5s. Each attack lands three sixteenths after the last one.
At 3:15 the lead stretches the intervals between attacks to three beats each.
When the bass returns at 3:37.5 the melody snaps back to its original speed.

The piece began with *Lowest Point*, the score for Skiaphon's film on electronic
structure. Seven distances between two nuclei give seven energy values. Their
heights above the minimum determine the seven pitches. The electron density
along the line between the nuclei determines the waveform. The
[molecular data](source/score.json) contains the physical states and timing
needed to play the score independently of the film.

## Edit the sound

- [The original performance](source/code/performance.py) plays 40 parts,
  including the two octaves of the theme, the changing drone and the drums
  that fall into time as the calculation converges. Their MIDI tracks document
  pitch, gate and attack. Continuous pitch sweeps, grain frequencies, sample
  envelopes and spectral changes live in the performance code.
- [The four new parts](source/code/score.py) play directly from individual
  MIDI files. Arc doubles the lower octave, Horizon holds common tones across
  chord changes, Reed plays the low sixteenths, and Prism answers on FM keys.
  CC1 controls brightness. Arc also uses pitch bend on long notes.
- [The presets](source/code/patches.py) start from the Surge Synth Team's
  CC0 Init Saw template. [Arc's second oscillator](source/code/well.py) scans
  48 frames interpolated from the seven electron clouds. The table is
  embedded in the preset.
- [The mix](source/code/mix.py) puts the lead in front of the chords. The
  stereo field narrows before the drop and opens just after it. Six returns
  carry the early reflections, delay, drum room, plate, hall and reverse swell.

## Build

Run from the Setloom root with the project environment. Each command writes
to a fresh directory under `tmp/`. The score command assembles the individual
MIDI files, using the ensemble for its conductor and original track order.
The patches command builds and checks the four presets in Surge XT.

```sh
uv run --no-sync python music/potential-well/rebuild.py score --work well-score
uv run --no-sync python music/potential-well/rebuild.py patches --work well-bank
uv run --no-sync python music/potential-well/rebuild.py render --work well-mix
```

The render command uses the saved presets and MIDI. Add `--compose` to
regenerate them from the physical states and performance code. All 44 parts
are played and mixed in memory. The finished mix is
`tmp/well-mix/render/Potential Well.mp3`, and `--master` adds a stereo
24-bit FLAC at 44.1 kHz next to it. Free-running oscillators and unison can
vary slightly between takes.

The audio build requires FFmpeg, the local Surge XT VST3 plug-in and data,
Logic's unprocessed Roland TR-909 AIFF kit and the Ableton Convolution Reverb
pack. For non-default installations set `SETLOOM_SURGE_VST3`,
`SETLOOM_SURGE_DATA`, `LOGIC_909_DIR` and `ABLETON_PACKS`. The last two
point to the kit folder and the Factory Packs root. The percussion synthesis
is adapted from Skiaphon's original kick and sub-drop models. The build reads
no reference recordings. The plug-in, samples, impulse responses, audio and
artwork images stay outside Git.

## Cover

The [image prompt](artwork/prompt.txt) describes the textless plate. The
[lettering script](artwork/cover.cjs) draws each capital as a path. On macOS
with Node and Chrome, pass `--plate /path/to/plate.png` to the render command
to include the cover, or run the lettering script alone with the plate and
a new output folder. It exports an editable SVG and 3000 px and 512 px PNGs.
