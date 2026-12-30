// SPDX-License-Identifier: AGPL-3.0-only
// Writes cloth.js: the part of the package's drawings that the cloth needs, without any figure. `node scenes/silk/make.mjs`, after a change in packages/setloom/src/visuals/.
import {readFileSync, writeFileSync} from 'node:fs';

const FILES = ['loom', 'color', 'lines', 'ingredients/silk', 'ingredients/strings', 'figures', 'materials', 'stage', 'palettes', 'score', 'song'];
const joined = FILES.map(name => {
  const text = readFileSync(new URL(`../../../src/visuals/${name}.js`, import.meta.url), 'utf8').replace(/^\/\* SPDX[^\n]*\*\/\n/, '').trimEnd();
  // The engine makes the shared object, which stays inside.
  return `\n// ---- ${name}.js\n${name === 'loom' ? `const host = {};\n${text.replace('})(globalThis);', '})(host);')}\nconst {Loom} = host;` : text}\n`;
}).join('');
writeFileSync(new URL('cloth.js', import.meta.url), `/* SPDX-License-Identifier: AGPL-3.0-only */\n// Written by make.mjs from packages/setloom/src/visuals/. Changes here are lost.\n'use strict';\nglobalThis.SetloomVisuals = (() => {\n${joined}\nreturn Loom;\n})();\n`);
