/* SPDX-License-Identifier: AGPL-3.0-only */
// Goes into the page of a Show, where the drawings of the package would be. The page asks for a stage as it always does,
// and gets one that plays a picture of this library in a frame. `show.mjs` puts it there and says in song.js which picture it is.
// The sound is the clock. The stage counts by itself, and is put right as soon as somebody could notice a difference.
globalThis.SetloomVisuals = (() => {
  const LATE = 0.03;     // Seconds the picture may be away from the sound.
  const CALM = 8;        // Seconds between two pictures for someone who asked for less motion, as in the package.
  const SLOW = 48;       // Fewer pictures a second than this, for two seconds, and the page goes on with fewer pixels.
  const FADE = 400;      // Milliseconds in which a cover from later in the song goes away.
  const REST = 80;       // Milliseconds after which a stage that was stopped has surely drawn its last picture.
  const calm = matchMedia('(prefers-reduced-motion: reduce)');

  function createStage(box, score, {stage, loop, cover}) {
    // What the page looks at to choose its ink. Before the first picture it is the ground on which the picture will appear.
    const view = Object.assign(document.createElement('canvas'), {width: 8, height: 16}), small = view.getContext('2d', {willReadFrequently: true});
    small.fillStyle = getComputedStyle(box).backgroundColor;
    small.fillRect(0, 0, 8, 16);

    const frame = Object.assign(document.createElement('iframe'), {src: `${stage}&still&quality=present&t=${cover}`, inert: true, title: ''});
    box.append(frame);
    const tell = message => frame.contentWindow.postMessage(message, '*');

    let transport, ready = false, begun = false, runs = false, held = false, slow = 0;
    // The second on screen, when it was there, when we last asked for one, and the second whose brightness we know.
    let shown = cover, since = 0, sought = 0, looked = null;

    // A picture made for this song ends with it. A shorter one starts again.
    const whole = score.duration < loop + 1, second = position => whole ? Math.min(position, loop - 0.02) : position % loop;
    const seek = t => { tell({vj: 'seek', t}); shown = t; since = sought = performance.now(); };

    function step() {
      if (!ready || held) return;
      const {position, playing, wanted} = transport.state();
      if (!begun && (wanted || position > 0)) { begun = true; if (position < cover) return leaveCover(); }
      const t = begun ? second(position) : cover, now = performance.now();
      // The tracks cover the picture once the foot of the window has reached the top.
      const seen = !document.hidden && scrollY < innerHeight - 96;
      // Just before its end the stage would start again by itself. There we ask for every picture.
      const run = seen && playing && !calm.matches && second(position + 0.1) > t, turned = run !== runs;
      const off = Math.abs(t - shown - (runs ? (now - since) / 1000 : 0));
      if (turned) tell({vj: 'run', on: runs = run});
      if (!seen) return;
      // A jump is followed at once. For a small difference the stage gets time to answer first.
      const wrong = run ? off > 0.25 || off > LATE && now - sought > 200 : off > (playing && calm.matches ? CALM : 0);
      if (turned || wrong) seek(t);
    }

    // Leaves the picture alone for a moment, does something, and goes on with the song.
    const hold = (time, then) => { held = true; setTimeout(() => { then(); held = false; step(); }, time); };

    // The cover may show a later second than the first. It dissolves into the ground, and the song begins with its own beginning.
    function leaveCover() {
      frame.classList.remove('shown');
      hold(FADE, () => frame.classList.add('shown'));
    }

    // A canvas is empty while it changes its size. A stage that stands still draws again before anybody sees that, and one that runs may be too late.
    function fewerPixels() {
      tell({vj: 'run', on: runs = false});
      hold(REST, () => tell({vj: 'quality', name: 'preview'}));
    }

    function fail() {
      ready = false;
      frame.remove();
      box.append(Object.assign(document.createElement('p'), {role: 'status', textContent: "This browser can't draw the picture. The song still plays."}));
    }

    addEventListener('message', ({source, data}) => {
      if (!frame.contentWindow || source !== frame.contentWindow) return;
      if (data.vj === 'ready') { ready = true; frame.classList.add('shown'); step(); }
      if (data.vj === 'look') small.putImageData(data.picture, 0, 0);
      if (data.vj === 'failed') fail();
      if (data.vj === 'state' && runs) {
        shown = data.t;
        since = performance.now();
        slow = data.quality === 'present' && data.fps && data.fps < SLOW ? slow + 1 : 0;   // It tells us four times a second.
        if (slow === 8) fewerPixels();
      }
    });
    for (const type of ['scroll', 'visibilitychange']) document.addEventListener(type, step, {passive: true});

    return {
      follow(player) { transport = player; transport.subscribe(step); },
      solo() {},   // The library draws the whole song. A track heard alone changes the sound and not the picture.
      // The page looks here again and again. Only then, and only after a new picture, we ask the stage how bright it is.
      get view() { if (ready && looked !== shown) { looked = shown; tell({vj: 'look'}); } return view; },
    };
  }

  return {createStage, addSong: (name, recipe) => recipe};
})();
