/* SPDX-License-Identifier: AGPL-3.0-only */
// A scene is a place that fills the picture behind the figure, computed for every pixel of the screen.
// Like a form it names no colour. For each point it says what is there, and the look decides how to paint that:
//   {about, still?, glsl, night?, floor?, paint?, numbers?(motion), far?(motion)}
//   `glsl` ends in `void main()` and writes `o = vec4(light, cover, glow, deep)`, each 0-1:
//     light: how much of the sun falls on it. cover: how much it hides the sky. glow: light of its own.
//     deep: 0 close by, 1 so far away that it melts into the sky.
//   `still` is a pass of the same kind that never changes, drawn once for each window size. It may be slow and rich.
//     `glsl` reads it as `uniform sampler2D <name>Still`.
//   `night` 0-1 turns the sun's path on the water into the moon's. The scene covers the sun and draws the moon itself.
//   `paint` holds GLSL functions that replace a look's own way of painting a scene, by look: `paint: {cut: 'vec3 sea_cut(...)'}`
//     takes what `plain_cut` below takes, and may call it.
//   `numbers(motion)` returns uniforms of the scene's own, for what the shader can't find out about the song by itself:
//     `{uSeaSwells: [...]}` fills `uniform vec4 uSeaSwells[8]`. The looks see them too, so `paint` can use them.
//   `far(motion)` returns SVG paths as a form's does, for tubes (`farline`) and single lights (`lamp`).
//     The frame is 1000 units high there, with x = 0 in the middle, y = 0 on the horizon and up negative.
//     `motion.aspect` is width over height, and `motion.sun` is where the sun stands and how large it is, as [x, y, radius] in half
//     frame heights: it is drawn at x = 500 * sun[0], y = -500 * sun[1] with a radius of 500 * sun[2].
//   `shore` is how high above the horizon its water begins, for a look that lays the water itself.
//   `floor: true` says that the scene fills the whole frame. It is then painted over the look's own ground, sunlit path and
//     reflections as well, as far as its `cover` hides them. Its `paint` can call `figureLod(uv, blur)` to mirror the figure itself.
//   `u<Name>` is how far the scene has arrived, 0-1, for one that rises, rolls in or fades up in its own way.
// In a scene, as in every pass: `p` runs from -1 to 1 up the frame and wider across, the horizon is at HORIZON,
// the sun has the radius RADIUS and its middle at `sunAt()`, which a shot may move, `uTime` is in seconds and `uBars` in bars of the song.
(function () {
  const COMMON = `
const float HORIZON = -.47;
uniform vec3 uSunSpot;        // Where a shot puts the sun: across and above the horizon, and its radius. In half frame heights.
#define RADIUS uSunSpot.z
uniform float uBars, uLow, uVoice, uAir;
vec2 place() { return (gl_FragCoord.xy * 2. - uRes) / uRes.y; }
vec2 sunAt() { return vec2(uSunSpot.x, HORIZON + uSunSpot.y); }
`;
  // What each look starts from. A scene's own version has the same name and arguments, and may call the plain one.
  const PLAIN = {
    // Silk: light in the air. `back` is the sky with the sun in it.
    cut: `
vec3 plain_cut(vec3 back, Scene s, vec2 p) {
  float up = p.y - HORIZON;
  vec3 air = mix(uPal[1] * .9 + uPal[4] * .12, mix(uSky[0], uSky[1], smoothstep(0., .62, up)) * .8, uRich);
  vec3 dark = mix(uPal[0] * .7 + uPal[1] * .22, uSky[2] * .30 + uPal[0] * .5, uRich), lit = mix(uPal[2] * .5 + uPal[5] * .3, uSun[0] * .8, uRich);
  vec3 body = mix(dark, air, s.deep) + lit * s.light * (1. - .55 * s.deep);
  return mix(back, body, s.cover) + mix(uPal[3], uSun[0], uRich * .5) * s.glow;
}`,
    // Neon: a dark room. `glow` is the light the tubes throw on this spot.
    lit: `
vec3 plain_lit(vec3 col, Scene s, vec2 p, vec3 glow) {
  vec3 haze = mix(uPal[1] * .5, uSky[1] * .10 + uSky[2] * .16, uRich);
  return mix(col, haze * (.12 + .5 * s.deep + .5 * s.light) + glow * .10, s.cover * .9) + mix(uPal[3], hue(.5 + .28 * p.x), uRich * .6) * s.glow * .8;
}`,
    // Block: flat colour with hard edges. Everything has to end in one of a few tones.
    poster: `
vec3 plain_poster(vec3 back, Scene s, vec2 p) {
  float steps = 4., tone = floor(clamp(s.deep, 0., .999) * steps) / (steps - 1.), w = fwidth(s.light) + .01;
  vec3 far = uPlanes[0], near = uPlanes[7], body = mix(near, far, tone * .72);
  body = mix(body, mix(body, uPlanes[6], .55), smoothstep(.5 - w, .5 + w, s.light));
  return mix(mix(back, body, smoothstep(.45, .55, s.cover)), uPlanes[6], smoothstep(.3, .5, s.glow));
}`,
    // Ink: how much pigment to lay down here, as absorption for each of red, green and blue. White is paper left bare.
    ink: `
vec3 plain_ink(Scene s, vec2 p, float cloud, vec3 pigment) {
  return pigment * s.cover * mix(1.5, .16, s.deep) * (1. - .85 * s.light) * (.7 + .6 * cloud) * (1. - s.glow);
}`,
    // Sketch: a print. Tone is the density of the grain, and \`plate\` is the second colour.
    print: `
vec3 plain_print(vec3 col, Scene s, vec2 p, vec3 paper, vec3 plate) {
  vec3 ground = mix(col, paper, s.cover);
  return ground * mix(vec3(1.), plate, s.cover * grains(mix(.80, .12, s.deep) * (1. - .8 * s.light)) * .85) + (paper - ground) * s.glow;
}`,
    // Glass: what colour this piece of the window has. `back` is the sky in it, `p` this point and `q` the middle of the piece.
    leaded: `
vec3 plain_leaded(vec3 back, Scene s, vec2 p, vec2 q) {
  vec3 near = mix(uPal[1] * .5, hue(.62 + .10 * q.x) * .16, uRich), far = mix(mix(uPal[1], uPal[2], .5), back * .55 + hue(.70 + .12 * q.x) * .22, uRich);
  vec3 body = mix(near, far, smoothstep(.0, .9, s.deep)) * (.75 + .5 * hash(floor(q * 97.))), lit = mix(uPal[3], uSun[0], uRich);
  float bright = .45 * s.light + .55 * smoothstep(.30, .52, s.light);
  return mix(back, mix(body, lit, .85 * bright * (1. - .5 * s.deep)), s.cover) + lit * s.glow * 1.3;
}`,
  };
  const names = () => Object.keys(Loom.scenes), amount = name => 'u' + name[0].toUpperCase() + name.slice(1);
  let settled = [];
  Loom.scenery = {
    PLAIN, amount,
    // A page may bring scenes of its own, at any time before it asks for a look. The looks are then made again with them.
    settle() {
      const now = Object.values(Loom.scenes);
      if (now.length === settled.length && now.every((scene, i) => scene === settled[i])) return;
      settled = now;
      Loom.scenery.dress();
    },
    // How far each scene in these poses has arrived, 0-1, as the numbers the passes ask for. `uScene` is the furthest of
    // those that end at the horizon, and `uFloor` of those that paint the floor too.
    amounts(poses, {flow}) {
      const out = {uBars: flow * 4, uNight: 0, uScene: 0, uFloor: 0, uShore: 0, uSunSpot: poses.find(p => p.sun)?.sun || [0.5, 0.48, 0.72]};
      for (const name of names()) out[amount(name)] = 0;
      for (const {scene, numbers, rise = 1} of poses) if (scene) {
        Object.assign(out, numbers);
        const k = Math.max(0, Math.min(1, rise));
        out[amount(scene)] = k;
        out.uShore = Math.max(out.uShore, k * (Loom.scenes[scene].shore || 0));
        out[Loom.scenes[scene].floor ? 'uFloor' : 'uScene'] = Math.max(out[Loom.scenes[scene].floor ? 'uFloor' : 'uScene'], k);
        out.uNight = Math.max(out.uNight, k * (Loom.scenes[scene].night || 0));
      }
      return out;
    },
    // The passes that work the scenes out, to go in front of the pass that paints them.
    passes: () => names().flatMap(name => {
      const {still, glsl} = Loom.scenes[name], when = v => v[amount(name)] > 0;
      return [...(still ? [{name: name + 'Still', scale: 1, still: true, when, glsl: COMMON + still}] : []), {name: name + 'Scene', scale: 1, when, glsl: `${COMMON}uniform float ${amount(name)};\n${glsl}`}];
    }),
    // What a look needs in front of its own shader: every scene's picture and the functions that paint it.
    glsl: look => `${COMMON}
uniform float uNight, uScene, uFloor;
struct Scene { float light, cover, glow, deep; };
${names().map(name => `uniform sampler2D ${name}Scene;\nuniform float ${amount(name)};`).join('\n')}
Scene sceneAt(sampler2D from, vec2 p, float amount) { vec4 s = texture(from, (p * uRes.y / uRes + 1.) * .5); return Scene(s.r, s.g * amount, s.b * amount, s.a); }
`,
    painters: look => PLAIN[look] + names().map(name => Loom.scenes[name].paint?.[look] || '').join('\n'),
    // One line for every scene that is on: `call` gets the name of the function that paints it and of its texture, and the scene is in `s`.
    // `each` has the scenes that end at the horizon, and `floors` those that go on below it.
    each: (look, at, call, floor = false) => names().filter(name => !!Loom.scenes[name].floor === floor && !(look === 'leaded' && Loom.scenes[name].shore)).map(name => `if (${amount(name)} > 0.) { Scene s = sceneAt(${name}Scene, ${at}, ${amount(name)}); ${call(`${Loom.scenes[name].paint?.[look] ? name : 'plain'}_${look}`, `${name}Scene`)} }`).join('\n  '),
    floors: (look, at, call) => Loom.scenery.each(look, at, call, true),
  };
})();
