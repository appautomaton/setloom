/* SPDX-License-Identifier: AGPL-3.0-only */
// The page supplies musical cues. A scene knows nothing about track IDs, tempo or file formats.
const unit = n => Math.max(0, Math.min(1, n || 0));

function gradient(ctx, x, y, dx, dy, colors) {
  const g = ctx.createLinearGradient(x, y, dx, dy);
  colors.forEach((color, i) => g.addColorStop(i / (colors.length - 1), color));
  return g;
}

// Project a translucent sheet into the light. As it bends, neighbouring
// points land on the same pixel and produce a bright, soft-edged crease.
const sheets = new WeakMap();
function sheetFor(canvas, width, height) {
  const scale = Math.min(1, 1250 / width, 520 / height);
  const w = Math.max(1, Math.round(width * scale));
  const h = Math.max(1, Math.round(height * scale));
  const known = sheets.get(canvas);
  if (known && known.surface.width === w && known.surface.height === h) return known;
  const surface = canvas.ownerDocument.createElement('canvas');
  surface.width = w;
  surface.height = h;
  const context = surface.getContext('2d');
  const image = context.createImageData(w, h);
  const grain = new Float32Array(w * h);
  let seed = 137;
  for (let i = 0; i < grain.length; i++) {
    seed = 16807 * seed % 2147483647;
    grain[i] = seed / 2147483647 - .5;
    image.data[4 * i + 3] = 255;
  }
  const sheet = {surface, context, image, grain, light: new Float32Array(h + 4)};
  sheets.set(canvas, sheet);
  return sheet;
}

function aperture(ctx, {width, height, cues, reducedMotion, state}) {
  const {sustain, pulse, voice, pitch, lift} = cues;
  const {surface, context, image, grain, light} = sheetFor(ctx.canvas, width, height);
  const w = surface.width, h = surface.height;
  const pixels = image.data;
  const move = reducedMotion ? 0 : 1;
  const breath = move * sustain * Math.sin(.77 * state.position);
  const rise = move * voice * (.1 + pitch * .9);
  const open = move * (.24 * sustain + .26 * lift);
  const exposure = .74 + .35 * sustain + .15 * lift;
  for (let x = 0; x < w; x++) {
    light.fill(0);
    const u = (x + .5) / w * 2 - 1;
    const knee = u + .12 + breath * .12;
    const center = .54 - .23 * u - .118 * Math.sin(knee * 4.6 + .28 * breath)
      - rise * .04 * (1 - u*u);
    const bend = .23 * Math.sin(4.3 * knee - .35 + open) + .063 * breath;
    const curl = .20 * Math.cos(5.5 * knee - .38) - .08 * rise;
    const twist = .27 + open * .19 - .04 * Math.sin(u * 9);
    const weight = (1 - u * u) ** 2 * exposure;
    const accent = voice * Math.exp(-18 * (u - .19 - pitch * .32) ** 2);
    const low = pulse * Math.exp(-14 * (u + .39) ** 2);
    // A single column of irradiance. Subpixel splats avoid stair-stepped highlights.
    for (let k = 0; k < 2*h; k++) {
      const z = (k + .5) / h - 1;
      const mask = 1 - z*z;
      const dy = z * (bend + z * (curl + z * twist));
      const y = (center + dy * (1 + open) + low * move * .05 * z) * h + 1;
      if (y < 1 || y > h + 1) continue;
      const j = Math.floor(y);
      const energy = mask * (.12 + z*z * .4 + .26 * accent + .22 * low);
      light[j] += energy * (j + 1 - y);
      light[j+1] += energy * (y - j);
    }
    for (let j = 1, p = x; j <= h; j++, p += w) {
      const intensity = (light[j-1] + 2*light[j] + light[j+1]) * .25 * weight;
      const silver = intensity / (intensity + 1.75);
      const value = silver * 248 + (4 + 24 * silver) * grain[p];
      pixels[4*p] = 12 + value * (.91 + .08 * lift);
      pixels[4*p+1] = 13 + value * .965;
      pixels[4*p+2] = 14 + value * (1.01 - .06 * lift);
    }
  }
  context.putImageData(image, 0, 0);
  ctx.drawImage(surface, 0, 0, width, height);
}

// Two cut-paper ginkgo leaves. The fan opens along an arc, with an independent
// crease, edge and shadow for each fold. The stems stay rooted during the phrase.
function folio(ctx, {width: w, height: h, cues, reducedMotion}) {
  const {sustain, pulse, voice, pitch, lift} = cues;
  const size = Math.min(w, h);
  ctx.save();
  ctx.translate((w - size) / 2, (h - size) / 2);
  ctx.scale(size, size);
  const move = reducedMotion ? 0 : 1;
  const sway = move * (voice * (.04 + pitch * .08) + pulse * .026);
  const spread = move * (sustain * .14 + lift * .22);
  function leaf(x, y, rotation, length, arc, front) {
    // Cut two tapering, curved petioles from a common spine.
    ctx.beginPath();
    ctx.moveTo(.39, .935);
    ctx.bezierCurveTo(.53, .82, x + (front ? -.13 : .08), y + .15, x, y);
    ctx.lineTo(x + Math.sin(rotation) * .028, y - Math.cos(rotation) * .028);
    ctx.lineTo(x + .006, y);
    ctx.bezierCurveTo(x + (front ? -.119 : .09), y + .148, .541, .824, .396, .94);
    ctx.fillStyle = front ? '#355540' : '#173d30';
    ctx.fill();
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rotation);
    ctx.scale(length, length);
    const folds = front ? 32 : 48;
    const shade = front ? 11 : 0;
    function vein(t) {
      const a = t * arc + .043 * Math.sin(t * 5);
      const notch = (center, width) => Math.max(0, 1 - Math.abs(t - center) / width);
      const radius = 1 - .16 * t*t + .05 * Math.sin(7*t) + .026 * Math.cos(18*t)
        - .24 * notch(0, .095) - .1 * notch(-.625, .05) - .135 * notch(.5, .06);
      const bend = .14 * Math.sin(a * 2 + (front ? 1.9 : -.4)) + .095 * Math.cos(t * 5);
      return [Math.sin(a + bend) * radius * .46, -Math.cos(a + bend) * radius * .46,
        Math.sin(a) * radius, -Math.cos(a) * radius];
    }
    let a = vein(-1);
    for (let i = 1; i <= folds; i++) {
      const t = 2 * i / folds - 1;
      const b = vein(t);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(...a);
      ctx.quadraticCurveTo((a[2]+b[2])*.51, (a[3]+b[3])*.51, b[2], b[3]);
      ctx.quadraticCurveTo(b[0], b[1], 0, 0);
      const hue = (front ? 113 : 154) + 9 * Math.sin(t*4) - 8 * lift;
      const light = 31 + shade + 12 * Math.sin(4*t + (front ? .5 : 1.3)) +
        5 * Math.sin(11*t) + (i%2 ? 3 : -3) + 4 * voice + 4 * pulse;
      const pigment = l => 'hsl(' + hue + ' ' + (front ? 24 : 48) + '% ' + l + '%)';
      ctx.fillStyle = gradient(ctx, 0, 0, b[2], b[3], [
        pigment(9 + shade), pigment(light * .78), pigment(light + 5 * sustain), pigment(light + 12),
      ]);
      ctx.fill();
      ctx.strokeStyle = pigment(light - 7);
      ctx.lineWidth = .75 / (size * length);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(...a);
      ctx.strokeStyle = i%2 ? '#022f2344' : '#e2ffd56e';
      ctx.lineWidth = .004;
      ctx.stroke();
      a = b;
    }
    ctx.restore();
  }
  leaf(.475, .527, -.41 - sway, .435, .997 + spread, false);
  leaf(.535, .663, 1.06 - sway * 1.3, .355, .91 + spread * .78, true);
  ctx.restore();
}

function mountScene(container, transport, {scene = 'aperture', cues = () => ({})} = {}) {
  const draw = scene === 'aperture' ? aperture : scene === 'folio' ? folio : scene;
  if (typeof draw !== 'function') throw new TypeError('Unknown Setloom scene');
  const canvas = container.ownerDocument.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D is unavailable');
  canvas.setAttribute('aria-hidden', 'true');
  canvas.style.cssText = 'display:block;width:100%;height:100%';
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  let lastPaint = -Infinity;
  let lastState;
  let visible = true;
  const paint = state => {
    // Use the transport's clock, with no independent animation loop.
    if (!visible) return;
    const now = performance.now();
    if (state.playing && lastState?.playing && lastState.option === state.option &&
        sameSelection(state.activeStems, lastState.activeStems) &&
        Math.abs(state.position - lastState.position) < .15 && now - lastPaint < (motion.matches ? 160 : 30)) return;
    lastState = state;
    lastPaint = now;
    const {width, height} = canvas;
    const {sustain, pulse, voice, pitch, lift} = cues(state);
    ctx.clearRect(0, 0, width, height);
    ctx.save();
    try {
      draw(ctx, {width, height, state, reducedMotion: motion.matches, cues: {
        sustain: unit(sustain), pulse: unit(pulse), voice: unit(voice), pitch: unit(pitch), lift: unit(lift),
      }});
    } finally {
      ctx.restore();
    }
  };
  function sameSelection(a, b) {
    return a === b || (a?.length === b?.length && a.every((id, i) => id === b[i]));
  }
  function size() {
    const ratio = Math.min(2, globalThis.devicePixelRatio || 1, 1920 / Math.max(1, container.clientWidth, container.clientHeight));
    const width = Math.max(1, Math.round(container.clientWidth * ratio));
    const height = Math.max(1, Math.round(container.clientHeight * ratio));
    if (canvas.width === width && canvas.height === height) return false;
    canvas.width = width;
    canvas.height = height;
    return true;
  }
  function refresh() {
    lastState = null;
    paint(transport.state());
  }
  const observer = new ResizeObserver(() => { if (size()) refresh(); });
  const visibility = typeof IntersectionObserver === 'undefined' ? null : new IntersectionObserver(entries => {
    const wasVisible = visible;
    visible = entries[entries.length - 1].isIntersecting;
    if (visible && !wasVisible) refresh();
  });
  container.appendChild(canvas);
  let unsubscribe;
  function destroy() {
    observer.disconnect();
    visibility?.disconnect();
    motion.removeEventListener('change', refresh);
    unsubscribe?.();
    canvas.remove();
  }
  try {
    size();
    // Transport.subscribe delivers the initial state synchronously. A faulty
    // painter must not prevent other listeners from receiving the next tick.
    let firstError;
    unsubscribe = transport.subscribe(state => {
      try { paint(state); }
      catch (error) {
        if (!unsubscribe) firstError = error;
        else {
          destroy();
          console.error('Setloom scene stopped', error);
        }
      }
    });
    if (firstError) throw firstError;
    observer.observe(container);
    visibility?.observe(container);
    motion.addEventListener('change', refresh);
  } catch (error) {
    destroy();
    throw error;
  }
  return destroy;
}

export { mountScene, aperture, folio };
