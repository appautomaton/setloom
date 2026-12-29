/* SPDX-License-Identifier: AGPL-3.0-only */
'use strict';
// Setloom Booth, the page we review songs on. A song of our own is one version. A reconstruction is two, the original A
// and the replay B, and they share one waveform: A above the middle and B below it, at one scale. Where they agree the
// shape is even, and where they differ it is lopsided. When a part or a group plays alone, the mix stays behind it as a
// shadow and its own recordings are drawn on top, each on the side of its version. One stem of the original is often
// several parts of ours. They form a group, which is compared as a whole, and next to one part of it the original shows
// the stem that holds that part. Every part has a pad and a colour. The original is white wherever it is drawn, so a row or
// a waveform with white in it can be compared. Ours takes the colour of whatever is chosen on the pads.
(() => {
  const $ = id => document.getElementById(id);
  const {session, presentation: view = {}, exports = {}, mp3Indices} = SetloomAudition.read();
  const transport = mp3Indices
    ? makePlayer($('audition-audio'), session, mp3Indices)
    : new SetloomAudition.Transport(session, $('audition-audio'));
  const clock = SetloomAudition.formatTime, clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const duration = Math.max(0.001, view.duration_seconds || transport.state().bounds[1] || 1);
  const barLength = view.bpm ? 240 / view.bpm : 0, origin = view.grid_origin_seconds || 0;
  // A page without versions offers every recording it has.
  const editions = view.editions?.length ? view.editions : session.options.map(o => ({id: o.id, label: o.label, mixOption: o.id})), passages = view.passages || [], lyrics = view.lyrics || [];
  const scored = new Map((view.score?.parts || []).map(p => [p.id, p]));
  const parts = (view.parts || []).map(part => ({...part, notes: [...(scored.get(part.id)?.notes || [])].sort((a, b) => a[0] - b[0]), struck: scored.get(part.id)?.kind !== 'tonal'}));
  // Groups come from whoever made the song. An older page only has a group name on each part.
  const groups = (view.groups || []).map(g => ({...g, parts: parts.filter(p => g.parts.includes(p.id))}));
  for (const part of parts) {
    if (groups.some(g => g.parts.includes(part))) continue;
    const name = part.group || '', last = groups.at(-1); if (last?.loose && last.name === name) last.parts.push(part); else groups.push({name, loose: true, parts: [part], options: {}});
  }
  // Every part has a number, so that a listener can say "number 12". It counts through the groups in their order.
  let count = 0;
  for (const group of groups) {
    for (const part of group.parts) { part.parent = group; count++; part.number ??= count; }
    // A group of one is that part.
    if (group.parts.length === 1) { const [{options, notes, role, number}] = group.parts; Object.assign(group, {options, notes, number, role: group.role || role}); }
  }
  // The groups share the colour wheel, larger ones getting more of it, and the parts of a group are neighbours in its share.
  const weight = groups.reduce((sum, g) => sum + Math.sqrt(g.parts.length || 1), 0); let turn = 250;
  for (const group of groups) {
    const slice = 360 * Math.sqrt(group.parts.length || 1) / weight, reach = slice * .6; group.hue = turn + reach / 2;
    for (const [i, part] of group.parts.entries()) part.hue = turn + (group.parts.length > 1 ? reach * i / (group.parts.length - 1) : reach / 2);
    turn += slice;
  }
  // Yellow is a light colour and blue a dark one. At one lightness for all, yellow would turn to mud.
  const lightness = hue => .77 + .09 * Math.cos((hue - 105) * Math.PI / 180);
  const single = unit => unit?.parts?.length === 1 ? unit.parts[0] : unit;
  const say = error => { $('status').textContent = error?.message || ''; };
  const attempt = fn => { try { say(); Promise.resolve(fn()).catch(say); } catch (error) { say(error); } };
  const href = path => path.split('/').map(encodeURIComponent).join('/');
  const make = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); if (kids.length) n.append(...kids); return n; };
  SetloomAudition.bindDownloads(exports);

  // Two editions share a baseline. With three or more, each button owns
  // a full waveform row that never moves when another edition is selected.
  const pair = editions.length > 1, stacked = editions.length > 2;
  const lanes = editions.map((e, i) => ({
    e, center: stacked ? (i + .5) / editions.length : .5,
    ways: editions.length === 2 ? [i ? 1 : -1] : [-1, 1],
  }));
  const laneCount = stacked ? editions.length : 1;
  let alternate = editions[1] || null;
  // What is heard: one version, and in it the mix, a group or a part. `find` says which recording that is. For a part
  // without one of its own it is the stem of its group, and `wider` says so.
  let focus = null, version = editions.find(e => e.mixOption === transport.state().option) || editions[0];
  const has = (e, unit) => { const id = unit.options?.[e.id]; return id && transport.options.has(id) ? id : null; };
  const find = (e, unit) => { if (!unit) return {id: e.mixOption}; const own = has(e, unit), wide = !own && unit.parent && has(e, unit.parent); return own ? {id: own, unit} : wide ? {id: wide, unit: unit.parent, wider: true} : null; };

  // ---- What stands still
  $('facts').append(...[view.eyebrow, ...(view.meta || [])].filter(Boolean).map(text => make('span', {textContent: text})));
  if (view.estimatesHref) $('links').append(make('a', {href: href(view.estimatesHref), textContent: view.estimatesLabel || 'Separated stems', target: '_blank', rel: 'noopener'}));
  for (const file of view.downloads || []) $('links').append(make('a', {href: file.path ? href(file.path) : file.href, download: '', textContent: file.label}));
  $('footnote').textContent = view.footnote || '';
  $('keys').textContent = ['Space plays.', stacked ? 'Press a version letter to hear that row.' : pair && 'A switches the version.', 'L loops.', passages.length && '↑ and ↓ go from passage to passage.', 'Z zooms.', 'R slows down.', parts.length && 'Esc brings the full mix back.', 'Click a waveform to seek in that version. Drag to scrub or scroll to zoom.', parts.length && 'Point at the pads to read their names.', pair && parts.length && 'A white bar is the original of the pads below it.'].filter(Boolean).join(' ');

  // ---- The recordings, as levels from 0 to 255
  const unpack = text => { const raw = atob(text), out = new Uint8Array(raw.length); for (let k = 0; k < raw.length; k++) out[k] = raw.charCodeAt(k); return out; };
  // A strike rises at once and dies away slowly. Without the slow part a bass note, which swings fifty times a second,
  // would draw a comb of its own swings.
  const settle = (data, step, rate) => { const soft = new Uint8Array(data.length), fades = [.93, .88, .8]; for (let at = 0; at < step; at++) { const fade = fades[at] ** (150 / rate); let level = 0; for (let k = at; k < data.length; k += step) soft[k] = level = Math.max(data[k], level * fade); } return soft; };
  const mixes = new Map(), alone = new Map();
  for (const e of editions) {
    const packed = view.bands?.peaks?.[e.mixOption], bins = view.spectralWaveforms?.[e.mixOption]?.bins || [], rate = packed ? view.bands.rate : bins.length / duration;
    const data = packed ? unpack(packed) : Uint8Array.from(bins.flatMap(([level, low, high]) => [low, 100 - low - high, high].map(share => Math.min(255, level * 2.55 * Math.sqrt(share / 50)))));
    mixes.set(e.id, {data: settle(data, 3, rate || 1), rate: rate || 1, step: 3});
  }
  const levels = id => { const packed = id && view.partLevels?.peaks?.[id]; if (!packed) return null; if (!alone.has(id)) alone.set(id, {data: settle(unpack(packed), 1, view.partLevels.rate), rate: view.partLevels.rate, step: 1}); return alone.get(id); };
  const recording = (unit, e) => levels(find(e, unit)?.id);
  // A group that nobody mixed together is drawn as the loudest of its parts.
  const shape = (unit, e) => {
    const own = levels(has(e, unit)); if (own || !unit.parts) return own;
    const heard = unit.parts.map(p => levels(has(e, p))).filter(Boolean); if (!heard.length) return null;
    const made = (unit.shapes ||= new Map()).get(e.id); if (made) return made;
    const data = new Uint8Array(heard[0].data.length); for (const h of heard) for (let k = 0; k < data.length; k++) if (h.data[k] > data[k]) data[k] = h.data[k];
    const joined = {...heard[0], data}; unit.shapes.set(e.id, joined); return joined;
  };
  const loudest = ({data, step}, band, a, b) => { let top = 0; for (let k = Math.max(0, Math.floor(a)), end = Math.min(data.length / step, Math.max(k + 1, Math.ceil(b))); k < end; k++) top = Math.max(top, data[step * k + band]); return top / 255; };
  const usual = ({data, step}, band, a, b) => { let sum = 0, n = 0; for (let k = Math.max(0, Math.floor(a)), end = Math.min(data.length / step, Math.max(k + 1, Math.ceil(b))); k < end; k++, n++) sum += data[step * k + band]; return n ? sum / n / 255 : 0; };

  // ---- Drawing
  let sizes = new Map(), span = 8, tapeCenter = 0;
  const fit = canvas => { const {width, height} = canvas.getBoundingClientRect(), dpr = globalThis.devicePixelRatio || 1; canvas.width = Math.round(width * dpr); canvas.height = Math.round(height * dpr); const ctx = canvas.getContext('2d'); ctx.scale(canvas.width / (width || 1), canvas.height / (height || 1)); return {ctx, width, height}; };
  // Two shades, for the body of a sound and for the bright sounds in it. A mix is white and so is everything from the
  // original, and what we play has the colour of its part.
  const ink = (light, chroma, hue) => `oklch(${light.toFixed(3)} ${chroma} ${hue.toFixed(1)})`;
  const inks = (unit, light, e) => {
    if (light === 'shadow') return [ink(.23, 0, 0), ink(.23, 0, 0)];
    if (!unit) return light === 'heard' ? [ink(.72, 0, 0), ink(.97, 0, 0)] : [ink(.36, 0, 0), ink(.5, 0, 0)];
    if (pair && e === editions[0]) return [ink({heard: .84, rest: .56, quiet: .3}[light], 0, 0)];
    const l = lightness(unit.hue); return light === 'heard' ? [ink(l, .17, unit.hue)] : light === 'quiet' ? [ink(.3, .04, unit.hue)] : [ink(l - .32, .09, unit.hue)];
  };
  // An outline from the first moment on screen to the last, on one side of the middle.
  function outline(ctx, height, way, middle, from, to, by, x, least = .75) { ctx.beginPath(); ctx.moveTo(x(from), middle); let k = from; for (; k < to; k += by) ctx.lineTo(x(k + by / 2), middle + way * Math.max(least, height(k, k + by))); ctx.lineTo(x(k), middle); ctx.fill(); }

  function run(t) {
    tapeCenter = t;
    const {ctx, width, height} = sizes.get($('tape')), from = t - span / 2, scale = width / span, room = Math.max(1, height / (2 * laneCount) - (stacked ? 6 : 14)), x = s => (s - from) * scale, {loop} = transport.state(), solo = focus;
    ctx.clearRect(0, 0, width, height);
    if (loop) { ctx.fillStyle = 'rgb(255 255 255 / .07)'; ctx.fillRect(x(loop.start), 0, (loop.end - loop.start) * scale, height); }
    if (barLength && barLength * scale > 16) { ctx.fillStyle = 'rgb(255 255 255 / .06)'; for (let k = Math.ceil((Math.max(0, from) - origin) / barLength); origin + k * barLength < Math.min(duration, from + span); k++) ctx.fillRect(Math.round(x(origin + k * barLength)), 0, 1, height); }
    for (const {e, center, ways} of lanes) {
      const middle = center * height;
      const layers = [[mixes.get(e.id), solo ? 'shadow' : e === version ? 'heard' : 'rest']], own = solo && recording(solo, e);
      if (own) layers.push([own, e === version ? 'heard' : 'rest']);
      for (const [sound, light] of layers) {
        const {rate, data, step} = sound, by = Math.max(1, Math.ceil(1.5 * rate / scale)), first = Math.floor(Math.max(0, from) * rate / by) * by, last = Math.min(data.length / step, (from + span) * rate + by), at = k => x(k / rate), [body, bright] = inks(step === 1 ? solo : null, light, e);
        for (const way of ways) {
          ctx.fillStyle = body; outline(ctx, (a, b) => room * (step === 1 ? loudest(sound, 0, a, b) ** .9 : Math.max(loudest(sound, 0, a, b), .8 * loudest(sound, 1, a, b) ** 1.2)), way, middle, first, last, by, at);
          if (step === 3 && light !== 'shadow') { ctx.fillStyle = bright; outline(ctx, (a, b) => room * .42 * loudest(sound, 2, a, b) ** 1.8, way, middle, first, last, by, at); }
        }
      }
    }
    // A note marker sits on each baseline, at the same session time.
    for (let row = 0; row < laneCount; row++) {
      const middle = (row + .5) * height / laneCount;
      if (solo?.notes?.length) { ctx.fillStyle = 'rgb(255 255 255 / .85)'; let free = -9; for (let i = after(solo, from); i < solo.notes.length && solo.notes[i][0] < from + span; i++) { const at = x(solo.notes[i][0]); if (at - free < 5) continue; free = at; ctx.fillRect(at - .75, middle - 5, 1.5, 10); } }
      ctx.fillStyle = 'rgb(255 255 255 / .16)'; ctx.fillRect(0, middle - .5, width, 1);
    }
    ctx.fillStyle = 'rgb(255 255 255 / .7)'; for (const p of passages) if (p.start > from && p.start < from + span) ctx.fillRect(x(p.start) - .75, 0, 1.5, 10);
  }
  const after = (part, t) => { let a = 0, b = part.notes.length; while (a < b) { const m = (a + b) >> 1; if (part.notes[m][0] < t) a = m + 1; else b = m; } return a; };

  // The whole song, by how loud each stretch is on average, which reads calmer than its peaks.
  function whole() {
    const {ctx, width, height} = sizes.get($('wave')), room = Math.max(1, height / (2 * laneCount) - 1), solo = focus;
    ctx.clearRect(0, 0, width, height);
    for (const {e, center, ways} of lanes) {
      const middle = center * height;
      const own = solo && recording(solo, e), layers = [[mixes.get(e.id), solo ? 'shadow' : e === version ? 'heard' : 'rest'], ...(own ? [[own, e === version ? 'heard' : 'rest']] : [])];
      for (const [sound, light] of layers) for (const way of ways) {
        const share = duration * sound.rate / width; ctx.fillStyle = inks(sound.step === 1 ? solo : null, light, e)[0];
        outline(ctx, (a, b) => room * Math.min(1, sound.step === 1 ? 1.5 * usual(sound, 0, a * share, b * share) : Math.max(1.15 * usual(sound, 0, (a - 2) * share, (b + 2) * share), 1.1 * usual(sound, 1, (a - 2) * share, (b + 2) * share))), way, middle, 0, width, 2, px => px);
      }
    }
    const {loop} = transport.state(); if (loop) { ctx.fillStyle = 'rgb(255 255 255 / .22)'; ctx.fillRect(loop.start / duration * width, 0, Math.max(2, (loop.end - loop.start) / duration * width), height); }
  }

  // The rows, each the shape of one recording over the whole song. A row with both versions has the original above and the
  // replay below, as everywhere. With only one of them the shape is even.
  function table() {
    if (!rows.length) return;
    const {ctx, width, height} = sizes.get(field); ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = 'rgb(255 255 255 / .05)'; for (const m of marks) if (m.start) ctx.fillRect(Math.round(m.start / duration * width), 0, 1, height);
    for (const {unit, y, tall} of rows) {
      const visible = lanes.filter(({e}) => shape(unit, e)), multiple = visible.length > 1;
      const room = stacked && multiple ? Math.max(1, tall / (2 * laneCount) - 1) : tall / 2 - 3;
      for (const {e, center, ways} of visible) {
        const sound = shape(unit, e), middle = y + tall * (multiple ? center : .5);
        ctx.fillStyle = 'rgb(255 255 255 / .07)'; ctx.fillRect(0, middle - .5, width, 1);
        const share = duration * sound.rate / width, related = !focus || focus === unit || focus.parent === unit || unit.parent === focus; ctx.fillStyle = inks(unit, !related ? 'quiet' : multiple && e !== version ? 'rest' : 'heard', e)[0];
        for (const way of multiple ? ways : [-1, 1]) outline(ctx, (a, b) => { const v = usual(sound, 0, (a - 1) * share, (b + 1) * share); return v < .012 ? 0 : Math.max(1, room * Math.min(1, 1.35 * v ** .8)); }, way, middle, 0, width, 2, px => px, 0);
      }
    }
  }

  // ---- What moves with the music
  const passageAt = t => passages.findLast(p => t >= p.start - 0.001) || passages[0] || null;
  function levelAt(part, t) {
    if (!part.notes.length) { const sound = levels(has(version, part)) || levels(has(editions.at(-1), part)); return sound ? loudest(sound, 0, t * sound.rate, t * sound.rate + 1) : 0; }
    let top = 0;
    for (let i = after(part, t + .001) - 1, seen = 0; i >= 0 && seen < 10; i--, seen++) { const [a, b, , velocity = 96] = part.notes[i], age = t - a, force = .4 + .6 * velocity / 127; top = Math.max(top, force * (part.struck ? Math.exp(-age / .12) : t < b ? .5 + .5 * Math.exp(-age / .2) : .5 * Math.exp(-(t - b) / .1))); }
    return top;
  }
  // A name is lit while its part plays within a bar of now, so the parts of a passage stand out from the rest.
  const nearby = (part, t) => { const reach = barLength || 2; if (!part.notes.length) return levelAt(part, t) > .02; const i = after(part, t - reach); return part.notes[i]?.[0] < t + reach || part.notes.slice(Math.max(0, i - 6), i).some(n => n[1] > t); };
  // A group and a part may share an id.
  const chosen = () => focus && `${focus.parts ? 'group' : 'part'} ${focus.id || focus.name}`;
  const FRAME = 1000 / 24;
  let heard = '', drawn = '', due = 0, seen = true;
  function follow(state) {
    const t = state.position, passage = passageAt(t), now = globalThis.performance?.now() ?? 0;
    const said = `${state.wanted}|${state.option}|${version.id}|${chosen()}|${passage?.id ?? passage?.start}|${state.loop?.start}|${state.loop?.end}|${state.playbackRate}`;
    if (said !== heard) { heard = said; tell(state, passage); due = 0; }
    if (state.playing && now < due - 2) return;
    due = Math.max(due + FRAME, now);
    if (seen) run(t);
    for (const head of heads) head.style.transform = `translateX(${clamp(t / duration, 0, 1) * sizes.get($('wave')).width}px)`;
    for (const part of parts) {
      // A sound that is held keeps its pad well lit, and each new note stands out above that.
      const near = nearby(part, t), on = !focus || focus === part || part.parent === focus, level = on ? levelAt(part, t) : 0, glow = Math.round(Math.max(on && near ? .2 : 0, Math.min(1, 1.25 * level ** .8)) * 16) / 16;
      if (glow !== part.glow) { part.glow = glow; part.pad.style.setProperty('--glow', glow); }
      if (near !== part.near) { part.near = near; part.row?.classList.toggle('near', near); }
    }
    for (const group of groups) { const near = group.parts.length ? group.parts.some(p => p.near) : true; if (near !== group.near) { group.near = near; for (const node of [group.row, group.pad]) node?.classList.toggle('near', near); } }
    const text = clock(t); if ($('time').textContent !== text) { $('time').textContent = text; $('wave').setAttribute('aria-valuenow', t.toFixed(1)); $('wave').setAttribute('aria-valuetext', text); }
    const beats = barLength && t >= origin - .001 ? Math.floor((t - origin) / barLength * 4 + .001) : -1, bar = beats < 0 ? '' : `${Math.floor(beats / 4) + 1}.${beats % 4 + 1}`; if ($('bar').textContent !== bar) $('bar').textContent = bar;
    const line = lyrics.findLast(l => t >= l.a && t < l.z + 0.6); if (line && !focus) $('now-text').textContent = line.words.map(w => w[1]).join(' ');
    say(state.error ? {message: state.error} : null);
  }
  // Runs only when something other than the time has changed.
  function tell(state, passage) {
    if (pair && version !== editions[0]) alternate = version;
    $('play').setAttribute('aria-label', state.wanted ? 'Pause' : 'Play'); $('play-shape').setAttribute('d', state.wanted ? 'M6 5H10V19H6ZM14 5H18V19H14Z' : 'M7 4.5L19.5 12L7 19.5Z');
    $('now-number').textContent = focus?.number || ''; $('now-name').textContent = focus?.name || passage?.name || view.question || ''; $('now-text').textContent = focus ? focus.role || '' : passage?.focus || (passage ? '' : view.subtitle || ''); $('now-text').title = $('now-text').textContent;
    $('all').hidden = !focus;
    // Each button describes the recording beside it.
    for (const [i, button] of [...$('editions').children].entries()) {
      const e = editions[i], found = find(e, focus); button.setAttribute('aria-pressed', String(e === version)); button.disabled = !found;
      button.lastChild.textContent = !focus || found && !found.wider ? e.label : found ? `Whole ${found.unit.name} stem` : 'Not here';
    }
    for (const box of [$('pads'), $('tracks')]) box.classList.toggle('alone', !!focus);
    // The white bar is lit while its recording is heard, which may be because one of the pads below it was chosen.
    const source = pair && version === editions[0] && find(version, focus)?.unit; $('pads').classList.toggle('original', pair && version === editions[0] && !focus);
    for (const unit of [...groups, ...parts]) { const chosen = single(unit) === focus; unit.button?.setAttribute('aria-pressed', String(chosen)); unit.pad?.setAttribute('aria-pressed', String(chosen && source !== focus)); }
    for (const {unit, top} of caps) top.setAttribute('aria-pressed', String(!!source && source === single(unit)));
    for (const {unit, e, key} of keys) key.setAttribute('aria-pressed', String(single(unit) === focus && e === version));
    $('loop').setAttribute('aria-pressed', String(!!state.loop)); $('length').textContent = lengthName(); $('speed').textContent = `${Math.round(state.playbackRate * 100)}%`;
    for (const {mark, button} of named) button.setAttribute('aria-current', String(!!passage && mark.start <= passage.start && passage.start < mark.end));
    const shown = `${version.id}|${chosen()}|${state.loop?.start}|${state.loop?.end}`; if (shown !== drawn) { drawn = shown; whole(); table(); }
  }

  // ---- What a person can do
  let bars = 4, came = null;
  const lengthName = () => barLength ? bars < 1 ? `${bars * 4} beat${bars * 4 > 1 ? 's' : ''}` : `${bars} bar${bars > 1 ? 's' : ''}` : 'passage';
  const cue = p => { if (p) { transport.setLoop(null); transport.seek(p.start); } };
  const move = by => { if (!passages.length) return; const t = transport.now(), i = passages.indexOf(passageAt(t)), again = by < 0 && t - passages[i].start > 1.5; cue(passages[clamp(i + (again ? 0 : by), 0, passages.length - 1)]); };
  const loop = () => {
    if (transport.state().loop) return transport.setLoop(null);
    const t = transport.now(), p = passageAt(t), start = barLength ? origin + Math.max(0, Math.floor((t - origin) / barLength + .001)) * barLength : p?.start, end = barLength ? start + bars * barLength : p?.end;
    if (end > start) transport.setLoop({start: Math.max(0, start), end: Math.min(duration, end)});
  };
  const stretch = by => { bars = clamp(bars * by, .25, 32); $('length').textContent = lengthName(); const {loop: on, position} = transport.state(); if (on) { const end = Math.min(duration, on.start + bars * barLength); transport.setLoop({start: on.start, end}); if (position >= end) transport.seek(on.start, {keepLoop: true}); } };
  const zoom = seconds => { span = clamp(seconds, 2, 64); run(transport.now()); };
  const SPEEDS = [1, .75, .5], speed = () => transport.setPlaybackRate(SPEEDS[(SPEEDS.indexOf(transport.state().playbackRate) + 1) % SPEEDS.length]);
  // Choosing something that only the other version has goes there, and the full mix then comes back where the listener was.
  const hear = (e, unit) => { const found = find(e, unit); if (!found) return; version = e; focus = unit; attempt(() => transport.select(found.id)); follow(transport.state()); };
  const full = () => { if (!focus) return; const back = came || version; came = null; hear(back, null); };
  // What is pressed is what is heard: a white key plays the original, and a coloured one plays ours.
  const take = (pressed, e) => { const unit = single(pressed); if (focus === unit && version === e) return full(); if (e !== version) came ??= version; hear(e, unit); };
  const pick = unit => { const e = alternate && has(alternate, unit) ? alternate : editions.find(e => has(e, unit)); if (e) take(unit, e); };
  const choose = e => { if (e !== version && find(e, focus)) { came = null; hear(e, focus); } };
  const flip = () => { const i = editions.indexOf(version), other = [...editions.slice(i + 1), ...editions.slice(0, i)].find(e => find(e, focus)); if (other) choose(other); };
  $('play').onclick = () => attempt(() => transport.toggle()); $('prev').onclick = () => move(-1); $('next').onclick = () => move(1); $('prev').hidden = $('next').hidden = !passages.length;
  $('loop').onclick = loop; $('shorter').onclick = () => stretch(.5); $('longer').onclick = () => stretch(2); $('shorter').hidden = $('longer').hidden = !barLength; $('looper').hidden = !barLength && !passages.length;
  $('speed').onclick = speed; $('in').onclick = () => zoom(span / 2); $('out').onclick = () => zoom(span * 2); $('all').onclick = full;
  SetloomAudition.bindKeyboard(transport, globalThis, {onFlipAB: flip, onEdition: stacked ? index => { if (!editions[index]) return false; choose(editions[index]); return true; } : null, onToggleLoop: loop, onFullMix: full, onEscape: full, onZoom: () => zoom(span <= 4 ? 32 : span / 2), onRate: speed});
  globalThis.addEventListener?.('keydown', event => { if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown' || event.metaKey || event.ctrlKey || event.altKey || !passages.length) return; event.preventDefault(); move(event.key === 'ArrowUp' ? -1 : 1); });
  // After a click the keys belong to the page again, so that Space plays instead of pressing the same button once more.
  document.addEventListener('pointerup', () => setTimeout(() => { if (document.activeElement !== $('wave')) document.activeElement?.blur?.(); }));

  // Use the frame under the pointer when the press began. Playback may
  // advance before release, and switching editions can redraw the tape.
  let hand = null;
  $('tape').addEventListener('pointerdown', event => {
    if (event.button || hand) return;
    const box = $('tape').getBoundingClientRect();
    const row = Math.floor((event.clientY - box.top) * editions.length / box.height);
    const secondsPerPixel = span / box.width;
    $('tape').setPointerCapture(event.pointerId);
    hand = {
      id: event.pointerId, x: event.clientX, y: event.clientY, center: tapeCenter, secondsPerPixel,
      edition: editions[clamp(row, 0, editions.length - 1)],
      time: tapeCenter + (event.clientX - box.left - box.width / 2) * secondsPerPixel,
    };
  });
  $('tape').addEventListener('pointermove', event => {
    if (!hand || event.pointerId !== hand.id) return;
    const delta = hand.x - event.clientX;
    if (!hand.dragging) {
      if (Math.abs(delta) < 4) return;
      hand.dragging = true;
      hand.resume = transport.state().wanted;
      if (hand.resume) transport.pause();
    }
    transport.seek(hand.center + delta * hand.secondsPerPixel);
  });
  const release = event => {
    if (!hand || event.pointerId !== hand.id) return;
    const press = hand;
    hand = null;
    if (press.dragging) {
      if (press.resume) attempt(() => transport.play());
    } else if (event.type === 'pointerup' && Math.abs(event.clientY - press.y) < 8) {
      choose(press.edition);
      transport.seek(press.time);
    }
  };
  $('tape').addEventListener('pointerup', release); $('tape').addEventListener('pointercancel', release);
  $('tape').addEventListener('wheel', event => {
    if (event.shiftKey || Math.abs(event.deltaX) > Math.abs(event.deltaY)) { event.preventDefault(); transport.seek(transport.now() + (event.deltaX || event.deltaY) / $('tape').clientWidth * span); }
    else if (event.ctrlKey || matchMedia('(min-width: 1041px)').matches) { event.preventDefault(); zoom(span * Math.exp(event.deltaY * (event.ctrlKey ? .01 : .003))); }
  }, {passive: false});
  const share = event => { const box = $('wave').getBoundingClientRect(); return clamp((event.clientX - box.left) / box.width, 0, 1); };
  $('wave').setAttribute('aria-valuemax', duration.toFixed(1));
  $('wave').addEventListener('pointerdown', event => { if (event.button) return; $('wave').setPointerCapture(event.pointerId); transport.seek(share(event) * duration); });
  // Names appear under the pointer, so they need not all stand on the page.
  const hint = (text, x, y) => { const tip = $('tip'); tip.hidden = !text; if (!text) return; tip.textContent = text; tip.style.left = `${clamp(x - tip.offsetWidth / 2, 4, innerWidth - tip.offsetWidth - 4)}px`; tip.style.top = `${y}px`; };
  $('wave').addEventListener('pointermove', event => { const at = share(event); if (event.buttons) transport.seek(at * duration); if (event.pointerType !== 'touch') hint([clock(at * duration), passages.length && passageAt(at * duration).name].filter(Boolean).join('  '), event.clientX, $('wave').getBoundingClientRect().bottom + 6); });
  $('wave').addEventListener('pointerleave', () => hint());

  // ---- The versions, the passages and the parts
  if (pair) for (const e of editions) { const b = make('button', {type: 'button', title: e.note || '', onclick: () => choose(e)}, make('b', {textContent: String.fromCharCode(65 + editions.indexOf(e))}), make('span')); b.dataset.edition = e.id; $('editions').append(b); }
  $('booth').classList.toggle('single', !pair);
  $('booth').classList.toggle('stacked', stacked);
  $('booth').style.setProperty('--versions', editions.length);
  const sectionOf = p => p.section || p.name, marks = passages.reduce((list, p) => { const name = sectionOf(p); if (list.at(-1)?.name === name) list.at(-1).end = p.end; else list.push({name, start: p.start, end: p.end}); return list; }, []);
  let named = [];
  function label() {
    const width = $('map').clientWidth; let free = -Infinity; named = []; $('labels').replaceChildren();
    for (const [i, mark] of marks.entries()) {
      const left = mark.start / duration * width;
      if (left < free) continue;
      const next = marks[i + 1], right = next ? next.start / duration * width - 8 : width;
      const button = make('button', {type: 'button', textContent: mark.name, title: mark.name, onclick: () => cue(mark)});
      button.style.left = `${left}px`;
      // Keep the next cue reachable when a long title would cover its start.
      if (right - left >= 42) button.style.maxWidth = `${right - left}px`;
      $('labels').append(button);
      if (left + button.offsetWidth > width + .5) { button.remove(); continue; }
      free = left + button.offsetWidth + 7;
      named.push({mark, button});
    }
  }
  const heads = [...document.querySelectorAll('.head')];
  const names = $('tracks').querySelector('.names'), field = $('tracks').querySelector('canvas'), rows = [], keys = [];
  // Whatever more than one version has can be compared, and its row has a key for each of them. On the pads the original
  // is a white bar above what we made of it: above a group when one stem became several parts, or above a single pad.
  const shared = unit => { const found = editions.filter(e => has(e, unit)); return found.length > 1 ? found : []; }, letter = e => String.fromCharCode(65 + editions.indexOf(e));
  const caps = [], cap = unit => { const top = make('button', {type: 'button', className: 'cap', textContent: 'A', title: `${unit.name}, ${editions[0].label}`, onclick: () => take(unit, editions[0])}); caps.push({unit, top}); return top; };
  const capped = unit => pair && !!has(editions[0], unit);
  const keysOf = unit => shared(unit).map(e => { const key = make('button', {type: 'button', className: 'key', textContent: letter(e), title: `${unit.name}, ${e.label}`, onclick: () => take(unit, e)}); keys.push({unit, e, key}); return key; });
  const press = (unit, className, ...kids) => { const b = make('button', {type: 'button', className, disabled: !editions.some(e => has(e, unit)), onclick: () => pick(unit)}, ...kids); b.style.setProperty('--h', unit.hue.toFixed(1)); b.style.setProperty('--l', lightness(unit.hue).toFixed(3)); return b; };
  const row = (unit, className) => { unit.button = press(unit, '', ...(unit.number ? [make('b', {textContent: unit.number})] : []), unit.name); unit.button.title = unit.role || ''; unit.button.dataset.part = unit.id || ''; unit.row = make('div', {className}, unit.button, ...keysOf(unit)); names.append(unit.row); rows.push({unit}); };
  for (const group of groups) {
    group.bank = make('div', {className: 'bank'});
    if (group.name) { group.pad = press(group, 'mode', group.name); group.bank.append(make('div', {className: 'over'}, ...(capped(group) ? [cap(group)] : []), group.pad)); row(group, 'row whole'); }
    for (const part of group.parts) { part.pad = press(part, 'pad', make('b', {textContent: part.number}), make('span', {textContent: part.name})); group.bank.append(capped(part) && !(group.name && group.parts.length === 1) ? make('div', {className: 'cell'}, cap(part), part.pad) : part.pad); if (!group.name || group.parts.length > 1) row(part, 'row'); }
    $('pads').append(group.bank);
  }
  $('pads').hidden = $('tracks').hidden = !rows.length;
  field.addEventListener('click', event => { const box = field.getBoundingClientRect(); transport.seek(clamp((event.clientX - box.left) / box.width, 0, 1) * duration); });

  // Small pads have room for a number only, and the name of the one under the pointer stands beside it.
  let small = false;
  for (const part of parts) { part.pad.addEventListener('pointerenter', event => { if (small && event.pointerType !== 'touch') { const box = part.pad.getBoundingClientRect(); hint(`${part.number}  ${part.name}`, box.left + box.width / 2, box.bottom + 4); } }); part.pad.addEventListener('pointerleave', () => hint()); }

  // As many pads above each other as makes them large in this window without leaving much of the field empty. A bank that
  // is not full ends in dark pads. On a phone the banks stand below each other, four pads high.
  function deal() {
    if (!rows.length) return;
    const box = $('pads'), css = globalThis.getComputedStyle(box), gap = parseFloat(css.columnGap) || 0, width = box.clientWidth - parseFloat(css.paddingLeft) - parseFloat(css.paddingRight), most = Math.max(1, Math.floor((width + gap) / (40 + gap)));
    const across = high => groups.reduce((sum, g) => sum + Math.max(1, Math.ceil(g.parts.length / high)), 0), room = innerHeight * .46, rem = parseFloat(globalThis.getComputedStyle(document.documentElement).fontSize) || 16;
    let best = null;
    for (let high = 1; high <= 8; high++) { const columns = across(high); if (columns > most) continue; const wide = (width + gap) / columns - gap, size = Math.min(wide, room / high - gap, 8 * rem), worth = size * parts.length / (high * columns); if (!best || worth > best.worth + 1) best = {high, columns, size, worth}; }
    if (!best || width < 35 * rem && across(4) > most) best = {high: 4, columns: most, size: (width + gap) / most - gap};
    small = best.size < 4.4 * rem; box.classList.toggle('small', small); box.style.setProperty('--columns', best.columns); box.style.setProperty('--pad', `${best.size.toFixed(1)}px`);
    for (const group of groups) {
      const wide = Math.min(best.columns, Math.max(1, Math.ceil(group.parts.length / best.high))), empty = Math.max(best.high, Math.ceil(group.parts.length / wide)) * wide - group.parts.length; group.bank.style.gridColumn = `span ${wide}`;
      for (const n of group.bank.querySelectorAll('.blank')) n.remove(); group.bank.append(...Array.from({length: empty}, () => make('i', {className: 'blank'})));
    }
  }
  function lay() {
    deal(); $('booth').style.setProperty('--field', `${$('pads').offsetHeight || 0}px`);
    for (const item of rows) { item.y = item.unit.row.offsetTop - names.offsetTop; item.tall = item.unit.row.offsetHeight; }
    sizes = new Map([$('wave'), $('tape'), field].map(canvas => [canvas, fit(canvas)])); label(); heard = drawn = ''; follow(transport.state());
  }
  lay(); zoom(span);
  const watched = [$('wave'), $('strip'), $('pads'), names], measure = () => watched.map(n => `${n.clientWidth}x${n.clientHeight}`).join(); let size = measure();
  const watch = new ResizeObserver(() => { if (measure() !== size) { lay(); size = measure(); } }); for (const n of watched) watch.observe(n);
  // Down among the rows the waveform is out of sight and needs no drawing.
  if (globalThis.IntersectionObserver) new IntersectionObserver(([entry]) => { seen = entry.isIntersecting; if (seen) run(transport.now()); }).observe($('strip'));
  if (view.initialSeekSeconds) transport.seek(view.initialSeekSeconds);
  transport.subscribe(follow);
  globalThis.SetloomRoom = {transport, lay, get heard() { return {version: version.id, unit: focus?.id || null}; }, payload: {session, presentation: view}};
})();
