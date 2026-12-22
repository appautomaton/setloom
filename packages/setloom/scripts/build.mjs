// SPDX-License-Identifier: AGPL-3.0-only
// Zero-dependency single-source builder for @appautomaton/setloom.
// Derives ESM, classic browser bundle, scoped CSS, and TypeScript types directly
// from src/setloom/audition/ and packages/setloom/src/.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const PKG_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const REPO_DIR = path.resolve(PKG_DIR, '..', '..');
const DIST_DIR = path.join(PKG_DIR, 'dist');
// The npm archive includes the original shared scripts. Its ESM player, scenes,
// CSS and declarations are already unchanged, editable source files.
const fromPackage = process.argv.includes('--from-package');
const PY_AUDITION_DIR = fromPackage
  ? path.join(DIST_DIR, 'source') : path.join(REPO_DIR, 'src', 'setloom', 'audition');
const jsDir = fromPackage ? path.join(DIST_DIR, 'esm') : path.join(PKG_DIR, 'src');
const cssDir = fromPackage ? path.join(DIST_DIR, 'browser') : path.join(PKG_DIR, 'src');

const TRANSPORT_HEADER = 'globalThis.SetloomAudition = (() => {';
const TRANSPORT_EXPORTS = [
  'Transport',
  'EditionMatrix',
  'read',
  'bindDownloads',
  'bindKeyboard',
  'formatTime',
  'formatBarBeat',
  'pitchName',
  'mountWaveform',
  'mountStemConsole',
  'mountPianoRoll',
  'mountWebGLStage',
];

// The visuals are plain scripts that share one `Loom` object, in this order.
const VISUALS = [
  'loom', 'color', 'lines', 'forms/_pen',
  'scenes/_scene', 'scenes/mountains', 'scenes/sea', 'scenes/stars', 'scenes/street',
  'ingredients/silk', 'ingredients/strings', 'ingredients/figure-gl', 'forms/_people', 'forms/city', 'forms/coupe', 'forms/cars', 'forms/flamingo', 'forms/crane', 'forms/peacock', 'forms/hotel', 'forms/tower', 'forms/cinema',
  'forms/jellyfish', 'forms/palms', 'forms/piano', 'forms/rooms', 'forms/salon', 'forms/tree', 'forms/whale',
  'figures', 'materials', 'stage', 'palettes', 'score', 'song',
];
const VISUALS_OPEN = 'const Loom = (() => {';
const VISUALS_CLOSE = '\nreturn Loom;\n})();\n';
const VISUALS_EXPORTS = [
  'createStage', 'addSong', 'makeScore', 'readMidi', 'include', 'changes', 'draftRecipe', 'study', 'forms', 'scenes', 'looks', 'palettes', 'palette', 'recipes', 'people', 'roles', 'painted', 'ingredients',
  'createSound', 'motion', 'createLoom', 'createFigureLayer', 'recipeFor', 'resolve', 'tone', 'mixTone', 'color', 'figures', 'lines', 'pen',
];

function readExact(filePath) {
  return fs.readFileSync(filePath, 'utf8').replace(/\r\n/g, '\n');
}

function replaceOnce(source, target, replacement, label) {
  const first = source.indexOf(target);
  if (first === -1 || source.indexOf(target, first + target.length) !== -1) {
    throw new Error(`Expected exact single marker ${JSON.stringify(target)} in ${label}`);
  }
  return source.slice(0, first) + replacement + source.slice(first + target.length);
}

function stripModuleSyntax(source, label) {
  const lines = source.split('\n');
  const body = lines.filter(line => {
    const trimmed = line.trim();
    if (trimmed.startsWith('import ') && trimmed.endsWith(';')) return false;
    if (trimmed === 'export { mountPlayer };') return false;
    return true;
  });
  const joined = body.join('\n').trim();
  if (!joined.includes('function mountPlayer(')) {
    throw new Error(`Expected mountPlayer function in ${label}`);
  }
  return joined;
}

// One module and one classic script from the same text. In the npm archive the unminified module is the source.
function generateVisuals() {
  const dir = path.join(PKG_DIR, 'src', 'visuals');
  let body;
  if (fromPackage) {
    const module = readExact(path.join(DIST_DIR, 'esm', 'visuals.js'));
    const from = module.indexOf(VISUALS_OPEN) + VISUALS_OPEN.length, to = module.lastIndexOf(VISUALS_CLOSE);
    if (to < from) throw new Error('dist/esm/visuals.js does not have the shape this script gives it');
    body = module.slice(from, to);
  } else {
    const found = ['', 'forms/', 'scenes/', 'ingredients/'].flatMap(folder => fs.readdirSync(path.join(dir, folder))
      .filter(name => name.endsWith('.js')).map(name => folder + name.slice(0, -3)));
    const stray = found.filter(name => !VISUALS.includes(name));
    if (stray.length) throw new Error(`Not in the VISUALS list of scripts/build.mjs: ${stray.join(', ')}`);
    body = VISUALS.map(name => {
      const text = readExact(path.join(dir, `${name}.js`)).replace(/^\/\* SPDX-License-Identifier:[^\n]*\*\/\n/, '').trimEnd();
      // The engine makes the shared object. It lands here instead of on the page.
      const inside = name === 'loom' ? `const host = {};\n${replaceOnce(text, '})(globalThis);', '})(host);', 'src/visuals/loom.js')}\nconst {Loom} = host;` : text;
      return `\n// ---- ${name}.js\n${inside}\n`;
    }).join('');
    if (body.includes(VISUALS_CLOSE.trim())) throw new Error('A visuals file ends like the bundle does');
  }
  const wrapped = `${VISUALS_OPEN}${body}${VISUALS_CLOSE}`, license = '/* SPDX-License-Identifier: AGPL-3.0-only */\n';
  if (wrapped.toLowerCase().includes('</script')) throw new Error('The visuals must not contain a closing </script sequence.');
  return [
    `${license}${wrapped}\nexport const {\n${VISUALS_EXPORTS.map(name => `  ${name},`).join('\n')}\n} = Loom;\n`,
    `${license}'use strict';\n${wrapped.replace(VISUALS_OPEN, 'globalThis.SetloomVisuals = (() => {')}`,
  ];
}

function generateOutputs() {
  const transportRaw = readExact(path.join(PY_AUDITION_DIR, 'transport.js'));
  const indexedRaw = readExact(path.join(PY_AUDITION_DIR, 'indexed_mp3.js'));
  const multiSoloRaw = readExact(path.join(PY_AUDITION_DIR, 'multi_solo.js'));
  const tubeRaw = readExact(path.join(PY_AUDITION_DIR, 'tube_morph.js'));
  const playerRaw = readExact(path.join(jsDir, 'player.js'));
  const scenes = readExact(path.join(jsDir, 'scenes.js'));
  const layouts = readExact(path.join(cssDir, 'layouts.css'));
  const playerCss = readExact(path.join(cssDir, fromPackage ? 'setloom.css' : 'player.css'));

  const transportLocal = replaceOnce(
    transportRaw,
    TRANSPORT_HEADER,
    'const SetloomAudition = (() => {',
    'src/setloom/audition/transport.js'
  );

  const esmTransport = [
    transportLocal.trimEnd(),
    '',
    'export const {',
    ...TRANSPORT_EXPORTS.map(name => `  ${name},`),
    '} = SetloomAudition;',
    '',
  ].join('\n');

  const esmIndexed = [
    '/* SPDX-License-Identifier: AGPL-3.0-only */',
    "import { Transport } from './transport.js';",
    'const SetloomAudition = { Transport };',
    '',
    indexedRaw.replace(/^\/\* SPDX-License-Identifier:[^\n]*\*\/\n?/, '').trimEnd(),
    '',
    'export { makePlayer };',
    '',
  ].join('\n');

  const esmMultiSolo = [
    multiSoloRaw.trimEnd(),
    '',
    'export { MultiSolo };',
    '',
  ].join('\n');

  const esmTube = [
    tubeRaw.trimEnd(),
    '',
    'export { tubeMorph };',
    '',
  ].join('\n');

  const esmIndex = [
    '/* SPDX-License-Identifier: AGPL-3.0-only */',
    'export {',
    ...TRANSPORT_EXPORTS.map(name => `  ${name},`),
    "} from './transport.js';",
    "export { makePlayer } from './indexed-mp3.js';",
    "export { MultiSolo } from './multi-solo.js';",
    "export { tubeMorph } from './tube-morph.js';",
    "export { mountScene, aperture, folio } from './scenes.js';",
    "export { mountPlayer } from './player.js';",
    '',
  ].join('\n');

  const playerBody = stripModuleSyntax(
    playerRaw.replace(/^\/\* SPDX-License-Identifier:[^\n]*\*\/\n?/, ''),
    'packages/setloom/src/player.js'
  );

  const browserBundle = [
    '/* SPDX-License-Identifier: AGPL-3.0-only */',
    "'use strict';",
    'globalThis.SetloomAudition = (() => {',
    transportLocal.replace(/^\/\* SPDX-License-Identifier:[^\n]*\*\/\n?/, '').replace(/^'use strict';\n?/m, '').trimEnd(),
    '',
    indexedRaw.replace(/^\/\* SPDX-License-Identifier:[^\n]*\*\/\n?/, '').trimEnd(),
    '',
    multiSoloRaw.replace(/^\/\* SPDX-License-Identifier:[^\n]*\*\/\n?/, '').replace(/^'use strict';\n?/m, '').trimEnd(),
    '',
    tubeRaw.replace(/^\/\* SPDX-License-Identifier:[^\n]*\*\/\n?/, '').replace(/^'use strict';\n?/m, '').trimEnd(),
    '',
    'const { Transport, formatTime, mountWaveform, bindKeyboard } = SetloomAudition;',
    playerBody,
    replaceOnce(scenes, 'export { mountScene, aperture, folio };', '', 'src/scenes.js'),
    '',
    'return { ...SetloomAudition, makePlayer, MultiSolo, tubeMorph, mountPlayer, mountScene, aperture, folio };',
    '})();',
    '',
  ].join('\n');

  if (browserBundle.toLowerCase().includes('</script')) {
    throw new Error('Browser bundle must not contain a closing </script sequence.');
  }

  const [esmVisuals, browserVisuals] = generateVisuals();

  const outputs = new Map([
    ['source/transport.js', transportRaw],
    ['source/indexed_mp3.js', indexedRaw],
    ['source/multi_solo.js', multiSoloRaw],
    ['source/tube_morph.js', tubeRaw],
    ['esm/transport.js', esmTransport],
    ['esm/indexed-mp3.js', esmIndexed],
    ['esm/multi-solo.js', esmMultiSolo],
    ['esm/tube-morph.js', esmTube],
    ['esm/player.js', playerRaw],
    ['esm/scenes.js', scenes],
    ['browser/layouts.css', layouts],
    ['esm/index.js', esmIndex],
    ['browser/setloom.js', browserBundle],
    ['browser/setloom.css', playerCss],
    ['esm/visuals.js', esmVisuals],
    ['browser/visuals.js', browserVisuals],
  ]);

  const typesDir = path.join(fromPackage ? DIST_DIR : PKG_DIR, 'types');
  for (const entry of ['index', 'transport', 'indexed-mp3', 'multi-solo', 'tube-morph', 'player', 'scenes', 'visuals', 'css']) {
    const name = `${entry}.d.ts`;
    outputs.set(`types/${name}`, readExact(path.join(typesDir, name)));
  }

  return outputs;
}

const checkOnly = process.argv.includes('--check');
const outputs = generateOutputs();

// Only descend into generated directories. Unknown entries must survive a failed pack.
const problems = [];
const existing = new Set();
const dirs = new Set([...outputs.keys()].map(rel => path.posix.dirname(rel)));
function inspectOutput(folder, prefix = '') {
  for (const entry of fs.readdirSync(folder, {withFileTypes: true})) {
    const rel = prefix + entry.name;
    if (entry.isDirectory() && dirs.has(rel)) {
      inspectOutput(path.join(folder, entry.name), rel + '/');
    } else if (entry.isFile() && outputs.has(rel)) {
      existing.add(rel);
    } else {
      problems.push(`unexpected: dist/${rel}${entry.isDirectory() ? '/' : ''}`);
    }
  }
}

const dist = fs.lstatSync(DIST_DIR, {throwIfNoEntry: false});
if (dist?.isDirectory()) inspectOutput(DIST_DIR);
else if (dist) problems.push('unexpected: dist (expected directory)');

let written = 0;
if (!problems.length || checkOnly) {
  for (const [rel, content] of outputs) {
    const file = path.join(DIST_DIR, rel);
    const present = existing.has(rel);
    if (present && fs.readFileSync(file, 'utf8') === content) continue;
    if (checkOnly) {
      problems.push(`${present ? 'stale' : 'missing'}: dist/${rel}`);
    } else {
      fs.mkdirSync(path.dirname(file), {recursive: true});
      fs.writeFileSync(file, content);
      written++;
    }
  }
}
if (problems.length) {
  console.error('Build failed in packages/setloom/\\n' + problems.join('\\n'));
  process.exitCode = 1;
} else if (checkOnly) {
  console.log(`Checked ${outputs.size} generated files in packages/setloom/dist/`);
} else if (process.env.npm_lifecycle_event !== 'prepack') {
  // Keep npm pack --json machine-readable even with foreground lifecycle scripts.
  console.log(`Built ${outputs.size} files (${written} written, ${outputs.size - written} unchanged)`);
}
