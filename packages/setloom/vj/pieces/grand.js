/* SPDX-License-Identifier: AGPL-3.0-only */
VJ.piece({
  no: 38, id: 'grand', title: 'Grand', family: 'Machines',
  about: 'A concert grand from straight above with its lid off, on black: the gilded iron plate, the spruce, 236 strings and the keyboard, all in one soft light.',
  notes: 'Every note moves its own key, hammer and damper. Its strings swing and glow for as long as they sound and light the gold and the wood beside them. The pedal lifts all dampers at once, and the lamp rises and sinks with the loudness. Under `light` the strings can also be the lamp: washes of pastel in a bright room, tubes of neon in a dark one, or glowing iron that is hotter the harder it is struck.',
  fits: 'Piano music with room in it, from one voice to full chords. Dense electronic music only blurs it, and drums have nothing to move here.',
  options: {view: {title: 'View', values: {whole: 'Whole', film: 'Film'}}, light: {title: 'Light', values: {lamp: 'Lamp', pastel: 'Pastel', neon: 'Neon', embers: 'Embers'}}, finish: {title: 'Finish', values: {own: 'As the light likes it', concert: 'Gold and black', pale: 'White case', champagne: 'White and champagne', bronze: 'Dark bronze'}}},
  moment: 42.2, loop: 72, cost: {preview: 0.6, present: 0.8},
  files: ['parts/mesh.js', ...['look', 'styles', 'scale', 'score', 'play', 'build', 'light', 'glow', 'views', 'grand'].map(f => `scenes/grand/${f}.js`)], source: 'scenes/grand/grand.js',
  song: 'It plays a nocturne of eighteen bars written for it. Replace `notes`, `pedal`, `loop` and `bar` in packages/setloom/vj/scenes/grand/score.js with those of your song; its first comment has the format. The cuts of the film are bar numbers in packages/setloom/vj/scenes/grand/views.js. A light of its own is one more entry in packages/setloom/vj/scenes/grand/styles.js, whose first comment names every value, and its name under `light` in packages/setloom/vj/pieces/grand.js.',
  async mount(host, {options, size}) {
    const grand = Grand.make(VJ.canvas(host, size).canvas), FINE = 1920 * 1080, views = {}; let lit = '', at = 0;
    // The light of every view is worked out once, with the pixels of `present`. The parts of a view that the film shows are smaller than the view, so those get a few more.
    const light = async (view, w, h, gather) => { const steps = grand.light(view, Math.round(w), Math.round(h), undefined, gather); let n = 0, step; while (!(step = steps.next()).done) if (++n % 8 === 0) await VJ.pause(); return step.value; };
    const hang = async () => {
      const [w, h] = size(), shape = w / h, k = Math.sqrt(FINE / (w * h)), style = Styles[options.light], finish = options.finish === 'own' ? style?.finish ?? 'concert' : options.finish, wanted = JSON.stringify([shape.toFixed(3), finish, options.view === 'film']);
      // Another light needs nothing new, unless these views were kept for the lamp alone.
      if (wanted !== lit || style && !views.whole.skin) {
        Look.use(finish); const next = {whole: await light(Views.whole(shape), w * k, h * k, !!style)};
        if (options.view === 'film') for (const name of Views.names) next[name] = await light(Views.near(name, shape), w * k * 1.1, h * k * 1.1, !!style);
        for (const name in views) { grand.forget(views[name]); delete views[name]; } Object.assign(views, next); lit = wanted; at = shape;
      }
      grand.size(w, h);
    };
    await hang();
    const seen = t => { const {name, window} = options.view === 'film' ? Views.at(t) : {name: 'whole'}; return [views[name], t, window, 1, options.light]; };
    return {draw: t => grand.draw(...seen(t)), set(next) { options = next; return hang(); }, resize() { const [w, h] = size(); return Math.abs(w / h / at - 1) < .004 ? grand.size(w, h) : hang(); }, free: () => grand.free()};
  },
});
