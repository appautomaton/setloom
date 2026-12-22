/* SPDX-License-Identifier: AGPL-3.0-only */
// WebGL halves of the materials: `cut` (silk showing through the silhouette), `lit`, `poster`, `ink` and `print`.
// Each holds every scene there is, so `Loom.scenery.settle` makes them again when a page has added one.
Loom.scenery.dress = function () {
  const {scenery} = Loom, silk = Loom.ingredients.silk, scenes = scenery.passes();
  // The same cloth, with its lighting pass changed for a picture that shows only some of it.
  const cloth = (change, before = '') => silk.passes.map(p => p.name === 'image' ? {...p, mips: false, ...change, glsl: before + p.glsl} : p);
  const EDGE = `
uniform sampler2D uFigure;
// Blur is measured against a 1280-pixel outline, whatever size it was drawn at.
vec4 figureLod(vec2 uv, float lod) { return smoothLod(uFigure, uv, lod < .5 ? lod : lod + log2(float(textureSize(uFigure, 0).x) / 1280.)); }
float crisp(float v) { float w = max(fwidth(v), .02); return smoothstep(.5 - w, .5 + w, v); }
`;

  // Red holds the figure: 1 in light, down to .6 in dusk, .25 for a distant shape. Blue holds lights.
  // The cloth is lit once, then seen through the figure against quiet planes of colour.
  const CUT = EDGE + scenery.glsl('cut') + scenery.painters('cut') + `
uniform sampler2D image;
// The sky with the sun in it, and whatever stands in front of them. By day a light palette keeps a light sky.
vec3 air(vec2 p, float day, out vec3 sky) {
  float up = p.y - HORIZON, noon = day * uRich;
  sky = mix(uPal[1] * 1.15, uPal[1] * .35 + uPal[2] * .10, smoothstep(0., 1.5, up));
  // A brilliant sky burns at the horizon and cools toward the top.
  vec3 blaze = mix(mix(uSky[0], uSky[1], smoothstep(.0, .62, up)), uSky[2], smoothstep(.38, 1.32, up));
  sky = mix(sky, blaze * mix(.62, 1.35, day), uRich);
  vec2 s = p - sunAt();
  float px = 2. / uRes.y, disc = 1. - smoothstep(-px, px, length(s) - RADIUS - .02 * uVoice);
  vec3 sun = mix(mix(uPal[2], uPal[5], .5) * .62, mix(uSun[1], uSun[0], smoothstep(-.60, .66, s.y)) * mix(.92, 1.9, day), uRich);
  vec3 back = mix(sky, sun * (1. + .16 * uVoice), disc);
  // The air around the sun takes its colour.
  back += (uRich - noon) * uSun[1] * .16 * exp(-max(0., length(s) - RADIUS) * 3.2) * (1. - disc);
  ${scenery.each('cut', 'p', fn => `back = ${fn}(back, s, p);`)}
  return back;
}
void main() {
  vec2 uv = gl_FragCoord.xy / uRes, p = place();
  vec3 f = figureLod(uv, 0.).rgb, cloth = texture(image, uv).rgb, sky, low;
  float horizon = HORIZON, up = p.y - horizon, px = 2. / uRes.y, day = smoothstep(.03, .16, dot(uPal[0], vec3(.33))), noon = day * uRich;
  vec3 back = air(p, day, sky), ground = mix(uPal[0], uPal[1] * .55, smoothstep(-.55, 0., up));
  // The water keeps some of the sky.
  ground = mix(ground, mix(uPal[0], uSky[0] * .20 * (1. - uNight) + uSky[1] * .10, exp(up * 3.4)), uRich);
  ground = mix(ground, mix(uSky[2], uSky[1], smoothstep(-.5, 0., up)) * .80, noon);
  // A scene lies in it once more, upside down and broken by the ripples.
  if (uScene > 0. && up < px) ground = mix(ground, air(vec2(p.x + (.002 - .012 * up) * sin(p.y * 70. + uTime * 1.7), 2. * horizon - p.y + .004), day, low) * mix(.62, .40, day), uScene * mix(.85, .30, smoothstep(0., .5, -up)));
  back = mix(ground, back, smoothstep(-px, px, up));
  ${scenery.floors('cut', 'p', fn => `back = ${fn}(back, s, p);`)}
  float open = max(smoothstep(-px, px, up), uFloor), below = smoothstep(-px, -px * 3., up) * (1. - uFloor);
  // A distant skyline is the sky's own colour, one step nearer, with its lamps still on.
  vec3 lamp = mix(mix(uPal[5], uPal[3], .4), hue(p.x * .3 + .5) * .7 + uPal[3] * .4, uRich);
  vec3 haze = mix(mix(sky, uPal[1] * .8 + uPal[4] * .12, .62), mix(uSky[1], uSky[2], .55) * mix(.5, .72, day), uRich);
  back = mix(back, haze, smoothstep(.10, .18, f.r) * .86 * (1. - .35 * smoothstep(.4, 0., up)) * open);
  back += lamp * f.b * .9 * open;
  // Reflection and contact shadow seat the figure on the ground.
  vec2 mirror = vec2(uv.x + .0024 * sin(p.y * 54. + uTime * 1.6), (horizon * 2. - p.y + .02) * .5 + .5);
  vec3 r = figureLod(mirror, 3.4).rgb;
  back += below * max(0., r.r - .27) * 1.37 * texture(image, mirror).rgb * .26 * exp(up * 3.2);
  // Lights stretch into long streaks on the water.
  float streak = 0.;
  vec2 still = vec2(uv.x + .0018 * sin(p.y * 46. + uTime * 1.3), mirror.y);
  for (float k = 0.; k < 9.; k++) streak += figureLod(still + vec2(0., .10 * (k / 8. - .35)), 3.4).b;
  back += below * lamp * streak * .085 * exp(up * 3.6);
  float shadow = max(0., figureLod(uv + vec2(-.008, .018), 5.).r - .27) * .82 + max(0., figureLod(uv + vec2(-.003, .007), 3.).r - .27) * .41 + figureLod(uv + vec2(0., .02), 4.).g * .8;
  back *= 1. - min(1., shadow) * .75;
  // A narrow light along the upper edge gives the cut shape thickness.
  float body = crisp(f.r), rim = body * (1. - crisp(figureLod(uv + vec2(-.0012, .0030), 0.).r));
  cloth = (cloth * 1.15 + uPal[1] * .06) * mix(.16, 1., smoothstep(.55, .98, f.r));
  // By day the sky is as bright as the cloth, so the figure stands out by depth of colour instead of light.
  float grey = dot(cloth, vec3(.2126, .7152, .0722));
  cloth = mix(cloth, max(mix(vec3(grey), hue(.45 + .20 * p.x) * (.35 + .75 * grey), .80), 0.) * .80, noon);
  vec3 col = mix(back, cloth, body) + uPal[3] * rim * .5;
  // Lit windows warm the wall and the air around them.
  float halo = figureLod(uv, 2.6).b * .30 + figureLod(uv, 4.2).b * .42 + figureLod(uv, 5.8).b * .38;
  col += lamp * halo * (1. - below) * (1. - .5 * f.b);
  o = vec4(col, 1.);
}`;
  Loom.ingredients.cut = {...silk, name: 'cut', passes: [...cloth({}, '#define CUTOUT\nuniform sampler2D uFigure;\n'), ...scenes, {name: 'cut', scale: 1, mips: true, glsl: CUT}], lens: {uBloom: 0.1, uVignette: 0.35}};

  // Tubes are drawn by SVG. Here their light falls on the cloth, wide and smooth, and colours it.
  const LIT = EDGE + scenery.glsl('lit') + scenery.painters('lit') + `
uniform sampler2D image;
void main() {
  vec2 uv = gl_FragCoord.xy / uRes;
  vec3 cloth = texture(image, uv).rgb, glow = vec3(0.);
  for (float k = 1.; k <= 7.; k++) glow += figureLod(uv, k).rgb * (k < 3. ? .20 : k < 5. ? .42 : .75);
  glow *= .85 + .45 * uLow;
  // Red is the main tube, which runs through the ring across the sign. Green and blue are the rest.
  vec2 p = place();
  float at = .5 + .28 * p.x + .10 * p.y;
  vec3 light = mix(uPal[2], hue(at), uRich) * glow.r + mix(uPal[4], hue(at + .42), uRich) * glow.g + mix(uPal[5], hue(at + .2), uRich) * glow.b;
  float weave = dot(cloth, vec3(.3, .5, .2));
  vec3 col = cloth * .045 + light * (.10 + 1.25 * weave) + light * light * .12, dry = col;
  // A scene stands in the dark behind the sign, and lies dimly in the floor in front of it.
  float up = p.y - HORIZON;
  vec2 q = up > 0. ? p : vec2(p.x + (.002 - .012 * up) * sin(p.y * 70. + uTime * 1.7), 2. * HORIZON - p.y);
  ${scenery.each('lit', 'q', fn => `col = ${fn}(col, s, q, light);`)}
  if (up < 0.) col = mix(dry, col, .85 * exp(up * 4.));
  ${scenery.floors('lit', 'p', fn => `col = ${fn}(col, s, p, light);`)}
  o = vec4(col, 1.);
}`;
  Loom.ingredients.lit = {...silk, name: 'lit', passes: [...cloth({scale: 0.5}), ...scenes, {name: 'lit', scale: 1, mips: true, glsl: LIT}], lens: {uBloom: 0.12, uVignette: 0.75}};

  // Flat planes, as on a travel poster: sky, bands of colour around the sun, the sun itself, ground, and the sun's path on the water.
  // `uManner` says how the bands lie: 0 rings, 1 rays that turn, 2 stripes that come in level and bend down around the sun.
  // `uPlanes` holds their colours: the sky, five bands from the sun outward, the sun, the ground and the path.
  const POSTER = EDGE + scenery.glsl('poster') + `
uniform vec3 uPlanes[9];
uniform float uManner;
` + scenery.painters('poster') + `
// Two flat colours mixed as a printer's screen or an SVG would, by eye instead of by light.
vec3 tint(vec3 under, vec3 over, float k) { return pow(mix(pow(under, vec3(1. / 2.2)), pow(over, vec3(1. / 2.2)), k), vec3(2.2)); }
void main() {
  vec2 p = place(), s = p - sunAt();
  float px = 1. / uRes.y, up = p.y - HORIZON, flow = uBars * .25, edge = RADIUS + .028 * uVoice, far = length(s);
  vec3 back = uPlanes[0], glint = mix(uPlanes[8], uPal[3], uNight);
  if (uManner < .5) for (int k = 5; k > 0; k--) back = mix(back, uPlanes[k], 1. - smoothstep(-px, px, far - edge - float(k) * (.30 + .02 * uLow * (k % 2 == 1 ? 1. : -.6))));
  else if (uManner < 1.5) {
    // Ten rays, the brightest pair opposite the darkest. Low notes make them wider.
    float turn = atan(s.y, s.x) / 6.28319 * 10. + uBars * .125, k = mod(floor(turn), 10.), ray = (abs(fract(turn) - .5) - .25 - .035 * uLow) * far * .628;
    back = mix(back, uPlanes[int(abs(k - 4.5) + .6)], 1. - smoothstep(-px, px, ray));
    back = mix(back, uPlanes[0], 1. - smoothstep(-px, px, far - edge - .07));
  } else {
    // They turn around a point below the sun, so all five are in the picture and the sun stands in front of them.
    vec2 q = s + vec2(0., .60 * edge);
    float r = q.x < 0. ? q.y : q.y < 0. ? q.x : length(q), wide = .150 + .012 * uLow, from = edge - .13;
    for (int k = 5; k > 0; k--) back = mix(back, uPlanes[k], (1. - smoothstep(-px, px, r - from - float(k) * wide)) * smoothstep(-px, px, r - from));
  }
  back = mix(back, uPlanes[6], 1. - smoothstep(-px, px, far - edge));
  if (up > -px) { ${scenery.each('poster', 'p', fn => `back = ${fn}(back, s, p);`)} }
  vec3 ground = uPlanes[7];
  // Each stroke is wide near the horizon, breaks up toward the viewer, and rocks with the water.
  for (float i = 0.; i < 6.; i++) {
    float k = (i + .7) / 6., wide = edge * (.80 - .62 * k) * (1. + .14 * sin(flow * 12.566 + i * 2.1) + .10 * uVoice), r = .006 + .0104 * k;
    vec2 d = vec2(max(0., abs(s.x - edge * .10 * k * sin(flow * 6.283 + i * 1.7)) - wide), up + .53 * (.07 + .80 * k * k) - r);
    ground = tint(ground, glint, (1. - smoothstep(-px, px, length(d) - r)) * .75 * (1. - .5 * k));
  }
  back = mix(ground, back, smoothstep(-px, px, up));
  ${scenery.floors('poster', 'p', fn => `back = ${fn}(back, s, p);`)}
  o = vec4(back, 1.);
}`;
  Loom.ingredients.poster = {name: 'poster', passes: [...scenes, {name: 'image', scale: 1, glsl: POSTER}], lens: {uFlat: 1, uExposure: 1, uBloom: 0, uVignette: 0, uGrain: 0, uVivid: 0}, states: {fresh: {}}};

  // Ink on paper. Pigments absorb light, so washes darken where they overlap, as they do on a page.
  // The sheet itself: fibre, tooth, the slow crawl of water through it, its frayed edges and the hairs of the brush.
  const PAPER = `
void main() {
  vec2 p = (gl_FragCoord.xy * 2. - uRes) / uRes.y;
  o = vec4(noise(p * vec2(260., 90.)) * .5 + noise(p * vec2(70., 210.)) * .5, fbm(p * 34.), vec2(fbm(p * 2.6 + 3.), fbm(p * 2.6 + 11.)) - .5);
}`;
  const BRISTLE = `
uniform sampler2D paper;
void main() {
  vec2 p = (gl_FragCoord.xy * 2. - uRes) / uRes.y, crawl = texelFetch(paper, ivec2(gl_FragCoord.xy), 0).ba;
  // Flying white: the brush runs out in patches, along its direction, and never evenly.
  vec2 stroke = vec2(p.x + crawl.y * .5, p.y + .05 * sin(p.x * 2.1) + crawl.x * .10);
  float hair = fbm(vec2(stroke.x * 1.3, stroke.y * 44.)) * .7 + noise(vec2(stroke.x * 5., stroke.y * 150.)) * .3;
  o = vec4(vec2(fbm(p * 13.), fbm(p * 13. + 5.)) - .5, hair, smoothstep(.46, .70, fbm(stroke * vec2(1.2, 2.6) + 31.)));
}`;
  // Every struck note throws a drop. Loud notes travel further and land larger. One column a note:
  // where it is and which way it flew, then its size, stretch, age and dye, then its seed and thread.
  const DROPS = `
uniform float uSplash;
void main() {
  ivec2 at = ivec2(gl_FragCoord.xy);
  o = vec4(0.);
  if (at.x >= uNoteCount) return;
  vec4 n = texelFetch(uNotes, ivec2(at.x, 0), 0);
  vec2 id = texelFetch(uNotes, ivec2(at.x, 1), 0).rg;
  float a = 6.2832 * hash(vec2(id.y * 91., id.x)), far = .55 + 1.15 * hash(vec2(id.y * 37., id.x + 3.)), force = n.w * n.w;
  vec2 dir = vec2(cos(a) * 1.35, sin(a) * .8);
  if (at.y == 0) o = vec4(dir * far * (.75 + .25 * (1. - exp(-n.x * 22.))) + vec2(0., -.05), normalize(dir));
  if (at.y == 1) o = vec4((.006 + .034 * force * hash(vec2(id.y * 13., 7.))) * (1. - exp(-n.x * 16.)) * uSplash, 1. + 2.6 * force * hash(vec2(id.y * 57., 1.)), 1. - smoothstep(2.2, 5.5, n.x), step(.72, hash(vec2(id.y * 23., 5.))));
  if (at.y == 2) o = vec4(id.y, id.x, 0., 0.);
}`;
  const INK = EDGE + scenery.glsl('ink') + scenery.painters('ink') + `
uniform sampler2D paper, bristle, drops;
uniform float uBleed, uDry;
vec3 absorb(vec3 pigment) { return -log(clamp(pigment, .012, .97)); }
void main() {
  vec2 uv = gl_FragCoord.xy / uRes, p = (gl_FragCoord.xy * 2. - uRes) / uRes.y;
  vec4 sheet = texelFetch(paper, ivec2(gl_FragCoord.xy), 0), hairs = texelFetch(bristle, ivec2(gl_FragCoord.xy), 0);
  float fibre = sheet.r, tooth = sheet.g;
  vec2 crawl = sheet.ba, fray = hairs.rg;
  vec2 drift = (crawl * .030 + fray * .010) * uBleed;
  vec3 near = figureLod(uv + drift * .5, 1.).rgb, mid = figureLod(uv + drift, 3.).rgb, far = figureLod(uv + drift * 2.6, 6.).rgb;
  // A quarter of red is a distant shape: one pale wash that thins into mist toward the ground.
  float edge = textureLod(uFigure, uv + drift * .6, 0.).r, distant = smoothstep(.10, .17, edge + (tooth - .5) * .05) * (1. - smoothstep(.29, .40, edge)) * (.10 + .34 * smoothstep(-.47, .05, p.y));
  mid.r = max(0., mid.r - .27) / .73;
  far.r = max(0., far.r - .20) / .80;
  float cloud = fbm(p * 1.5 + vec2(uTime * .012, 0.)), grain = tooth - .5;
  // Three waters: a pale bloom beyond the edge, the wash itself, and a dark tide line where it dried.
  float bloom = smoothstep(.10, .62, far.r + (cloud - .5) * .55) * .15 * uBleed;
  float wash = smoothstep(.24, .46, mid.r + grain * .34);
  float tide = wash * (1. - smoothstep(.45, .92, mid.r + grain * .2));
  float load = mix(.42, 2.9, smoothstep(.30, .66, cloud + .16 * (tooth - .5) - .10 * p.y + .10 * uLow));
  float dry = smoothstep(.40, .60, hairs.b) * hairs.a * uDry;
  float haze = distant * (.7 + .6 * cloud), ink = haze + bloom + wash * load * (1. - .94 * dry) + tide * .55;
  float brush = smoothstep(.16, .60, near.b + grain * .55);
  float drawn = brush * 1.7 * (1. - .55 * dry);
  float seal = smoothstep(.34, .56, mid.g + grain * .25);
  ink *= 1. - .93 * seal;
  drawn *= 1. - .93 * seal;
  vec3 thrown = vec3(0.);
  float colour = seal * (1.1 + .7 * cloud) + bloom * .35;
  for (int i = 0; i < min(uNoteCount, 44); i++) {
    vec4 place = texelFetch(drops, ivec2(i, 0), 0), size = texelFetch(drops, ivec2(i, 1), 0);
    vec2 d = p - place.xy, axis = place.zw;
    float r = size.x;
    if (size.z <= 0. || dot(d, d) > r * r * 81.) continue;   // Nothing of a drop lands further out than nine times its radius.
    vec2 id = texelFetch(drops, ivec2(i, 2), 0).rg;
    float len = dot(d, axis), side = dot(d, vec2(-axis.y, axis.x));
    float drop = length(vec2(len / size.y, side * (1. + .5 * step(0., len)))) + fray.x * r * 2.4;
    float hit = 1. - smoothstep(r * .80, r, drop), satellites = 0.;
    for (float k = 1.; k < 4.; k++) {
      vec2 q = d - axis * r * (1.8 + 1.7 * k) - vec2(-axis.y, axis.x) * r * (hash(vec2(id.x, k)) - .5) * 3.;
      satellites += 1. - smoothstep(r * .16, r * .24, length(q) * (1. + .5 * k));
    }
    float splash = (hit * 1.7 + satellites) * size.z;
    drawn += splash * (1. - size.w) * (1. - uRich);
    colour += splash * .9 * size.w * (1. - uRich);
    if (uRich > 0. && splash > 0.) thrown += absorb(hue(id.y / uThreads)) * splash * uRich;
  }
  vec3 page = mix(uPal[3], vec3(.93, .91, .87), .45) * (.90 + .07 * fibre + .05 * tooth) * (1. - .10 * dot(p, p) * .3);
  // With a ring of hues the black wash becomes many inks, running into each other where the paper is wet.
  vec3 black = absorb(mix(uPal[0], vec3(.02), .4)), wet = hue(.5 + .22 * p.x + .14 * p.y + .80 * (cloud - .5) + .22 * crawl.x);
  // Watercolour is a film over white paper: it gathers in the pools and never blocks the light completely.
  ink = mix(ink, 1.15 * pow(max(ink, 0.), .62), uRich);
  vec3 wash_ = mix(black * .62, -log(clamp(mix(wet, vec3(dot(wet, vec3(.33))), .10) + .035, .05, .98)) * .60, uRich), dots = mix(absorb(uPal[2]) * 1.1, absorb(hue(.5 + .3 * p.x + .42)) * 1.1, uRich);
  // A scene is washed in first and bleeds a little. The paper stays bare along the edge of the figure, as a painter leaves it.
  vec3 land = vec3(0.);
  vec2 q = p + drift * 1.4 + fray * .006;
  ${scenery.each('ink', 'q', fn => `land += ${fn}(s, q, cloud, wash_);`)}
  land *= smoothstep(-.012, .012, p.y - HORIZON + crawl.x * .05);
  ${scenery.floors('ink', 'q', fn => `land += ${fn}(s, q, cloud, wash_);`)}
  land *= (1. - smoothstep(.03, .30, mid.r)) * (1. - .8 * smoothstep(.05, .5, near.b));
  vec3 col = page * exp(-land - wash_ * max(ink, 0.) - black * .62 * max(drawn, 0.) - dots * max(colour, 0.) - thrown);
  o = vec4(col, 1.);
}`;
  Loom.ingredients.ink = {
    name: 'ink',
    passes: [
      {name: 'paper', scale: 1, still: true, glsl: PAPER},
      {name: 'bristle', scale: 1, still: true, glsl: BRISTLE},
      {name: 'drops', size: [44, 3], precise: true, glsl: DROPS},
      ...scenes,
      {name: 'image', scale: 1, glsl: INK},
    ],
    lens: {uFlat: 1, uExposure: 1, uBloom: 0, uVignette: 0.08, uGrain: 0.012},
    states: {wet: {uBleed: 1, uSplash: 1, uDry: 0.75}, dry: {uBleed: 0.45, uDry: 1}, flood: {uBleed: 1.7, uDry: 0.3, uSplash: 1.4}},
  };

  // A two-plate print. Paper, a sun, and one second colour laid down as fine grain, a hair out of register.
  // `uManner` says what the tone is made of: 0 grain, 1 engraved lines, 2 the dots of a printer's screen.
  // Red is the figure's volumes, green what is hollow or in shade, blue a distant shape. The lines themselves are SVG.
  const PRINT = EDGE + scenery.glsl('print') + `
uniform float uManner;
float sand, soft = .10;
// Grain gets denser instead of darker, so a shadow is always clean colour on clean paper.
float grains(float density) { return smoothstep(sand - soft, sand + soft, density * 1.12 - .06); }
` + scenery.painters('print') + `
void main() {
  vec2 uv = gl_FragCoord.xy / uRes, p = (gl_FragCoord.xy * 2. - uRes) / uRes.y, dot_ = gl_FragCoord.xy / max(1., uRes.y / 1000.);
  // Specks are round and lie at no angle, so no pixel grid shows however large the picture is.
  sand = clamp((noise(mat2(.87, .49, -.49, .87) * dot_ * .78) - .5) * 1.35 + .5, 0., 1.) * .68 + .32 * hash(gl_FragCoord.xy);
  float px = 2. / uRes.y;
  if (uManner > 1.5) { vec2 cell = fract(mat2(.87, .49, -.49, .87) * p * 46.) - .5; sand = 2. * dot(cell, cell); soft = 74. * px; }
  else if (uManner > .5) { sand = abs(fract(dot(p, vec2(.34, .94)) * 74. + .8 * noise(p * 5.)) - .5) * 2.; soft = 100. * px; }
  float horizon = HORIZON, up = p.y - horizon, flow = uTime * .5, day = smoothstep(.03, .16, dot(uPal[0], vec3(.33)));
  float fibre = noise(p * vec2(240., 80.)) * .5 + noise(p * vec2(60., 190.)) * .5;
  vec3 paper = mix(uPal[3], vec3(1.), .45) * (.955 + .05 * fibre);
  vec3 low = mix(uPal[2], uSun[1], uRich), high = mix(mix(uPal[2], uPal[3], .55), uSun[0], uRich);
  // Second plate: a slow run of neighbouring hues, taken from across the ring so it always answers the sun.
  vec3 plate = mix(mix(uPal[4], uPal[2], .15), hue(.47 + .11 * p.x + .05 * p.y), uRich);
  vec3 col = paper;
  // The sun warms the air above the horizon.
  col = mix(col, low, .06 + .10 * exp(-max(up, 0.) * 2.6));
  col = mix(col, mix(low, paper, .25), step(0., up) * grains(.42 * exp(-max(up, 0.) * 3.4)) * .55);
  vec2 s = p - sunAt();
  float edge = RADIUS + .02 * uVoice + .0022 * (noise(s * 34.) - .5), disc = 1. - smoothstep(-px, px, length(s) - edge);
  vec3 sun = mix(high, low, grains(smoothstep(.70, -.62, s.y + .10 * s.x)));
  col = mix(col, sun, disc);
  if (up > 0.) { ${scenery.each('print', 'p', fn => `col = ${fn}(col, s, p, paper, plate);`)} }
  // Water: the sun's path in tapering strokes, and the figure lying in it as broken lines.
  if (up < 0.) {
    float depth = -up / .53;
    col = mix(paper, low, .045 * (1. - depth));
    vec2 mirror = vec2(uv.x + (.0012 + .006 * depth) * sin(depth * 38. - flow * 2.), (horizon * 2. - p.y + .015) * .5 + .5);
    float rows = pow(depth, .62) * 21., thin = abs(fract(rows) - .5) * 2., seen = smoothstep(.10, .75, figureLod(mirror, 3.2).r);
    vec2 q = vec2(p.x + (.0024 + .012 * depth) * sin(depth * 38. - flow * 2.), 2. * horizon - p.y);
    ${scenery.each('print', 'q', () => 'seen = max(seen, s.cover * (1. - .8 * s.deep) * (1. - .8 * s.light) * .8);')}
    seen *= 1. - smoothstep(.10, .80, depth);
    col *= mix(vec3(1.), mix(plate, uInk[0], uNight * .55 * (1. - day)), smoothstep(0., .22, seen * .62 - thin) * .70 * smoothstep(sand - .5, sand + .1, .85));
    for (float i = 0.; i < 7.; i++) {
      float k = (i + .6) / 7., y = .06 + .84 * k * k, wide = edge * (.86 - .66 * k) * (1. + .13 * sin(flow * 3. + i * 2.1) + .10 * uVoice);
      float x = (s.x + edge * .08 * k * sin(flow * 1.7 + i * 1.7)) / wide, taper = 1. - x * x;
      float gap = abs(depth - y + .004 * sin(x * 5. + i)) - (.008 + .013 * k) * max(taper, 0.) * (.8 + .4 * noise(vec2(x * 9., i * 7.)));
      col = mix(col, mix(mix(low, high, .25), plate, uNight * .5), (1. - smoothstep(-px * 1.9, px * 1.9, gap)) * step(0., taper) * (.92 - .35 * k) * (.55 + .45 * grains(.9 - .3 * k)));
    }
  }
  ${scenery.floors('print', 'p', fn => `col = ${fn}(col, s, p, paper, plate);`)}
  // Below the horizon only the lines of a figure go on, unless a scene has a floor for it to stand on.
  float stands = up < 0. ? uFloor : 1.;
  // A distant shape is a pale overprint that dissolves into mist before it reaches the ground.
  float far = figureLod(uv, 0.).b, mist = smoothstep(-.02, .62, up);
  col *= mix(vec3(1.), mix(plate, vec3(1.), .30), crisp(far) * grains(.10 + .62 * mist) * .80 * stands);
  // The figure is cut out of everything behind it.
  vec3 f = figureLod(uv, 0.).rgb;
  float body = crisp(f.r) * stands;
  col = mix(col, mix(paper, low, .035), body);
  // Its shadow side lies away from the sun: wherever a step away from the light would leave the figure.
  vec2 off = vec2(-3.2, -2.4) / 720. * vec2(uRes.y / uRes.x, 1.), away = vec2(-.58, -.81) * vec2(uRes.y / uRes.x, 1.);
  float inside = crisp(figureLod(uv - off, 0.).r);
  float shade = 1. - (.50 * figureLod(uv - off + away * .030, 4.).r + .50 * figureLod(uv - off + away * .075, 5.4).r);
  float tone = clamp(.07 + 1.05 * shade * shade + .42 * figureLod(uv - off, 0.).g * (.7 + .5 * smoothstep(-.4, .5, p.y)), 0., .94);
  col *= mix(vec3(1.), plate, inside * grains(tone) * stands);
  o = vec4(col, 1.);
}`;
  Loom.ingredients.print = {
    name: 'print',
    passes: [...scenes, {name: 'image', scale: 1, glsl: PRINT}],
    lens: {uFlat: 1, uExposure: 1, uBloom: 0, uVignette: 0.05, uGrain: 0.006},
    states: {fresh: {}},
  };

  // A leaded window with the sun behind it. Every piece of glass has one colour, streaks of its own and a part of the song that
  // lights it, and black lead holds the pieces. `uManner` says how the sky is cut: 0 rays and rings around the sun, 1 scales, 2 a lattice.
  // The figure comes from its raster in the colours of its glass, with its lead in it. Pure black there is no figure.
  const LEADED = EDGE + scenery.glsl('leaded') + `
uniform float uManner, uShore;
const float LEAD = .0052;
// A scene that lays lead of its own puts the distance to it here, and how far it does without the lead of the sky.
float ownLead = 1., ownCut = 0.;
// Less light in a piece of glass. Yellow and orange turn to mud when they darken, so they keep most of theirs.
vec3 dim(vec3 c, float k) {
  float top = max(c.r, c.g), gold = smoothstep(.22, .50, min(c.r, c.g) / max(top, 1e-3)) * (1. - smoothstep(.36, .80, c.b / max(top, 1e-3))) * uRich;
  c.b *= 1. - .45 * gold;
  return c * mix(k, max(mix(1.08, k, .22), .55 / max(top, .3)), gold);
}
// Two lines of lead run into each other where they meet, as solder does.
float meet(float a, float b) { float h = max(.012 - abs(a - b), 0.) / .012; return min(a, b) - h * h * .003; }
// The piece at \`p\`: its middle, a number of its own and how far the nearest lead is.
void cut(vec2 p, out vec2 q, out vec2 id, out float d) {
  p += .010 * (vec2(noise(p * 3.1), noise(p * 3.1 + 40.)) - .5);
  if (uManner < .5) {
    vec2 s = p - sunAt();
    float r = length(s), ring = max(uFloor > .5 ? -5. : 0., log(max(r, 1e-3) / RADIUS) / .30), k = floor(ring), a = atan(s.y, s.x) / 6.2832;
    float inner = RADIUS * exp(k * .30), outer = inner * exp(.30), many = 26.;
    // A moon is one piece. In a street there is none, and the rings go on inward.
    if (r < RADIUS * (uFloor > .5 ? .24 : 1.)) { q = sunAt(); id = vec2(0.); d = RADIUS - r; return; }
    float turn = a * many + .5 * mod(k, 2.) + .13 * sin(k * 5.), j = floor(turn), f = fract(turn);
    float mid = sqrt(inner * outer), at = (j + .5 - .5 * mod(k, 2.) - .13 * sin(k * 5.)) / many * 6.2832;
    q = sunAt() + mid * vec2(cos(at), sin(at)); id = vec2(k + 6., mod(j, many));
    d = meet(min(r - inner, outer - r), min(f, 1. - f) / many * 6.2832 * r);
  } else if (uManner < 1.5) {
    // Scales hang from above, and each one lies over the two behind it.
    const float R = .185;
    float front = 1.; d = 1.; q = p; id = vec2(0.);
    float row = floor((p.y - HORIZON) / (R * .5));
    for (float j = -2.; j < 2.; j++) {
      float y = row + j, x = floor(p.x / (2. * R) - .5 * mod(y, 2.) + .5);
      vec2 c = vec2((x + .5 * mod(y, 2.)) * 2. * R, HORIZON + y * R * .5);
      float away = R - length(p - c);
      if (away > 0.) {
        float eye = abs(away - R * .44);
        d = min(d, min(away, eye)); q = c + vec2(0., .5 * R); id = vec2(x + 40., y * 2. + step(R * .44, away) + 3.);
        return;
      }
      d = min(d, -away);
    }
  } else {
    // Tall panes of unequal width, each cut across at heights of its own, and now and then corner to corner.
    float x = p.x / .21 + 20., i = floor(x), jog = .30 * (hash(vec2(i, 1.)) - .5), next = 1. + .30 * (hash(vec2(i + 1., 1.)) - .5);
    float f = x - i; if (f < jog) { i -= 1.; f += 1.; next = 1. + jog; jog = .30 * (hash(vec2(i, 1.)) - .5); } else if (f > next) { i += 1.; f -= 1.; jog = next - 1.; next = 1. + .30 * (hash(vec2(i + 1., 1.)) - .5); }
    float tall = .20 + .26 * hash(vec2(i, 5.)), y = (p.y - HORIZON) / tall + 9. + hash(vec2(i, 8.)), j = floor(y), g = y - j, u = (f - jog) / (next - jog);
    q = vec2((i - 20. + .5 * (jog + next)) * .21, HORIZON + (j + .5 - 9. - hash(vec2(i, 8.))) * tall); id = vec2(i, j + 60. * i);
    float side = min(f - jog, next - f) * .21;
    d = meet(side, min(g, 1. - g) * tall);
    if (hash(id + 2.) > .62) { float slope = hash(id) > .5 ? u : 1. - u, c = (g - slope) * tall * .70; id += step(0., c) * .37; d = meet(d, abs(c)); }
    else if (hash(id + 4.) > .55) { float strip = abs(u - .5) * .21 - .022; id += step(strip, 0.) * .53; d = min(d, abs(strip)); }
  }
}
// Streaks, waves and seeds in a sheet of glass. Where it is thick its colour is deeper.
vec3 sheet(vec3 tint, vec2 p, vec2 id) {
  float a = 6.2832 * hash(id + 13.), c = cos(a), s = sin(a);
  vec2 v = mat2(c, -s, s, c) * p;
  float streak = fbm(v * vec2(1.6, 9.) + id * 3.7), wave = noise(v * vec2(14., 38.) + 9.), seed = smoothstep(.80, .90, noise(p * 90. + id)) * noise(p * 23.);
  tint = clamp(tint, .004, 1.6);
  return dim(pow(tint, vec3(1.50 - .95 * streak)), .62 + .62 * streak + .20 * wave) + tint * seed * .35;
}
// How far the edge of something in a scene is, as lead: where it covers the sky, and where one thing stands before another.
float edges(sampler2D from, vec2 p) {
  vec2 e = vec2(LEAD * .62, 0.), k = uRes.y / uRes * .5;
  vec4 a = texture(from, (p + e.xy) * k + .5) - texture(from, (p - e.xy) * k + .5), b = texture(from, (p + e.yx) * k + .5) - texture(from, (p - e.yx) * k + .5);
  return smoothstep(.16, .34, length(vec4(a.ga * vec2(1., 2.), b.ga * vec2(1., 2.))));
}
` + scenery.painters('leaded') + `
vec3 above(vec2 p, out float d, out vec2 id, out float drawn) {
  vec2 q; cut(p, q, id, d); drawn = 0.;
  vec2 s = p - sunAt();
  float up = q.y - HORIZON, rim = length(s) - RADIUS - .012 * uVoice, inside = step(rim, 0.), part = floor(hash(id + 3.) * uThreads), level = swell(part, .04);
  vec3 sky = mix(mix(uPal[2] * .9, uPal[1] * 1.6, smoothstep(0., 1.2, up)), mix(mix(uSky[0], uSky[1], smoothstep(0., .62, up)), uSky[2], smoothstep(.38, 1.32, up)) * 1.35, uRich);
  vec3 own = mix(mix(uPal[2], uPal[4], hash(id + 1.)), hue(part / uThreads), uRich);
  // Most of the sky keeps to its own colours. One piece in four has that of the part which lights it.
  vec3 back = dim(mix(sky, own, .10 + .90 * step(.70, hash(id + 9.))), .50 + .55 * hash(id + 5.) + .95 * level);
  vec3 sun = mix(mix(uPal[3], uPal[5], .4), mix(uSun[1], uSun[0], smoothstep(-.6, .66, s.y + .16 * (hash(id + 21.) - .5))), uRich);
  // The sun is a rosette when the sky is cut around it. Otherwise the cut of the sky goes through it.
  if (uManner < .5 && uNight < .5 && rim < 0.) {
    float r = length(s) / RADIUS, turn = atan(s.y, s.x) / 6.2832 * 16. + 16. + (r > .66 ? .5 : 0.), f = fract(turn), k = r < .30 ? 0. : r < .66 ? 1. : 2.;
    id = vec2(300. + k, k > 0. ? mod(floor(turn), 16.) : 0.);
    d = min(abs(r - .30), abs(r - .66)) * RADIUS;
    if (k > 0.) d = meet(d, min(f, 1. - f) / 16. * 6.2832 * r * RADIUS);
  }
  sun *= .86 + .30 * hash(id + 7.);
  back = mix(back, sun, inside * (1. - uNight));
  d = mix(meet(d, abs(rim)), d, uNight);
  ${scenery.each('leaded', 'p', (fn, from) => `back = ${fn}(back, s, p, q); drawn = max(drawn, edges(${from}, p));`)}
  ${scenery.floors('leaded', 'p', fn => `back = ${fn}(back, s, p, q);`)}
  d = min(mix(d, 1., ownCut), ownLead);
  return back;
}
void main() {
  vec2 uv = gl_FragCoord.xy / uRes, p = place(), id;
  float shore = HORIZON + uShore, up = p.y - shore, px = 1.2 / uRes.y, d, drawn;
  vec3 col;
  if (up > 0.) { col = above(p, d, id, drawn); d = min(d, up); }
  else {
    // Water lies in long lenses, wider toward the viewer. Each piece has the colour of what stands above it.
    float many = 8. + 7. * uShore, depth = -up / (.53 + uShore), bend = depth + .020 * sin(p.x * 4.1 + depth * 5.) * depth + .010 * sin(p.x * 9.7 + 2.), rows = pow(max(bend, 1e-4), .66) * many, row = floor(rows), g = fract(rows);
    float wide = .16 + .085 * row, shift = hash(vec2(row, 3.)), x = (p.x + .05 * sin(depth * 21. + row)) / wide + shift + 30., i = floor(x), f = fract(x);
    float lens = pow(sin(3.1416 * f), .30), deep = min(g, 1. - g) * 1.12 / many * pow(max(bend, 1e-3), .34) / .66 * (.53 + uShore);
    id = vec2(i, row + 200.); d = meet(deep, min(f, 1. - f) * wide * 1.1);
    float middle = pow((row + .5) / many, 1. / .66), sway = .020 * sin(uTime * .9 + 6.28 * hash(id));
    vec2 q = vec2((i + .5 - shift - 30.) * wide, shore + middle * (.53 + uShore)), other; float far, no;
    col = above(vec2(q.x + sway, q.y + .02), far, other, no);
    ownLead = 1.;
    if (uSea > 0. && 2. * shore - q.y > HORIZON) { Scene s = sceneAt(seaScene, vec2(q.x, 2. * shore - q.y), uSea); col = mix(col, mix(uPal[3], uSun[0], uRich), clamp(s.light * .55, 0., .8)); }
    vec3 seen = figureLod(vec2((q.x + sway) * uRes.y / uRes.x, 2. * HORIZON - 2. * shore + q.y + .03) * .5 + .5, 3.2).rgb * step(2. * shore - q.y, HORIZON);
    float stands = smoothstep(.02, .16, max(seen.r, max(seen.g, seen.b)));
    col = mix(col, pow(seen, vec3(2.2)) * 1.9, stands * .85);
    col = dim(mix(col, mix(uPal[1], uSky[2], uRich) * .7, .20), mix(.86, .50, depth) * (.72 + .5 * hash(id + 5.)));
    d = min(d, -up); drawn = 0.;
  }
  col = sheet(col, p, id);
  // The figure, in glass of its own.
  vec3 f = figureLod(uv, 0.).rgb;
  float here = smoothstep(.006, .034, max(f.r, max(f.g, f.b))), metal = max(1. - smoothstep(LEAD * .5 - px, LEAD * .5 + px, d), drawn);
  // Dust and old paint gather along the lead.
  col *= mix(.45, 1., smoothstep(0., .040, d));
  vec3 own = pow(f, vec3(2.2)), glass = sheet(own * 1.30, p * 1.25, vec2(4., 2.));
  float black = 1. - smoothstep(.0035, .012, max(own.r, max(own.g, own.b)));
  col = mix(col, glass, here);
  metal = mix(metal, black, here);
  // The sun stands behind the window, and the kick lets more of it in.
  float away = length(p - sunAt());
  col *= (.80 + .62 * exp(-away * 1.15) * (1. - .55 * uNight)) * (1. + .34 * uLow);
  // Lead is round, so it catches a little of the room.
  vec3 came = vec3(.010, .009, .012) * (1. + .8 * noise(p * 60.));
  o = vec4(mix(col, came, metal), 1.);
}`;
  Loom.ingredients.leaded = {name: 'leaded', passes: [...scenes, {name: 'image', scale: 1, mips: true, glsl: LEADED}], lens: {uExposure: 1.18, uBloom: 0.24, uVignette: 0.34, uGrain: 0.010, uVivid: 0.10}, states: {fresh: {}}};
};
Loom.scenery.settle();
