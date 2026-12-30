// SPDX-License-Identifier: AGPL-3.0-only
// The library is this folder. A room is another folder with songs/ and creations/ of its own, for work that isn't in the library: a song that isn't out yet, for example.
// `--room FOLDER` or SETLOOM_VJ_ROOM names it. Without one the library is its own room, or the folder setloom-vj where the command runs when the library came from npm. Songs, creations, typefaces and verdicts are
// looked for in the room first and go there. Pieces and all other files belong to the library.
import {existsSync, readdirSync, realpathSync, statSync} from 'node:fs';
import {dirname, join, relative, resolve, sep} from 'node:path';
import {fileURLToPath} from 'node:url';

const flag = process.argv.indexOf('--room'), asked = flag > 0 ? process.argv.splice(flag, 2)[1] : process.env.SETLOOM_VJ_ROOM;
if (flag > 0 && !asked) { console.error('Name a folder behind --room.'); process.exit(1); }
if (asked && !statSync(asked, {throwIfNoEntry: false})?.isDirectory()) { console.error(`There is no folder ${resolve(asked)} to be the room.`); process.exit(1); }
export const LIBRARY = dirname(fileURLToPath(import.meta.url));
// npm replaces everything in node_modules with the next version, so nobody's work may go there. A folder of its own keeps clear of what else lies where the command runs.
export const INSTALLED = LIBRARY.split(sep).includes('node_modules');
// The texts are written for the repository. Somebody who has the library from npm calls it by another name and has it in another place.
export const spoken = text => INSTALLED ? String(text).replaceAll(/node (packages\/setloom\/vj\/)?vj\.mjs/g, 'npx @appautomaton/setloom vj').replaceAll('packages/setloom/vj/', `${LIBRARY}${sep}`) : String(text);

// Behind every sentence that tells somebody to change a file of the library.
export const CLONE = INSTALLED ? ' Files of the library are changed in a clone of https://github.com/appautomaton/setloom, because npm replaces the ones here.' : '';

// Without links in the path, because Node looks for what a creation imports from its real place.
const real = folder => existsSync(folder) ? realpathSync(folder) : folder;
export const ROOM = asked ? real(asked) : INSTALLED ? real(join(realpathSync('.'), 'setloom-vj')) : LIBRARY, ELSEWHERE = ROOM !== LIBRARY;

const both = ELSEWHERE ? [ROOM, LIBRARY] : [LIBRARY], OF_THE_ROOM = ['songs', 'creations', 'type', 'prints.js'];
// Where a file is. A room can lie in any project, and a stage.js there is not ours. A song or a creation that is nowhere belongs into the room.
export const find = (...path) => {
  const file = join(...path); if (!OF_THE_ROOM.includes(file.split(sep)[0])) return join(LIBRARY, file);
  return both.map(folder => join(folder, file)).find(place => existsSync(place)) ?? join(ROOM, file);
};
// Everything that both of them have in a folder.
export const list = folder => [...new Set(both.map(home => join(home, folder)).filter(existsSync).flatMap(path => readdirSync(path)))].sort();
// Is this creation in the room and not in the library? Its address then has to say where the room is.
export const own = id => ELSEWHERE && existsSync(join(ROOM, 'creations', id));
// Encoded twice, because the address is decoded once before the page uses it as a path.
export const roomPath = `${relative(LIBRARY, ROOM).split(sep).map(encodeURIComponent).join('/')}/`.replaceAll('%', '%25');
