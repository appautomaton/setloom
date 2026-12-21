/* SPDX-License-Identifier: AGPL-3.0-only */
// Silk: a lit satin sheet. Each part of the song owns a band of warp threads, and
// its recent energy travels along that band as a raised wave.
(function () {
  const FACE = `
uniform float uYaw, uPitchDown, uRoll;
float ell(vec3 p, vec3 c, vec3 r) { p = (p - c) / r; float k = length(p); return (k - 1.) * min(r.x, min(r.y, r.z)) * mix(1., k, .0); }
float ball(vec3 p, vec3 c, float r) { return length(p - c) - r; }
float rod(vec3 p, vec3 a, vec3 b, float ra, float rb) { vec3 d = b - a; float h = clamp(dot(p - a, d) / dot(d, d), 0., 1.); return length(p - a - d * h) - mix(ra, rb, h); }
float smin(float a, float b, float k) { float h = max(k - abs(a - b), 0.) / k; return min(a, b) - h * h * h * k / 6.; }
float smax(float a, float b, float k) { return -smin(-a, -b, k); }
// A sleeping face. Only the forms that survive under cloth are modelled.
float head(vec3 p) {
  vec3 q = vec3(abs(p.x), p.yz);
  float d = ell(p, vec3(0, .32, -.22), vec3(.74, .88, .86));
  d = smin(d, ell(p, vec3(0, -.32, .02), vec3(.55, .74, .62)), .34);
  d = smin(d, ell(q, vec3(.34, -.10, .30), vec3(.22, .19, .26)), .26);
  d = smin(d, ell(q, vec3(.20, .235, .56), vec3(.22, .07, .12)), .16);
  d = smin(d, ell(p, vec3(0, -.90, .40), vec3(.17, .13, .17)), .22);
  d = smax(d, -ell(q, vec3(.245, .085, .80), vec3(.17, .115, .17)), .17);
  d = smin(d, ell(q, vec3(.245, .055, .535), vec3(.145, .092, .125)), .055);
  d = smin(d, rod(p, vec3(0, .22, .575), vec3(0, -.175, .765), .058, .076), .17);
  d = smin(d, ball(p, vec3(0, -.195, .775), .084), .10);
  d = smin(d, ball(q, vec3(.074, -.225, .715), .054), .09);
  d = smin(d, ell(q, vec3(.055, -.455, .660), vec3(.120, .050, .080)), .07);
  d = smin(d, ell(p, vec3(0, -.548, .650), vec3(.132, .064, .086)), .07);
  d = smin(d, rod(p, vec3(0, -.7, -.3), vec3(0, -1.9, -.38), .34, .40), .22);
  return d;
}
void main() {
  vec2 uv = (gl_FragCoord.xy / uRes - .5) * 3.2;
  uv = mat2(cos(uRoll), sin(uRoll), -sin(uRoll), cos(uRoll)) * uv;
  float cy = cos(uYaw), sy = sin(uYaw), cp = cos(uPitchDown), sp = sin(uPitchDown);
  float z = 1.4, hit = 0.;
  for (int i = 0; i < 72; i++) {
    vec3 p = vec3(uv, z);
    p.yz = vec2(cp * p.y - sp * p.z, sp * p.y + cp * p.z);
    p.xz = vec2(cy * p.x - sy * p.z, sy * p.x + cy * p.z);
    float d = head(p);
    if (d < .0008) { hit = 1.; break; }
    z -= d * .8;
    if (z < -1.) break;
  }
  o = vec4(max(z, 0.) * hit, hit, 0., 1.);
}`;

  // Silk rests on high points and bridges the hollows between them. As the figure
  // withdraws, its features soften before the last of its shape goes.
  const DRAPE = `
uniform sampler2D face;
uniform float uEmerge, uVoice, uVeil;
float smax(float a, float b, float k) { float h = max(k - abs(a - b), 0.) / k; return max(a, b) + h * h * h * k / 6.; }
void main() {
  vec2 uv = gl_FragCoord.xy / uRes;
  float near = exactLod(face, uv, 2).r, soft = exactLod(face, uv, 3).r, mid = exactLod(face, uv, 4).r, wide = exactLod(face, uv, 6).r;
  float detail = mix(soft, near, 1. - uVeil);
  detail = mix(mid, detail, smoothstep(.55, 1., uEmerge));
  float form = smax(smax(detail, mid * 1.04 - .03, .12), wide * 1.12 - .04, .26);
  float margin = smoothstep(0., .12, min(min(uv.x, 1. - uv.x), min(uv.y, 1. - uv.y)));
  o = vec4(margin * smax(form * 1.15 - .24 - (1. - uEmerge) * 1.05 + .02 * uVoice * uEmerge, 0., .2), 0., 0., 1.);
}`;

  // Height of the cloth and the sound in it. Slopes are read off the finished heights, so the folds are worked out once.
  const HEIGHT = `
uniform sampler2D drape;
uniform float uFoldAngle, uFoldFreq, uFoldDepth, uFlow, uRipple, uTaut, uEmerge, uFaceSize, uSlack, uRelief, uLow, uVoice;
uniform vec2 uFaceAt;
float smax(float a, float b, float k) { float h = max(k - abs(a - b), 0.) / k; return max(a, b) + h * h * h * k / 6.; }
float ridge(float x) { float s = sin(x); return sqrt(s * s + .06); }   // Rounded crest, narrow valley.
vec2 along(vec2 p) { float a = uFoldAngle; return mat2(cos(a), sin(a), -sin(a), cos(a)) * p; }
float bands(vec2 q) {
  // Bands wander slightly, so parts read as threads in cloth rather than columns in a meter.
  float u = (q.x * .235 + .5 + .02 * sin(q.y * 1.7 + 2.)) * uThreads, sum = 0.;
  for (float k = -1.; k <= 1.; k++) {
    float i = floor(u) + k, d = (u - i - .5) / 1.5, w = max(0., 1. - d * d);
    if (i >= 0. && i < uThreads) sum += swell(i, .42 * sqrt((q.y + .9) * (q.y + .9) + .06)) * w * w * w;
  }
  return sum;
}
float folds(vec2 p, vec2 q) {
  float t = uTime * uFlow * .1;
  // Gathers converge and part. Broad calm areas keep the eye off the pattern.
  vec2 drift = vec2(noise(q * vec2(.55, .38) + t), noise(q * vec2(.5, .42) - t + 9.)) - .5;
  float x = q.x * uFoldFreq + drift.x * 5.2 + .35 * sin(q.y * 1.1 + t * 3.);
  float y = q.y + drift.y * 1.2;
  float loud = smoothstep(.22, .74, noise(vec2(x * .33 + 4., y * .55 - t)));
  float h = ridge(x) * mix(.30, 1., loud);
  h += .34 * ridge(x * 2.13 + 1.9 * sin(y * .9 + 1.) + 2.) * loud;
  h += .10 * ridge(x * 4.7 + 2.6 * noise(vec2(x * .7, y * 1.1)) + y) * loud * loud;
  return h * uFoldDepth;
}
float relief(vec2 p) {
  vec2 q = along(p);
  float h = folds(p, q);
  h += uSlack * .20 * ridge(q.x * 1.1 + 2.2 * noise(q * .6 + uTime * .05) + p.y * .9);
  h += uRipple * bands(q) * (1. + .5 * uLow);
  vec2 f = (p - uFaceAt) / uFaceSize, uv = f / 3.2 + .5;
  if (uEmerge > .001 && all(greaterThan(uv, vec2(0.))) && all(lessThan(uv, vec2(1.)))) {
    float lift = exactLod(drape, uv, 0).r;
    h = h * (1. - uTaut * smoothstep(0., .5, lift)) + lift * uFaceSize * uRelief;
  }
  return h;
}
void main() {
  vec2 p = (gl_FragCoord.xy * 2. - uRes) / uRes.y;
  o = vec4(relief(p), bands(along(p)), 0., 1.);
}`;

  const FORM = `
uniform sampler2D height;
void main() {
  ivec2 at = ivec2(gl_FragCoord.xy), last = ivec2(uRes) - 1;
  vec2 here = texelFetch(height, at, 0).rg;
  ivec2 r = min(at + 1, last), l = max(at - 1, ivec2(0));
  vec2 rise = vec2(texelFetch(height, ivec2(r.x, at.y), 0).r - texelFetch(height, ivec2(l.x, at.y), 0).r, texelFetch(height, ivec2(at.x, r.y), 0).r - texelFetch(height, ivec2(at.x, l.y), 0).r);
  o = vec4(rise / (vec2(r - l) * 2. / uRes.y), here);
}`;

  const LIGHT = `
uniform sampler2D form;
uniform float uFoldAngle, uBack, uSheen, uWeave, uKey, uFill, uAir, uLow, uVoice, uGleam, uFocus, uFocusAt;
uniform vec3 uKeyDir, uFillDir;
uniform vec2 uBackAt;
float shade(vec2 uv, float h, vec3 l, float soft) {
  vec2 dir = normalize(l.xy) * vec2(uRes.y / uRes.x, 1.) * .5;
  float rise = l.z / length(l.xy), hidden = 0., jitter = hash(gl_FragCoord.xy);
  for (int i = 0; i < 28; i++) {
    float d = .85 * pow((float(i) + jitter) / 28., 1.6) + .006;
    float over = textureLod(form, uv + dir * d, clamp(d * 5. - .6, 0., 2.4)).b - h - rise * d;
    hidden = max(hidden, over / (d * soft + .015));
  }
  return 1. - smoothstep(0., 1., hidden);
}
void main() {
  vec2 uv = gl_FragCoord.xy / uRes, p = (gl_FragCoord.xy * 2. - uRes) / uRes.y;
#ifdef CUTOUT
  // Cloth that neither the figure nor its reflection shows is not lit at all.
  if (textureLod(uFigure, uv, 0.).r < .3 && textureLod(uFigure, uv, 3.4).r < .262) { o = vec4(0., 0., 0., 1.); return; }
#endif
  vec4 f = smoothLod(form, uv, 0.);
  vec3 n = normalize(vec3(-f.xy, 1.));
  vec2 warp = vec2(sin(uFoldAngle), cos(uFoldAngle)), weft = vec2(warp.y, -warp.x);
  // Fine unevenness between neighbouring threads. It should be felt before it is seen.
  float thread = noise(vec2(dot(p, weft) * 420., dot(p, warp) * 26.)) - .5;
  n = normalize(n + vec3(weft * thread * uWeave, 0.));
  vec3 t = normalize(vec3(warp, dot(f.xy, warp)));
  vec3 view = normalize(vec3(-p * .10, 1.));
  float hollow = smoothstep(-.02, .20, textureLod(form, uv, 4.4).b - f.b) * .55 + smoothstep(-.01, .10, textureLod(form, uv, 2.9).b - f.b) * .30;
  float open = 1. - hollow, facing = max(dot(n, view), 0.), rim = pow(1. - facing, 2.2);
  // With a ring of hues the cloth is shot silk: colour turns with the angle of the fold and from part to part.
  float seat = dot(p, weft) * .235 + .5, turn = seat * .55 + .24 * p.x + .24 * dot(n.xy, weft) + .05 * sin(dot(p, warp) * 1.4 + uTime * .06);
  vec3 body = mix(uPal[1], hue(turn + .10) * .20 + uPal[1] * .25, uRich), sheen = mix(uPal[2], hue(turn), uRich), flash = mix(uPal[2], hue(turn + .24), uRich);
  vec3 col = uPal[0] * (.25 + .75 * open);
  vec3 dirs[2] = vec3[2](normalize(uKeyDir), normalize(uFillDir));
  float power[2] = float[2](uKey, uFill);
  for (int i = 0; i < 2; i++) {
    vec3 l = dirs[i], hv = normalize(l + view);
    float lit = smoothstep(-.15, 1.05, dot(n, l)) * (i == 0 ? mix(.06, 1., shade(uv, f.b, l, .55)) : open);
    float th = dot(t, hv), across = sqrt(max(1. - th * th, 0.)), nh = max(dot(n, hv), 0.);
    float broad = pow(across, 8.) * pow(nh, 7.), tight = pow(across, 30.) * pow(nh, 42.);
    vec3 light = uPal[3 + i] * power[i];
    // Coloured light on coloured silk turns to mud, so the fill light pales when the silk brings its own hues.
    light = mix(light, vec3(dot(light, vec3(.33))) * 1.2 + light * .3, uRich * float(i));
    col += light * lit * (body * (.55 + .45 * lit) + sheen * uSheen * broad * .34 + flash * uSheen * rim * mix(.10, .22, uRich) + mix(sheen, uPal[3], .5) * uSheen * tight * .75);
  }
  // Light through the cloth: thin where flat, dense where folds overlap.
  // Sound as light: each part sends its attacks along its own band of cloth.
  vec2 q = vec2(dot(p, weft), dot(p, warp));
  float u = (q.x * .235 + .5) * uThreads, run = .02 + .16 * sqrt((q.y + .9) * (q.y + .9) + .06), gleam = 0.;
  for (float k = -1.; k <= 1.; k++) {
    float i = floor(u) + k, d = (u - i - .5) / 1.5, w = max(0., 1. - d * d);
    if (i < 0. || i >= uThreads) continue;
    float rise = max(0., energy(i, run) - swell(i, run + .10));
    gleam += w * w * rise;
  }
  // Multiplied, so sound brightens the silk's own colour and never fogs its shadows.
  col *= 1. + uGleam * (1.5 * gleam * open + .30 * (uLow - .4) + .16 * uVoice);
  // Listening to one part: its band stays in the light and the rest of the cloth goes dark.
  float off = (u - uFocusAt) / 2.6;
  col *= mix(1., .13 + 1.15 * exp(-off * off), uFocus);
  float dense = .3 + 1.5 * length(f.xy) + 6. * hollow;
  float sun = exp(-dot(p - uBackAt, p - uBackAt) * .55);
  col += uPal[5] * uBack * (1. - .85 * uFocus) * (.14 + 1.5 * sun) * exp(-dense * vec3(.80, .95, 1.06)) * (.9 + .2 * thread);
  col += sheen * mix(uPal[1], vec3(.10), uRich) * f.a * (.10 + .25 * uAir) * open;
  o = vec4(max(col, 0.), 1.);
}`;

  Loom.ingredients.silk = {
    name: 'silk',
    passes: [
      {name: 'face', size: [512, 512], precise: true, mips: true, glsl: FACE, when: p => p.uEmerge > 0.001},
      {name: 'drape', size: [512, 512], precise: true, glsl: DRAPE, when: p => p.uEmerge > 0.001},
      {name: 'height', scale: 0.5, precise: true, glsl: HEIGHT},
      {name: 'form', scale: 0.5, precise: true, mips: true, glsl: FORM},
      {name: 'image', scale: 1, mips: true, glsl: LIGHT},
    ],
    about: {
      hang: 'At rest: long folds under one raking light.',
      taut: 'Drawn tight: shallow folds and quick ripples.',
      reveal: 'Someone stands behind the cloth, and a sleeping face presses through it.',
      release: 'The tension goes and the sheet gathers in deep swags.',
      daylight: 'Light arrives from behind the whole sheet.',
    },
    states: {
      hang: {
        uFoldAngle: 0.5, uFoldFreq: 2.3, uFoldDepth: 0.2, uFlow: 0.55, uRipple: 0.022, uRelief: 0.5, uTaut: 0, uSlack: 0, uVeil: 1,
        uEmerge: 0, uFaceSize: 1.24, uFaceAt: [0.5, 0.02], uYaw: 0.42, uPitchDown: 0.12, uRoll: -0.2, uGleam: 1,
        uKeyDir: [-0.8, 0.62, 0.5], uFillDir: [0.8, -0.35, 0.6], uKey: 3, uFill: 0.5, uSheen: 1, uWeave: 0.035,
        uBack: 0, uBackAt: [0.4, 0.5],
      },
      taut: {uFoldDepth: 0.1, uFoldFreq: 3, uFlow: 0.35, uRipple: 0.03},
      reveal: {uFoldDepth: 0.16, uFlow: 0.3, uRipple: 0.01, uTaut: 0.6, uEmerge: 1, uKey: 2.7, uKeyDir: [-0.86, 0.5, 0.36], uFill: 0.3},
      release: {uFoldDepth: 0.2, uFlow: 1.1, uSlack: 1, uRipple: 0.02, uKey: 2, uFill: 0.7},
      daylight: {uFoldDepth: 0.21, uFlow: 0.7, uRipple: 0.03, uKey: 3.2, uKeyDir: [0.42, 0.86, 0.5], uFill: 1, uBack: 0.55},
    },
  };
})();
