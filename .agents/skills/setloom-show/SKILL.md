---
name: setloom-show
description: Give a finished song a picture that moves with its own notes, and publish it as a Setloom Show (the public web page) or as an MP4 film for X and other video sites. Use to choose a piece or a scene from the VJ library, to direct camera, light, colours and cuts, to add a scene or a piece, and to get the page ready to go online. For reviewing or comparing music, use setloom-booth.
---

<!-- SPDX-License-Identifier: AGPL-3.0-only -->

# Setloom Show

A Show is the page where the public hears a song and watches its notes move a picture. We make one after the song has passed review in the [Booth](../setloom-booth/SKILL.md) and the user wants to publish it. The same picture can also be recorded as a film.

The pictures come from the [VJ library](../../../packages/setloom/vj/README.md). A **piece** is one picture with its own choices. A **scene** is a place that a song can build and light, and a **creation** is what we make in it for one song. The npm package also has flat drawings, which came before the library. Use them only when the user asks for that style.

## Choose the picture

```sh
node packages/setloom/scripts/build.mjs                       # once, `song` and `show` need it
node packages/setloom/vj/vj.mjs list                          # every piece, with what is seen
node packages/setloom/vj/vj.mjs show crystal refraction       # what the notes change, which music it suits, how a song gets in
```

1. **Look for the place of the song** in its title, its words and its sound. Techno from drums and metal belongs under a railway at night, and a song about a room needs that room.
2. **Look at the pictures before deciding.** `url wall theme=night t=12` gives the address of one. Compare a full moment and a quiet one at full size, because small stills hide gaps and hard edges.
3. **Take a piece** when one picture can carry the song. **Take a scene** when something should happen in it from beginning to end.

If nothing suits the song, build a new piece or scene from a real shape and a real material. Before we draw a place, we look at photographs of it and note what makes it recognisable: proportions, materials, wear, and what hangs on the walls. We don't polish a flat outline drawing.

A song and its creation stay in a room, which is a folder outside the library, until the user publishes them. Our private room is `local/vj/`. `--room` names it in every command.

## Direct it

```sh
mkdir -p local/vj
node packages/setloom/vj/vj.mjs song night --mix night.mp3 --midi midi/ --stems stems/ --room local/vj
node packages/setloom/vj/vj.mjs create night-tokyo --scene tokyo --song night --room local/vj
node packages/setloom/vj/vj.mjs cues tokyo                    # everything a song can do there
node packages/setloom/vj/vj.mjs make night-tokyo --room local/vj      # after every change
```

1. **Find out who plays.** `song night` prints each part with its first and last bar. Give the kick, the bass and the voice one clear job each. A viewer should see within a few bars which light belongs to which sound.
2. **Let the form of the song be the form of the film.** Things begin on real strokes and not on round seconds. A breakdown takes light away. A drop brings a new view and new colours on the same stroke.
3. **Cut on the bar.** A shot stays for four to eight bars before a drop and for two to four after it. Follow a wide shot with a close one, and let the camera move slowly inside each. Turn and tilt it now and then, or every shot looks like a stage.
4. **Give every section its own light.** Two colours at a time are enough. Coloured light needs dark around it. When the user calls it dull, raise `vivid` and take light away from the walls before adding a third colour. Rooms with people in them stay warm and paler, or their faces turn yellow.
5. **Keep names readable.** No pole, wire or tree crosses a sign that the shot is about.
6. **Choose the cover.** Visitors see it before they hear anything. It needs calm ground for the title right of the middle.

## Check it

- `check` finds plans that are old and names that are wrong. It can't run shaders, so we still have to open the picture.
- Lay out one frame for every shot, and both sides of every cut, and look at them one by one. Look for things that float, things that cross, light without a lamp, and lamps that go on in one step where they should warm up.
- `film.html?creation=…&t=118&mute` plays it with its song. Watch the drops, the quiet passages and the end. The picture has to hold 60 frames a second in `present`.
- After a change in the library, `prints.html` has to call every other piece the same, pixel for pixel.
- Give the frames to a reviewer who hasn't built them, with the question of what looks wrong or cheap.

## Make the page

```sh
node packages/setloom/vj/vj.mjs show night-tokyo --mix night.mp3 --midi midi/ --stems stems/ --title "Night" --out tmp/night/show --room local/vj
```

- `index.html?t=118` opens the page at that second. Look at the cover, a drop and the end, in a wide window and on a phone.
- Play through a drop, solo a stem and bring the mix back. Nothing should play until the visitor presses play.
- Open a copy of the folder from another place on disk, to be sure that everything the page needs is in it. `setloom audition verify` is only for Booths and turns a Show down.

## Record a film

Wait until the user asks for a video, because it takes six to twelve times as long as the song. `record` writes 1080p60 with motion blur, and [Publish it](../../../packages/setloom/vj/README.md#publish-it) has the commands for recording in parts and joining them.

- Play the joints and the first and last second. `ffprobe` has to show `start_time=0.000000` for picture and sound, and every frame has to follow the one before by a sixtieth of a second.
- A short version begins at a strong picture and ends where the song itself turns, for example when the lights fail. It needs no fade then. Cut it on a bar, without encoding it again.
- The user posts it. Hand over the files, a line of text and a cover.

## Go online

- Show the user the finished page and wait for their word. They decide each time a page goes online, also when it is an update.
- Visitors can save anything the page plays. Ask whether the stems may be public. If they may not, leave out `--stems`.
- Commit the source of the page before it goes online, and name the Setloom version it was built with. The audio stays out of Git.
- Our published pages live in `local/cf-pages/`, and the `AGENTS.md` there has the rules for Cloudflare. [Pages staging](../../../docs/audition.md#containment-inline-exports-and-pages-staging) describes the upload tool. It stages a Show with its `picture/` folder, its typeface and its tracks.
- Cloudflare Pages ignores byte ranges, so a player there needs an index of each MP3 to jump to the right second. The page has one for every file. A page we write by hand needs [indexed_mp3.js](../../../docs/audition.md#optional-browser-modules).

## Read more

- [VJ library](../../../packages/setloom/vj/README.md): creations, pieces, rooms, the stage and its messages. [Tokyo](../../../packages/setloom/vj/scenes/tokyo/README.md): its parts, its light and its styles.
- [Player guide](../../../packages/setloom/guides/player.md): stems, loops, and [Aperture and Folio](../../../packages/setloom/guides/player.md#choose-or-extend-a-listening-template), two layouts for a mix without a picture.
- [Visuals guide](../../../packages/setloom/guides/visuals.md): the flat drawings, and the `page` command that puts one behind a song in a single step.
