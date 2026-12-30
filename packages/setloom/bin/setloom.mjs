#!/usr/bin/env node
// SPDX-License-Identifier: AGPL-3.0-only
// The package's commands. `npx @appautomaton/setloom` lists them.
import {existsSync, readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';

const here = path => fileURLToPath(new URL(path, import.meta.url)), {version} = JSON.parse(readFileSync(here('../package.json'), 'utf8'));
const HELP = `@appautomaton/setloom ${version}

Make a page for a song. With a picture it is a Setloom Show.
  page MIX --midi FILE_OR_FOLDER --out FOLDER    plays the song and draws a picture that moves with its notes
  page MIX --stems FOLDER --out FOLDER           the same from the recordings of its parts, alone or along with --midi
  page MIX --out FOLDER                          only the mix: a listening page with a quiet abstract stage
      The same command with the same FOLDER measures a changed song again and keeps the recipe you wrote.
      --shuffle NUMBER   another figure, look and palette for every scene, by chance. Each number gives its own.
      --layout cover     what we recommend with a picture: a cover with one play mark, and below the picture every stem to hear alone
      --layout bare      only the picture and the player      --mix-only   a cover, but the stems stay out of the page
      --title TEXT   --look NAME   --palette NAME   --layout aperture|folio (for a mix alone)

${existsSync(here('../vj/vj.mjs')) ? `Pictures with real light and depth, Shows and films made with them
  node ${here('../vj/vj.mjs')}

` : ''}Choose a drawing
  catalog                     every form, backdrop, look and palette, with one line about each
  catalog --roles             what each look makes of the roles a form is drawn with
  catalog SONG                who plays what and when in your song, and where its music changes
  catalog SONG --check        go through its recipe and draw every form with this song, without a browser
      --json   any of these for a program. SONG is the song.js that \`page\` writes, a module, or a score as JSON.

Read
  ${here('../README.md')}
  ${here('../guides/visuals.md')}
  ${here('../guides/player.md')}
`;
const [command, ...rest] = process.argv.slice(2), COMMANDS = {page: './page.mjs', catalog: './catalog.mjs'};
if (!command || ['help', '--help', '-h'].includes(command) || rest.includes('--help')) console.log(HELP);
else if (['--version', '-v'].includes(command)) console.log(version);
else if (!COMMANDS[command]) { console.error(`There is no command "${command}".\n\n${HELP}`); process.exitCode = 1; }
else {
  process.argv.splice(2, 1);
  // What a person did wrong deserves a sentence and not a stack.
  try { await import(COMMANDS[command]); } catch (e) { console.error(process.env.DEBUG ? e : e.message); process.exitCode = 1; }
}
