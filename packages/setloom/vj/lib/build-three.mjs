// SPDX-License-Identifier: AGPL-3.0-only
// Makes three.js: node packages/setloom/vj/lib/build-three.mjs. Downloads one release to a temporary folder, changes what PATCHES says, bundles it into one script, and leaves nothing else behind.
import {execFileSync} from 'node:child_process';
import {copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';

const VERSION = '0.188.0';
// Only what a piece uses. Every line makes the file larger.
const ADDONS = {
  'utils/BufferGeometryUtils.js': 'mergeGeometries, mergeVertices', 'environments/RoomEnvironment.js': 'RoomEnvironment', 'loaders/GLTFLoader.js': 'GLTFLoader',
  'postprocessing/EffectComposer.js': 'EffectComposer', 'postprocessing/RenderPass.js': 'RenderPass', 'postprocessing/ShaderPass.js': 'ShaderPass',
  'postprocessing/UnrealBloomPass.js': 'UnrealBloomPass', 'postprocessing/BokehPass.js': 'BokehPass', 'postprocessing/OutputPass.js': 'OutputPass',
};
// Our own changes to its source: [file, text, new text, why]. A text that is not found stops the build, so a new release can't lose a change unnoticed.
const PATCHES = [];

const here = dirname(fileURLToPath(import.meta.url)), esbuild = join(here, '../../../../tools/cloudflare/node_modules/esbuild/bin/esbuild'), work = mkdtempSync(join(tmpdir(), 'three-')), home = join(work, 'node_modules/three');
try {
  mkdirSync(home, {recursive: true});
  execFileSync('npm', ['pack', `three@${VERSION}`, '--ignore-scripts', '--silent'], {cwd: work});
  execFileSync('tar', ['-xzf', join(work, `three-${VERSION}.tgz`), '-C', home, '--strip-components=1']);
  for (const [file, was, now, why] of PATCHES) { const at = join(home, file), text = readFileSync(at, 'utf8'); if (!text.includes(was)) throw new Error(`${file} has changed. This no longer fits: ${why}`); writeFileSync(at, text.replace(was, now)); }
  writeFileSync(join(work, 'entry.js'), ["export * from 'three';", ...Object.entries(ADDONS).map(([file, names]) => `export {${names}} from 'three/addons/${file}';`)].join('\n'));
  execFileSync(esbuild, ['entry.js', '--bundle', '--minify', '--format=iife', '--global-name=THREE', '--target=es2022', '--legal-comments=inline', '--log-level=warning', `--outfile=${join(here, 'three.js')}`], {cwd: work, stdio: 'inherit'});
  copyFileSync(join(home, 'LICENSE'), join(here, 'three.LICENSE'));
  console.log(`three.js ${VERSION}, ${Math.round(statSync(join(here, 'three.js')).size / 1024)} KB, ${PATCHES.length} changes of ours.`);
} finally { rmSync(work, {recursive: true, force: true}); }
