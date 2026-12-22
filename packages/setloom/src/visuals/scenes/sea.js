/* SPDX-License-Identifier: AGPL-3.0-only */
// An open sea with the sun half sunk in it, seen from wet sand. The water is a real surface: a ray through each pixel
// meets the swell, and what it shows is whatever part of the sky its slope mirrors. Breakers stand in front of that.
(function () {
  const TOP = -0.05, EYE = 3, LENS = 2.2;   // Height of the sea's own horizon in the frame, of the eye over the water in metres, and the focal length.
  // The sun of a neon sign is a stack of slabs, from the water up. The gaps between them widen toward the water.
  const SUN = [0.01, 0.72], SLABS = [[-0.012, 0.030], [0.078, 0.140], [0.176, 0.262], [0.290, 0.73]];
  const f = v => Number.isInteger(v) ? v + '.' : String(v);
  const WATER = `
const float seaTop = ${f(TOP)}, seaEye = ${f(EYE)}, seaLens = ${f(LENS)};
`;

  // The upper part holds the sky: how much light a cloud holds, how much it hides, and the headland with the lighthouse.
  // The part under the sea's horizon holds a tile of foam, which is a net of torn cells.
  const STILL = WATER + `
float seaCloud(vec2 p) {
  float up = p.y - seaTop;
  // A deck of cloud seen from below, so its streets run together toward the horizon.
  vec2 deck = vec2((p.x - sunAt().x) / (up + .34), 1.6 / (up + .34));
  deck += (fbm(deck * 1.1 + 4.) - .5) * 1.1;
  float high = smoothstep(.50, .86, fbm(deck * vec2(1.5, 2.1) + 11.)) * smoothstep(.30, 1.05, up + .12 * abs(p.x - sunAt().x));
  // Long bars low over the water.
  float bars = fbm(vec2(p.x * 1.15 + 3.7, up * 15. + .7 * fbm(p * 2.3)) + 20.);
  bars = smoothstep(.52, .74, bars) * smoothstep(.02, .10, up) * smoothstep(.46, .16, up);
  return max(high * .9, bars);
}
float seaCells(vec2 p, vec2 wrap) {
  vec2 i = floor(p), at = p - i;
  float d = 9.;
  for (int y = -1; y < 2; y++) for (int x = -1; x < 2; x++) {
    vec2 c = vec2(x, y), k = mod(i + c, wrap), q = c + vec2(hash(k + 3.), hash(k + 41.)) - at;
    d = min(d, dot(q, q));
  }
  return sqrt(d);
}
// Noise that repeats after so many cells, so the tile has no edge.
float seaWrap(vec2 p, float wrap) {
  vec2 i = floor(p), k = p - i; k = k * k * (3. - 2. * k);
  return mix(mix(hash(mod(i, wrap)), hash(mod(i + vec2(1, 0), wrap)), k.x), mix(hash(mod(i + vec2(0, 1), wrap)), hash(mod(i + 1., wrap)), k.x), k.y);
}
void main() {
  vec2 p = place(), uv = gl_FragCoord.xy / uRes;
  if (p.y < seaTop - .03) {
    vec2 q = uv / vec2(1., .46), bend = vec2(seaWrap(q * 7., 7.), seaWrap(q * 7. + 3.3, 7.)) + .5 * vec2(seaWrap(q * 19., 19.), seaWrap(q * 19. + 7.7, 19.)) - .75;
    // Far from the middle of every cell there is foam: as it thins, the holes grow until only the corners are left.
    float a = seaCells(q * vec2(26., 14.) + bend * 1.3, vec2(26., 14.)), b = seaCells(q * vec2(71., 37.) + bend * 2.2, vec2(71., 37.));
    o = vec4(clamp(a * .62 + b * .42, 0., 1.), b, 0., 1.);
    return;
  }
  float cloud = seaCloud(p), lit = 0.;
  vec2 to = sunAt() + vec2(0., -.1) - p, stride = normalize(to) * .016;
  for (float k = 1.; k < 7.; k++) lit += seaCloud(p + stride * k) * .5;
  float near = exp(-max(0., length(p - sunAt()) - RADIUS) * 1.5);
  o = vec4((.12 + 1.1 * exp(-lit * 1.5)) * mix(.25, 1., near), cloud, 0., 0.);
  // A headland lies far off on the left. The frame's own edge places it, so a narrow screen keeps it.
  float wide = uRes.x / uRes.y, x = (p.x + wide) / (.36 * wide), up = p.y - seaTop, px = 2. / uRes.y;
  float land = .088 * (1. - smoothstep(.0, 1.02, x + .05 * fbm(vec2(x * 7., 3.)))) + .030 * smoothstep(1.02, .93, x) + .020 * (fbm(vec2(x * 5., 1.)) - .5) * smoothstep(1., .7, x) - .012 * smoothstep(.98, 1.04, x);
  float cape = smoothstep(px, -px, up - land);
  // The lighthouse is the smallest thing in the picture and the only one with a known size.
  vec2 t = vec2((x - .93) * .36 * wide, up - .028);
  float tower = smoothstep(px, -px, max(abs(t.x) - mix(.0042, .0026, t.y / .036), abs(t.y - .018) - .018));
  tower = max(tower, smoothstep(px, -px, max(abs(t.x) - .0040, abs(t.y - .0365) - .0012)));
  tower = max(tower, smoothstep(px, -px, max(abs(t.x) - .0024 * smoothstep(.049, .043, t.y), abs(t.y - .042) - .006)));
  o.b = max(cape, tower);
  o.a = .5 * smoothstep(.02, .0, land - up) * fbm(vec2(x * 30., up * 60.));
}`;

  const GLSL = WATER + `
uniform sampler2D seaStill;
uniform vec4 uSeaRollers[2], uSeaGlints[20], uSeaTide;
float seaFine;   // Metres of water behind one pixel, along the view.
vec2 seaUv(vec2 p) { return vec2(p.x * uRes.y / uRes.x + 1., p.y + 1.) * .5; }
// One swell with sharp crests and long troughs: its height and slope. A swell shorter than a few pixels fades out.
vec3 seaSwell(vec2 at, vec2 k, float speed, float high) {
  float a = dot(k, at) + speed * uTime, e = exp(sin(a) - 1.) * 2. * high * exp(-pow(seaFine * length(k) * .5, 2.));
  return vec3(e, e * cos(a) * k);
}
vec3 seaRoll(vec2 at, float lift) {
  at += vec2(3.1 * sin(at.y * .041 + 1.), 2.6 * sin(at.x * .067) + 1.7 * sin(at.x * .151 + at.y * .03 + 2.));
  vec3 h = seaSwell(at, vec2(.030, .235), 1.02, .46) + seaSwell(at, vec2(-.19, .36), 1.36, .24) + seaSwell(at, vec2(.36, .52), 1.70, .12);
  h.x -= .77 * .5;
  return h * lift;
}
// Wind waves close by: short crests from all sides of the wind that pinch, cross and slide through each other.
vec2 seaChop(vec2 at) {
  vec2 sum = vec2(0.), k = vec2(.55, 2.3);
  float bend = 5. * noise(at * vec2(.23, .31) + uTime * .06), a = .085;
  for (float i = 0.; i < 5.; i++) {
    float size = length(k), s = dot(k, at) + sqrt(size) * 2.4 * uTime + bend * (1. + .5 * i);
    sum += k / size * cos(s + .6 * cos(s)) * a * exp(-pow(seaFine * size * .42, 2.));
    k = mat2(.62, i < 2.5 ? -1.24 : 1.20, i < 2.5 ? 1.24 : -1.20, .62) * k * 1.10;
    if (k.y < 0.) k = -k;
    a *= .93;
  }
  return sum;
}
// How bright the sky is at a point of the picture, for the water to mirror. Rough water sees the sun with a soft edge.
float seaSky(vec2 q, float soft) {
  float up = max(q.y - seaTop, 0.), disc = 1. - smoothstep(-soft, soft, length(q - sunAt()) - RADIUS);
  float air = .30 * exp(-up * 1.7) * (.45 + .55 * exp(-abs(q.x - sunAt().x) * .7));
  return mix(air, 1. - .22 * smoothstep(0., .7, up), disc);
}
// Ripples for a pixel this far away. Their cells keep pace with the pixels, twice as wide and four times as long
// for each doubling of the distance, so they are flecks close by and never turn into noise far off.
vec2 seaRipple(vec2 at, float z) {
  float l = log2(z), i = floor(l), k = l - i;
  vec2 sum = vec2(0.);
  for (float j = 0.; j < 2.; j++) {
    float s = exp2(i + j);
    vec2 q = at / vec2(s * .0085, s * s * .00075);
    // Turned a different way each, so that no fleck shows the square cell it came from.
    vec2 n = vec2(noise(mat2(.8, .6, -.6, .8) * q + vec2(uTime * .9, uTime * .5)), noise(mat2(.36, -.25, .31, .42) * q + vec2(17. - uTime * .7, uTime * .8)));
    sum += (n - .5) * (j < .5 ? 1. - k : k);
  }
  return sum;
}
// White water: round heads with dark creases between them.
float seaBoil(vec2 q) {
  float v = 0., a = .54;
  for (int i = 0; i < 4; i++) { float n = noise(q) * 2. - 1.; v += a * n * n * 1.7; q = mat2(1.5, 1.2, -1.2, 1.5) * q + vec2(5.3, uTime * .25); a *= .42; }
  return v;
}
// Foam stands against the light: pale and cool where the sun only shines through it, and burning along its rims.
vec4 seaFoam(float sun, float deep) { sun = clamp(sun, 0., 1.); return vec4(.10 + .87 * pow(sun, 1.4), 1., .04 + .14 * smoothstep(.0, .45, sun) * (1. - .6 * sun), deep); }
void seaRoller(inout vec4 o, vec2 p, vec4 r) {
  float depth = r.x, grow = r.y, side = r.w, px = 2. / uRes.y;
  float peak = side > 0. ? pow(clamp((p.x + .35) / 2.1, 0., 1.4), 1.5) * 1.1 : pow(clamp((.25 - p.x) / 2.1, 0., 1.4), 1.5) * .8, x = p.x * depth / seaLens;
  depth += 1.1 * sin(x * .13 + side) + .5 * sin(x * .31 + side * 2.);
  float high = 5.2 * grow * (.26 + .74 * peak) * (1. + .07 * sin(x * .27 + side * 7.) + .03 * sin(x * .71 + side * 3.)), base = seaTop - seaLens * (seaEye + .5 * smoothstep(.4, .7, r.z) * (.2 + .3 * sin(x * .7 + side * 2.))) / depth, top = base + seaLens * high / depth;
  o.r *= 1. - .55 * smoothstep(.0, .5, grow) * exp(-abs(base - p.y) * 50.);
  if (grow <= 0. || p.y < base - .02 || p.y > top + .16) return;
  // It turns over first where it is highest, and the fall runs along the crest from there.
  float curl = clamp((r.z + .26 * (peak - .8)) * 1.6, 0., 1.6), fallen = smoothstep(.75, 1.45, curl);
  float metre = depth / seaLens, m = (p.y - top) * metre, v = clamp(1. + m / max(high, .01), 0., 1.);
  vec2 q = vec2(x * 1.15 + 3. * side, (p.y - base) * metre * 1.35 + uTime * .22 * curl);
  float boil = seaBoil(q), relief = boil - seaBoil(q + vec2(.05, .20) * sign(sunAt().x - p.x + .001)), torn = boil * .75 + .25 * noise(q * 5.);
  // The face is drawn up into the crest: flat water below, then steep, then thin enough for the sun to shine through.
  float bend = x * .7 - v * v * .22 * high * sign(side), pull = noise(vec2(bend, v * 1.3 - uTime * .4)) * .45 + noise(vec2(bend * 3.7, v * 1.6 - uTime * .7)) * .33 + noise(vec2(bend * 11., v * 2.4 - uTime)) * .22;
  float near = exp(-abs(p.x - sunAt().x) * .6), rim = exp(m * 7.) * near;
  float light = seaSky(vec2(p.x, seaTop + .10 + 1.5 * v + .7 * (pull - .5)), .35) * mix(.62, .22, smoothstep(0., .6, v));
  float through = smoothstep(.25, 1., v) * near * smoothstep(.22, .72, pull) * smoothstep(.15, .6, grow) * mix(.40, 1., smoothstep(.0, .45, peak));
  vec4 wave = vec4(light + .5 * rim * smoothstep(.3, .6, pull), 1., .42 * through, clamp(depth / 150., 0., .8));
  // The lip pitches forward and comes down as a torn curtain, with a dark hollow under it.
  float edge = 1. - pow(smoothstep(0., 1.05, curl), 1.6) * 1.12, sheet = v - edge + (torn - .42) * .34 * smoothstep(0., .3, curl);
  float foam = smoothstep(-.03, .07, sheet) * smoothstep(.02, .10, curl);
  wave.r *= 1. - .7 * smoothstep(-.35, .0, sheet) * smoothstep(.1, .4, curl);
  vec2 fall = vec2(x + .25 * m * sign(side), m * .42 + uTime * .8);
  float drop = noise(fall * 2.1 + boil) * .42 + noise(fall * vec2(7., 5.) + boil * 2.) * .34 + noise(fall * vec2(19., 11.)) * .24, blaze = exp(min(m, 0.) * 2.6) * (.35 + .65 * near);
  float veil = .16 + .50 * smoothstep(.30, .80, drop) * (.4 + .6 * v) + .22 * smoothstep(.12, .0, sheet), lump = .22 + .75 * relief + .35 * (boil - .25) + .30 * v * v;
  vec4 white = seaFoam(mix(veil, lump, fallen) + .62 * blaze * smoothstep(.12, .6, mix(drop, boil, fallen)), wave.a);
  // The sheet is still clear water where it leaves the crest, and only turns white on its way down.
  float glass = smoothstep(.12, .75, (v - edge) / max(1. - edge, .05)) * (1. - fallen);
  wave = mix(wave, mix(white, vec4(.10 + .30 * smoothstep(.4, .7, pull) + .6 * rim, 1., .10 + .34 * smoothstep(.25, .75, pull) * near, wave.a), glass * .85), foam);
  // The fall throws water up from its foot.
  float foot = smoothstep(.10, -.10, (p.y - base) * metre - (1.1 + 1.4 * torn) * high * .32 * smoothstep(.75, 1.15, curl)) * smoothstep(.75, 1., curl);
  wave = mix(wave, seaFoam(.42 + .8 * relief + .4 * (boil - .3), wave.a), foot * (1. - fallen));
  float crown = (torn - .26) * (.5 + .35 * fallen) * smoothstep(.1, .6, curl) * (.35 + .65 * grow);
  float inside = smoothstep(px * metre, -px * metre * (1. + 6. * curl), m - max(crown, 0.)) * smoothstep(0., mix(.16, .03, fallen), v - (torn - .2) * .05 * fallen);
  o = mix(o, wave, inside * smoothstep(0., .12, grow));
  // Spray torn off the crest hangs in the light.
  float air = max(m, 0.), mist = smoothstep(.15, .9, curl) * smoothstep(.15, .7, grow) * exp(-air * 1.1) * smoothstep(.34, .95, fbm(vec2(x * .7 - uTime * .35, p.y * metre * .7 - uTime * .22)) + .40 * exp(-air * 2.2));
  o = mix(o, vec4(.92, max(o.g, .7), .05 * near, .5), mist * .7 * (1. - inside) * smoothstep(-.4, -.1, m));
}
void main() {
  // The tide brings the scene in: the water rises out of the shore, and the sky comes up behind it without being stretched.
  vec2 p = place(), high = vec2(p.x, seaTop + p.y - mix(HORIZON, seaTop, uSea));
  p.y = HORIZON + (p.y - HORIZON) / max(uSea, .02);
  float px = 2. / uRes.y, down = seaTop - p.y, wide = uRes.x / uRes.y;
  o = vec4(0.);
  if (down < 0.) {
    vec4 s = texture(seaStill, seaUv(high + vec2(.03 * sin(uTime * .011), 0.))), land = texture(seaStill, seaUv(high));
    s.g *= 1. - smoothstep(.8, 1., high.y) * smoothstep(0., .1, 1. - uSea);
    down = -(high.y - seaTop);
    float haze = exp(down * 16.) * (.30 + .45 * uAir);
    o = vec4(s.r, s.g * .85, 0., .62);
    o = mix(o, vec4(.35, max(o.g, haze), 0., 1.), haze * (1. - o.g));
    o = mix(o, vec4(land.a * .3, 1., 0., .52 + .35 * exp(down * 30.)), land.b);
  } else {
    float flat_ = seaEye * seaLens / max(down, px * .25);
    seaFine = flat_ * flat_ / (seaEye * seaLens) * px;
    // Each part of the song has its own lane of water, and what it plays rolls in from the horizon.
    float lane = texture(uEnergy, vec2(.5 + .42 * p.x / wide, clamp((flat_ - 15.) / 90., .01, .99))).g;
    float lift = (.55 + .5 * lane + .5 * uSeaTide.x) * smoothstep(14., 30., flat_), z = flat_;
    vec3 h = vec3(0.);
    if (flat_ < 700.) {
      // The first water the ray meets lies between the highest crest and the lowest trough, so a few steps find it.
      float a = (seaEye - .75 * lift) * seaLens / down, step_ = (1.25 * lift * seaLens / down) / 9., gap = 0., was = 1.;
      z = a;
      for (int k = 0; k < 10; k++) {
        h = seaRoll(vec2(p.x * z / seaLens, z), lift);
        gap = seaEye - down * z / seaLens - h.x;
        if (gap < 0.) break;
        was = gap; z += step_;
      }
      if (gap < 0.) { z -= step_ * gap / (gap - was); h = seaRoll(vec2(p.x * z / seaLens, z), lift); }
    }
    vec2 at = vec2(p.x * z / seaLens, z), fleck = seaRipple(at, z);
    float far = smoothstep(20., 300., z);
    vec2 slope = h.yz + fleck * mix(vec2(.10, .16), vec2(.05, .07), far) + (z < 160. ? seaChop(at) : vec2(0.));
    vec3 eye = normalize(vec3(p.x, -down, seaLens)), up = normalize(vec3(-slope.x, 1., -slope.y)), to = reflect(eye, up);
    vec2 seen = vec2(to.x, abs(to.y)) / max(to.z, .05) * seaLens + vec2(0., seaTop);
    float glance = pow(1. - max(0., -dot(eye, up)), 5.5), sky = seaSky(seen, mix(.26, .30, far));
    float light = sky * mix(.14, 1., glance) * (1. + .25 * uVoice);
    // Thin crests let the sun through.
    float crest = smoothstep(.15, .75, h.x) * exp(-abs(p.x - sunAt().x) * .8);
    o = vec4(light, 1., .16 * crest * (1. - far), 1. - exp(-max(0., z - 14.) / 130.));
    // Foam the last breakers left behind, torn into a net and thinning as it ages.
    if (z < 38.) {
      vec2 tile = vec2(at.x / (13.5 * wide), at.y / 36. + uTime * .006);
      float net = texture(seaStill, vec2(fract(tile.x), fract(tile.y) * .455 + .0005)).r;
      float patch_ = noise(at * vec2(.13, .11) + uTime * .03) * .65 + noise(at * vec2(.5, .3) - uTime * .02) * .35, left = smoothstep(40., 15., z);
      float need = 1.12 - .42 * left - .75 * (patch_ - .40), foam = smoothstep(need, need + .22, net) * smoothstep(38., 24., z);
      o = mix(o, seaFoam(.30 + .5 * sky, o.a), foam * .85);
    }
  }
  seaRoller(o, p, uSeaRollers[0]);
  seaRoller(o, p, uSeaRollers[1]);
  // The last of each wave runs up the sand in overlapping tongues, and draws back thin.
  float shore = p.y - HORIZON;
  if (shore < .12) {
    float run = uSeaTide.y, bend = p.x * 1.9 + 1.8 * noise(vec2(p.x * .9, uSeaTide.z)) + uSeaTide.z;
    float reach = .060 - (.024 + .024 * pow(abs(sin(bend)), .55)) * run - .008 * pow(abs(sin(p.x * 3.1 + 2. * sin(p.x * 1.3))), .6) + .0025 * noise(vec2(p.x * 46., 2.));
    float in_ = shore - reach, soft = px * 1.5;
    float sand = seaSky(vec2(p.x, seaTop + .34 + shore), .45) * (.46 + .34 * noise(vec2(p.x * 1.6, shore * 110.)) * noise(vec2(p.x * 5. + 9., shore * 260.)) + .10 * noise(vec2(p.x * 2.3, 6.)));
    float net = texture(seaStill, vec2(fract(p.x * .23), fract((shore - reach) * 1.7) * .455 + .0005)).r;
    float lace = exp(-max(in_, 0.) * 46.) * .55 + smoothstep(.34, .60, net) * exp(-max(in_, 0.) * 26.) * .8;
    o = mix(o, seaFoam(.35 + .55 * sand, 0.), clamp(lace, 0., 1.) * smoothstep(.0, soft, in_) * (1. - .45 * uSeaTide.w));
    // A thin shadow lies in front of the tongue, because even the edge of a wave has a thickness.
    vec4 wet = vec4(sand * (1. - .5 * exp(min(in_, 0.) * 220.)), 1., 0., .10);
    o = mix(wet, o, smoothstep(-soft, soft, in_));
  }
  // The light of the lighthouse goes round once in four bars: a beam in the haze, and a flash when it finds us.
  vec2 lamp = high - vec2(.335 * wide - wide, seaTop + .070);
  float round_ = uBars * 1.5708, aside = sin(round_), along = lamp.x * sign(aside), beam = along > 0. ? exp(-pow(abs(lamp.y) / (.0015 + .055 * along), 2.)) * exp(-along * 5. / max(abs(aside), .05)) * abs(aside) * .30 : 0.;
  beam += (pow(max(cos(round_), 0.), 14.) * .9 + .25) * exp(-dot(lamp, lamp) * 60000.) + pow(max(cos(round_), 0.), 14.) * .35 * exp(-length(lamp) * 55.);
  o.b = max(o.b, beam * step(seaTop, high.y) * (1. - step(o.a, .5) * o.g));
  // Every struck note is one glint, lying flat on the water.
  for (int i = 0; i < 20; i++) {
    vec4 g = uSeaGlints[i];
    vec2 d = (p - vec2(g.x * wide, g.y)) / g.w;
    if (g.z <= 0. || abs(d.y) > 1. || abs(d.x) > 5.) continue;
    float body = max(0., 1. - length(vec2(d.x * .22, d.y * 1.7 + .05 * sin(d.x * 2.3 + float(i)))));
    o.b = max(o.b, min(1., g.z * body * body * 1.9));
  }
}`;

  // What the song does to the water, worked out once a frame.
  const lows = new WeakMap(), mod = (a, b) => ((a % b) + b) % b, step = (a, b, x) => { const k = Math.max(0, Math.min(1, (x - a) / (b - a))); return k * k * (3 - 2 * k); };
  // The parts that play in the bass, by the notes they have.
  function low({score, notes}) {
    if (!lows.has(score)) lows.set(score, notes.flatMap((list, i) => list.length && list.reduce((sum, n) => sum + n[2], 0) / list.length < 50 ? [i] : []));
    return lows.get(score);
  }
  // Two breakers, half a cycle apart, each eight bars on its way: how far out, how high, how far turned over, and which side is higher.
  const rollers = flow => [0, 1].map(i => {
    const b = flow / 2 + i / 2, k = mod(b, 1), out = 15.6 + 80 * (1 - k) ** 1.5;
    return [out, step(0.02, 0.6, k) * (1 - 0.60 * step(0.64, 0.82, k) - 0.20 * step(0.8, 0.94, k)) * (1 - step(0.93, 1, k)), step(0.5, 0.86, k), (mod(Math.floor(b) + i, 2) ? -1 : 1) * (1 + 0.37 * mod(Math.floor(b), 5))];
  }).sort((a, b) => b[0] - a[0]);
  function numbers({sound, t, flow}) {
    const bass = low(sound), glints = [], {notes} = sound.score;
    // A sea has weight: it answers the last few seconds, never one beat.
    let heave = 0;
    for (let k = 0; k < 12; k++) heave += Math.max(0, ...bass.map(part => sound.level(part, t - k * 0.4))) / 12;
    const tide = mod(flow, 1), run = step(0, 0.24, tide) * (1 - step(0.34, 1, tide));
    for (let i = sound.after(notes, t) - 1; i >= 0 && glints.length < 80; i--) {
      const age = t - notes[i][0], a = mod(i * 0.7548776662, 1), b = mod(i * 0.5698402910, 1);
      if (age > 2.4) break;
      const depth = 21 + 150 * b ** 2.2;
      glints.push(a * 2 - 1, TOP - LENS * EYE / depth, Math.min(1, age * 14) * Math.exp(-age * 2.1) * (0.35 + 0.65 * notes[i][3] / 127), 0.021 * (21 / depth) ** 0.6 * (0.6 + 0.6 * notes[i][3] / 127));
    }
    return {uSeaRollers: rollers(flow).flat(), uSeaTide: [heave, run, 3.7 * mod(Math.floor(flow), 97), 1 - run], uSeaGlints: [...glints, ...Array(80 - glints.length).fill(0)]};
  }

  const PAINT = {
    // Water has no colour of its own: dark where it mirrors the top of the sky, then through its hues to the sun's.
    cut: `
vec3 sea_cut(vec3 back, Scene s, vec2 p) {
  float x = clamp(s.light, 0., 1.);
  vec3 deep_ = mix(uPal[0] * .8 + uPal[1] * .1, uPal[0] * .5 + uSky[2] * .28, uRich), body = mix(uPal[1], uSky[1] * .50 + uSky[2] * .2, uRich), warm = mix(uPal[2] * .55, uSky[0] * .95, uRich), sun = mix(mix(mix(uPal[2], uPal[5], .5), uPal[3], .55), mix(uSun[1], uSun[0], .6) * 1.1, uRich);
  // By day even the hollows are full of light, and take their colour from the shadow tone instead of the top of the sky.
  float noon = uRich * smoothstep(.03, .16, dot(uPal[0], vec3(.33)));
  deep_ = mix(deep_, uPal[0] * .88, noon); body = mix(body, mix(uPal[0], uSky[1], .30), noon);
  vec3 col = mix(mix(deep_, body, smoothstep(.0, .30, x)), mix(warm, sun, smoothstep(.55, .95, x)), smoothstep(.27, .72, x));
  vec3 air = mix(uPal[1] * .9 + uPal[4] * .12, mix(uSky[0], uSky[1], .35) * .8, uRich);
  col = mix(col, air, s.deep * s.deep * .55);
  return mix(back, col, s.cover) + mix(mix(mix(uPal[4], uSky[1] * 1.7, .34 * uRich), uPal[3], .28), mix(uPal[3], uSun[0], uRich * .5), smoothstep(.35, .7, s.glow)) * s.glow * 1.3;
}`,
    // Black water under a sun of glass: it shows only what shines on it, each lit slope in the colour of the tubes above.
    lit: `
const vec2 sea_slabs[${SLABS.length}] = vec2[${SLABS.length}](${SLABS.map(e => `vec2(${e.map(f)})`)});
vec3 sea_lit(vec3 col, Scene s, vec2 p, vec3 glow) {
  float top = mix(HORIZON, ${f(TOP)}, uSea), rise = HORIZON + (p.y - HORIZON) / max(uSea, .02), at = .5 + .28 * p.x + .10 * p.y, x = s.light * s.light;
  vec3 gas = mix(uPal[2], hue(at), uRich), cold = mix(uPal[4], hue(at + .42), uRich);
  if (s.deep > .5 && p.y > top) {
    // Each slab of the sun glows a little inside its tube, and the air glows along the rim. It rises as its tubes do.
    vec2 d = vec2(p.x, rise) - sunAt();
    float rim = abs(length(d) - RADIUS), low = 1. - (rise - ${f(TOP)}) / .75, in_ = 1. - smoothstep(-.004, .004, length(d) - RADIUS), slab = 0., level = d.y * ${f(SUN[1])} / RADIUS + ${f(SUN[0])};
    for (int i = 0; i < ${SLABS.length}; i++) { vec2 e = sea_slabs[i]; slab = max(slab, smoothstep(-.012, .012, level - e.x) * smoothstep(-.012, .012, e.y - level)); }
    col += gas * uSea * (in_ * slab * (.030 + .085 * clamp(low, 0., 1.)) + .17 * exp(-rim * 34.) * mix(1., slab, .7) + .050 * exp(-rim * 6.) * (1. + .5 * uVoice));
    return plain_lit(col, s, p, glow);
  }
  return mix(col, uPal[0] * .08 + gas * (.008 + .46 * x * (1. - .55 * s.deep)) + cold * .60 * min(s.glow, .34) * (.4 + s.light) + glow * (.05 + .5 * s.light), s.cover) + mix(gas, vec3(1.), .5) * smoothstep(.36, .9, s.glow) * .9;
}`,
    // A poster is cut from paper. It takes the breakers and the tide from the song like the others, and draws them afresh in a few large
    // shapes: lenses of dark water that crowd toward the horizon, one swoop of a wave, a road of lozenges. Four tones and no texture.
    poster: `
uniform vec4 uSeaRollers[2], uSeaGlints[20], uSeaTide;
// A lens lying flat: 1 inside, pointed at both ends, \`bow\` lifting its middle.
float sea_lens(vec2 d, vec2 size, float bow, float px) {
  float k = 1. - d.x * d.x / (size.x * size.x);
  return k <= 0. ? 0. : smoothstep(px, -px, abs(d.y - bow * k) - size.y * k);
}
// A long cloud with a flat foot and two or three round heads.
float sea_cloud(vec2 d, float long_, float high, float px) {
  float x = d.x / long_, k = 1. - x * x;
  if (k <= 0. || d.y < -px) return 0.;
  float a = 1. - (x + .38) * (x + .38) / .27, b = 1. - (x - .14) * (x - .14) / .58, heads = pow(.0008 * k * k + .30 * pow(max(a, 0.), 2.) + pow(max(b, 0.), 2.), .25);
  return smoothstep(px, -px, d.y - high * heads * smoothstep(0., .30, k)) * smoothstep(-px, px, d.y);
}
vec3 sea_poster(vec3 back, Scene s, vec2 p) {
  float top = mix(HORIZON, ${f(TOP)}, uSea), wide = uRes.x / uRes.y, px = 1.2 / uRes.y, sun = sunAt().x, away = 1. - uSea;
  vec3 dark = uPlanes[7], mid = mix(uPlanes[7], uPlanes[4], .50), warm = uPlanes[2], light = uPlanes[6], col = back;
  if (p.y > top) {
    // The clouds slide in from the sides, and swap colours with the sun where they cross it.
    vec2 c = vec2(p.x + .02 * sin(uTime * .05), p.y);
    float fit = min(1., .30 + .42 * wide), cloud = sea_cloud(c - vec2(-.60 * wide - away, .40), .46 * fit, .125 * fit, px);
    cloud = max(cloud, sea_cloud(c - vec2(.86 * wide + away, .62), .40 * fit, .105 * fit, px));
    cloud = max(cloud, sea_lens(c - vec2(-.36 * wide - away, .315), vec2(.52 * fit, .0085), 0., px));
    cloud = max(cloud, sea_lens(c - vec2(sun - .46 - away, .165), vec2(.62 * fit, .0120), 0., px));
    cloud = max(cloud, sea_lens(c - vec2(sun + .52 + away, .105), vec2(.44 * fit, .0090), 0., px));
    float disc = 1. - smoothstep(-px, px, length(p - sunAt()) - RADIUS - .028 * uVoice);
    col = mix(back, mix(mix(back, light, .46), uPlanes[1], disc), cloud);
    if (s.deep > .5) col = mix(mix(col, mix(dark, back, .26), smoothstep(.90, .97, s.cover / max(uSea, .01))), light, smoothstep(.28, .34, s.glow));
  }
  p.y = HORIZON + (p.y - HORIZON) / max(uSea, .02);
  px /= max(uSea, .2);
  float down = ${f(TOP)} - p.y;
  if (down > 0.) {
    col = mid;
    // Rows of water. Each row keeps its lenses while it comes closer, so they grow and part as real waves do.
    float roll = uBars * .125, row = 7. * sqrt(down / .42) - roll;
    for (float j = -1.; j < 2.; j++) {
      float n = floor(row) + j, y = pow(max(n + .5 + roll, 0.) / 7., 2.) * .42, size = .16 + 2.6 * y, gap = .12 * sqrt(max(y, 1e-4) / .42);
      if (y < .004) continue;
      float cell = size * 1.9, a = p.x / cell + 7.3 * hash(vec2(n, 3.)), m = floor(a), h = hash(vec2(n, m)), g = hash(vec2(m, n + 40.));
      vec2 d = vec2((a - m - .5) * cell, y - down + gap * .30 * (g - .5));
      col = mix(col, dark, sea_lens(d, vec2(cell * mix(.26, .49, g), gap * mix(.13, .36, h)), gap * .10, px) * smoothstep(.0, .02, y));
      // The road: narrow at the horizon and wide at the shore, where the look's own strokes take it over.
      float sway = sin(uBars * 1.5708 + n * 2.1), half_ = (.13 + .46 * sqrt(y / .42)) * (.80 + .16 * sway + .08 * uVoice) * mix(.72, 1., mod(n, 2.));
      vec2 e = vec2(p.x - sun - half_ * .22 * (hash(vec2(n, 9.)) - .5), y + gap * .47 - down);
      float lozenge = sea_lens(e, vec2(half_, gap * .22), 0., px);
      col = mix(col, light, lozenge);
      float beside = half_ * 1.16 + .10 + size * .10;
      col = mix(col, warm, sea_lens(vec2(abs(e.x) - beside, e.y), vec2(.04 + size * .13, gap * .10), 0., px));
    }
    for (int i = 0; i < 20; i++) { vec4 g = uSeaGlints[i]; if (g.z > 0.) col = mix(col, light, sea_lens(p - vec2(g.x * wide, g.y), g.w * vec2(2.4, .30) * smoothstep(.02, .45, g.z), 0., px)); }
  }
  for (int i = 0; i < 2; i++) {
    vec4 r = uSeaRollers[i];
    float side = sign(r.w), from = side > 0. ? p.x + .62 : .62 - p.x, reach = .62 + .92 * wide, x = max(from / reach, 0.);
    if (r.y < .01 || from <= 0.) continue;
    // One curve carries the wave: flat where it begins, and steeper all the way to its shoulder at the edge of the frame.
    float foot = ${f(TOP)} - ${f(LENS * EYE)} / r.x, high = ${f(LENS * 5.6)} * r.y / r.x * pow(x, 1.7) * (1. - .20 * smoothstep(.70, 1.15, x)), belly = .020 * sin(3.1416 * x) * min(1., r.y * 1.4);
    float v = p.y - foot + belly, body = smoothstep(-px, px, v) * smoothstep(px, -px, v - high - belly);
    vec3 wave = dark;
    float whole = high + belly;
    // Light through the shoulder, as one long blade that follows the curve.
    float blade = smoothstep(.30, .62, x) * whole * .13;
    wave = mix(wave, mid, smoothstep(-px, px, blade - abs(v - whole * .40)) * step(.001, blade));
    // Foam is one flat band along the crest with a scalloped hem. It deepens as the wave turns over, until it is all there is.
    float curl = clamp((r.z + .20 * (x - .7)) * 1.5, 0., 1.), s_ = from * r.x * .11 + r.w, scallop = sqrt(abs(sin(s_ * 3.1416))), band = mix(.05 * whole, whole * 1.02, smoothstep(.05, .95, curl)) - (1. - scallop) * whole * .16 * smoothstep(.05, .4, curl) + .0035 * smoothstep(0., .2, x);
    wave = mix(wave, light, smoothstep(-px, px, v - whole + band));
    wave = mix(wave, warm, smoothstep(-px, px, v - whole + band) * smoothstep(px, -px, v - whole + band * mix(.62, .50, scallop)) * smoothstep(.25, .6, curl));
    col = mix(col, wave, body);
  }
  // The wave runs out over the sand in one long tongue with a hem of foam.
  float run = uSeaTide.y, hem = HORIZON + .046 - .026 * run + .012 * sin(p.x * 2.1 + 1.3) * (.5 + run) + .004 * sin(p.x * 5.3 + .6), in_ = p.y - hem, thick = .0055 + .0045 * sin(p.x * 3.7 + 2.) + .004 * run;
  if (p.y < top + .02) { col = mix(col, light, smoothstep(px, -px, in_ - thick)); col = mix(col, dark, smoothstep(px, -px, in_)); }
  return col;
}`,
    // Foam, light and the sun itself are paper. The brush goes where the water is dark, and loads up in the hollows.
    ink: `
vec3 sea_ink(Scene s, vec2 p, float cloud, vec3 pigment) {
  float far = length(p - sunAt()) - RADIUS + .05 * (cloud - .5);
  // The figure is washed in the hue that belongs to its place. The sea takes the one across the ring, so the two never merge.
  vec3 other = hue(.92 + .22 * p.x + .14 * p.y + .80 * (cloud - .5));
  pigment = mix(pigment, -log(clamp(mix(other, vec3(dot(other, vec3(.33))), .10) + .035, .05, .98)) * .60, uRich);
  if (s.deep > .5 && p.y > mix(HORIZON, ${f(TOP)}, uSea)) {
    // A wide wash of sky goes round the sun, darkest where the water gathered along its edge.
    float wash = smoothstep(-.004, .012, far) * (exp(-max(far, 0.) * 1.5) * smoothstep(.20, .75, cloud + .10) + .28 * exp(-max(far, 0.) * 55.)) * (1. - .75 * s.cover * s.light);
    return pigment * wash * uSea * mix(.32, 1.10, uRich) + plain_ink(s, p, cloud, pigment) * mix(.8, 1.5, uRich) * mix(1., .35, smoothstep(.02, -.02, far) * uRich);
  }
  float dark = 1. - smoothstep(.02, mix(.50, .58, uRich), s.light), bare = smoothstep(.05, .17, s.glow);
  // A little of every other colour in the deepest pools keeps strong watercolour from turning to poster paint.
  vec3 pool = mix(pigment, pigment + .16 * dot(pigment, vec3(.33)) + .05, uRich * dark);
  return pool * s.cover * mix(.10 + 1.15 * dark * dark, .20 + 3.1 * dark * dark, uRich) * (1. - .94 * bare) * mix(1., mix(.30, .45, uRich), s.deep) * (.55 + .9 * cloud);
}`,
    // Rows of grain, and the sun's own plate where its road lies on the water.
    print: `
vec3 sea_print(vec3 col, Scene s, vec2 p, vec3 paper, vec3 plate) {
  if (s.deep > .5 && p.y > mix(HORIZON, ${f(TOP)}, uSea)) return plain_print(col, s, p, paper, plate);
  float dark = 1. - smoothstep(.03, .46, s.light), bare = smoothstep(.05, .18, s.glow);
  vec3 ground = mix(col, mix(paper, mix(uPal[2], uSun[1], uRich), .80 * grains(.95 * smoothstep(.42, .85, s.light) * (1. - bare))), s.cover);
  return ground * mix(vec3(1.), plate, s.cover * grains((.10 + .92 * dark) * (1. - .85 * bare) * mix(1., .45, s.deep))) + (paper - ground) * smoothstep(.4, .7, s.glow);
}`,
  };

  // The same crest that the shader draws, for the tubes of a neon sign.
  function crest([depth, grow, , side], x) {
    const peak = side > 0 ? 1.1 * Math.max(0, Math.min(1.4, (x + 0.35) / 2.1)) ** 1.5 : 0.8 * Math.max(0, Math.min(1.4, (0.25 - x) / 2.1)) ** 1.5, X = x * depth / LENS, far = depth + 1.1 * Math.sin(X * 0.13 + side) + 0.5 * Math.sin(X * 0.31 + side * 2);
    return TOP - LENS * (EYE - 5.2 * grow * (0.26 + 0.74 * peak) * (1 + 0.07 * Math.sin(X * 0.27 + side * 7) + 0.03 * Math.sin(X * 0.71 + side * 3))) / far;
  }
  // Glass follows every crest, in pieces as long as a bender could handle, and stops where a nearer wave hides it.
  function far({t, flow, aspect, sun: [sun, above, radius]}) {
    const waves = rollers(flow), out = [], {through, rand} = Loom.pen, middle = above - 0.47, size = radius / SUN[1], edge = aspect + 0.1;
    const tube = (points, nearer, o, thick = [0]) => {
      let run = [];
      const end = () => { if (run.length > 1) for (const low of thick) out.push({d: through(run.map(([x, y]) => [x, y + low])), role: 'farline', tier: 1, o}); run = []; };
      for (const [x, y] of points) if (nearer.every(w => y > crest(w, x) + 0.006)) run.push([x * 500, (-0.47 - y) * 500]); else end();
      end();
    };
    const along = (y, from, to) => Array.from({length: Math.max(3, Math.ceil((to - from) / 0.05) + 1)}, (_, i, all) => { const x = from + (to - from) * i / Math.max(2, Math.ceil((to - from) / 0.05)); return [x, y(x)]; });
    // The sun: every slab is one tube, bent round the rim and back along its two flat sides.
    for (const slab of SLABS) {
      const [low, high] = slab.map(y => middle + (y - SUN[0]) * size);
      const half = y => Math.sqrt(Math.max(0, radius ** 2 - (y - middle) ** 2)), top = Math.min(high, middle + radius), a = Math.asin((low - middle) / radius), b = Math.asin((top - middle) / radius);
      const rim = side => Array.from({length: 25}, (_, i) => { const k = a + (b - a) * i / 24; return [sun + side * radius * Math.cos(k), middle + radius * Math.sin(k)]; });
      for (const side of [-1, 1]) tube(rim(side), waves, 2.1, [0, 0.9]);
      tube(along(() => low, sun - half(low), sun + half(low)), waves, 1.5);
      if (top < middle + radius) tube(along(() => top, sun - half(top), sun + half(top)), waves, 1.5);
    }
    waves.forEach((w, i) => { for (let k = 0, x = -edge; x < edge; k++) { const long = 0.55 + 0.75 * rand(k + 7 * Math.abs(w[3])); tube(along(x => crest(w, x), x, x + long), waves.slice(i + 1), Math.min(1, w[1] * 2) * 2.2, [0, 1.1, -1.1]); x += long + 0.05; } });
    // The swell behind them: its crests are where the longest wave of the shader stands highest.
    const first = Math.ceil((1.02 * t + 0.235 * 24) / 6.2832);
    for (let n = first; n < first + 9; n++) {
      const z = x => { let z = 60; for (let i = 0; i < 6; i++) { const X = x * z / LENS; z = (n * 6.2832 + 1.5708 - 1.02 * t - 0.03 * (X + 3.1 * Math.sin(z * 0.041 + 1))) / 0.235 - 2.6 * Math.sin(X * 0.067) - 1.7 * Math.sin(X * 0.151 + z * 0.03 + 2); } return z; }, mid = z(0), o = 1.5 * step(21, 32, mid) * (1 - 0.6 * step(60, 240, mid));
      for (let k = 0, x = -edge + 0.6 * rand(n * 3.1); x < edge && o > 0.05; k++) { const long = 0.30 + 0.65 * rand(n * 1.7 + k * 5); tube(along(x => TOP - LENS * (EYE - 0.35) / Math.max(20, z(x)), x, x + long), waves.filter(w => w[0] < mid), o); x += long + 0.12 + 0.5 * rand(n * 2.3 + k); }
    }
    // Where the road of light breaks up it is short bright pieces, wider apart toward the shore. Each one comes and goes with the bars.
    for (let i = 0; i < 40; i++) {
      const k = (i + 0.5) / 40, down = 0.016 + 0.35 * k ** 1.1, wide = 0.16 + 0.40 * Math.sqrt(down / 0.42), x = sun + wide * (2 * rand(i * 3.7 + 1) - 1), long = (0.018 + 0.16 * down) * (0.6 + 0.8 * rand(i * 1.9)), beat = 0.5 + 0.5 * Math.sin(flow * 6.2832 * (1 + i % 3) + 6.28 * rand(i * 5.3));
      tube([[x - long, TOP - down], [x, TOP - down], [x + long, TOP - down]], waves.filter(w => w[0] < LENS * EYE / down), 2.3 * step(0.1, 0.7, beat), [0, 0.8, 1.6]);
    }
    return out;
  }

  Loom.scenes.sea = {
    about: 'An open sea under a sun half sunk in it. Breakers roll in with the bars, low notes lift the swell, and every note is a glint on the water.',
    shore: TOP + 0.47, still: STILL, glsl: GLSL, paint: PAINT, numbers, far,
  };
})();
