<!-- SPDX-License-Identifier: CC-BY-SA-4.0 -->

# ALTUM in the browser

[Watch the performance](https://altum.setloom.pages.dev/) · [Read the score](../README.md)

Miami Beach opens paused. Play the mix, switch between **Decks** and **Pads**,
or scroll down to **Tracks**. Selecting a track preserves the position.
**Next sound** skips a rest. **Full mix** or Escape returns to the recording.
The controls on the illustrated mixer perform a light score. They do not
edit the audio.

## Build from the release

Run from the repository root with Python's Setloom environment, curl and
ffprobe on PATH. The first command after setup downloads about 117 MB of
public media. The second reuses those files locally. Choose an unused output
directory with `--out` to keep a previous build.

```sh
uv sync
uv run --no-sync python music/altum/show/build.py --from-release --web
uv run --no-sync python music/altum/show/build.py --media tmp/altum/neon-web
uv run --no-sync setloom audition verify tmp/altum/neon-web/index.html
uv run --no-sync setloom audition verify tmp/altum/neon/index.html
```

Open `tmp/altum/neon/index.html` directly. The local build embeds the
compressed files for accurate VBR seeking in browsers that restrict access
to neighbouring files. The smaller `neon-web/` build is for HTTP. It requests
the master on load and individual stems on selection. No server is needed for
the local build. To use only the offline edition, omit `--web` from the first
build and skip the second.

To use a [fresh render](../README.md#rebuild-the-sound), supply its room and
score folders and a social card. The optional card generator uses Node and
Chrome. Set `CHROME_BIN` to the browser executable if needed.

```sh
node music/altum/show/social.mjs tmp/altum/artwork
uv run --no-sync python music/altum/show/build.py \
  --media tmp/altum-render/room --score tmp/altum-render/score \
  --card tmp/altum/artwork/altum-social.png --out tmp/altum/new-performance
```

## Follow the light score

- [Track data](tracks.json) gives each source a stable ID, role and audio path.
  [Lighting](lighting.py) combines MIDI attacks, bends, filter automation and
  the energy of each recorded contribution into display data. The browser uses
  the audio clock for its poses so a seek restores the corresponding scene.
- [ALTUM](altum.js) maps instrument families to the stage, faders and pad
  gestures. [Miami Beach](miami.js) defines the 16 neon signs, colour palette,
  transition partners, guide curves and entrance bars. [Tide](tide.js)
  positions reflections and road lights. [Reels](reels.js) also contains
  eight geometric studies accessible with `?show=altum`.
- [The player](app.js) and [track view](tracks.js) use the existing
  [Setloom transport and optional modules](../../../docs/audition.md#optional-browser-modules).
  [The template](index.html.in) includes the social metadata for this release
  and the MIT notice for the [Primer Octicons](https://github.com/primer/octicons)
  GitHub mark. Adjust the public URL and credits for any other publication.

## Check the show

Node can check both sets of transitions without a recording. The browser
checks use the two default builds above, run muted in Chrome and write
screenshots under `tmp/altum/checks/`. The web check intercepts requests and
serves the local files in the test browser. No upload or web server is involved.

```sh
node music/altum/show/checks/morph.mjs
for check in verify web tracks performance brand tint abstract; do
  node music/altum/show/checks/browser.mjs "$check" || exit 1
done
```

To export silent SVG loops, run `node music/altum/show/export-reels.mjs 124`
and repeat with `--miami`. The galleries and ZIP archives go to
`tmp/altum/vj/`. The stage uses the live playhead. Exported loops run for
16 beats using SVG animation.

[Pages staging](../../../docs/audition.md#containment-inline-exports-and-pages-staging)
takes the web folder. The deployment contains one HTML file, a 1200 × 630
PNG and 39 MP3s. Source MIDI, instrument programs and credentials stay out of
that payload.
