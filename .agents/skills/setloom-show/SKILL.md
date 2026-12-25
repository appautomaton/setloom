---
name: setloom-show
description: Make a Setloom Show, the public web page of a finished song, whose picture moves with the song's own notes. Use to choose and direct its figures, looks, colours, framing and cuts, to draw a new figure for a song, and to get the page ready to go online. For reviewing or comparing music, use setloom-booth.
---

<!-- SPDX-License-Identifier: AGPL-3.0-only -->

# Setloom Show

A Show is the page where the public hears a song and watches its notes move a picture. We make one after the song has passed review in the [Booth](../setloom-booth/SKILL.md) and the user wants to publish it.

We say **Show** for the whole page. A **scene**, in lower case, is what the library calls one picture in it, which stays from one second of the song to another.

## Make the page

```sh
node packages/setloom/scripts/build.mjs
node packages/setloom/bin/setloom.mjs page mix.mp3 --midi midi/ --stems stems/ --title "Song title" --out tmp/<song>/show
```

The page opens on a cover, which is the first moment of the picture with the title on it, and the stems are listed below. We direct the picture in the recipe at the top of `song.js`. When the song changes, run the same command again. It measures the song anew and leaves the recipe as we wrote it.

## Direct the picture

The command drafts a first recipe by guessing from the names and notes of the parts, and `--shuffle` deals one by chance. Both are good for ideas, but we decide after we have seen the pictures.

1. **Find out who plays.** `catalog song.js` prints which part plays what and when, and the seconds where the music changes. `groups.low` and `groups.voice` do most of the moving, so give `low` the kick alone and `voice` the part that carries the tune.
2. **Look for the place of the song** in its title, its words and its sound. Aubade happens in an empty room under water. We drew that room, put it on the cover, and brought it back when the voice sings the word "room", at both drops and for the ending. Other figures pass through in between. ALTUM has the neon signs of Miami Beach, and EURYDICE has sculptures of blown glass.
3. **Compare candidates side by side.** `packages/setloom/examples/visuals/sheet.html?song=…` draws any list of figures, looks and palettes with this song. Take one full moment and one quiet one, then open the best few at full size, because small stills hide gaps and hard edges.
4. **Frame every scene.** `shot` sets how close the figure is and where the sun or the moon stands, and it changes a picture more than any other setting. Follow a close shot with a small one, and put the sun or the moon on the other side of the figure.
5. **Cut where the music changes.** `over: 0` cuts at once, which suits a drop. In Aubade a picture stays for four to eight bars before a drop and for two to four after it. Ink and sketch are drawn on bright paper, so we let chance deal them only after a drop, away from the sung bars.
6. **Come back to the cover.** Visitors see it before they hear anything. The horizon is at the same height in every shot, so the title has calm ground below it.

If nothing in the library suits the song, draw a figure for it in `song.js`. [Add a piece of your own](../../../packages/setloom/guides/visuals.md#add-a-piece-of-your-own) explains how, and lists what we ask of every piece. A figure that other songs could use belongs in the package.

## Check it

- `catalog song.js --check` finds misspelled names and tries every form with this song. It can't run shaders, so we still have to open the page.
- `index.html?t=118` opens the page at that second. Look at the cover, a quiet passage, both sides of every cut, the fullest moment and the end, in a wide window and on a phone.
- Play through a drop, solo a stem and bring the mix back. Nothing should play until the visitor presses play.
- Open a copy of the folder from another place on disk, to be sure that everything the page needs is in it. `setloom audition verify` is only for Booths. It turns a Show down because `song.js` is a file of its own.

## Go online

- Show the user the finished page and wait for their word. They decide each time a page goes online, also when it is an update.
- Visitors can save anything the page plays. Ask whether the stems may be public, and if they may not, make the page with `--mix-only`.
- Commit the source of the page before it goes online, and name the Setloom version it was built with. The audio stays out of Git.
- Our published pages live in `local/cf-pages/`, and the `AGENTS.md` there has the rules for Cloudflare. [Pages staging](../../../docs/audition.md#containment-inline-exports-and-pages-staging) describes the upload tool. `scripts/publish_audition_pages.py` also stages a `page` Show folder (`index.html`, `song.js`, `mix.mp3`, and `tracks/*.mp3`) via hardlinks.
- Cloudflare Pages ignores byte ranges, so a player there needs an index of each MP3 to jump to the right second. `page` measures one for every file. A page we write by hand needs [indexed_mp3.js](../../../docs/audition.md#optional-browser-modules).

## Read more

- [Visuals guide](../../../packages/setloom/guides/visuals.md): everything a recipe can say, and how to draw a figure, a backdrop, a look or a palette.
- [Player guide](../../../packages/setloom/guides/player.md): stems, loops, and [Aperture and Folio](../../../packages/setloom/guides/player.md#choose-or-extend-a-listening-template), two layouts for a mix without a picture.
- `node packages/setloom/bin/setloom.mjs catalog` lists every form, backdrop, look and palette.
