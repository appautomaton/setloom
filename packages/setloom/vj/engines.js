/* SPDX-License-Identifier: AGPL-3.0-only */
// The engines that more than one piece is drawn with. A piece takes `files`, `song` and `mount` from here and says only what is its own.
// `song` tells an agent how to put another song under it. The command line reads this file too, so nothing here touches a page before `mount`.
globalThis.VJ ??= {};
(() => {
  // A canvas that has the pixels of the moment whenever it is drawn on.
  VJ.canvas = (host, size) => {
    const canvas = host.appendChild(document.createElement('canvas'));
    return {canvas, fit() { const [w, h] = size(); if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; } return [w, h]; }};
  };

  // ---- The worlds of scenes/worlds/, which know a song by the roles of its parts. They play bars 24 to 72 of ALTUM. `prepare` runs before the world is made.
  VJ.world = (name, {files = [`scenes/worlds/${name}.js`], prepare = () => {}} = {}) => ({
    files: [...['data.js', 'js'].map(end => `songs/altum.${end}`), 'parts/looks.js', 'parts/core.js', 'parts/kit.js', ...files],
    song: 'Write a cast like packages/setloom/vj/songs/altum.js, which says which part has which role and gives the colours, and make the data with `node packages/setloom/vj/vj.mjs song`.',
    async mount(host, {size}) {
      const {canvas, fit} = VJ.canvas(host, size), song = Kit.read(PLATE); await prepare(song);
      const engine = Core.engine(canvas), print = Kit.print(engine), world = Kit.worlds[name].make(engine, song), from = 24 * Core.BAR;
      return {draw(t) { const [w, h] = fit(), picture = world.draw(from + t, w, h); print(picture.tex, {...picture, t: from + t, dim: 1}, w, h); }};
    },
  });

  // ---- The machines of scenes/wall/. `plan(options, shape)` says which of them hang where. The light of all that stands still is worked out in `hang`, a few passes at a time.
  VJ.wall = plan => ({
    files: ['songs/study.data.js', 'scenes/wall/music.js', 'parts/mesh.js', ...['look', 'light', 'parts', 'modules', 'more', 'wall', 'plans', 'desk'].map(f => `scenes/wall/${f}.js`)], source: 'scenes/wall/wall.js',
    song: 'Load the notes of your song in place of songs/study.data.js and give the machines its part names. packages/setloom/vj/scenes/wall/README.md has the format.',
    async mount(host, {options, size}) {
      const wall = Wall.make(VJ.canvas(host, size).canvas), FINE = 1920 * 1080; let lit = 0; Wall.running = true;   // One of the machines is a switch that shows it.
      // The light is kept with the pixels of `present`. A change between moving and standing still then only takes other pixels for the picture.
      const hang = async () => {
        const [w, h] = size(), shape = w / h, near = shape > .95 ? Math.min(1.75, Math.max(1.15, shape)) : Math.max(.5, shape), k = Math.sqrt(FINE / (w * h)); let n = 0;
        Look.use(options.theme); wall.hang(plan(options, +near.toFixed(1))); for (const _ of wall.light(Math.round(w * k), Math.round(h * k))) if (++n % 6 === 0) await VJ.pause();
        lit = shape; wall.size(w, h);
      };
      await hang();
      return {draw: t => wall.draw(Music.FROM + t), set(next) { options = next; return hang(); }, free: () => wall.free(),
        resize() { const [w, h] = size(); return Math.abs(w / h / lit - 1) < .004 ? wall.size(w, h) : hang(); }};
    },
  });
})();
