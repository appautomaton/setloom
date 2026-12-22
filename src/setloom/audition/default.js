/* SPDX-License-Identifier: AGPL-3.0-only */
'use strict';
// Setloom Booth, the page we review songs on, is a DJ table. A song of our own is one record on one deck. A reconstruction is two, the original on A
// and the replay on B. They run in step, the crossfader decides which one is heard, and the waveforms pass under one
// line, so what differs stands side by side. The page tells the two apart by the number of editions it gets.
(() => {
  const $ = id => document.getElementById(id);
  const {session, presentation: view = {}, exports = {}} = SetloomAudition.read();
  const transport = new SetloomAudition.Transport(session, $('audition-audio'));
  const clock = SetloomAudition.formatTime, clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const duration = Math.max(0.001, view.duration_seconds || transport.state().bounds[1] || 1);
  const barLength = view.bpm ? 240 / view.bpm : 0, origin = view.grid_origin_seconds || 0;
  // A page without versions offers every recording it has.
  const editions = view.editions?.length ? view.editions : session.options.map(o => ({id: o.id, label: o.label, mixOption: o.id})), passages = view.passages || [], lyrics = view.lyrics || [];
  const notes = new Map((view.score?.parts || []).map(p => [p.id, p]));
  const parts = (view.parts || []).map(part => ({...part, notes: [...(notes.get(part.id)?.notes || [])].sort((a, b) => a[0] - b[0]), struck: notes.get(part.id)?.kind !== 'tonal'}));
  const matrix = new SetloomAudition.EditionMatrix(transport, {editions, parts});
  const say = error => { $('status').textContent = error?.message || ''; };
  const attempt = fn => { try { say(); Promise.resolve(fn()).catch(say); } catch (error) { say(error); } };
  const href = path => path.split('/').map(encodeURIComponent).join('/');
  const make = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); if (kids.length) n.append(...kids); return n; };
  const COLORS = {low: '#2f62ff', mid: '#ff8b2c', high: '#f3f4ff'};
  SetloomAudition.bindDownloads(exports);

  // ---- What stands still
  $('about').textContent = view.eyebrow || '';
  $('facts').append(...(view.meta || []).map(text => make('span', {textContent: text})));
  if (view.estimatesHref) $('links').append(make('a', {href: href(view.estimatesHref), textContent: view.estimatesLabel || 'Separated stems', target: '_blank', rel: 'noopener'}));
  for (const file of view.downloads || []) $('links').append(make('a', {href: file.path ? href(file.path) : file.href, download: '', textContent: file.label}));
  $('footnote').textContent = view.footnote || '';
  $('keys').textContent = ['Space plays.', editions.length > 1 && 'A moves the crossfader.', 'L loops.', passages.length && '1 to 9 press the pads.', 'Z zooms the waveforms.', 'R slows down.', parts.length && 'Esc brings the full mix back.', 'Drag a record or a waveform to look for a spot, and scroll on a waveform to zoom.'].filter(Boolean).join(' ');

  // ---- The records: how loud the low, the middle and the high band are, 0 to 255, `rate` times a second
  const rate = view.bands?.rate || (view.spectralWaveforms?.[editions[0]?.mixOption]?.bins?.length || 1) / duration;
  const bandsOf = edition => {
    const packed = view.bands?.peaks?.[edition.mixOption];
    if (packed) return Uint8Array.from(atob(packed), c => c.charCodeAt(0));
    return Uint8Array.from((view.spectralWaveforms?.[edition.mixOption]?.bins || []).flatMap(([level, low, high]) => [low, 100 - low - high, high].map(share => Math.min(255, level * 2.55 * Math.sqrt(share / 50)))));
  };
  const records = new Map(editions.map(e => [e.id, bandsOf(e)]));
  const loudest = (data, band, a, b) => { let top = 0; for (let k = Math.max(0, Math.floor(a)), end = Math.min(data.length / 3, Math.max(Math.floor(a) + 1, Math.ceil(b))); k < end; k++) top = Math.max(top, data[3 * k + band]); return top / 255; };
  // Low sounds draw the widest shape and high ones the narrowest, one in front of the other. The power keeps what goes on
  // all the time slim, so that a strike stands out of it.
  const BANDS = [[0, COLORS.low, 1, 1], [1, COLORS.mid, .8, 1.25], [2, COLORS.high, .5, 1.6]];

  const fit = canvas => {
    const {width, height} = canvas.getBoundingClientRect(), dpr = globalThis.devicePixelRatio || 1;
    canvas.width = Math.round(width * dpr); canvas.height = Math.round(height * dpr);
    const ctx = canvas.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return {ctx, width, height, dpr};
  };

  // ---- The decks. With more than two versions the first stays on the left and the others take turns on the right.
  let second = editions[1] || null;
  const DISC_TURN = 1.8;   // Seconds for one turn at 33⅓.
  const drawing = `<g fill="none"><circle cx="111" cy="12" r="8.4" fill="#26262a"/><circle cx="111" cy="12" r="5.6" fill="#3b3b42"/><g class="arm"><path d="M111 -1V9" stroke="#8b8b95" stroke-width="5" stroke-linecap="round"/><path d="M111 4V57Q111 63 109 67.5L107.5 71" stroke="#d6d6dd" stroke-width="1.7" stroke-linecap="round"/><path d="M109.6 65.6L104.6 77.2" stroke="#f0f0f3" stroke-width="4.4"/></g><circle cx="111" cy="12" r="2.4" fill="#d6d6dd"/></g>`;
  const decks = editions.slice(0, 2).map((_, i) => {
    const letter = editions.length > 1 ? 'AB'[i] : '', name = make('span'), canvas = make('canvas'), strip = make('div', {className: 'strip'}, canvas, make('p', {}, ...(letter ? [make('b', {textContent: letter})] : []), name));
    const record = make('canvas'), side = make('span'), label = make('div', {className: 'label'}, make('b', {textContent: letter}), side), disc = make('div', {className: 'disc'}, record, label), arm = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    arm.setAttribute('viewBox', '0 0 125 100'); arm.setAttribute('aria-hidden', 'true'); arm.innerHTML = drawing;
    $('strips').append(strip); $(`deck-${'ab'[i]}`).append(disc, arm);
    return {letter, name, canvas, strip, record, side, label, disc, arm: arm.querySelector('.arm'), box: $(`deck-${'ab'[i]}`), get edition() { return i ? second : editions[0]; }};
  });
  $('table').classList.toggle('solo', decks.length < 2);
  $('strips').hidden = [...records.values()].every(data => !data.length); $('table').classList.toggle('plain', $('strips').hidden);

  // A record shows its song from the rim inwards, one groove for each moment. Loud grooves catch the light, as on vinyl,
  // so a break can be seen on it as a dark band.
  const RIM = .97, END = .4;
  function press(deck) {
    const {ctx, width, dpr} = fit(deck.record), data = records.get(deck.edition.id), middle = width / 2, grooves = Math.max(1, Math.round((RIM - END) * middle * dpr));
    ctx.clearRect(0, 0, width, width); ctx.lineWidth = 1.15 / dpr;
    for (let g = 0; g < grooves; g++) {
      const a = g / grooves * duration * rate, b = (g + 1) / grooves * duration * rate, force = [0, 1, 2].reduce((sum, band) => sum + loudest(data, band, a, b), 0) / 3, light = Math.round(16 + 92 * force ** 1.7 * (.8 + .2 * Math.sin(g * 12.9898)));
      ctx.strokeStyle = `rgb(${light} ${light} ${light + 4})`;
      ctx.beginPath(); ctx.arc(middle, middle, (RIM - (RIM - END) * g / grooves) * middle, 0, 7); ctx.stroke();
    }
  }
  // Where the arm has to point for its needle to stand in the groove of `t`. The post and the needle are where the drawing
  // has them, in radii of the disc from its middle.
  const POST = [1.22, -.76], NEEDLE = [(105.4 - 111) / 50, (75.4 - 12) / 50], ARM = Math.hypot(...NEEDLE), AWAY = Math.hypot(...POST), TOWARDS = Math.atan2(-POST[1], -POST[0]);
  const armAt = t => { const r = RIM - (RIM - END) * clamp(t / duration, 0, 1), off = Math.acos(clamp((AWAY ** 2 + ARM ** 2 - r ** 2) / (2 * AWAY * ARM), -1, 1)); return (TOWARDS - off - Math.atan2(NEEDLE[1], NEEDLE[0])) * 180 / Math.PI; };

  // ---- The waveforms, which pass under the line
  const SPANS = [2, 4, 8, 16, 32, 64];
  let span = 8, rem = 14, sizes = new Map();
  function run(deck, t) {
    const {ctx, width, height} = sizes.get(deck.canvas), data = records.get(deck.edition.id), live = deck.edition.id === matrix.edition, solo = live && parts.find(p => p.id === matrix.solo);
    const from = t - span / 2, scale = width / span, x = s => (s - from) * scale, middle = height / 2, {loop} = transport.state();
    ctx.clearRect(0, 0, width, height);
    // Peaks keep their place in the song, so the shape slides along and never shimmers.
    const step = Math.max(1, Math.ceil(rate / scale)), first = Math.floor(Math.max(0, from) * rate / step) * step, last = Math.min(data.length / 3, (from + span) * rate + step);
    for (const [band, color, tall, power] of BANDS) {
      const tops = []; for (let k = first; k < last; k += step) tops.push([x((k + step / 2) / rate), Math.max(.5, loudest(data, band, k, k + step) ** power * tall * (middle - 7))]);
      if (!tops.length) continue;
      ctx.fillStyle = color; ctx.beginPath(); ctx.moveTo(tops[0][0], middle);
      for (const [px, h] of tops) ctx.lineTo(px, middle - h);
      for (let i = tops.length - 1; i >= 0; i--) ctx.lineTo(tops[i][0], middle + tops[i][1]);
      ctx.fill();
    }
    if (solo || !live) { ctx.fillStyle = `rgb(8 8 10 / ${solo ? .8 : .58})`; ctx.fillRect(0, 0, width, height); }
    if (loop) { ctx.globalCompositeOperation = 'destination-over'; ctx.fillStyle = 'rgb(255 139 44 / .3)'; ctx.fillRect(x(loop.start), 0, (loop.end - loop.start) * scale, height); ctx.globalCompositeOperation = 'source-over'; }
    if (barLength) {
      const beat = barLength / 4;
      for (let k = Math.ceil((Math.max(0, from) - origin) / beat); origin + k * beat < Math.min(duration, from + span); k++) {
        const bar = k % 4 === 0; if (!bar && beat * scale < 14) continue;
        ctx.fillStyle = `rgb(255 255 255 / ${bar ? .2 : .4})`;
        if (bar) ctx.fillRect(x(origin + k * beat), 0, 1, height); else { ctx.fillRect(x(origin + k * beat), 0, 1, 5); ctx.fillRect(x(origin + k * beat), height - 5, 1, 5); }
      }
    }
    if (solo) {   // The part that plays alone shows its notes.
      ctx.fillStyle = solo.tone;
      const tall = solo.high - solo.low, unit = tall && !solo.struck ? clamp((height - 24) / (tall + 1), 4, 9) : 0;
      for (let i = after(solo, from - 30); i < solo.notes.length && solo.notes[i][0] < from + span; i++) {
        const [a, b, pitch, velocity = 96] = solo.notes[i]; if (b < from) continue;
        if (unit) ctx.fillRect(x(a), 12 + (height - 24 - unit) * (1 - (pitch - solo.low) / tall), Math.max(3, (b - a) * scale - 1), unit);
        else { const h = (height - 24) * (.3 + .7 * velocity / 127); ctx.fillRect(x(a), middle - h / 2, 4, h); }
      }
    }
    if (deck === decks[0]) {
      ctx.font = `${rem}px "Helvetica Neue", Helvetica, Arial, sans-serif`; ctx.textBaseline = 'bottom';
      for (const p of passages) if (p.start > from - span && p.start < from + span) { ctx.fillStyle = COLORS.high; ctx.fillRect(x(p.start) - .5, 0, 1.5, height); ctx.fillText(p.name, x(p.start) + 7, height - 5); }
    }
  }
  // The first note at or after a moment.
  const after = (part, t) => { let a = 0, b = part.notes.length; while (a < b) { const m = (a + b) >> 1; if (part.notes[m][0] < t) a = m + 1; else b = m; } return a; };

  // The whole song: the first version above, the second below. It shows how loud each stretch is on the whole, which reads
  // calmer than its peaks.
  const usual = (data, band, a, b) => { let sum = 0, n = 0; for (let k = Math.max(0, Math.floor(a)), end = Math.min(data.length / 3, Math.max(k + 1, Math.ceil(b))); k < end; k++, n++) sum += data[3 * k + band]; return n ? sum / n / 255 : 0; };
  function whole() {
    const {ctx, width, height} = sizes.get($('wave')), middle = height / 2, pair = decks.length > 1;
    ctx.clearRect(0, 0, width, height);
    for (const [i, deck] of decks.entries()) {
      const data = records.get(deck.edition.id);
      for (const [band, color, tall, power] of BANDS) {
        ctx.fillStyle = color;
        const tops = []; for (let px = 0; px <= width; px += 2) tops.push([px, Math.max(.5, Math.min(1, usual(data, band, (px - 2) / width * duration * rate, (px + 3) / width * duration * rate) ** power * [1.5, 1.8, 2.6][band]) * tall * (middle - 1))]);
        for (const way of pair ? [i ? 1 : -1] : [-1, 1]) { ctx.beginPath(); ctx.moveTo(0, middle); for (const [px, h] of tops) ctx.lineTo(px, middle + way * h); ctx.lineTo(width, middle); ctx.fill(); }
      }
      if (deck.edition.id !== matrix.edition) { ctx.fillStyle = 'rgb(0 0 0 / .55)'; ctx.fillRect(0, i ? middle : 0, width, middle); }
    }
    const {loop} = transport.state(); if (loop) { ctx.fillStyle = 'rgb(255 139 44 / .5)'; ctx.fillRect(loop.start / duration * width, 0, Math.max(2, (loop.end - loop.start) / duration * width), height); }
  }

  // ---- What moves with the music
  const passageAt = t => passages.findLast(p => t >= p.start - 0.001) || passages[0] || null;
  function levelAt(part, t) {
    if (!part.notes.length) { const bins = part.spectralByEdition?.[matrix.edition]?.bins || Object.values(part.spectralByEdition || {})[0]?.bins || part.spectral?.bins || []; return (bins[Math.floor(t / duration * bins.length)]?.[0] || 0) / 100; }
    let top = 0;
    for (let i = after(part, t + .001) - 1, seen = 0; i >= 0 && seen < 10; i--, seen++) {
      const [a, b, , velocity = 96] = part.notes[i], age = t - a, force = .3 + .7 * velocity / 127;
      top = Math.max(top, force * (part.struck ? Math.exp(-age / .11) : t < b ? .4 + .6 * Math.exp(-age / .2) : .4 * Math.exp(-(t - b) / .08)));
    }
    return top;
  }
  function draw(t) {
    for (const deck of decks) {
      run(deck, t);
      deck.label.style.transform = `rotate(${(t / DISC_TURN * 360 % 360).toFixed(1)}deg)`; deck.arm.setAttribute('transform', `rotate(${armAt(t).toFixed(2)} 111 12)`);
    }
    $('played').style.transform = `scaleX(${clamp(t / duration, 0, 1)})`; $('spot').style.transform = `translateX(${clamp(t / duration, 0, 1) * sizes.get($('wave')).width}px)`;
    for (const part of parts) {
      const lit = !matrix.solo || matrix.solo === part.id ? Math.round(levelAt(part, t) ** .7 * 16) / 16 : 0;
      if (lit !== part.lit) { part.lit = lit; part.button.style.setProperty('--lit', lit < .06 ? 0 : lit); }
    }
  }
  const FRAME = 1000 / 24;
  let heard = '', due = 0, bank = null, home = null, lead = null, struck = -1;
  function follow(state) {
    const t = state.position, passage = passageAt(t), now = globalThis.performance?.now() ?? 0;
    const said = `${state.wanted}|${state.option}|${passage?.id ?? passage?.start}|${state.loop?.start}|${state.loop?.end}|${state.playbackRate}`;
    if (said !== heard) { heard = said; tell(state, passage); due = 0; }
    if (state.playing && now < due - 2) return;
    due = Math.max(due + FRAME, now); draw(t);
    const text = clock(t); if ($('time').textContent !== text) { $('time').textContent = text; $('wave').setAttribute('aria-valuenow', t.toFixed(1)); $('wave').setAttribute('aria-valuetext', text); }
    const beats = barLength && t >= origin - .001 ? Math.floor((t - origin) / barLength * 4 + .001) : -1, bar = beats < 0 ? '' : `Bar ${Math.floor(beats / 4) + 1}`;
    if (beats !== struck) { struck = beats; [...$('beats').children].forEach((lamp, i) => lamp.classList.toggle('on', beats >= 0 && i === beats % 4)); }
    if (lead) lead[0].style.setProperty('--at', clamp((t - lead[1].start) / (lead[1].end - lead[1].start), 0, 1).toFixed(3));
    if ($('bar').textContent !== bar) $('bar').textContent = bar;
    const line = lyrics.findLast(l => t >= l.a && t < l.z + 0.6); if (line && !matrix.solo) $('now-text').textContent = line.words.map(w => w[1]).join(' ');
    say(state.error ? {message: state.error} : null);
  }
  // Runs only when something has changed that is not the time.
  function tell(state, passage) {
    matrix.syncFromOption(state.option);
    const part = parts.find(p => p.id === matrix.solo), other = editions.find(e => e.id === matrix.edition);
    if (other && other !== editions[0] && other !== second) { second = other; dress(); }
    $('play').setAttribute('aria-label', state.wanted ? 'Pause' : 'Play'); $('play').classList.toggle('on', state.wanted);
    $('play-shape').setAttribute('d', state.wanted ? 'M5 4H10V20H5ZM14 4H19V20H14Z' : 'M6 3L21 12L6 21Z');
    $('now-name').textContent = part?.name || passage?.name || view.question || '';
    const missing = part && editions.filter(e => !matrix.available(e.id, part.id));
    $('now-text').textContent = part ? [part.role, missing.length && `${missing.map(e => e.label).join(' and ')} has no recording of it alone, so it can't be compared.`].filter(Boolean).join(' ') : passage?.focus || (passage ? '' : view.subtitle || '');
    $('now-text').title = $('now-text').textContent; $('all').hidden = !part;
    $('loop').setAttribute('aria-pressed', String(!!state.loop)); nameLoop();
    $('tempo-name').textContent = `${Math.round(state.playbackRate * 100)}%`; $('rate').value = String(Math.round(state.playbackRate * 100));
    for (const button of $('editions').children) { const id = button.dataset.edition; button.setAttribute('aria-pressed', String(id === matrix.edition)); button.disabled = !matrix.available(id, matrix.solo); }
    $('fader').classList.toggle('b', matrix.edition !== editions[0]?.id);
    $('fader').classList.toggle('locked', !!missing?.length);
    for (const deck of decks) for (const n of [deck.box, deck.strip]) n.classList.toggle('off', deck.edition.id !== matrix.edition);
    $('names').classList.toggle('alone', !!part);
    for (const {id, button} of parts) button.setAttribute('aria-pressed', String(id === matrix.solo));
    if (passage && home !== passage) { home = passage; bank = sectionOf(passage); }
    deal(passage); whole();
    for (const {mark, button} of named) button.setAttribute('aria-current', String(!!passage && mark.name === sectionOf(passage) && mark.start <= passage.start && passage.start < mark.end));
  }

  // ---- Passages lie on pads, one bank of pads for each section of the song
  const sectionOf = p => p.section || p.name;
  const marks = passages.reduce((list, p) => { const name = sectionOf(p); if (list.at(-1)?.name === name) list.at(-1).end = p.end; else list.push({name, start: p.start, end: p.end}); return list; }, []);
  // There are always eight pads. They start with the section, and what follows it, or comes before the last one, fills them up.
  const inBank = () => { const first = passages.findIndex(p => sectionOf(p) === bank), start = clamp(first, 0, Math.max(0, passages.length - 8)); return passages.slice(start, start + Math.max(8, passages.filter(p => sectionOf(p) === bank).length)); };
  let dealt = '', named = [];
  function deal(passage) {
    if (dealt !== bank) {
      dealt = bank;
      $('pads').replaceChildren(...inBank().map((p, i) => make('button', {type: 'button', title: p.focus || '', className: sectionOf(p) === bank ? '' : 'far', onclick: () => cue(p)}, make('span', {textContent: p.name}), make('kbd', {textContent: i < 9 ? i + 1 : ''}))));
    }
    lead = null; inBank().forEach((p, i) => { const pad = $('pads').children[i]; if (!pad) return; pad.setAttribute('aria-current', String(p === passage)); pad.style.setProperty('--at', 0); if (p === passage) lead = [pad, p]; });
    [...$('banks').children].forEach(b => b.setAttribute('aria-pressed', String(b.textContent === bank)));
  }
  const step = by => { const t = transport.now(), i = passages.indexOf(passageAt(t)), again = by < 0 && t - passages[i].start > 1.5; cue(passages[clamp(i + (again ? 0 : by), 0, passages.length - 1)]); };
  const cue = p => { if (p) { transport.setLoop(null); transport.seek(p.start); } };
  if (marks.some(m => passages.some(p => p.section === m.name))) $('banks').append(...[...new Set(marks.map(m => m.name))].map(name => make('button', {type: 'button', textContent: name, onclick: () => { bank = name; deal(passageAt(transport.now())); }})));
  $('cues').hidden = !passages.length;
  function label() {
    const width = $('map').clientWidth; let free = -Infinity; named = [];
    $('labels').replaceChildren();
    for (const mark of marks) {
      const left = mark.start / duration * width; if (left < free) continue;
      const button = make('button', {type: 'button', textContent: mark.name, onclick: () => cue(mark)}); button.style.left = `${left}px`; $('labels').append(button);
      if (left + button.offsetWidth > width) { button.remove(); continue; }
      free = left + button.offsetWidth + 12; named.push({mark, button});
    }
  }

  // ---- What a person can do
  let bars = 4;
  const nameLoop = () => $('loop').replaceChildren(loopName(), make('kbd', {textContent: 'L'}));
  const loopName = () => barLength ? `${transport.state().loop ? 'Looping' : 'Loop'} ${bars < 1 ? `${bars * 4} beat${bars * 4 > 1 ? 's' : ''}` : `${bars} bar${bars > 1 ? 's' : ''}`}` : transport.state().loop ? 'Looping' : 'Loop passage';
  const barStart = t => origin + Math.max(0, Math.floor((t - origin) / barLength + .001)) * barLength;
  const loop = () => {
    if (transport.state().loop) return transport.setLoop(null);
    const t = transport.now(), start = barLength ? barStart(t) : passageAt(t)?.start, end = barLength ? start + bars * barLength : passageAt(t)?.end;
    if (end > start) transport.setLoop({start: Math.max(0, start), end: Math.min(duration, end)});
  };
  const resize = by => {
    bars = clamp(bars * by, .25, 32); const {loop: on, position} = transport.state(); nameLoop();
    if (on) { const end = Math.min(duration, on.start + bars * barLength); transport.setLoop({start: on.start, end}); if (position >= end) transport.seek(on.start, {keepLoop: true}); }
  };
  const zoom = seconds => { span = clamp(seconds, 2, 64); $('span').textContent = `${span < 10 && span % 1 ? span.toFixed(1) : Math.round(span)} s`; draw(transport.now()); };
  const nearer = () => zoom(SPANS.findLast(s => s < span - .01) ?? SPANS[0]), farther = () => zoom(SPANS.find(s => s > span + .01) ?? SPANS.at(-1));
  // A part can be compared only when every version has a recording of it alone. One that only the other version has is
  // played there, and the full mix comes back on the deck where the listener was.
  let came = null;
  const holders = id => editions.filter(e => matrix.available(e.id, id));
  const alone = id => {
    if (matrix.solo === id) return mix();
    if (matrix.available(matrix.edition, id)) return attempt(() => matrix.toggleSolo(id));
    const other = holders(id)[0]; if (!other) return;
    came ??= matrix.edition; matrix.solo = id; attempt(() => matrix.selectEdition(other.id));
  };
  const mix = () => { if (!matrix.solo) return; const back = came || matrix.edition; came = null; matrix.solo = null; attempt(() => matrix.selectEdition(back)); };
  const choose = id => { if (id !== matrix.edition && matrix.available(id, matrix.solo)) { came = null; attempt(() => matrix.selectEdition(id)); } };
  const flip = () => { const i = editions.findIndex(e => e.id === matrix.edition), other = [...editions.slice(i + 1), ...editions.slice(0, i)].find(e => matrix.available(e.id, matrix.solo)); if (other) choose(other.id); };
  $('play').onclick = () => attempt(() => transport.toggle());
  $('loop').onclick = loop; $('shorter').onclick = () => resize(.5); $('longer').onclick = () => resize(2); $('all').onclick = mix;
  $('shorter').hidden = $('longer').hidden = !barLength; $('looper').classList.toggle('whole', !barLength); $('looper').hidden = !barLength && !passages.length;
  $('rate').oninput = event => transport.setPlaybackRate(Number(event.target.value) / 100); $('rate').ondblclick = () => transport.setPlaybackRate(1);
  $('in').onclick = nearer; $('out').onclick = farther;
  $('prev').onclick = () => step(-1); $('next').onclick = () => step(1); $('prev').hidden = $('next').hidden = !passages.length;
  SetloomAudition.bindKeyboard(transport, globalThis, {
    onFlipAB: flip, onToggleLoop: loop, onFullMix: mix, onEscape: mix,
    onZoom: () => span <= 4 ? zoom(32) : nearer(),
    onRate: () => transport.setPlaybackRate(transport.state().playbackRate < 0.95 ? 1 : 0.75),
    onDigit: i => cue(inBank()[i]),
  });

  $('beats').hidden = !barLength;

  // The crossfader has two ends and nothing between them: two takes of one song on top of each other would blur both.
  for (const [i, e] of editions.entries()) { const b = make('button', {type: 'button', title: e.note || '', onclick: () => choose(e.id)}, ...(editions.length === 2 ? [make('b', {textContent: 'AB'[i]})] : []), make('span', {textContent: e.label})); b.dataset.edition = e.id; $('editions').append(b); }
  $('fader').classList.toggle('many', editions.length > 2); $('fader').classList.toggle('single', editions.length < 2);
  let pulled = false;
  const side = event => { const box = $('slot').getBoundingClientRect(); return event.clientX < box.left + box.width / 2 ? 0 : 1; };
  $('slot').addEventListener('pointerdown', event => { pulled = false; $('slot').setPointerCapture(event.pointerId); });
  $('slot').addEventListener('pointermove', event => { if (event.buttons) { const to = editions[side(event)]; if (to && to.id !== matrix.edition) { pulled = true; choose(to.id); } } });
  $('slot').onclick = () => { if (!pulled) flip(); pulled = false; };

  // A hand on a record or on a waveform holds the song, moves it, and lets it run on. A press without a move picks the deck.
  function hold(target, deck, moved) {
    let last = null, running = false, far = 0;
    const end = () => { if (!last) return; last = null; if (running) attempt(() => transport.play()); if (far < 4) choose(deck.edition.id); };
    target.addEventListener('pointerdown', event => { if (event.button) return; target.setPointerCapture(event.pointerId); last = event; far = 0; running = false; });
    target.addEventListener('pointermove', event => {
      if (!last) return;
      far += Math.hypot(event.clientX - last.clientX, event.clientY - last.clientY);
      if (far >= 4) { if (transport.state().wanted) { running = true; transport.pause(); } transport.seek(transport.now() + moved(last, event)); }
      last = event;
    });
    target.addEventListener('pointerup', end); target.addEventListener('pointercancel', end);
  }
  for (const deck of decks) {
    hold(deck.strip, deck, (a, b) => (a.clientX - b.clientX) / deck.strip.clientWidth * span);
    hold(deck.disc, deck, (a, b) => {
      const box = deck.disc.getBoundingClientRect(), angle = e => Math.atan2(e.clientY - box.top - box.height / 2, e.clientX - box.left - box.width / 2);
      let turn = angle(b) - angle(a); if (turn > Math.PI) turn -= 2 * Math.PI; if (turn < -Math.PI) turn += 2 * Math.PI;
      return turn / (2 * Math.PI) * DISC_TURN;
    });
  }
  const spot = event => { const box = $('wave').getBoundingClientRect(); transport.seek(clamp((event.clientX - box.left) / box.width, 0, 1) * duration); };
  $('wave').addEventListener('pointerdown', event => { if (event.button) return; $('wave').setPointerCapture(event.pointerId); spot(event); });
  $('wave').addEventListener('pointermove', event => { if (event.buttons) spot(event); });
  $('wave').setAttribute('aria-valuemax', duration.toFixed(1));
  // Before a click the overview says where it would land.
  $('wave').addEventListener('pointermove', event => {
    const width = $('wave').clientWidth, at = clamp((event.clientX - $('wave').getBoundingClientRect().left) / width, 0, 1), t = at * duration, tip = $('tip');
    tip.hidden = event.pointerType === 'touch'; tip.textContent = [clock(t), passages.length && passageAt(t).name].filter(Boolean).join('  ');
    tip.style.left = `${clamp(at * width - tip.offsetWidth / 2, 0, width - tip.offsetWidth)}px`;
  });
  $('wave').addEventListener('pointerleave', () => { $('tip').hidden = true; });
  // Scrolling up or down over a waveform zooms, and sideways moves the song.
  $('strips').addEventListener('wheel', event => {
    if (event.shiftKey || Math.abs(event.deltaX) > Math.abs(event.deltaY)) { event.preventDefault(); transport.seek(transport.now() + (event.deltaX || event.deltaY) / $('strips').clientWidth * span); }
    else if (event.ctrlKey || matchMedia('(min-width: 1041px)').matches) { event.preventDefault(); zoom(span * Math.exp(event.deltaY * (event.ctrlKey ? .01 : .003))); }
  }, {passive: false});

  // After a click the keys belong to the table again, so that Space plays instead of pressing the same button once more.
  document.addEventListener('pointerup', () => setTimeout(() => { if (document.activeElement !== $('wave')) document.activeElement?.blur?.(); }));

  // ---- The parts, in blocks by group. Every block is as wide as its parts need, so that all of them fit the window.
  const blocks = [];
  for (const part of parts) {
    const pitches = part.notes.map(n => n[2]), both = editions.length > 1 && holders(part.id).length === editions.length; part.low = Math.min(...pitches); part.high = Math.max(...pitches);
    part.tone = COLORS[(Object.values(part.spectralByEdition || {}).at(-1) || part.spectral)?.register] || COLORS.mid;
    if (!blocks.length || (part.group || '') !== blocks.at(-1).name) { const block = {name: part.group || '', count: 0, box: make('div', {className: 'group'}, make('h3', {textContent: part.group || ''}))}; blocks.push(block); $('names').append(block.box); }
    part.button = make('button', {type: 'button', title: [part.name, part.role].filter(Boolean).join('. '), disabled: !holders(part.id).length, onclick: () => alone(part.id)}, make('span', {textContent: part.name}), ...(both ? [make('small', {textContent: 'A/B', title: 'Can be compared with the other version'})] : []));
    part.button.dataset.part = part.id; part.button.style.setProperty('--tone', part.tone); blocks.at(-1).count++; blocks.at(-1).box.append(part.button);
  }
  $('parts').hidden = !parts.length;
  function arrange() {
    const width = $('names').clientWidth, wide = globalThis.innerWidth > 1040;
    const columns = rows => blocks.reduce((sum, b) => sum + Math.ceil(b.count / rows), 0), rows = wide ? [1, 2, 3, 4, 5, 6, 7].find(n => width / columns(n) >= 9.4 * rem) : 0;
    $('names').classList.toggle('stack', !rows);
    if (rows) { $('names').style.setProperty('--cols', columns(rows)); $('names').style.setProperty('--rows', Math.min(rows, Math.max(...blocks.map(b => b.count)))); for (const b of blocks) b.box.style.setProperty('--span', Math.ceil(b.count / rows)); }
  }

  function dress() { for (const deck of decks) { deck.name.textContent = deck.edition.label; deck.side.textContent = deck.letter ? deck.edition.label : session.title; press(deck); } }
  function lay() {
    rem = parseFloat(globalThis.getComputedStyle?.(document.documentElement).fontSize) || 14;
    if (parts.length) arrange();
    sizes = new Map([$('wave'), ...decks.map(d => d.canvas)].map(canvas => [canvas, fit(canvas)]));
    dress(); label(); heard = ''; follow(transport.state());
  }
  lay(); zoom(span);
  // The canvases follow their boxes, whatever moved them.
  let size = ''; const watch = new ResizeObserver(() => { const now = [$('wave'), ...decks.flatMap(d => [d.canvas, d.record])].map(n => `${n.clientWidth}x${n.clientHeight}`).join(); if (now !== size) { const first = !size; size = now; if (!first) lay(); } });
  for (const n of [$('wave'), ...decks.flatMap(d => [d.strip, d.disc])]) watch.observe(n);
  if (view.initialSeekSeconds) transport.seek(view.initialSeekSeconds);
  transport.subscribe(follow);
  globalThis.SetloomRoom = {transport, matrix, payload: {session, presentation: view}};
})();
