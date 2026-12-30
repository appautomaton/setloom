// SPDX-License-Identifier: AGPL-3.0-only
// The library is this folder. A room is another folder with songs/ and creations/ of its own, for work that isn't in the library: a song that isn't out yet, for example.
// `--room FOLDER` or SETLOOM_VJ_ROOM names it. Without one the library is its own room. What is looked for is taken from the room first. Songs, creations and verdicts go there, and pieces belong to the library.
import {existsSync, readdirSync, realpathSync} from 'node:fs';
import {dirname, join, relative, resolve, sep} from 'node:path';
import {fileURLToPath} from 'node:url';

const flag = process.argv.indexOf('--room'), asked = flag > 0 ? process.argv.splice(flag, 2)[1] : process.env.SETLOOM_VJ_ROOM;
if (asked && !existsSync(asked)) { console.error(`There is no folder ${resolve(asked)} to be the room.`); process.exit(1); }
// Both without links in their paths, because Node looks for what a creation imports from its real place.
export const LIBRARY = dirname(fileURLToPath(import.meta.url)), ROOM = asked ? realpathSync(asked) : LIBRARY, ELSEWHERE = ROOM !== LIBRARY;

const both = ELSEWHERE ? [ROOM, LIBRARY] : [LIBRARY];
// Where a file is. A file that is nowhere belongs into the room.
export const find = (...path) => both.map(folder => join(folder, ...path)).find(file => existsSync(file)) ?? join(ROOM, ...path);
// Everything that both of them have in a folder.
export const list = folder => [...new Set(both.map(home => join(home, folder)).filter(existsSync).flatMap(path => readdirSync(path)))].sort();
// Is this creation in the room and not in the library? Its address then has to say where the room is.
export const own = id => ELSEWHERE && existsSync(join(ROOM, 'creations', id));
// Encoded twice, because the address is decoded once before the page uses it as a path.
export const roomPath = `${relative(LIBRARY, ROOM).split(sep).map(encodeURIComponent).join('/')}/`.replaceAll('%', '%25');
