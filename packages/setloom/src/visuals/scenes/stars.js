/* SPDX-License-Identifier: AGPL-3.0-only */
// A clear night far from any town. The Milky Way climbs from the hills, a huge crescent stands low behind the figure,
// and the lead voice writes constellations.
(function () {
  const NOTES = 12;   // Stars in the constellation.

  // The moon: its size, a point seen from its middle in moon radii, and whether that point is on it. The looks ask too.
  const PLACE = `
float stars_size() { return min(.60, .95 * uRes.x / uRes.y) * RADIUS / .72; }
vec2 stars_moon(vec2 p) { return (p - sunAt() - vec2(0., .12)) / stars_size(); }
float stars_disc(vec2 p) { float px = 1.5 / uRes.y / stars_size(); return 1. - smoothstep(-px, px, length(stars_moon(p)) - 1.); }
`;

  // Red is the Milky Way, green the stars too faint to twinkle, blue the moon, alpha the colour: .6 cool, .8 plain, 1 warm.
  const STILL = PLACE + `
float stars_fine(vec2 p) { float v = 0., a = .5; for (int i = 0; i < 9; i++) { v += a * noise(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p + 4.7; a *= .54; } return v / 1.08; }
vec3 stars_hash(vec3 c) { return vec3(hash(c.xy + c.z * 17.3), hash(c.yz + c.x * 31.7 + 5.), hash(c.zx + c.y * 23.1 + 9.)); }

// Creases instead of clouds: dust hangs in threads.
float stars_thread(vec2 p) { float v = 0., a = .5; for (int i = 0; i < 7; i++) { v += a * (1. - abs(2. * noise(p) - 1.)); p = mat2(1.6, 1.2, -1.2, 1.6) * p + 9.1; a *= .56; } return v / 1.12; }

// Sheets of stars one behind the other, each with its own dust in front, so the lanes have depth.
// Returns light, how warm it is, and how thick the stars stand.
vec3 stars_river(vec2 p) {
  vec2 d = p - vec2(-.58 * uRes.x / uRes.y, .06);
  float a = dot(d, vec2(.69, .72)), b = dot(d, vec2(-.72, .69)) + .08 * a * a;
  vec2 q = vec2(a, b), sway = vec2(fbm(q * 1.6 + 3.), fbm(q * 1.6 + 31.)) - .5, bend = vec2(stars_fine(q * 3.4), stars_fine(q * 3.4 + 19.)) - .5;
  b += .16 * sway.x;
  float bulge = exp(-a * a / .42), wide = mix(.17, .245, bulge), body = exp(-b * b / (wide * wide)), halo = exp(-abs(b) / .26);
  body *= .55 + .9 * fbm(q * vec2(2.4, 1.2) + 60.);
  float light = 0., through = 1.;
  for (float k = 0.; k < 5.; k++) {
    vec2 at = q * (1. + .17 * k) + sway * .20 + bend * (.20 + .05 * k) + k * 7.9;
    float cloud = stars_fine(at * 8. + 40.), dust = .45 * stars_fine(at * vec2(4.2, 7.5)) + .55 * stars_thread(at * vec2(2.6, 6.2) + 11.);
    // Dust keeps to the middle of the band, where it splits, thins out and closes again.
    float lane = exp(-pow((b - .03 - .30 * sway.y) / (wide * mix(.30, .62, noise(vec2(a * 2.3 + k, 5.)))), 2.));
    through *= exp(-smoothstep(.62 - .15 * lane, .76 - .11 * lane, dust) * (.14 + 1.5 * lane));
    light += through * (body * (.12 + 2.3 * pow(smoothstep(.24, .84, cloud), 1.7)) * (.66 + .95 * bulge) + halo * .09) / 5.;
  }
  float warm = mix(-.95, .66, smoothstep(-.1, .85, bulge * (.45 + .55 * body) + .6 * sway.y));
  // Knots of glowing gas, strung along the dust. Few are large.
  for (float i = 0.; i < 14.; i++) {
    vec2 c = vec2(-.16 + .13 * i + .10 * hash(vec2(i, 3.)), .13 * (hash(vec2(i, 8.)) - .4)), g = vec2(a, b) + bend * .10 - c;
    float r = .005 + .022 * pow(hash(vec2(i, 5.)), 3.), knot = exp(-dot(g, g) / (r * r)) * .7 + .3 * exp(-length(g) / r / 1.6);
    knot *= .35 + 1.3 * smoothstep(.3, .75, stars_fine(g / r * .5 + i * 9.));
    knot *= .30;
    light += knot;
    warm = mix(warm, 1., knot / (light + .03));
  }
  return vec3(light, warm, (body * 1.1 + halo * .2) * mix(.06, 1., through));
}

// One star in each cell, most of them hardly there. Every step fainter there are about three times as many.
float stars_dots(vec2 p, float cell, float seed, float fill, float px) {
  vec2 at = p / cell, id = floor(at);
  float sum = 0.;
  for (float y = -1.; y < 2.; y++) for (float x = -1.; x < 2.; x++) {
    vec2 c = id + vec2(x, y) + seed * 57.;
    if (hash(c + 3.) > fill) continue;
    vec2 d = (id + vec2(x, y) + vec2(hash(c), hash(c + 71.)) - at) * cell / px;
    float bright = min(1., .036 * pow(hash(c + 29.) + .01, -.84));
    sum += bright * exp(-dot(d, d) / (.55 + 1.3 * bright));
  }
  return sum;
}

// The slope a crater gives the ground at this point of the globe. Bowls of every size, flat-floored when large.
vec3 stars_craters(vec3 n, float cell, float seed, float fill) {
  vec3 at = n / cell, id = floor(at), slope = vec3(0.);
  for (float z = -1.; z < 2.; z++) for (float y = -1.; y < 2.; y++) for (float x = -1.; x < 2.; x++) {
    vec3 c = id + vec3(x, y, z), h = stars_hash(c + seed * 13.), g = (c + h) * cell;
    float far = length(g), pick = hash(vec2(h.x * 91. + seed, h.y * 57.));
    if (abs(far - 1.) > cell * .5 || pick > fill) continue;
    float r = cell * mix(.10, .66, pow(h.z, 3.5));
    vec3 away = n - g / far;
    float d = length(away) / r;
    if (d > 2.4) continue;
    float wall = pow(d, cell > .1 ? 6. : 2.4) * (1. - smoothstep(.84, 1.08, d)), skirt = smoothstep(.92, 1.16, d) * exp(-(d - 1.) * 3.) * .34;
    slope += away / max(length(away), 1e-4) * (wall - skirt) * mix(.15, 1., h.y * h.y);
  }
  return slope;
}
float stars_patch(vec2 m, vec2 at, vec2 size, float rough) { return 1. - smoothstep(.84, 1.08, length((m - at) / size) + rough); }
// A fresh crater throws bright dust for hundreds of kilometres.
float stars_rays(vec2 m, vec2 at, float size, float seed) {
  vec2 d = m - at;
  float r = length(d) / size, a = atan(d.y, d.x), beam = pow(noise(vec2(a * 5.1 + seed, seed)), 2.) * 1.2 + pow(noise(vec2(a * 13. + seed, 4.)), 4.) * 1.5;
  return exp(-r * r * 60.) * .8 + beam * exp(-r * mix(1.6, 6., noise(vec2(a * 7. + seed, 9.)))) * smoothstep(.02, .12, r) * (.6 + .6 * noise(d * 40.));
}
float stars_globe(vec2 m) {
  float tilt = -.55, r2 = min(dot(m, m), .9999);
  vec3 n = vec3(m, sqrt(1. - r2));
  m = mat2(cos(tilt), -sin(tilt), sin(tilt), cos(tilt)) * m;
  vec3 g = vec3(m, n.z);
  // The seas lie where they do on the real one.
  vec2 real = m;
  m += .10 * (vec2(stars_fine(m * 2.3), stars_fine(m * 2.3 + 9.)) - .5);
  float rough = (stars_fine(m * 5.) - .5) * 1.2 + (noise(m * 34.) - .5) * .16 + (noise(m * 71.) - .5) * .10, open = 1.;
  open *= 1. - stars_patch(m, vec2(-.27, .53), vec2(.36, .32), rough);
  open *= 1. - stars_patch(m, vec2(.27, .46), vec2(.22, .20), rough);
  open *= 1. - stars_patch(m, vec2(.46, .16), vec2(.30, .21), rough);
  open *= 1. - stars_patch(m, vec2(.82, .29), vec2(.09, .13), rough * .5);
  open *= 1. - stars_patch(m, vec2(.72, -.10), vec2(.17, .24), rough) * .9;
  open *= 1. - stars_patch(m, vec2(.54, -.27), vec2(.13, .13), rough) * .85;
  open *= 1. - stars_patch(m, vec2(-.70, .24), vec2(.27, .46), rough) * .95;
  open *= 1. - stars_patch(m, vec2(-.44, .06), vec2(.34, .24), rough) * .8;
  open *= 1. - stars_patch(m, vec2(-.56, -.38), vec2(.15, .16), rough) * .9;
  open *= 1. - stars_patch(m, vec2(-.24, -.30), vec2(.30, .24), rough) * .85;
  open *= 1. - stars_patch(m, vec2(.06, .82), vec2(.48, .07), rough * .8) * .7;
  open *= 1. - stars_patch(m, vec2(.05, .22), vec2(.16, .12), rough) * .7;
  float sea = 1. - open;
  float bright = mix(.86, .42, sea * (.75 + .5 * stars_fine(m * 6. + 31.))) * (.80 + .42 * stars_fine(m * 9. + 5.));
  bright += stars_rays(real, vec2(-.14, -.68), .85, 3.) * .30 + stars_rays(real, vec2(-.33, .17), .26, 8.) * .16 + stars_rays(real, vec2(-.61, .14), .16, 5.) * .14 + stars_rays(real, vec2(-.67, .40), .13, 11.) * .22;
  vec3 slope = vec3(0.);
  float cell = .52;
  for (float k = 0.; k < 7.; k++) { slope += stars_craters(g, cell, k, mix(.95, k < 3. ? .04 : .26, sea)) * (k < 1. ? .5 : .74); cell *= .54; }
  slope += (vec3(stars_fine(m * 12.), stars_fine(m * 12. + 9.), .5) - .5) * mix(1.7, .30, sea);
  slope.xy = mat2(cos(tilt), sin(tilt), -sin(tilt), cos(tilt)) * slope.xy;
  vec3 sun = normalize(vec3(.86, -.22, -.40));
  float high = dot(n, sun), lit = max(0., dot(normalize(n - slope * .42), sun));
  // Moon dust throws light straight back, so the disc stays flat and only the edge of night shows relief.
  float day = mix(lit / (lit + .30 * n.z + .10) * 1.28, lit * 1.25, .55) * smoothstep(-.10, .06, high + .10 * (lit - max(high, 0.)));
  return bright * day * .82 + bright * .055 * (.8 + .2 * n.z);
}
void main() {
  float px = 2. / uRes.y;
  vec2 p = (gl_FragCoord.xy / uRes * 2. - 1.) * vec2(1.05 * uRes.x / uRes.y, .835) + vec2(0., .285);
  vec3 river = stars_river(p);
  float dots = 0., thick = river.z;
  dots += stars_dots(p, .0036, 4., .9 * thick, px) * .30;
  dots += stars_dots(p, .0065, 1., .05 + .80 * thick, px) * .42;
  dots += stars_dots(p, .011, 2., .16 + .60 * thick, px) * .62;
  dots += stars_dots(p, .021, 3., .30 + .40 * thick, px);
  vec2 m = stars_moon(p);
  o = vec4(river.x, dots, length(m) < 1.02 ? stars_globe(m) : 0., .80 + .20 * river.y);
}`;

  const LIVE = PLACE + `
uniform sampler2D starsStill;
uniform vec4 uStarsNotes[${NOTES}], uStarsFall;
// The still picture is a little wider and higher than the frame, so the sky has something to turn into view.
vec2 stars_uv(vec2 p) { return vec2(p.x * uRes.y / uRes.x / 1.05, (p.y - .285) / .835) * .5 + .5; }
// Stars bright enough to see twinkle. The brightest swell with one part of the song each.
float stars_live(vec2 q, float cell, float seed, float fill, float size, float low) {
  vec2 at = q / cell, id = floor(at), c = id + seed * 41.;
  if (hash(c + 3.) > fill) return 0.;
  float big = hash(c + 29.), r = size * mix(.55, 1.6, big * big * big);
  float d = length(at - id - .2 - .6 * vec2(hash(c), hash(c + 71.))) * cell / r;
  if (d > 9.) return 0.;
  float shake = noise(vec2(uTime * (2. + 3. * big), c.x * 7. + c.y * 3.)) - .5;
  float own = size > .003 ? .65 + .9 * swell(floor(big * 97. * uThreads / 97.), 0.) : 1.;
  return (exp(-d * d) * 1.5 + .16 * exp(-d * .85) * smoothstep(9., 5., d)) * own * (1. + shake * mix(.35, 1.5, low));
}
float stars_segment(vec2 p, vec2 a, vec2 b) { vec2 d = b - a, q = p - a; return length(q - d * clamp(dot(q, d) / max(dot(d, d), 1e-6), 0., 1.)); }
float stars_ridge(float x) {
  float at = x * uRes.y / uRes.x;
  return .016 + .092 * smoothstep(-.28, -.95, at) + .022 * smoothstep(.6, 1., at) + .040 * (fbm(vec2(x * 2.3 + 5., 2.)) - .4);
}
void main() {
  vec2 p = place();
  float up = p.y - HORIZON, wide = uRes.x / uRes.y, px = 2. / uRes.y;
  if (up < -.08) { o = vec4(0.); return; }
  // The sky turns about a pole high over the figure, a quarter of a pixel in a second.
  float turn = .036 * sin(uTime * .006), disc = stars_disc(p), low = exp(-max(up, 0.) * 3.2);
  vec2 pole = vec2(-.12 * wide, .60), q = mat2(cos(turn), sin(turn), -sin(turn), cos(turn)) * (p - pole) + pole;
  vec4 sky = texture(starsStill, stars_uv(q));
  float clear = smoothstep(.0, .42, up), away = length(stars_moon(p)) - 1.;
  float glow = sky.g * mix(.25, 1., clear) + stars_live(q, .075, 1., .34, .0017, low) * .7 + stars_live(q + 3., .27, 2., .42, .0036, low);
  glow *= mix(.15, 1., clear) * smoothstep(-.02, .34, away);
  float light = sky.r * (.72 + .55 * uAir) * mix(.35, 1., clear) * mix(.55, 1., smoothstep(0., .6, away)) + .20 * low * low;
  // Quieter where the figure stands.
  light *= 1. - .40 * smoothstep(.75 * wide, .40 * wide, abs(p.x)) * smoothstep(.40, .10, p.y);
  // The glow comes from the lit side.
  light += (.10 * exp(-away * 8.) + .15 * exp(-away * 2.2)) * (.30 + .90 * smoothstep(-.7, 1., dot(normalize(stars_moon(p)), vec2(.97, -.24))));
  light = mix(light, texture(starsStill, stars_uv(p)).b, smoothstep(.5 * px / stars_size(), 0., away));   // A little past the edge, so no halo shows inside it.
  if (p.y > .05) for (int i = 0; i < ${NOTES}; i++) {
    vec4 n = uStarsNotes[i];
    if (n.z <= 0.) break;
    vec2 at = vec2(n.x * wide, n.y);
    float d = length(p - at), r = .0042 + .0030 * n.w;
    glow += n.z * (1.5 * exp(-d * d / (r * r)) + (.10 + .5 * n.w) * exp(-d / (r * 3.2)));
    if (i + 1 < ${NOTES} && uStarsNotes[i + 1].z > 0.) {
      vec4 b = uStarsNotes[i + 1];
      vec2 to = vec2(b.x * wide, b.y), way = normalize(at - to + 1e-5);
      float line = stars_segment(p, to + way * .022, at - way * .022);
      glow += .50 * min(n.z, b.z) * (1. - smoothstep(px * .4, px * 1.5, line));
    }
  }
  glow *= 1. - disc;   // The stars are behind the moon. A shooting star burns up in our own air, in front of it.
  if (p.y > .05 && uStarsFall.w > 0.) {
    vec2 from = vec2(uStarsFall.x * wide, uStarsFall.y), dir = vec2(cos(uStarsFall.z), sin(uStarsFall.z)), d = p - from;
    float age = uStarsFall.w, head = 1.15 * (1. - exp(-age * 1.9)), along = dot(d, dir), side = abs(dot(d, vec2(-dir.y, dir.x)));
    float tail = smoothstep(head - .50, head, along) * step(along, head), thin = mix(.0007, .0021, tail), spark = length(d - dir * head) / .0042;
    glow += (1.2 * tail * tail * exp(-side * side / (thin * thin)) + 1.6 * exp(-spark * spark) + .25 * exp(-spark * .5)) * (1. - smoothstep(.7, 1.5, age));
  }
  float deep = mix(sky.a, .80, max(disc, exp(-max(away, 0.) * 3.)));
  if (up < .24) {
    // Two lines of hills, and on the nearer one somebody with a telescope, to say how large all this is.
    float line = px * .6, behind = .030 + .10 * fbm(vec2(p.x * 1.3 + 21., 7.)) * smoothstep(-1.3, .5, p.x / wide), top = stars_ridge(p.x);
    float far = 1. - smoothstep(-line, line, up - behind), hill = 1. - smoothstep(-line, line, up - top), at = -.925 * wide;
    vec2 u = (p - vec2(at, HORIZON + stars_ridge(at) - .001)) / .052;
    if (abs(u.x) < .8 && u.y > -.2 && u.y < 1.7) {
      float body = min(stars_segment(u, vec2(-.52, 0.), vec2(-.45, .46)), stars_segment(u, vec2(-.34, 0.), vec2(-.42, .46))) - .040;
      body = min(body, min(stars_segment(u, vec2(-.43, .48), vec2(-.37, .78)) - .085, length(u - vec2(-.31, .97)) - .080));
      body = min(body, min(stars_segment(u, vec2(-.38, .76), vec2(-.10, .84)) - .030, stars_segment(u, vec2(-.14, .92), vec2(.36, 1.44)) - .058));
      body = min(body, min(stars_segment(u, vec2(.07, 1.08), vec2(-.12, 0.)), min(stars_segment(u, vec2(.07, 1.08), vec2(.10, 0.)), stars_segment(u, vec2(.07, 1.08), vec2(.31, 0.)))) - .020);
      hill = max(hill, 1. - smoothstep(-line, line, body * .052));
    }
    float open = (1. - far) * (1. - hill);
    light *= open;
    glow *= open;
    deep = mix(mix(deep, .20, far), 0., hill);
  }
  // Night falls faster than the stars come out, so sun and moon share the sky only for a moment.
  o = vec4(light, smoothstep(0., .6, uStars) / max(uStars, .001), glow, deep);
}`;

  // Every time a part is heard again after a long rest. Few enough that a shooting star stays an event.
  const REST = 14, APART = 9, known = new WeakMap();
  function returns(sound) {
    if (!known.has(sound)) {
      const all = sound.notes.flatMap((notes, part) => { let quiet = 0; return notes.filter(([start, length]) => { const back = start - quiet > REST; quiet = Math.max(quiet, start + length); return back; }).map(([start]) => ({at: start, seed: start + part})); }).sort((a, b) => a.at - b.at);
      known.set(sound, all.reduce((kept, r) => r.at - (kept.at(-1)?.at ?? -APART) < APART ? kept : [...kept, r], []));
    }
    return known.get(sound);
  }

  const paint = {
    cut: PLACE + `
vec3 stars_cut(vec3 back, Scene s, vec2 p) {
  float day = smoothstep(.03, .16, dot(uPal[0], vec3(.33))), up = p.y - HORIZON, disc = stars_disc(p), warm = clamp((s.deep - .80) * 5., -1., 1.), near = 1. - smoothstep(.0, .5, s.deep);
  vec3 high = mix(uPal[0] * .7 + uPal[1] * .20, uSky[2] * .30 + uPal[0] * .35, uRich), low = mix(uPal[1] * 1.1, uSky[1] * .16 + uSky[2] * .55, uRich);
  vec3 night = mix(low, high, smoothstep(0., .9, up));
  disc *= smoothstep(.45, .60, s.deep);   // The hills stand in front of the moon.
  // Cool in the arms and warm in the heart, by way of white, so two hues never meet as a muddy third.
  vec3 cool = mix(uPal[4], uPal[3], .15), gold = mix(uPal[5], uPal[3], .45), milk = mix(mix(uPal[3], uPal[5], .12) * .85, warm < 0. ? cool : gold, smoothstep(0., .8, abs(warm)));
  milk = mix(milk, mix(uPal[2], uPal[3], .15), smoothstep(.70, 1., warm));
  night += milk * s.light * .56;
  vec3 moon = uPal[3] * s.light * .85 + night * mix(.55, .96, day);   // By day the unlit side is only sky.
  vec3 col = mix(night, moon, disc) + mix(vec3(1.), milk, .35) * s.glow * 1.3;
  col = mix(col, uPal[0] * .25, near);
  return mix(back, col, s.cover);
}`,
    // A black sky, and the lights in it are points with nothing between them. The moon's edge is glass, bent in `far`, and glows here.
    lit: PLACE + `
vec3 stars_lit(vec3 col, Scene s, vec2 p, vec3 glow) {
  float disc = stars_disc(p) * smoothstep(.45, .60, s.deep), warm = clamp((s.deep - .80) * 5., -1., 1.), near = 1. - smoothstep(.0, .5, s.deep);
  vec3 arms = mix(uPal[4], hue(.62 + .1 * p.x), uRich), heart = mix(uPal[2], hue(.08 + .1 * p.x), uRich), milk = mix(arms, heart, smoothstep(-.7, .7, warm));
  vec3 night = uPal[0] * .20 + milk * s.light * s.light * .30 + glow * .05;
  night = mix(night, uPal[0] * .12 + glow * .03 + mix(arms, uPal[3], .55) * s.light * .30, disc) + mix(vec3(1.), milk, .30) * s.glow * 1.1;
  vec2 m = stars_moon(p);
  float rim = length(m) - 1., lit = smoothstep(-.15, .35, dot(m, vec2(.969, -.248)));
  night += mix(uPal[5], hue(.5 + .28 * p.x + .10 * p.y), uRich) * lit * smoothstep(.45, .60, s.deep) * (.32 * exp(-abs(rim) * 30.) + .10 * exp(-abs(rim) * 6.)) * (.8 + .4 * uAir);
  return mix(col, mix(night, uPal[0] * .10 + glow * .03, near), s.cover);
}`,
    // Noise cut into flat tones looks like camouflage, so a poster gets its own river and its own seas: few shapes, large and
    // smooth, in the same places. The night lies in rings around the moon.
    poster: PLACE + `
float stars_edge(float d) { float w = fwidth(d) * .75; return smoothstep(w, -w, d); }
float stars_join(float a, float b, float k) { float h = max(k - abs(a - b), 0.) / k; return min(a, b) - h * h * k * .25; }
vec3 stars_poster(vec3 back, Scene s, vec2 p) {
  float px = 1.5 / uRes.y, away = (length(stars_moon(p)) - 1.) * stars_size(), hills = smoothstep(.45, .60, s.deep), disc = stars_disc(p) * hills;
  vec3 dark = uPlanes[7], cream = uPal[3], hot = mix(uPal[2], hue(.72), uRich), sky = mix(dark, mix(uPal[4], uSky[2], uRich), mix(.20, .55, uRich));   // Figures wear the hue opposite this one.
  for (float k = 3.; k > 0.; k--) sky = mix(sky, mix(sky, hot, .065), 1. - smoothstep(-px, px, away - .15 * k * (1. + .15 * uLow)));
  vec2 d = p - vec2(-.58 * uRes.x / uRes.y, .06);
  float a = dot(d, vec2(.69, .72)), b = dot(d, vec2(-.72, .69)) + .08 * a * a;
  float wide = .12 + .15 * exp(-a * a / .35), wave = .020 * sin(a * 5.2 + 1.) + .010 * sin(a * 10.5 + step(0., b) * 2.);
  // Two dark lanes part the river: a long one down its middle, and one that leaves it toward the horizon.
  float lane = abs(b - .015 - .035 * sin(a * 4.2)) - (.010 + .034 * exp(-pow(a - .22, 2.) / .16) + .008 * sin(a * 7.));
  lane = stars_join(lane, max(abs(b - .30 * (a + .04) - .015) + .16 * (a + .10), -a - .62), .05);
  vec3 river = mix(sky, mix(sky, hot, .16), stars_edge(abs(b) - wide - wave));
  river = mix(river, mix(sky, hot, .36), stars_edge(abs(b) - wide * .68 - wave * .8));
  river = mix(river, mix(mix(sky, hot, .60), cream, .30), stars_edge((length(vec2((a - .04) / .52, (b + .01 + .5 * wave) / .135)) - 1.) * .13));
  vec3 col = mix(river, sky, stars_edge(lane) * stars_edge(abs(b) - wide - wave));
  vec2 m = stars_moon(p), u = vec2(dot(m, vec2(.969, -.248)), dot(m, vec2(.248, .969))), g = mat2(.853, .523, -.523, .853) * m;
  float seas = stars_join(length((g - vec2(-.30, .48)) / vec2(.40, .34)) * .36 - .36, length((g - vec2(-.60, .06)) / vec2(.28, .36)) * .3 - .3, .10);
  seas = min(seas, stars_join(stars_join(length(g - vec2(.27, .44)) - .21, length((g - vec2(.50, .12)) / vec2(.27, .20)) * .23 - .23, .08), length((g - vec2(.70, -.16)) / vec2(.15, .20)) * .17 - .17, .06));
  seas = min(min(seas, length((g - vec2(.82, .31)) / vec2(.08, .12)) * .1 - .1), length((g - vec2(-.24, -.34)) / vec2(.28, .20)) * .24 - .24);
  float sea = stars_edge(seas), night = sqrt(max(0., 1. - u.y * u.y));
  vec3 moon = mix(sky, hot, .30 - .09 * sea);
  moon = mix(moon, mix(mix(sky, hot, .55), cream, .25), stars_edge(.29 * night - u.x));
  moon = mix(moon, mix(cream, hot, .20 * sea), stars_edge(.41 * night - u.x));
  col = mix(mix(col, moon, disc), cream, smoothstep(.30, .60, s.glow));
  col = mix(col, mix(sky, dark, .8) * .6, 1. - hills);
  return mix(back, mix(col, dark * .22, smoothstep(.20, .10, s.deep)), s.cover);
}`,
    // The night is wash laid around everything that shines. Stars, moon and the river of stars are paper left dry.
    ink: PLACE + `
vec3 stars_ink(Scene s, vec2 p, float cloud, vec3 pigment) {
  float disc = stars_disc(p) * smoothstep(.45, .60, s.deep), near = 1. - smoothstep(.0, .5, s.deep), up = p.y - HORIZON;
  float wash = mix(mix(.85, 1.35, uRich), 2.3, smoothstep(.0, 1.3, up)) * (.62 + .76 * cloud) * exp(-2.4 * s.light);
  wash = mix(wash, .95 * (.7 + .6 * cloud) * exp(-9. * s.light), disc);
  // Half of it is one deep colour, so that it is night however many hues run through the wash.
  vec3 deep = mix(pigment, -log(clamp(uSky[2] * 1.6 + .02, .02, .9)) * .85, uRich);
  return mix(pigment, deep, .55) * mix(wash, 2.5 * (.8 + .4 * cloud), near) * (1. - min(1., s.glow * 1.3)) * s.cover;
}`,
    print: PLACE + `
vec3 stars_print(vec3 col, Scene s, vec2 p, vec3 paper, vec3 plate) {
  float disc = stars_disc(p) * smoothstep(.45, .60, s.deep), near = 1. - smoothstep(.0, .5, s.deep), up = p.y - HORIZON;
  // The plate alone would make a coloured sky. The drawing ink goes over it, and where the stars stand thick it lets the colour through.
  float day = smoothstep(.03, .16, dot(uPal[0], vec3(.33))), tone = mix(mix(.74, 1.02, smoothstep(0., .9, up)) - 1.05 * s.light, .90 - 5. * s.light, disc);
  vec3 ink = mix(uInk[0], plate, mix(.06, .55, day)), night = paper * mix(vec3(1.), plate, grains(clamp(.95 - 1.5 * s.light, 0., 1.)) * .85);
  night *= mix(vec3(1.), ink, grains(clamp(mix(tone, 1.1, near), 0., 1.1)) * .94);
  return mix(col, mix(night, paper, min(1., s.glow * 1.2)), s.cover);
}`,
  };

  Loom.scenes.stars = {
    about: 'A clear night with the Milky Way over dark hills and a huge crescent moon. The lead voice writes constellations note by note, and a shooting star falls when a part comes back after a long silence.',
    night: 1, still: STILL, glsl: LIVE, paint,
    // The crescent as two bent tubes: the moon's edge, and the line where its night begins. Both stop above the hills.
    far({aspect, sun}) {
      const x = 500 * sun[0], r = Math.min(300, 475 * aspect) * sun[2] / 0.72, y = -500 * (sun[1] + 0.12), {through} = Loom.pen;
      const curve = across => through(Array.from({length: 25}, (_, i) => { const a = 1.5 - 2.35 * i / 24, u = Math.cos(a) * across * r, v = Math.sin(a) * r; return [x + 0.969 * u + 0.248 * v, y + 0.248 * u - 0.969 * v]; }));
      return [{d: curve(1), role: 'farline', tier: 1}, {d: curve(0.41), role: 'farline', tier: 1, o: 0.45}];
    },
    numbers({sound, t, voice, aspect}) {
      const played = voice.flatMap(part => { const notes = sound.notes[part], end = sound.after(notes, t); return notes.slice(Math.max(0, end - NOTES * 2), end).map(n => [n, sound.place(part, n) ?? 0.5]); }).sort(([a], [b]) => b[0] - a[0]);
      // A tall screen has no room beside the moon, so the melody is written across the whole width above it.
      const stars = [], narrow = Loom.pen.ease(1.3, 0.6, aspect), spread = 0.40 + 0.36 * narrow, middle = -0.47 * (1 - narrow), high = 0.67 + 0.09 * narrow;
      for (const [[start, , , velocity], height] of played) {
        const age = t - start, last = stars.at(-1);
        if (age > 14 || stars.length === NOTES) break;
        if (last && last.start - start < 0.12) continue;   // Two voices on one beat are one star.
        const k = start * 0.1 + 0.1, sweep = Math.abs(k % 2 - 1) * 2 - 1, away = Loom.pen.ease(14, 6, age) * (1 - stars.length / NOTES);
        stars.push({start, at: [sweep * spread + middle + 0.05 * (Loom.pen.rand(start) - 0.5), high + (0.11 - 0.05 * narrow) * Math.sign((k + 2) % 2 - 1) + 0.28 * (height - 0.5) * (1 - 0.2 * narrow), Loom.pen.ease(0, 0.12, age) * away, Math.exp(-age * 1.6) * velocity / 127]});
      }
      const {at, seed} = returns(sound).findLast(r => r.at <= t) || {}, {rand} = Loom.pen;
      const fall = t - at < 1.6 ? [rand(seed) * 1.2 - 0.9, 0.96 - 0.15 * rand(seed + 3), -0.35 - 0.3 * rand(seed), t - at + 0.01] : [0, 0, 0, 0];
      return {uStarsNotes: Array.from({length: NOTES}, (_, i) => stars[i]?.at || [0, 0, 0, 0]).flat(), uStarsFall: fall};
    },
  };
})();
