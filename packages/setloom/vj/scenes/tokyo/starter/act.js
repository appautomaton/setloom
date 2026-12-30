/* SPDX-License-Identifier: AGPL-3.0-only */
// What no cue can say. Delete this file when you don't need it. The same second always has to give the same picture, so everything is worked out from t.
VJ.act({
  // Once, before the light is worked out. More things can be put into the city here, see scenes/tokyo/README.md.
  build({city, scene, story, plan}) {},
  // After the state of every second. city.lamp(number, 0 to 1) changes a lamp, and scene.lights knows the numbers, the kind and the place of all of them.
  draw({city, scene, story, plan, options}, t, camera) {
    const last = plan.data.strokes.findLast(s => s <= t) ?? -9, glow = Math.exp(-(t - last) * 6);
    for (const l of scene.lights) if (l.kind === 'paper') for (const id of l.ids) city.lamp(id, .3 + .7 * glow);
  },
});
