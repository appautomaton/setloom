<!-- SPDX-License-Identifier: CC-BY-SA-4.0 -->

<h1>
  <a href="https://appautomaton.com/setloom/">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="docs/images/setloom-dark.svg">
      <img src="docs/images/setloom-light.svg" width="100%" alt="Setloom: make music by ear">
    </picture>
  </a>
</h1>

Setloom is an open-source music studio for agents such as Claude Code and Codex. Tell the agent what you want to hear. It writes the score, performs it on synthesizers and sampled instruments, and gives you a recording. You listen and say what to change.

**[Listen to ALTUM](https://altum.setloom.pages.dev/)**, a song made this way. The [Setloom website](https://appautomaton.com/setloom/) shows the same song as a cloth that you can play.

## Set it up

You need a Mac with Apple silicon, Python 3.11 or newer with [uv](https://docs.astral.sh/uv/), and a coding agent.

```sh
git clone https://github.com/appautomaton/setloom.git
cd setloom
uv sync --group anatomy --group transcription
```

Then open the folder in your agent and tell it what you'd like to hear. You could start with:

> Write me a two-minute house track with a warm bass line.

Surge XT and SuperCollider are free, and you add them when a song needs them. [Tooling](docs/tooling.md) explains how to set up the instruments and the models. The two groups in the last command need Apple silicon, so leave them out on other systems.

## Songs made with Setloom

<a href="https://appautomaton.com/setloom/#songs"><img src="docs/images/songs.webp" width="100%" alt="Six pieces of woven cloth hang from three threads. Each pattern is drawn from the notes of one song."></a>

- **[ALTUM](https://altum.setloom.pages.dev/)** is melodic techno. A horn answers the bell at 1:48. [Source](music/altum/)
- **[EURYDICE](https://eurydice.setloom.pages.dev/)** has a singer who starts far away and comes closer as the song goes on. [Source](music/eurydice/)
- **[Aubade](https://aubade.setloom.pages.dev/)** is melodic techno with a singer.
- **[Potential Well](music/potential-well/)** takes its melody from physics: the energy of two atoms at seven distances.
- **[Umklapp](https://umklapp.setloom.pages.dev/)** is techno with no samples. Code makes every sound in it. [Source](music/umklapp/)
- **[Palimpsest](https://appautomaton.bandcamp.com/track/palimpsest)** is written in one file that you can read. [Source](music/palimpsest/)

## What you can ask for

| You say | What the agent does |
| --- | --- |
| "Write me a song." | Writes the score and plays it on Surge XT, SuperCollider and sampled instruments, or works in [Ableton Live](docs/daw-control.md) |
| "Take this song apart." | Splits the recording into as many as 53 tracks, called stems, with [`setloom separate`](docs/tooling.md#separation-and-transcription) |
| "What's the bass playing?" | Listens to one stem and writes its notes down as MIDI, with [`setloom transcribe`](docs/tooling.md#separation-and-transcription) |
| "Why does ours sound smaller?" | Draws the waveform, spectrum, stereo and rhythm of both recordings side by side, with [`setloom inspect`](docs/tooling.md#visual-audio-inspection) |
| "Can this voice sing the melody?" | Puts a spoken or sung recording on the song's melody, with [`setloom voicebox`](docs/tooling.md#voice-box) |
| "Play me each part." | Builds the Booth, which is shown below, with [`setloom audition`](docs/audition.md) |
| "Give it a picture." | Makes a Show, a web page whose picture moves with the song's own notes, or a film of it. The pictures come from the [VJ library](packages/setloom/vj/README.md) |

`uv run setloom --help` lists the commands, so you can also run them yourself.

## Listen in the Booth

<a href="docs/audition.md"><img src="docs/images/booth.webp" width="100%" alt="The Booth with the song EURYDICE: the waveform on top, and below it 46 numbered pads in seven colours, some of them lit."></a>

The Booth is a page on your own disk. Every part of the song has a pad. Press one to hear that part alone, or tell the agent "15 is too loud". When the agent rebuilds a recording, the Booth puts the original beside the new version and switches between them without losing your place in the song.

## In this repository

| Folder | What it holds |
| --- | --- |
| [`music/`](music/) | Songs with their source: MIDI, instruments, and the code that plays and mixes them. |
| [`src/setloom/`](src/setloom/) | The tools, written in Python. |
| [`packages/setloom/`](packages/setloom/) | The npm package that makes Shows and plays a song in the browser, and the [VJ library](packages/setloom/vj/README.md) with its seventeen pictures. |
| [`docs/`](docs/) | How the tools work, with their units and limits. |
| [`.agents/skills/`](.agents/skills/) | What the agent reads before it arranges, transcribes, reviews or publishes a song. |
| `tmp/`, `local/`, `models/` | Your work in progress, your private songs and the model weights. Git ignores all three. |

Agents start with [AGENTS.md](AGENTS.md), and [Workflow](docs/workflow.md) says where a song belongs at each stage.

## License

The code is [AGPL-3.0](LICENSE), and the documentation is CC BY-SA 4.0 unless it says otherwise. The music you make belongs to you, subject to the terms of the samples, models and recordings you bring. [NOTICE](LICENSES/NOTICE) credits the software we build on, [TRADEMARKS](LICENSES/TRADEMARKS.md) covers the name, and [CONTRIBUTING.md](CONTRIBUTING.md) explains how to help.
