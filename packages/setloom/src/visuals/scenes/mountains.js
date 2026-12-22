/* SPDX-License-Identifier: AGPL-3.0-only */
// A high range at first light. The land is a real height field, marched once for each window size.
// Distances are in kilometres. `x` runs across, `z` away from the viewer, and the main peak stands 9 km off.
(function () {
  // Peaks are placed by where they should stand in the picture: across, up, how far away, how wide, and the turn of their aretes.
  const PEAKS = [
    [-0.40, 0.80, 9.0, 5.6, 0.45], [-0.88, 0.30, 8.0, 3.2, 1.35], [-1.36, 0.48, 11.5, 5.2, 0.80], [-2.05, 0.46, 10.0, 4.6, 1.20],
    [0.10, 0.06, 7.4, 2.4, 1.10], [1.46, 0.40, 10.5, 4.6, 2.00], [1.02, 0.02, 9.0, 2.6, 2.20], [2.05, 0.52, 11.0, 5.0, 1.70],
  ];
  const f = v => Number(v).toFixed(4), LAND = `
const float mountains_EYE = -.26, mountains_F = 3.;   // Where the viewer's own level lies in the picture, and how long the lens is.
const vec4 mountains_peak[8] = vec4[8](${PEAKS.map(([x, y, z, r]) => `vec4(${f(x * z / 3)}, ${f(z)}, ${f((y + 0.26) * z / 3)}, ${f(r)})`).join(', ')});
const vec2 mountains_turn[8] = vec2[8](${PEAKS.map(p => `vec2(${f(Math.cos(p[4]))}, ${f(Math.sin(p[4]))})`).join(', ')});
// A tall screen is too narrow for the range, so the view turns toward the main peak, where the hut and the lanterns are.
float mountains_aside() { return .42 * smoothstep(1.4, .5, uRes.x / uRes.y); }
`;
  const aside = aspect => .42 * Loom.pen.ease(1.4, .5, aspect);
  const STILL = LAND + `
const float mountains_FLOOR = -1.1;
float mountains_noise(vec2 p) { return noise(p) * 2. - 1.; }
// The big shapes: placed peaks with three aretes each, and behind them range after range. Lesser spurs branch off all of them.
float mountains_mass(vec2 q) {
  float size = sqrt(q.y / 9.);
  vec2 s = q / size;
  float spurs = .17 * abs(mountains_noise(s * mat2(.8, .6, -.6, .8) * 1.35 + 7.)) + .06 * abs(mountains_noise(s * mat2(.6, -.8, .8, .6) * 3.1 + 2.)) + .022 * abs(mountains_noise(s * 6.7 + 11.)) + .012 * abs(mountains_noise(s * mat2(.8, .6, -.6, .8) * 14. + 11.));
  q += .26 * vec2(mountains_noise(q * 1.1 + 3.), mountains_noise(q * 1.1 + 17.));
  float h = mountains_FLOOR;
  for (int i = 0; i < 8; i++) {
    vec4 k = mountains_peak[i];
    vec2 d = q - k.xy;
    float r = length(d);
    if (r > k.w * 1.6) continue;
    vec2 u = d / max(r, 1e-3), three = vec2(u.x * (4. * u.x * u.x - 3.), u.y * (3. - 4. * u.y * u.y));
    float crest = sqrt(max(0., .5 - .5 * dot(three, mountains_turn[i])));
    float s = clamp(1. - r * (.72 + .55 * crest) / k.w, 0., 1.);
    h = max(h, mountains_FLOOR + (k.z - mountains_FLOOR) * pow(s, 1.42));
  }
  for (float i = 0.; i < 4.; i++) {
    float far = 15. * pow(1.52, i), at = q.x / far * 3.;
    if (abs(q.y - far) > far * .24) continue;
    float line = far + far * .07 * mountains_noise(vec2(at * 2.3, i * 9.));
    float ridge = 1. - abs(mountains_noise(vec2(at * (1.7 + .4 * i) + i * 13., i))), teeth = 1. - abs(mountains_noise(vec2(at * (4.6 + i) + i * 7., i + 40.)));
    float open = smoothstep(.0, 1.3, abs(at - .55)), up = -.15 + .105 * i + (.44 - .07 * i) * open + (.24 - .03 * i) * (ridge - .5) + .09 * (teeth - .5);
    float top = (up + .26) * far / 3.;
    h = max(h, mix(mountains_FLOOR, top, pow(clamp(1. - abs(q.y - line) / (far * .16), 0., 1.), 1.2)));
  }
  return h - (spurs - .06) * size * smoothstep(mountains_FLOOR, mountains_FLOOR + size, h);
}
// Couloirs that run down the slope, as water and avalanches cut them, with a sharp rib between each two. Value 0-1, then its slope.
vec3 mountains_gully(vec2 p, vec2 side) {
  vec2 cell = floor(p), f = p - cell, wave = vec2(0.);
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 at = vec2(x, y), id = cell + at, v = f - at - vec2(hash(id), hash(id + 57.));
    float a = dot(v, side) * 3.1416 + 6.2832 * hash(id + 91.);
    wave += vec2(cos(a), sin(a)) * max(0., exp(-2.2 * dot(v, v)) - .02);
  }
  float len = max(length(wave), 1e-3), c = wave.x / len, s = wave.y / len, k = smoothstep(0., .25, len);
  float a = sqrt(c * c + .006);
  return vec3(1. - a, c * s / a * 3.1416 * side) * k;
}
float mountains_hollow;   // How deep in a couloir the last place looked at lies, where snow gathers.
// Height and slope of the finished land. \`fine\` is how many sizes of gully to cut. With only a few of them the slope is that of the large faces.
vec3 mountains_land(vec2 q, float fine) {
  float r = length(q), size = sqrt(r / 9.), e = .010 * size, wide = .13 * size, h = mountains_mass(q);
  vec2 slope = fine < 5. ? vec2(0.) : vec2(mountains_mass(q + vec2(e, 0.)) - h, mountains_mass(q + vec2(0., e)) - h) / e;   // Only the light asks for it.
  // Water follows the lie of the land around it. On a crest the two sides cancel, so the couloirs fade out there and leave it sharp.
  float a = mountains_mass(q + vec2(0., wide)), b = mountains_mass(q + vec2(.866, -.5) * wide), c = mountains_mass(q - vec2(.866, .5) * wide);
  vec2 fall = vec2((b - c) / 1.732, (2. * a - b - c) / 3.) / wide;
  // Far ranges are larger and carry larger gullies, but not in full proportion, so that they still look far.
  vec2 m = 6. * vec2(q.x / sqrt(2. * (r + q.y)), sqrt(.5 * (r + q.y)));
  float amp = .24, freq = .95, high = smoothstep(mountains_FLOOR, mountains_FLOOR + 1.2 * size, h);
  mountains_hollow = 0.;
  for (float i = 0.; i < fine; i++) {
    float steep = length(fall);
    vec3 g = mountains_gully(m * freq, vec2(-fall.y, fall.x) / max(steep, 1e-3));
    float k = amp * high * smoothstep(.15, 1., steep);
    h += (g.x - .3) * k * size;
    mountains_hollow += (.36 - g.x) * smoothstep(.0, .9, steep) * exp2(-abs(i - 1.) * .7);
    slope += g.yz * k * freq;
    fall += g.yz * k * freq * .8;
    amp *= .39; freq *= 2.15;
  }
  return vec3(h, fine < 5. ? fall : slope);
}
void main() {
  vec2 p = place();
  o = vec4(0.);
  float rise = (p.y - mountains_EYE) / mountains_F, across = (p.x - mountains_aside()) / mountains_F, z = 3.2, dz = 0.;
  if (p.y > .95 || p.y < HORIZON - .02) return;
  vec3 land;
  bool hit = false;
  for (int i = 0; i < 900 && z < 72.; i++) {
    vec2 q = vec2(across * z, z);
    float gap = rise * z - mountains_mass(q), shell = .31 * sqrt(z / 9.);
    if (gap < shell) {
      gap = rise * z - mountains_land(q, 3.).x;
      if (gap < 0.) { hit = true; break; }
      // Never faster than the steepest rock falls away, or thin crests slip between two steps and the ridge frays.
      dz = max(gap * .2, .0005 * z);
    } else dz = max((gap - shell) * mix(.4, .24, smoothstep(.42, .58, abs(across))), .006 * z);   // Off to the sides a ray crosses the crests aslant, and they rise faster.
    z += dz;
  }
  if (!hit) return;
  // Step back to where the ray went in.
  float before = z - dz;
  for (int i = 0; i < 6; i++) { float mid = (before + z) * .5; if (rise * mid < mountains_land(vec2(across * mid, mid), 3.).x) z = mid; else before = mid; }
  vec3 at = vec3(across * z, rise * z, z);
  land = mountains_land(at.xz, 6.);
  vec3 n = normalize(vec3(-land.y, 1., -land.z));
  // The sun is drawn close, so its light fans out from where it stands and the slopes on both sides of it turn toward it.
  vec3 sun = normalize(vec3((1.7 - at.x) * .34, .40, .62));
  float facing = dot(n, sun), shade = 1., s = .05;
  for (int i = 0; i < 64 && facing > 0.; i++) { vec3 a = at + sun * s; shade = min(shade, 9. * (a.y - mountains_land(a.xz, 2.).x + .02) / s); s += .018 + s * .06; if (shade < 0.) break; }
  float direct = max(0., facing) * smoothstep(0., 1., shade);
  // Snow lies where it is high and not too steep, and longest in the couloirs. The ribs between them are bare rock.
  float snow = smoothstep(-.12, .22, n.y - .60 + .34 * mountains_hollow + .16 * smoothstep(-.4, 2.4, at.y));
  // What is not in the sun is lit by the sky.
  float sky = (.35 + .65 * n.y) * mix(.22, 1., snow);
  // How far the large face it belongs to turns toward the sun, for a look that cuts the mountain out of flat colour.
  vec2 face = mountains_land(at.xz, 2.).yz;
  o = vec4(direct * mix(.38, 1.25, snow) + .10 * sky, 1., .5 + .5 * dot(normalize(vec3(-face.x, 1., -face.y)), sun), z / 64.);
}`;
  // The finished land at a place in the picture: light, cover, how its face is turned, distance. Four looks half a pixel apart take the steps off the ridges.
  const ROCK = `
uniform sampler2D mountainsStill;
vec4 mountains_rock(vec2 p) {
  vec2 uv = (p * uRes.y / uRes + 1.) * .5, a = .5 / uRes, b = vec2(a.x, -a.y);
  return .25 * (texture(mountainsStill, uv + a) + texture(mountainsStill, uv - a) + texture(mountainsStill, uv + b) + texture(mountainsStill, uv - b));
}
`;
  // The ridges as a glass bender would follow them: across, up, traced from the finished land. How bright, then the points.
  const RIDGES = [
    [1.7, [-2.4, -.42], [-2, -.31], [-1.82, -.18], [-1.62, -.11], [-1.45, .05], [-1.29, .1], [-1.16, .16], [-1.05, .295], [-.93, .4], [-.8, .5], [-.71, .54], [-.62, .66], [-.51, .7], [-.43, .815], [-.378, .853], [-.31, .78], [-.2, .69], [-.09, .602], [.02, .515], [.11, .447], [.22, .31], [.33, .245], [.42, .133], [.49, .055], [.62, .03], [.7, -.02], [.77, -.05]],
    [1.2, [.77, -.05], [.89, .04], [1.04, .16], [1.15, .122], [1.24, .2], [1.38, .33], [1.467, .42], [1.54, .3], [1.65, .235]],
    [1, [1.65, .235], [1.8, .38], [1.93, .48], [2.05, .47], [2.4, .3]],
    [1.2, [-2.4, .3], [-2, .42], [-1.87, .28], [-1.73, .22], [-1.62, .3], [-1.5, .42], [-1.38, .47], [-1.29, .47], [-1.2, .378], [-1.13, .276], [-1.08, .24]],
    [.7, [-1.27, .45], [-1.2, .524], [-1.13, .455], [-1.02, .484], [-.9, .455], [-.87, .44]],
    [.7, [.36, .23], [.49, .25], [.58, .187], [.65, .167], [.71, .213], [.75, .176], [.87, .233], [.93, .278], [.98, .256], [1.11, .362], [1.18, .3], [1.27, .318], [1.39, .36]],
  ];
  // The sun is a tube as well, and ends where the land hides it. On a tall screen the peak cuts it in two.
  const skyline = x => Math.max(...RIDGES.flatMap(([, ...points]) => points.slice(1).map(([u, v], i) => { const [a, b] = points[i]; return x >= a && x <= u ? b + (v - b) * (x - a) / (u - a) : -1; })));
  function sunrise(aspect, sun) {
    const {n} = Loom.pen, arcs = [[]], r = n(500 * sun[2]);
    for (let i = 0; i <= 180; i++) {
      const a = i * Math.PI / 180, x = sun[0] - sun[2] * Math.cos(a), y = sun[1] - .47 + sun[2] * Math.sin(a);
      if (y > skyline(x - aside(aspect)) + .006) arcs.at(-1).push(`${n(x * 500)} ${n((y + .47) * -500)}`);
      else if (arcs.at(-1).length) arcs.push([]);
    }
    return arcs.filter(arc => arc.length > 1).map(arc => `M${arc[0]}A${r} ${r} 0 0 1 ${arc.at(-1)}`).join('');
  }
  // The way up runs along the left ridge of the main peak, a few steps below the crest where it is dark.
  const WAY = RIDGES[0].slice(5, 16).map(([x, y]) => [x + .016, y - .030]), LAMPS = 14;
  const steps = WAY.map(([x, y], i) => i ? Math.hypot(x - WAY[i - 1][0], y - WAY[i - 1][1]) : 0), whole = steps.reduce((a, b) => a + b);
  function along(k) {
    let left = Math.max(0, Math.min(1, k)) * whole, i = 1;
    while (i < WAY.length - 1 && left > steps[i]) left -= steps[i++];
    const [a, b] = [WAY[i - 1], WAY[i]], q = Math.min(1, left / steps[i]);
    return [a[0] + (b[0] - a[0]) * q, a[1] + (b[1] - a[1]) * q];
  }
  // Who carries a lantern: the parts that are heard through most of the song, the first to come in at the front.
  const teams = new WeakMap();
  function team(sound) {
    if (!teams.has(sound)) teams.set(sound, sound.notes.map((notes, part) => ({part, notes, heard: new Set(notes.map(n => n[0] >> 3)).size})).filter(p => p.heard).sort((a, b) => b.heard - a.heard).slice(0, LAMPS).sort((a, b) => a.notes[0][0] - b.notes[0][0]).map(p => p.part));
    return teams.get(sound);
  }

  Loom.scenes.mountains = {
    about: 'A high range at sunrise, ridge behind ridge, with mist in the valleys and a hut below the summit. The mist thickens with the air of the song, the lead voice brings the light down from the summits, and up to fourteen parts each carry a lantern up the ridge that burns while they play.',
    still: STILL,
    glsl: LAND + ROCK + `uniform vec4 uMountainsLanterns[${LAMPS}];   // Where each one is and how brightly it burns.
void main() {
  vec2 p = place();
  o = vec4(0., 0., 0., 1.);
  if (p.y > .95 || p.y < HORIZON - .02) return;
  vec4 s = mountains_rock(p);
  float fine = 1.5 / uRes.y;
  vec2 sun = p - sunAt();
  p.x -= mountains_aside();   // From here on, places are those of the land.
  // One small hut on the shoulder of the main peak says how large everything else is.
  vec2 h = p - vec2(-.728, .529);
  if (abs(h.x) < .04 && abs(h.y) < .05) {
    float wall = max(abs(h.x) - .0125, abs(h.y - .006) - .012), roof = max(.80 * h.y + .60 * abs(h.x) - .0245, .014 - h.y), pipe = max(abs(h.x - .008) - .0018, abs(h.y - .026) - .008);
    float hut = smoothstep(fine, -fine, min(min(wall, roof), pipe)), pane = smoothstep(fine, -fine, max(abs(h.x + .002) - .0036, abs(h.y - .008) - .0036));
    s = mix(s, vec4(0., 1., 0., 8. / 64.), hut);
    o.b = pane;
  }
  if (s.g < .002) return;
  float z = s.a / s.g * 64., up = p.y - mountains_EYE, far = log2(z / 7.), drift = uBars * .035;
  float glare = exp(-dot(sun, sun) * 1.1);
  // Mist lies in every valley. Its surface is higher the further off it is, and heaves slowly.
  float swirl = fbm(vec2(p.x * 1.25 / (1. + .25 * far) + drift + far * .7, p.y * 3.4 - drift * .3 + far * 1.1));
  float wisp = fbm(vec2(p.x * 3.6 - drift * 1.6 + swirl * 1.4, p.y * 9. + far * .9 + swirl * 2.));
  float top = .02 + .13 * far + .85 * (swirl - .5) + .30 * (wisp - .5) + .20 * uAir + .9 * (1. - uMountains);   // It comes out of the mist as it arrives.
  float mist = smoothstep(.26, -.22, up - top);
  // Clear air takes a little of everything that is far away, but only mist takes all of it.
  float haze = min(.90, 1. - exp(-(z - 5.) / 17. * (.55 + .9 * exp(-max(0., up) * 2.2))));
  float deep = 1. - (1. - haze) * (1. - mist);
  // The first light is on the summits. The voice brings it down into the valleys.
  float line = mix(.62, -.02, uVoice), first = mix(.62, 1.12, smoothstep(line - .28, line + .22, p.y));
  float light = s.r * first / s.g * (1. - mist) + .35 * deep * glare;
  if (p.x > -1.4 && p.x < -.3) for (int i = 0; i < ${LAMPS}; i++) {
    vec4 l = uMountainsLanterns[i];
    float d = length(p - l.xy);
    if (l.z > .01 && d < .06) o.b = max(o.b, l.z * (smoothstep(.0034 + fine, .0034 - fine, d) + .28 * exp(-d * d * 12000.) + .10 * exp(-d * 80.) * smoothstep(.06, .03, d)));
  }
  o = vec4(light, s.g, o.b * (1. - .6 * mist), deep);
}`,
    paint: {
      // A lantern is a flame, so it keeps the warm end of the palette whatever colour the sun has.
      cut: `
vec3 mountains_cut(vec3 back, Scene s, vec2 p) {
  float glow = s.glow;
  s.glow = 0.;
  return plain_cut(back, s, p) + mix(mix(uPal[5], uPal[3], .5), mix(uSky[0], uPal[3], .35), uRich) * glow * 1.5;
}`,
      // The sun is one great arc of glass behind the range, and the snow catches the colour of the tubes above it.
      lit: `
vec3 mountains_lit(vec3 col, Scene s, vec2 p, vec3 glow) {
  vec3 gas = mix(uPal[5], hue(.5 + .28 * p.x + .10 * p.y), uRich);
  float off = length(p - sunAt()) - RADIUS, near = .20 * exp(-abs(off) * 26.) + .085 * exp(-abs(off) * 5.) + .030 * smoothstep(.01, -.01, off);
  col += gas * near * (.8 + .5 * uVoice) * uMountains * (1. - s.cover);
  return plain_lit(col, s, p, glow) + gas * s.light * s.cover * (1. - .7 * s.deep) * .17;
}`,
      // A poster is a few large shapes, so each mountain is cut from three flat tones by the way its faces turn.
      poster: ROCK + `
vec3 mountains_poster(vec3 back, Scene s, vec2 p) {
  vec4 land = mountains_rock(p);
  float far = log2(max(land.a / max(land.g, .01) * 64., 4.) / 5.) / 3.5, ridge = floor(far * 6.) / 6., px = 1.5 / uRes.y, face = land.b / max(land.g, .01), w = fwidth(face) + .003;
  vec3 near = uPlanes[7], pale = uPlanes[2], body = mix(near, pale, ridge * .80);
  body = mix(body, mix(near, pale, ridge * .80 + .15), smoothstep(.47 - w, .47 + w, face));
  float line = .77 - .05 * uVoice + .12 * ridge;
  body = mix(body, uPlanes[6], smoothstep(line - w, line + w, face) * (.82 - .35 * ridge));
  for (float i = 0.; i < 2.; i++) {
    float bank = -.36 + 1.1 * (1. - uMountains) + .16 * i + .30 * ridge + .06 * uAir + .15 * noise(vec2(p.x * (1.5 + i) + uBars * (.05 - .08 * i) + ridge * 23., i * 5. + ridge * 9.));
    body = mix(body, mix(near, pale, .42 + .30 * (1. - i) + .2 * ridge), smoothstep(px, -px, p.y - bank));
    if (p.y < bank) break;
  }
  return mix(mix(back, body, smoothstep(.3, .7, s.cover)), uPlanes[6], smoothstep(.36, .5, s.glow));
}`,
      // Mist is bare paper, so a wash is darkest along the crest and runs out below it. The texture strokes follow the couloirs.
      ink: ROCK + `
vec3 mountains_ink(Scene s, vec2 p, float cloud, vec3 pigment) {
  vec4 land = mountains_rock(p);
  float near = 1. - s.deep, close = smoothstep(.25, .80, near), bare = min(1., 9. * land.r / max(land.g, .01));
  float grit = noise(p * vec2(150., 95.)) * .6 + noise(p * vec2(330., 210.)) * .4, stroke = smoothstep(.62, .10, bare + .22 * (grit - .5));
  float wash = 1.6 * pow(near, 1.2) * (.65 + .7 * cloud) * mix(1., mix(.38, 1.5, stroke), close) * (1. - .92 * smoothstep(0., .7, s.light));
  // A figure is painted with the same ink, so the brush holds less of it low down, where figures stand.
  wash *= mix(mix(.34, 1., smoothstep(-.05, .50, p.y)), mix(.72, 1.15, smoothstep(-.1, .5, p.y)), uRich);
  // The sun is never painted. A pale wash is laid around it and the paper left bare is the light.
  float off = length(p - sunAt()) - RADIUS + .012 * (cloud - .5);
  float sky = smoothstep(-.004, .010, off) * (.10 + .42 * exp(-max(off, 0.) * 2.6)) * (.45 + 1.1 * cloud) * smoothstep(-.3, .35, p.y) * uMountains;
  return pigment * (s.cover * wash * (1. - s.glow) + (1. - s.cover) * sky * mix(.42, .62, uRich));
}`,
    },
    numbers({sound, t}) {
      const out = new Array(LAMPS * 4).fill(0), parts = team(sound), gone = t / sound.score.duration;
      // They walk all through the song. The first of them reaches the summit as it ends.
      parts.forEach((part, i) => out.splice(i * 4, 4, ...along(1 - .16 * (1 - gone) - .84 * (i + .75 * Loom.pen.rand(part + 5)) / LAMPS), Loom.pen.ease(0, .12, Loom.pen.present(sound, part, t, 1.6, .5)) * sound.weight[part], 0));
      return {uMountainsLanterns: out};
    },
    far: ({aspect, sun}) => [
      {d: sunrise(aspect, sun), role: 'farline', tier: 1, o: 2.1},
      ...RIDGES.map(([o, ...points]) => ({d: Loom.pen.through(points.map(([x, y]) => [(x + aside(aspect)) * 500, (y + .47) * -500])), role: 'farline', tier: 1, o})),
    ],
  };
})();
