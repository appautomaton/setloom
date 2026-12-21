#!/usr/bin/env node
/* SPDX-License-Identifier: AGPL-3.0-only */
/**
 * Generate the 1200 × 630 Open Graph / Twitter social share print for EURYDICE
 * directly from the live stage's blown-glass vector wordmark and 2:51 profile sculpture.
 * Retains both the editable SVG (`artwork/eurydice-social.svg`) and sRGB-tagged PNG
 * (`artwork/eurydice-social.png`).
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { runInNewContext } from 'node:vm';

const base = dirname(fileURLToPath(import.meta.url));
const outDir = join(base, 'artwork');
mkdirSync(outDir, { recursive: true });

// Load live EURYDICE_SHOW directly from eurydice-scenes.js so the card matches the stage verbatim.
const sandbox = { window: {}, globalThis: {} };
sandbox.window = sandbox;
sandbox.globalThis = sandbox;
runInNewContext(readFileSync(join(base, 'eurydice-scenes.js'), 'utf8'), sandbox);
const SHOW = sandbox.EURYDICE_SHOW || sandbox.window.EURYDICE_SHOW;
if (!SHOW) throw new Error('Failed to load EURYDICE_SHOW from eurydice-scenes.js');
const P = SHOW.palette;

// Extract exact blown-glass title bends from index.html.in.
const tpl = readFileSync(join(base, 'index.html.in'), 'utf8');
const bendsMatch = tpl.match(/<path id="title-bends" d="([\s\S]*?)"\/>/);
if (!bendsMatch) throw new Error('Could not find #title-bends in index.html.in');
const titleBends = bendsMatch[1].replace(/\s+/g, ' ').trim();

// Multi-layer blown-glass stroke renderer matching ALTUM's social print optics.
function tube(d, colorKey, width, opacity = 1) {
  const [gas, body, core] = P[colorKey] || P.pearl;
  const layers = [
    [gas, 2.5, 0.44, 'soft'],
    [gas, 1.72, 0.86, 'edge'],
    [gas, 1.34, 1.0, null],
    [body, 1.0, 1.0, null],
    [core, 0.50, 1.0, null],
  ];
  return (
    `<g opacity="${opacity.toFixed(3)}">` +
    layers
      .map(
        ([stroke, mul, a, filt]) =>
          `<path d="${d}" stroke="${stroke}" stroke-width="${(width * mul).toFixed(2)}" opacity="${a}"${
            filt ? ` filter="url(#${filt})"` : ''
          }/>`
      )
      .join('') +
    '</g>'
  );
}

// Render peak 2:51 Eurydice upturned profile + 10 billowing silk tresses cleanly.
const strokes = SHOW.frame('eurydice', {
  phase: 0.16,
  t: 172.2,
  bar: 90.69,
  beatPhase: 0.25,
  kick: 0.12,
  bass: 0.22,
  slipstream: 0.18,
  highSweep: 0.35,
  brass: 0.38,
  voice: 0.96,
  piano: 0.65,
  upperAir: 0.52,
  knockA: 0,
  knockB: 0,
  c15: 0.35,
  c20: 0.48,
  c24: 0.78,
  c27: 0.55,
  profileReveal: 0.96,
  profileNoteStep: 2.35,
  afterimageA: 0,
  afterimageB: 0,
  missingGSlack: 0,
  daylightMirror: 0,
  daylightNoteStep: 0,
  harmonyPlanes: [0.38, 0.38, 0.38],
  codaLoneThread: 0,
  bleach: 0,
  idle: false,
});

// Compute exact bounding box of the live sculpture to center harmoniously below the wordmark.
// Current eurydice strokes span x ≈ 472..1260 (center ~866), y ≈ 74..486 (center ~280).
// Scale 0.86 maps width ~678px centered cleanly at x=600, y=388.
const sculptureMarkup = strokes
  .map(st => tube(st.d, st.c, st.w * 0.96, Math.min(1, st.l * 1.04)))
  .join('\n      ');

// Subtle open rotary arc echoes on far left & right flanks (non-analog signature!).
const arcPath = (cx, cy, r, a0, a1) => {
  const x0 = (cx + r * Math.cos(a0)).toFixed(1);
  const y0 = (cy + r * Math.sin(a0)).toFixed(1);
  const x1 = (cx + r * Math.cos(a1)).toFixed(1);
  const y1 = (cy + r * Math.sin(a1)).toFixed(1);
  return `M${x0} ${y0}A${r} ${r} 0 0 1 ${x1} ${y1}`;
};
const flankArcs = [
  `<path d="${arcPath(158, 372, 56, 2.32, 3.96)}" stroke="#2c333a" stroke-width="1.4" opacity="0.65"/>`,
  tube(arcPath(158, 372, 56, 2.32, 3.42), 'ice', 2.0, 0.78),
  `<path d="${arcPath(1042, 372, 56, -0.82, 0.82)}" stroke="#2c333a" stroke-width="1.4" opacity="0.65"/>`,
  tube(arcPath(1042, 372, 56, -0.58, 0.42), 'rose', 2.0, 0.82),
  // Subtle vertical spatial return threads flanking the card (cleanly separated from rotary arcs)
  `<path d="M56 266V478" stroke="#242a30" stroke-width="1.2" opacity="0.55"/>`,
  tube('M56 478V376', 'pearl', 1.8, 0.62),
  `<path d="M1144 266V478" stroke="#242a30" stroke-width="1.2" opacity="0.55"/>`,
  tube('M1144 478V334', 'lilac', 1.8, 0.66),
].join('\n    ');

// Subtle starlight dust motes echoing the WebGL phosphor atmosphere.
const dust = [
  [188, 224, 2.0, '#ffd8c2', 0.42],
  [264, 468, 1.6, '#94e6f5', 0.36],
  [334, 286, 1.4, '#fffaf0', 0.30],
  [892, 212, 1.8, '#ffa6c4', 0.34],
  [978, 492, 2.1, '#ffd099', 0.40],
  [1028, 268, 1.5, '#cfaeff', 0.32],
  [446, 540, 1.4, '#ffd099', 0.28],
  [768, 526, 1.6, '#ffa6c4', 0.30],
]
  .map(([cx, cy, r, fill, op]) => `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${fill}" opacity="${op}"/>`)
  .join('\n  ');

// CSS color vars for the 4-layer blown-glass EURYDICE marquee (rose -> pearl -> amber 2:51 palette).
const marqVars = ['rose', 'pearl', 'amber']
  .map((key, idx) => P[key].map((hex, k) => `--${['warm', 'middle', 'cool'][idx]}-${k}:${hex}`).join(';'))
  .join(';');

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630" style="${marqVars}">
  <title>EURYDICE — appautomaton</title>
  <defs>
    <radialGradient id="voidBg" cx="50%" cy="48%" r="68%">
      <stop offset="0%" stop-color="#111018"/>
      <stop offset="55%" stop-color="#0b0b0f"/>
      <stop offset="100%" stop-color="#090b0d"/>
    </radialGradient>
    <radialGradient id="roseBloom" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="#f26a9c" stop-opacity="0.16"/>
      <stop offset="55%" stop-color="#a675ff" stop-opacity="0.06"/>
      <stop offset="100%" stop-color="#090b0d" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="amberBloom" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="#f59b4c" stop-opacity="0.15"/>
      <stop offset="60%" stop-color="#c8a98a" stop-opacity="0.05"/>
      <stop offset="100%" stop-color="#090b0d" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="iceBloom" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="#38ccf0" stop-opacity="0.10"/>
      <stop offset="100%" stop-color="#090b0d" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="gas" x1="0" x2="1">
      <stop stop-color="var(--warm-0)"/>
      <stop offset=".30" stop-color="var(--warm-1)"/>
      <stop offset=".49" stop-color="var(--middle-1)"/>
      <stop offset=".76" stop-color="var(--cool-1)"/>
      <stop offset="1" stop-color="var(--cool-0)"/>
    </linearGradient>
    <linearGradient id="core" x1="0" x2="1">
      <stop stop-color="var(--warm-2)"/>
      <stop offset=".47" stop-color="var(--middle-2)"/>
      <stop offset="1" stop-color="var(--cool-2)"/>
    </linearGradient>
    <filter id="edge" filterUnits="userSpaceOnUse" x="-400" y="-400" width="2000" height="1430" color-interpolation-filters="sRGB">
      <feGaussianBlur stdDeviation="2.4"/>
    </filter>
    <filter id="soft" filterUnits="userSpaceOnUse" x="-400" y="-400" width="2000" height="1430" color-interpolation-filters="sRGB">
      <feGaussianBlur stdDeviation="7.2"/>
    </filter>
    <filter id="edge-light" filterUnits="userSpaceOnUse" x="-60" y="-60" width="1280" height="230" color-interpolation-filters="sRGB">
      <feGaussianBlur stdDeviation="5.5"/>
    </filter>
    <filter id="spill" filterUnits="userSpaceOnUse" x="-90" y="-90" width="1340" height="290" color-interpolation-filters="sRGB">
      <feGaussianBlur stdDeviation="14"/>
    </filter>
    <path id="title-bends" d="${titleBends}"/>
    <g id="setloom-mark" fill="none" stroke-width="3.6" stroke-linecap="round">
      <path d="M3 13C11 13 12 5 19 5S31 17 38 9L42 5M3 21C11 21 12 13 19 13S31 25 38 17L47 8M3 29C11 29 12 21 19 21S31 33 38 25L47 16M15 31C22 24 30 41 39 32L47 24"/>
    </g>
  </defs>

  <rect width="1200" height="630" fill="url(#voidBg)"/>
  <ellipse cx="440" cy="375" rx="340" ry="230" fill="url(#roseBloom)"/>
  <ellipse cx="775" cy="360" rx="340" ry="220" fill="url(#amberBloom)"/>
  <ellipse cx="135" cy="370" rx="190" ry="180" fill="url(#iceBloom)"/>
  ${dust}

  <g fill="none" stroke-linecap="round" stroke-linejoin="round">
    ${flankArcs}
    <g transform="translate(600 384) scale(0.82) translate(-866 -280)">
      ${sculptureMarkup}
    </g>
  </g>

  <!-- Blown-glass EURYDICE marquee wordmark centered at top -->
  <g transform="translate(275 56) scale(0.56)" fill="none" stroke-linecap="round" stroke-linejoin="round">
    <use href="#title-bends" stroke="url(#gas)" stroke-width="18" opacity=".33" filter="url(#spill)"/>
    <use href="#title-bends" stroke="url(#gas)" stroke-width="12.5" opacity=".72" filter="url(#edge-light)"/>
    <use href="#title-bends" stroke="url(#gas)" stroke-width="8.5"/>
    <use href="#title-bends" stroke="url(#core)" stroke-width="4.2"/>
  </g>
  <text x="600" y="152" text-anchor="middle" fill="#d8dadf" font-family="Helvetica Neue,Helvetica,Arial,sans-serif" font-size="22" font-weight="400" letter-spacing="3.2">appautomaton</text>

  <!-- Restrained footer signature: Setloom wave mark + piece metadata -->
  <g transform="translate(56 566) scale(0.56)" stroke="#ffd8c2" opacity="0.82">
    <use href="#setloom-mark" stroke="#f26a9c" stroke-width="5.2" opacity="0.45" filter="url(#edge)"/>
    <use href="#setloom-mark" stroke="#ffe8f0"/>
  </g>
  <text x="94" y="582" fill="#e8e5df" font-family="Helvetica Neue,Helvetica,Arial,sans-serif" font-size="16" font-weight="500" letter-spacing="-0.4" opacity="0.88">setloom</text>
  <text x="1144" y="581" text-anchor="end" fill="#8f959c" font-family="Menlo,Consolas,monospace" font-size="13" letter-spacing="1.6">F MINOR · 125 BPM · 46 TRACKS</text>
</svg>`;

const svgPath = join(outDir, 'eurydice-social.svg');
writeFileSync(svgPath, svg, 'utf8');

const tmp = mkdtempSync(join(tmpdir(), 'eurydice-card-'));
try {
  const htmlPath = join(tmp, 'print.html');
  const rawPng = join(tmp, 'raw.png');
  const taggedPng = join(tmp, 'tagged.png');
  writeFileSync(htmlPath, `<!doctype html><meta charset="utf-8"><style>body{margin:0;background:#090b0d}svg{display:block}</style>${svg}`);
  execFileSync(
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    [
      '--headless=new',
      '--no-first-run',
      '--disable-sync',
      '--disable-gpu',
      '--disable-extensions',
      '--disable-component-update',
      '--disable-background-networking',
      '--no-default-browser-check',
      '--force-color-profile=srgb',
      '--hide-scrollbars',
      '--force-device-scale-factor=1',
      '--window-size=1200,630',
      `--user-data-dir=${join(tmp, 'profile')}`,
      `--screenshot=${rawPng}`,
      pathToFileURL(htmlPath).href,
    ],
    { timeout: 45000, stdio: 'pipe' }
  );
  execFileSync('/usr/bin/sips', [
    '--embedProfile',
    '/System/Library/ColorSync/Profiles/sRGB Profile.icc',
    rawPng,
    '--out',
    taggedPng,
  ], { stdio: 'pipe' });
  const data = readFileSync(taggedPng);
  if (data.readUInt32BE(16) !== 1200 || data.readUInt32BE(20) !== 630 || data.length < 20000) {
    throw new Error('Invalid 1200x630 PNG social card');
  }
  const dest = join(outDir, 'eurydice-social.png');
  writeFileSync(join(outDir, '.tmp-social.png'), data);
  renameSync(join(outDir, '.tmp-social.png'), dest);
  console.log(`EURYDICE · 1200 × 630 sRGB PNG · ${data.length} bytes -> ${dest}`);
} finally {
  rmSync(tmp, { recursive: true, force: true, maxRetries: 4 });
}
