# EURYDICE

[Cover](eurydice-cover.png) · [Editable SVG](eurydice-cover.svg) · [Textless plate](eurydice-plate.png) · [Image prompt](plate-prompt.txt)

The edge of the face catches the daylight. Behind her, the weave comes apart. The curve of the R follows the one warm thread still visible among the dark strands.

The textless plate was made with the built-in OpenAI image generator at 1254 × 1254. The [typesetting and export source](cover.cjs) embeds that plate, draws the eight capitals as separate paths and sets the artist credit in Helvetica Neue. The square master is an opaque 3000 × 3000 sRGB PNG. The local room embeds a 512 px preview linking to the full file.

On the studio Mac, run these commands from the project root to rebuild the artwork and refresh the existing room without rendering the music.

```sh
node tmp/eurydice/artwork/cover.cjs
.venv/bin/python tmp/eurydice/code/page.py
.venv/bin/setloom audition verify tmp/eurydice/index.html
```
