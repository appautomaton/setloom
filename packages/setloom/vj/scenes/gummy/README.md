# Gummy, a template

Piece 10 plays ALTUM. Any other song gets the same material, light, lens and rules.

- `gummy.js` draws the sweets. Every shape is a distance field, and its number (petals, ripples, balls) is an input.
- `sweets.js` turns parts into sweets. A pitch is one piece: low is large, high is small. A tune that loops after nine notes becomes a flower with nine petals.
- `direct.js` finds where the music changes, lays the plate again there in one of six ways, and moves the lens. No sweet touches another in any of them.
- `boxes.js` holds five sets of colours that were chosen together, for when there is no song to take them from.
- `songs/<name>.js` is all that is written by hand for a song: who plays which role, the colours and the room. `node packages/setloom/vj/vj.mjs song` makes its data.
