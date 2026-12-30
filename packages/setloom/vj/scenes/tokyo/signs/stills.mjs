// Copies our own pictures into one script, because a page that is opened from disk may not read pixels out of an image file. Run before baking: node packages/setloom/vj/scenes/tokyo/signs/stills.mjs
import {readFileSync, writeFileSync} from 'node:fs';
const from = new URL('../../../stills/', import.meta.url), names = ['crystal', 'gem', 'grand', 'gummy', 'paper', 'plum', 'potential-well', 'range', 'refraction', 'sand', 'silk', 'specimen', 'wall', 'willow'];
writeFileSync(new URL('stills.js', import.meta.url), `globalThis.STILLS=${JSON.stringify(Object.fromEntries(names.map(n => [n, `data:image/webp;base64,${readFileSync(new URL(`${n}.webp`, from)).toString('base64')}`])))};`);
