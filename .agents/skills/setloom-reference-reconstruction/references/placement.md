<!-- SPDX-License-Identifier: AGPL-3.0-only -->

# Stereo placement and depth

Choose a phrase where the part is exposed. Follow one stroke from the first contact through the tail into the next rest. Where does it start? How wide does it sound as it fades? What stays in front when the other players come back?

1. **Locate the sound.** Compare left and right over the same time and frequency range. Then compare the original and replay in Mid and again in Side. `setloom inspect` defaults to channel 0. Use `--signal mid` and `--signal side` explicitly. Separate plots can have different color scales.
2. **Separate direction from width.** Swapping channels leaves Mid and Side energy unchanged. A centered click can have a wide ring. Check each separately with [band balance](../../../../docs/tooling.md#compare-rhythmic-and-spectral-differences) and `match_loudness=False`. Compare right minus left for direction and Side relative to Mid for width. Ignore near-silent bands. These readings describe the mix and cannot tell you the pan setting or perceived distance.
3. **Check depth in context.** A sound can move forward simply because the neighboring part stops. Mute that part, then restore it and mute the return. Compare the direct attack, early reflections and what lingers after the dry sound stops. If the dry voicing is wrong, resolve it first.
4. **Check the exported mix.** Switch at the same entrance in a dense phrase. Can you still follow the same voice through the overlap? Fold to mono and listen for lost notes or softened attacks. In the track source, distinguish the motion you heard from the way you recreated it.
