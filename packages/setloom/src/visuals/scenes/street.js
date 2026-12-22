/* SPDX-License-Identifier: AGPL-3.0-only */
// A street after dark in the rain, seen from low down. Nearly everything is black, and what is lit is seen twice: once on the
// walls and once, much longer, in the wet ground. The street runs away to one point, so near and far are a matter of `d`, the
// distance across the frame from that point.
(function () {
  const PLACE = `
const float STREET_END = .20;   // Where the street vanishes, across the frame.
const int STREET_SIGNS = 11;
float street_reach(float i) { return .105 * pow(1.33, i); }
// Which of the signs hangs over this column. The wet ground has the same column, so a light and its reflection share a hue.
float street_column(vec2 p) { return clamp(floor(log(max(abs(p.x - STREET_END), .02) / .105) / log(1.33) + .55), 0., float(STREET_SIGNS - 1)); }
// How bright the mist stands over the end of the street, 0-1.
float street_mist(vec2 p) { return .10 + .72 * exp((HORIZON - p.y) * 2.1) * (.55 + .45 * exp(-abs(p.x - STREET_END) * 1.1)); }
float street_hue(vec2 p) { float i = street_column(p); return fract(i * .382 + step(STREET_END, p.x) * .5 + .08); }
`;
  // Everything that shines above the ground, at any point, so the ground can ask again for its mirror image.
  // x: light of its own. y: how far away it is, from 0 near the eye to 1 in the mist at the end. z: the lit air around the lamps.
  const LIGHTS = `
vec3 street_at(vec2 p) {
  float side = step(STREET_END, p.x), d = max(abs(p.x - STREET_END), .012), up = p.y - HORIZON, high = up / d, far = exp(-d * 2.3);
  float block = floor(log2(d) * 2.6 + side * 7.), roof = 1.02 + .85 * hash(vec2(block, 3. + side));
  float wall = 1. - smoothstep(-.012, .012, (high - roof) * d), glow = 0., air = 0.;
  // Windows: a grid that shrinks with the distance. A few are lit, and each belongs to a part of the song.
  vec2 g = vec2(log2(d) * 13., high * 11.), cell = floor(g), in_ = fract(g);
  float who = hash(cell + side * 31.), lit = step(.80, who) * step(1.9, cell.y);
  float pane = smoothstep(.16, .22, in_.x) * smoothstep(.84, .78, in_.x) * smoothstep(.20, .28, in_.y) * smoothstep(.86, .78, in_.y);
  glow += wall * pane * lit * (.10 + .42 * energy(mod(cell.x * 3. + cell.y * 5., uThreads), 0.)) * smoothstep(.03, .09, d);
  // Shop fronts at the foot of the walls.
  glow += wall * step(high, .30) * step(.05, high) * step(.42, hash(vec2(floor(log2(d) * 5.), 9. + side))) * (.10 + .18 * hash(vec2(floor(log2(d) * 26.), side)));
  // Signs hang out over the street, one for each of the first parts. They carry marks and no words.
  for (int k = 0; k < STREET_SIGNS; k++) {
    float i = float(k), from = street_reach(i), on = mod(i, 2.), sway = i > 6. ? 0. : on;
    if (abs(side - sway) > .5 && i < 7.) continue;
    float wide = from * .115, low = from * (.44 + .12 * hash(vec2(i, 5.))), tall = from * (.52 + .20 * hash(vec2(i, 8. + side)));
    vec2 q = vec2(d - from, up - low - tall * .5), h = vec2(wide, tall * .5), e = abs(q) - h;
    float box_ = max(e.x, e.y), play = energy(mod(i + side * float(STREET_SIGNS), uThreads), 0.), on_ = .22 + .95 * play;
    air += on_ * wide * 2.2 / (wide + 9. * max(0., length(max(e, 0.)))) * .16;
    if (box_ > 0.) continue;
    float n = 4. + floor(3. * hash(vec2(i, 2.))), y = (q.y / h.y * .5 + .5) * n, x = q.x / h.x * .5 + .5;
    vec2 mark = vec2(floor(x * 5.), floor(fract(y) * 6.));
    float frame = smoothstep(-.010 * from - .0015, -.004 * from, box_), glyph = step(.42, hash(mark + floor(y) * 17. + i * 5.)) * step(.5, mark.x) * step(mark.x, 3.5) * step(.5, mark.y) * step(mark.y, 4.5);
    glow = max(glow * .2, on_ * max(frame, glyph * .95)) + .10 * on_;
  }
  // Two rows of lamps run to the end of the street.
  for (float k = 0.; k < 6.; k++) {
    float at = .085 * pow(1.72, k), r = length(vec2(d - at, up - at * .62)) / at;
    glow += 1.2 * (1. - smoothstep(.030, .048, r)); air += .055 / (.10 + r * r * 9.);
    glow += .18 * step(abs(d - at), at * .010 + .0008) * step(up, at * .60) * .4;
  }
  air += .55 * exp(-length(vec2(d * .8, up - .05)) * 4.2) * (.7 + .5 * uAir);
  return vec3(glow, mix(street_mist(p), far * .82, wall), air);
}
`;
  const GLSL = PLACE + LIGHTS + `
uniform float uStreetRain;
void main() {
  vec2 p = place();
  float up = p.y - HORIZON;
  vec3 here;
  if (up > 0.) here = street_at(p);
  else {
    // A drop for every note: rings that open on the water and bend what lies in it.
    float depth = -up / .53, bend = 0., ring = 0.;
    for (int i = 0; i < min(uNoteCount, 26); i++) {
      vec4 n = texelFetch(uNotes, ivec2(i, 0), 0);
      if (n.x > 1.7) continue;
      vec2 id = texelFetch(uNotes, ivec2(i, 1), 0).rg;
      float y = .10 + .84 * hash(vec2(id.y * 71., id.x)), x = (hash(vec2(id.y * 37., id.x + 2.)) * 2. - 1.) * uRes.x / uRes.y, size = .25 + y;
      vec2 v = (p - vec2(x, HORIZON - .53 * y)) / size * vec2(1., 3.4);
      float r = length(v), wave = r - .30 * sqrt(n.x) - .01, live = n.w * exp(-n.x * 2.2);
      ring += exp(-wave * wave * 9000.) * live; bend += exp(-wave * wave * 1800.) * live * sign(v.x) * .030;
    }
    // Wet ground stretches a light toward the eye and tears it into strips. Dry patches between the puddles show less.
    float rough = noise(vec2(p.x * 9., p.y * 46.)) - .5, puddle = smoothstep(.36, .60, fbm(vec2(p.x * 1.3, p.y * 5.) + 4.));
    here = vec3(0.);
    for (float k = 0.; k < 9.; k++) {
      vec3 seen = street_at(vec2(p.x + bend + (.004 + .030 * depth) * rough * (.4 + .12 * k), HORIZON - up * (.30 + .26 * k) + .004));
      here += vec3(min(seen.x, 1.2), seen.y, seen.z) * (1.25 - .10 * k) / 9.;
    }
    here.x = here.x * mix(.75, 1.7, puddle) * exp(-depth * .55) + ring * (.10 + 2.2 * here.z + here.x);
    here.y *= .55; here.z *= .55 * mix(.6, 1., puddle);
  }
  // Rain is only seen where there is light behind it.
  float rain = 0.;
  for (float k = 0.; k < 3.; k++) {
    float scale_ = 34. + 26. * k, x = p.x * scale_ + p.y * (2.4 + k), column = floor(x), fall = p.y * (.9 + .25 * k) + uTime * (2.9 + .5 * k) + hash(vec2(column, k)) * 9.;
    rain += (1. - smoothstep(.02, .10 + .03 * k, abs(fract(x) - .5))) * smoothstep(.62, 1., fract(fall)) * step(1. - .55 * uStreetRain, hash(vec2(column, floor(fall) + k * 7.)));
  }
  here.x += rain * (.10 + 1.1 * min(here.z, .7)) * uStreetRain;
  o = vec4(clamp(here.z, 0., 1.), 1., here.x, clamp(here.y, 0., 1.));
}`;
  // What stands on the street lies in it once more, dark and broken.
  const MIRROR = `
vec3 street_mirror(vec2 p) {
  float up = p.y - HORIZON, depth = -up / .53;
  return figureLod(vec2((p.x + (.004 + .014 * depth) * (noise(vec2(p.x * 6., p.y * 60.)) - .5)) * uRes.y / uRes.x * .5 + .5, (HORIZON - up + .012) * .5 + .5), 2.6 + 1.6 * depth).rgb * step(up, 0.);
}
`;
  const paint = {
    cut: PLACE + MIRROR + `
vec3 street_cut(vec3 back, Scene s, vec2 p) {
  vec3 night = mix(uPal[0] * .55, uPal[0] * .35 + uSky[2] * .16, uRich), mist = mix(uPal[1] * 1.1 + uPal[4] * .1, uSky[1] * .55 + uSky[0] * .16, uRich);
  vec3 gas = mix(mix(uPal[2], uPal[3], .5), hue(street_hue(p)), uRich), warm = mix(uPal[3], uSun[0], uRich * .6), seen = street_mirror(p);
  vec3 col = mix(night, mist, s.deep * s.deep * .85) + mix(mist, warm, .35) * s.light * .55;
  col += (gas * min(s.glow, 1.) * 1.7 + vec3(1.) * smoothstep(.75, 1.2, s.glow) * .9);
  col = mix(col, col * .16 + gas * .02, min(1., seen.r * 1.15)) + warm * seen.b * .26;
  return mix(back, col, s.cover);
}`,
    lit: PLACE + MIRROR + `
vec3 street_lit(vec3 col, Scene s, vec2 p, vec3 glow) {
  vec3 gas = mix(uPal[2], hue(street_hue(p)), uRich), mist = mix(uPal[1], uSky[1], uRich), seen = street_mirror(p);
  vec3 street = uPal[0] * .06 + mist * (.10 * s.deep * s.deep + .16 * s.light) + glow * (p.y < HORIZON ? .34 : .05) + gas * s.glow * .85 + vec3(1.) * smoothstep(.8, 1.2, s.glow) * .5;
  street += mix(gas, vec3(1.), .4) * (seen.r + seen.g + seen.b) * .55;
  return mix(col, street, s.cover);
}`,
    // Paper has no glow. A sign is a strip of colour, its reflection a stack of dashes, and the mist three steps of blue.
    poster: PLACE + MIRROR + `
vec3 street_poster(vec3 back, Scene s, vec2 p) {
  vec3 dark = uPlanes[7], gas = mix(uPlanes[2], hue(street_hue(p)), uRich), mist = mix(uPlanes[3], mix(dark, hue(.72), .55), uRich);
  float up = p.y - HORIZON, depth = clamp(-up / .53, 0., 1.), w = fwidth(s.deep) + .004, l = fwidth(s.glow) + .02;
  vec3 col = dark * .62;
  // The sky steps up in rings toward the end of the street, and the walls stand in front of it in two tones.
  float px = 1.5 / uRes.y, away = length((p - vec2(STREET_END, HORIZON)) * vec2(.8, 1.)), wall = step(.025, abs(s.deep - street_mist(p)));
  for (float k = 3.; k > 0.; k--) col = mix(col, mix(dark, mist, 1.02 - k * .27), 1. - smoothstep(-px, px, away - .26 * k - .04 * uLow));
  col = mix(col, mix(dark * .62, mix(dark, mist, .30), smoothstep(.40 - w, .40 + w, s.deep)), wall);
  if (up < 0.) {
    col = mix(dark * .80, dark, step(depth, .30));
    float rows = pow(depth, .68) * 17., y = abs(fract(rows) - .5) * 2.;
    col = mix(col, gas, smoothstep(.16 - l, .16 + l, s.glow - y * .20) * .92);
    return mix(col, dark * .42, smoothstep(.35, .5, street_mirror(p).r - y * .25));
  }
  col = mix(col, mix(gas, dark, .45), smoothstep(.12 - l, .12 + l, s.glow));
  col = mix(col, gas, smoothstep(.30 - l, .30 + l, s.glow));
  return mix(col, uPal[3], smoothstep(1.0, 1.1, s.glow));
}`,
    // The night is washed in around the lights, which are paper with a little colour left on it.
    ink: PLACE + MIRROR + `
vec3 street_ink(Scene s, vec2 p, float cloud, vec3 pigment) {
  vec3 gas = -log(clamp(mix(uPal[2], hue(street_hue(p)), uRich) + .04, .05, .98)), night = mix(-log(clamp(uPal[0] + .02, .02, .9)) * .6, pigment * .50 + -log(clamp(uSky[2] * .9 + .03, .03, .9)) * .95, uRich);
  float lit = smoothstep(.06, .55, s.glow), up = p.y - HORIZON, wet = up < 0. ? .50 + .35 * cloud : 1.;
  return night * mix(1.15, .20, s.deep) * (.62 + .75 * cloud) * (1. - lit) * (1. - .55 * min(s.light * 1.2, 1.)) * wet + gas * lit * 1.05 + night * street_mirror(p).r * .9;
}`,
    // The walls are leaded toward the end of the street. Only the lamps and the signs are bright glass.
    leaded: PLACE + `
vec3 street_leaded(vec3 back, Scene s, vec2 p, vec2 q) {
  float side = step(STREET_END, p.x), d = max(abs(p.x - STREET_END), .012), high = max(0., p.y - HORIZON) / d, wall = step(.025, abs(s.deep - street_mist(p)));
  vec3 gas = mix(uPal[2], hue(street_hue(p)), uRich), dark = mix(uPal[1] * .55, uSky[2] * .60 + uSky[1] * .08, uRich);
  vec2 across = vec2(log2(d) * 4.4 + side * 7., high * 3.1 + .5 * mod(floor(log2(d) * 4.4 + side * 7.), 2.)), stone = floor(across), in_ = fract(across);
  // Toward the end of the street the pieces grow too small to be cut.
  if (wall > .5) { ownCut = 1.; ownLead = mix(1., meet(min(in_.x, 1. - in_.x) * d * .1575, min(in_.y, 1. - in_.y) * d / 3.1), step(.16, d)); }
  vec3 far = mix(mix(uPal[2], uPal[1], .5), mix(uSky[1], uSky[0], .55), uRich);
  vec3 col = mix(back * .42 + far * .55 * exp(-length(vec2(d * .8, p.y - HORIZON)) * 1.8), mix(mix(dark, gas * .42, .30 * step(.6, hash(stone + 4.))) * (.35 + .75 * hash(stone + side * 9.)), far, .55 * exp(-d * 5.)), wall);
  col += far * s.light * .16;
  return mix(col, mix(gas * (.75 + .9 * s.glow), vec3(1.), .42 * smoothstep(.75, 1.2, s.glow)), smoothstep(.07, .16, s.glow));
}`,
    print: PLACE + MIRROR + `
vec3 street_print(vec3 col, Scene s, vec2 p, vec3 paper, vec3 plate) {
  vec3 gas = mix(uPal[2], hue(street_hue(p)), uRich), dark = mix(plate, uInk[0], .72);
  float up = p.y - HORIZON, depth = clamp(-up / .53, 0., 1.), tone = clamp(mix(1.0, .30, s.deep) - .55 * s.light - 1.1 * s.glow, 0., 1.);
  if (up < 0.) tone = clamp((.86 - 1.3 * s.light - 1.6 * s.glow) * mix(1., .62, depth) + .5 * street_mirror(p).r, 0., 1.);
  col = paper * mix(vec3(1.), dark, grains(tone) * .92);
  return mix(col, gas, smoothstep(.10, .34, s.glow) * (.45 + .55 * grains(.85)));
}`,
  };
  Loom.scenes.street = {
    about: 'A street after dark in the rain, seen from low across the wet ground. Each part of the song owns a sign, every note is a drop in a puddle, and the rain falls harder as the song fills up.',
    night: 1, floor: true, glsl: GLSL, paint,
    // The rain stops before the end, and the ground is a mirror again.
    numbers: ({full = 0.6, ebb = 0}) => ({uStreetRain: Math.max(0, 0.25 + 0.75 * full) * (1 - Math.min(1, ebb * 1.6))}),
  };
})();
