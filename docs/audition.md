<!-- SPDX-License-Identifier: CC-BY-SA-4.0 -->

# Setloom Booth and local auditions

**Setloom Booth** is the page we review songs on. It is laid out like a DJ controller,
with the waveform on top and a pad for every part below.
**Setloom Show** is the page that publishes one, and the
[npm package](../packages/setloom/README.md) makes it. This document covers the
Booth and the audition tools below it.

`build_studio_page` makes a Booth. One edition is enough for a song of our own. A
Reference and a Replay make an A/B comparison, for a reconstruction. `GroupSpec` says
which stem of the original became which of our parts, and the two are then compared as
a whole. The [Booth skill](../.agents/skills/setloom-booth/SKILL.md) has the rules.

Click the large waveform to select a mix and seek to that point. Drag to scrub.
For a comparison at the same instant, use the version buttons. With two mixes,
`A` switches between the upper and lower halves. With three or more, each mix
has a row and a letter key. Switching while paused keeps the player paused.

`setloom.audition` compiles a directly openable `index.html` with inlined CSS, classic JavaScript and display projections while keeping compressed preview audio in relative child paths. Listening requires no server, Python runtime or network access.

For a custom browser layout, [@appautomaton/setloom](../packages/setloom/README.md)
exposes the same transport as ES modules and a classic browser script. Its
`mountPlayer` accepts the generated payload's `session` object. Keep media
paths relative to the listening page. Python builds still inline their own
scripts and require no Node installation.

[Listening templates](../packages/setloom/guides/player.md#choose-or-extend-a-listening-template)
offer a wide dark stage (Aperture) and a light split layout (Folio).
The [example](../packages/setloom/examples/score-plate/) maps the same score
to both. Its `--page` build inlines classic scripts and CSS for the verifier.
These layouts are optional browser views and independent of the Booth.

The [visuals guide](../packages/setloom/guides/visuals.md) covers the
full-screen pictures that follow a song's notes, with forms, looks and palettes
that combine freely. They need WebGL 2 and a page of their own.

## Entry, build and verification

| File | Role |
| --- | --- |
| `index.html` | Assembled root entry opened by the listener (skipped on rebuild when unchanged). |
| `audition/build_page.py` or `audition/studio.json` | Song-owned declarative studio adapter compiled via `setloom audition build <track>`. |
| `audition/index.html.in`, `style.css`, `app.js` | Optional bespoke template and assets for low-level `build_page` rooms (`.html.in` avoids accidental uncompiled opens). |

Verify local asset containment and zero external runtime dependencies before sharing `index.html`:

```sh
setloom audition build tmp/my-song
setloom audition verify tmp/my-song
setloom audition verify tmp/my-song --reconstruction audio/original.m4a audio/replay.m4a
```

`--reconstruction` verifies that the room exposes exactly those two distinct full mixes (`Reference` and `Replay`), selects `Replay` (`pair[1]`) by default, and resolves every solo, score MIDI, artwork and linked estimates file inside the root.

## Session, time offsets and matched-loudness VBR previews

```python
from pathlib import Path
from setloom.audition import AudioOption, Session, build_page

root = Path("tmp/my-song")
page = build_page(
    root,
    Session(
        title="My Song",
        options=(
            AudioOption("replay", "Replay", "audio/mix.m4a"),
            AudioOption("ref", "Reference", "audio/ref.m4a"),
            AudioOption("hook", "Hook excerpt", "audio/hook.m4a", offset=89.0, gain=1.0),
        ),
        default="replay",
    ),
)
```

- **`AudioOption.offset`**: session seconds at the start of the audio file (`0` for full-timeline renders). Switching preserves session position within `[offset, offset + duration]` and clamps outside it.
- **`AudioOption.gain`**: linear playback attenuation in `(0, 1]`. Level-matched preview files bake their static gain during encoding and leave `gain=1.0`.
- **Preview encoding and disk hygiene**:
  - `matched_preview_gains(sources, sample_rate=..., ceiling_lufs=-15.0, peak_headroom_db=1.5)` accepts file paths, `np.ndarray` buffers or `(array, sr)` tuples and returns `(target_lufs, gains_db)`. Apply a mix's static gain to both that mix and its stems so solo previews preserve in-mix contribution levels.
  - `encode_preview` and `encode_preview_array` (piping `f32le` straight from RAM with zero temporary lossless disk writes) encode dynamic-bitrate VBR `.mp3` (`libmp3lame -q:a 2`) or `.m4a` (`aac_at -q:a 4` / native `aac -q:a 1.2`, `faststart=False` locally to avoid 2x MOV rewrites). Identical previews across sibling rooms share disk blocks via `.cache/setloom/previews/` hardlinks. A superseded preview stays in that cache after the last room lets go of it. `setloom audition prune-cache` counts those unused previews along with `projections` and `sc_nrt` cache files older than `--max-age-days` (default 7 days), and `--delete` removes them. Rooms keep their audio.
  - `compact_wav_to_flac` packs sub-`0 dBFS` `.wav`/`.caf` files into verified PCM24 `.flac`. `prune_estimate_audio` removes `.wav`, `.wv`, `.flac`, `.caf`, `.aif` and `.aiff` scratch while preserving manifests.

## Custom template slots and `Transport` API

Custom templates passed to `build_page(root, session, template=..., styles=..., script=..., presentation=..., exports=...)` require three exact markers:

```html
<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><title>{{TITLE}}</title><!-- AUDITION_STYLE --></head>
<body>
  <h1>{{TITLE}}</h1>
  <!-- AUDITION_AUDIO -->
  <p id="status" role="status"></p>
  <!-- AUDITION_PLAYER -->
</body>
</html>
```

| `SetloomAudition.Transport` method | Behavior |
| --- | --- |
| `select(id)` | Switch to a declared option while preserving position, playback intent and `playbackRate`. Unknown IDs raise without fallback. |
| `play()`, `pause()`, `toggle()` | Control playback. Initialization and paused `select()` never autoplay. |
| `seek(seconds, {keepLoop=false})` | Seek in session seconds (even before metadata loads). Seeking outside an active loop clears the loop unless `keepLoop` is `true`. |
| `setLoop({start, end})` / `setLoop(null)` | Set or clear a loop within the active option's bounds. |
| `setVolume(value)` / `setPlaybackRate(rate)` | Set volume in `[0, 1]` (scaled by `option.gain`) or speed in `[0.5, 2.0]`. |
| `now()`, `state()`, `subscribe(fn)`, `destroy()` | Query or observe transport state, or clean up listeners and animation frames. |

## Local MP3 seeking

The Booth automatically indexes MP3 mixes, solos and estimates. A browser
can report the requested time after a VBR seek while decoding a different
frame. Do not shift the MIDI, waveform or track offset to compensate.

Keep the hidden `.setloom-seek/` folder with a local page. Each companion
contains the original MP3 frames and an MP4 sample table. On compatible APFS
volumes a copy-on-write clone shares the audio blocks. Other filesystems may
need a full stream copy. The builder reuses unchanged companions. Direct-file
players fall back to the original MP3 if a companion is missing or unsupported.
HTTP playback and published assets continue to use the original paths.

Older pages carry their own inline player. Upgrade multiple assembled pages
in one command without running the song builders or rendering audio.

```sh
setloom audition refresh-seek tmp/my-song tmp/my-song/estimates tmp/another-song
```

## Optional browser modules

For a page that needs embedded MediaSource playback, use
`PartSpec(indexed_mp3=True, ...)`, `"indexed_mp3": true` in `studio.json`, or
`AudioOption(indexed_mp3=True, ...)`. This puts a Base64 copy of each selected
MP3 in the HTML and skips its local companion. Browsers without MediaSource
support for MPEG audio use the original paths.

A custom listening page can include these optional classic scripts independently.
Read them with `importlib.resources.files("setloom.audition").joinpath(name).read_text()`
and put them before the caller in the `script` argument to `build_page`. When
an option requests indexing, the builder supplies `makePlayer` and the
`mp3Indices` field of `SetloomAudition.read()` for the custom script to use.

- [`indexed_mp3.js`](../src/setloom/audition/indexed_mp3.js) provides
  `makePlayer(media, session, indices)`. It extends the standard transport to
  seek by time in variable-bitrate MP3 stems. Each index maps an option ID to
  `[first_audio_packet_byte, encoder_delay_seconds]` from ffprobe. On HTTP it
  fetches a whole compressed track when selected and caches up to three.
  For direct-file playback, supply inert Base64 script blocks named
  `file-<option id>` with type `application/octet-stream`. Keep the ordinary
  file paths for browsers without Media Source support for MPEG audio.
- [`multi_solo.js`](../src/setloom/audition/multi_solo.js) provides
  `MultiSolo(transport, config)`. It wraps a single-source `Transport` to play
  an explicit allowlist of independent full-timeline (`offset: 0`) stems
  together on one Web Audio `AudioContext` clock (default cap `maxActive: 4`),
  never auto-layering mixes or excerpts and never preloading unselected stems.
  Zero or one selected stem stays on the wrapped single-source transport. Over
  HTTP it fetches only selected stems; for direct `file://` pages, provide
  `loadBuffer` or inert `file-<option id>` Base64 blocks.
- [`tube_morph.js`](../src/setloom/audition/tube_morph.js) provides
  `tubeMorph(palette, bindings, guides)`. It pairs strokes in a neutral pose
  and interpolates them by arc length. The palette gives the outer, middle
  and core colours of a tube. Bindings identify corresponding subpaths, and
  optional guide paths define intermediate shapes. Use absolute M, L, Q, C
  and Z commands with explicit coordinate pairs. The arc shortcut handles
  the horizontal semicircles used for the circular halos.

Run `node --test tests/audition_transport.mjs` for browser-independent checks
of these modules and the transport.

## Containment, inline exports and Pages staging

- Every local `src`/`href`, audio option, MIDI path, `extra_css_path`, `visual_shader_path` and `extra_script_path` must resolve inside `root` without `..`, `<base>`, external scripts or ES modules.
- `exports=("source/score.json",)` embeds small `.mid`/`.json` files as Base64 blobs served offline via `SetloomAudition.bindDownloads(payload.exports)`. Studio pages strip lossless audio downloads automatically and cache waveform projections under `.cache/setloom/projections/`.
- For commissioned Cloudflare Pages previews, `scripts/publish_audition_pages.py` stages referenced assets via same-volume `os.link` hardlinks (zero audio block copies), recursively includes linked same-root HTML subpages such as `estimates/index.html`, enforces the 25 MiB per-file limit, blocks lossless or credential leaks, and deploys with `--deploy` via `tools/cloudflare/node_modules/.bin/wrangler` using gitignored `.env.cloudflare`.

## npm release workflow

To release a version, set it in `packages/setloom/package.json`, push `main` and
create a GitHub Release named by a `setloom-vX.Y.Z` tag. The release starts
`.github/workflows/setloom-npm.yml`, which checks the package name and version,
runs the Node tests and publishes to npm. Nobody has to approve it on npm, and a
published version can't be replaced, so finish the review before you create the
release. The workflow signs in through the package's Trusted Publisher entry on
npm, which names this repository and workflow file and allows `npm publish`.
Prereleases, normal pushes, merges and song releases do not
publish the package or deploy Pages.
