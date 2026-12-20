// SPDX-License-Identifier: AGPL-3.0-only
// Deterministic media failure sequences. No browser, network, or sound output.
import fs from 'node:fs';
import vm from 'node:vm';
import test from 'node:test';
import assert from 'node:assert/strict';

const source = fs.readFileSync(new URL('../src/setloom/audition/transport.js', import.meta.url), 'utf8');
const deferred = () => {
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return {promise, resolve, reject};
};

function setup({ready = true, timeoutMs = 1000} = {}) {
  const media = [];
  const raf = new Map();
  const pageEvents = new Map();
  let sequence = 0;
  class Media {
    constructor() {
      this.events = new Map();
      this.readyState = ready ? 1 : 0;
      this.duration = 100;
      this.currentTime = 0;
      this.paused = true;
      this.ended = false;
      this.muted = false;
      this.seeking = false;
      this.volume = .7;
      this.playCalls = 0;
      this.src = 'one.wav';
      media.push(this);
    }
    addEventListener(name, listener) {
      if (!this.events.has(name)) this.events.set(name, new Set());
      this.events.get(name).add(listener);
    }
    removeEventListener(name, listener) { this.events.get(name)?.delete(listener); }
    emit(name) { for (const listener of [...(this.events.get(name) || [])]) listener(); }
    load() {}
    replaceWith() {}
    removeAttribute(name) { if (name === 'src') this.src = ''; }
    cloneNode() { return new Media(); }
    pause() { const wasPlaying = !this.paused; this.paused = true; if (wasPlaying) this.emit('pause'); }
    async play() {
      this.playCalls++;
      if (this.playGate) await this.playGate.promise;
      this.paused = false;
      this.emit('play');
    }
    metadata() { this.readyState = 1; this.emit('loadedmetadata'); }
  }
  const context = vm.createContext({
    console, setTimeout, clearTimeout,
    requestAnimationFrame: callback => { raf.set(++sequence, callback); return sequence; },
    cancelAnimationFrame: id => raf.delete(id),
    addEventListener: (name, listener) => pageEvents.set(name, listener),
    removeEventListener: name => pageEvents.delete(name),
  });
  vm.runInContext(source, context);
  const options = [
    {id:'one', label:'One', path:'one.wav', duration:100, offset:0, gain:1},
    {id:'two', label:'Two', path:'two.wav', duration:100, offset:0, gain:1},
    {id:'excerpt', label:'Excerpt', path:'excerpt.wav', duration:10, offset:40, gain:.5},
  ];
  const transport = new context.SetloomAudition.Transport({options, default:'one'}, new Media(), {timeoutMs});
  return {transport, media, raf, pageEvents, context};
}

test('initialization and paused switching never play; positions survive', async () => {
  const {transport, media} = setup();
  transport.seek(12.5);
  await transport.select('two');
  assert.equal(transport.now(), 12.5);
  assert.equal(media.reduce((count, item) => count + item.playCalls, 0), 0);
  await transport.play();
  assert.equal(transport.state().playing, true);
  await transport.select('one');
  assert.equal(transport.now(), 12.5);
  assert.equal(media[1].paused, true);
  assert.equal(transport.state().playing, true);
  transport.destroy();
});

test('rapid selection cancels old metadata waits and applies pending seek', async () => {
  const {transport, media} = setup({ready:false});
  const first = transport.select('two');
  transport.seek(18);
  const second = transport.select('excerpt');
  transport.seek(46);
  assert.equal(await first, false);
  assert.equal(media[1].events.get('loadedmetadata').size, 0);
  media[1].metadata();
  assert.equal(transport.state().option, 'excerpt');
  media[2].metadata();
  assert.equal(await second, true);
  assert.equal(media[2].currentTime, 6);
  assert.equal(transport.now(), 46);
  assert.equal(media[2].volume, .35);
  transport.destroy();
});

test('a stale play promise cannot sound after a new paused selection', async () => {
  const {transport, media} = setup();
  const old = media[0];
  old.playGate = deferred();
  const starting = transport.play();
  await transport.select('two');
  transport.pause();
  old.playGate.resolve();
  await starting;
  assert.equal(old.paused, true);
  assert.equal(transport.media.paused, true);
  assert.equal(transport.state().wanted, false);
  transport.destroy();
});

test('pause during a pending play promise remains paused', async () => {
  const {transport, media} = setup();
  media[0].playGate = deferred();
  const starting = transport.play();
  transport.pause();
  media[0].playGate.resolve();
  await starting;
  assert.equal(media[0].paused, true);
  assert.equal(transport.state().wanted, false);
  transport.destroy();
});

test('seeking before metadata preserves the requested position', async () => {
  const {transport, media} = setup({ready:false});
  transport.seek(21);
  assert.equal(transport.now(), 21);
  const starting = transport.play();
  transport.seek(32);
  media[0].metadata();
  await starting;
  assert.equal(transport.now(), 32);
  assert.equal(transport.state().playing, true);
  transport.destroy();
});

test('loops respect excerpt bounds and continue across end-of-file', async () => {
  const {transport} = setup();
  await transport.select('excerpt');
  transport.setLoop({start:39,end:45});
  assert.equal(transport.state().loop.start, 40);
  await transport.play();
  transport.media.currentTime = 5;
  transport.media.emit('timeupdate');
  assert.equal(transport.media.currentTime, 0);
  transport.media.currentTime = 10;
  transport.media.paused = true;
  transport.media.emit('ended');
  await Promise.resolve();
  assert.equal(transport.state().wanted, true);
  transport.setLoop(null);
  transport.media.currentTime = 10;
  transport.media.paused = true;
  transport.media.emit('ended');
  assert.equal(transport.state().wanted, false);
  assert.equal(transport.now(), 50);
  transport.destroy();
});

test('missing options do not substitute another audible selection', async () => {
  const {transport} = setup();
  await assert.rejects(transport.select('missing'), /unavailable/);
  assert.equal(transport.state().option, 'one');
  assert.equal(transport.state().wanted, false);
  transport.destroy();
});

test('timeout cleans metadata listeners; retry can succeed', async () => {
  const {transport} = setup({ready:false,timeoutMs:5});
  assert.equal(await transport.select('two'), false);
  assert.match(transport.state().error, /timed out/);
  assert.equal(transport.media.events.get('loadedmetadata').size, 1); // Transport's native listener only.
  transport.media.metadata();
  await transport.play();
  assert.equal(transport.state().error, '');
  assert.equal(transport.state().playing, true);
  transport.destroy();
});

test('native audio controls update the same transport state', async () => {
  const {transport} = setup();
  await transport.media.play();
  assert.equal(transport.state().playing, true);
  transport.media.pause();
  assert.equal(transport.state().wanted, false);
  transport.destroy();
});

test('the native pause event at end-of-file does not cancel a loop', async () => {
  const {transport} = setup();
  transport.setLoop({start:90, end:100});
  await transport.play();
  transport.media.currentTime = 100;
  transport.media.ended = true;
  transport.media.paused = true;
  transport.media.emit('pause');
  transport.media.emit('ended');
  await Promise.resolve();
  assert.equal(transport.state().wanted, true);
  assert.equal(transport.media.currentTime, 90);
  assert.equal(transport.media.playCalls, 2);
  transport.destroy();
});

test('an earlier play rejection cannot stop a newer play on the same element', async () => {
  const {transport, media} = setup();
  const first = deferred();
  const second = deferred();
  media[0].playGate = first;
  const starting = transport.play();
  transport.pause();
  media[0].playGate = second;
  const restarting = transport.play();
  first.reject(new Error('The earlier play request was interrupted.'));
  await starting;
  assert.equal(transport.state().wanted, true);
  assert.equal(transport.state().error, '');
  second.resolve();
  await restarting;
  assert.equal(transport.state().playing, true);
  transport.destroy();
});

test('native volume and mute survive selection without bypassing option gain', async () => {
  const {transport} = setup();
  transport.media.volume = .2;
  transport.media.muted = true;
  transport.media.emit('volumechange');
  assert.equal(transport.state().volume, .2);
  assert.equal(transport.state().muted, true);
  await transport.select('excerpt');
  assert.equal(transport.media.volume, .1);
  assert.equal(transport.media.muted, true);
  transport.media.volume = .8;
  transport.media.emit('volumechange');
  assert.equal(transport.media.volume, .5);
  assert.equal(transport.state().volume, 1);
  transport.destroy();
});

test('metadata clamps a pending initial seek to the actual resource duration', async () => {
  const {transport, media} = setup({ready:false});
  transport.seek(80);
  const starting = transport.play();
  media[0].duration = 60;
  media[0].metadata();
  await starting;
  assert.equal(media[0].currentTime, 60);
  transport.destroy();
});

test('back-forward cache suspension pauses without destroying the controller', async () => {
  const {transport, pageEvents, raf} = setup();
  await transport.play();
  transport.seek(12);
  pageEvents.get('pagehide')({persisted:true});
  assert.equal(transport.state().playing, false);
  assert.equal(pageEvents.has('pagehide'), true);
  await transport.media.play();
  assert.equal(transport.state().playing, true);
  assert.equal(transport.now(), 12);
  pageEvents.get('pagehide')({persisted:false});
  assert.equal(transport.state().playing, false);
  assert.equal(pageEvents.has('pagehide'), false);
  assert.equal(raf.size, 0);
});

test('EditionMatrix tracks asymmetric counterparts without silent substitution', async () => {
  const {SetloomAudition, transport} = (() => {
    const context = setup();
    const sandbox = {globalThis: {}};
    vm.runInNewContext(source, sandbox);
    return {SetloomAudition: sandbox.globalThis.SetloomAudition, transport: context.transport};
  })();

  assert.equal(SetloomAudition.formatTime(125.9), '2:05');
  assert.equal(SetloomAudition.pitchName(60), 'C4');
  assert.equal(SetloomAudition.pitchName(61), 'C♯4');

  const matrix = new SetloomAudition.EditionMatrix(transport, {
    editions: [
      {id: 'rev03', label: 'Revision 03', mixOption: 'one'},
      {id: 'orig', label: 'Original', mixOption: 'two'},
    ],
    parts: [
      {id: 'harmony', name: 'Harmony', options: {rev03: 'excerpt', orig: null}},
    ],
  });

  assert.equal(matrix.edition, 'rev03');
  assert.equal(matrix.solo, null);
  assert.equal(matrix.available('orig', null), true);
  assert.equal(matrix.available('orig', 'harmony'), false);

  await matrix.toggleSolo('harmony');
  assert.equal(transport.state().option, 'excerpt');
  assert.equal(matrix.solo, 'harmony');
  assert.equal(matrix.available('orig', matrix.solo), false);

  await assert.rejects(() => matrix.selectEdition('orig'), /No matching counterpart/);
  assert.equal(transport.state().option, 'excerpt');

  await matrix.toggleSolo('harmony');
  assert.equal(matrix.solo, null);
  await matrix.selectEdition('orig');
  assert.equal(transport.state().option, 'two');
  transport.destroy();
});

test('bindKeyboard keeps single-key shortcuts active when a button has focus', () => {
  const {transport} = setup();
  let focusedTag = 'BUTTON';
  const listeners = new Map();
  const root = {
    addEventListener: (k, fn) => listeners.set(k, fn),
    removeEventListener: k => listeners.delete(k),
  };
  const sandbox = {
    globalThis: {
      document: {get activeElement() { return {tagName: focusedTag, isContentEditable: false}; }},
    },
  };
  vm.runInNewContext(source, sandbox);
  let flipped = 0;
  let pickedDigit = -1;
  sandbox.globalThis.SetloomAudition.bindKeyboard(transport, root, {
    onFlipAB: () => { flipped += 1; },
    onDigit: idx => { pickedDigit = idx; },
  });
  const fire = (code, key) => {
    let prevented = false;
    listeners.get('keydown')({code, key, preventDefault: () => { prevented = true; }});
    return prevented;
  };
  assert.equal(fire('KeyA', 'a'), true);
  assert.equal(flipped, 1);
  assert.equal(fire('Digit2', '2'), true);
  assert.equal(pickedDigit, 1);
  // Space yields to focused BUTTON so native button activation is not double-fired
  assert.equal(fire('Space', ' '), false);
  // Form controls block single-key shortcuts
  focusedTag = 'SELECT';
  assert.equal(fire('KeyA', 'a'), false);
  assert.equal(flipped, 1);
  transport.destroy();
});

test('edition buttons survive playback frames and switch in place while playing', async () => {
  const {transport, media, context, raf} = setup();
  const elements = new Map();
  const element = () => ({
    children: [], dataset: {}, handlers: {},
    append(...children) { this.children.push(...children); },
    classList: {toggle() {}}, style: {setProperty() {}},
    appendChild(child) { this.children.push(child); },
    replaceChildren(...children) { this.children = children; },
    setAttribute(name, value) { this[name] = value; },
    toggleAttribute() {},
    addEventListener(name, fn) { this.handlers[name] = fn; },
    click() { if (!this.disabled) this.handlers.click(); },
  });
  const byId = id => {
    if (!elements.has(id)) elements.set(id, element());
    return elements.get(id);
  };
  context.document = {
    getElementById: byId, createElement: element, createTextNode: text => text,
    querySelectorAll: () => [], addEventListener() {},
  };
  context.SetloomAudition.Transport = class { constructor() { return transport; } };
  byId('setloom-audition-data').textContent = JSON.stringify({
    session: {options: [...transport.options.values()]},
    presentation: {passages: [
      {name: 'Call', start: 6, end: 8}, {name: 'Answer', start: 11, end: 13},
    ], editions: [
      {id: 'a', label: 'Synth', mixOption: 'one'},
      {id: 'b', label: 'Reference', mixOption: 'two'},
    ]},
  });
  vm.runInContext(fs.readFileSync(new URL('../src/setloom/audition/default.js', import.meta.url), 'utf8'), context);
  assert.equal(byId('chapter').hidden, true);
  await transport.play();
  const buttons = byId('editions');
  const [synth, reference] = buttons.children;
  // A normal press spans multiple frames. The release must hit the same button.
  media[0].currentTime = 7.25;
  for (const [id, frame] of [...raf]) {
    raf.delete(id);
    frame();
  }
  assert.equal(buttons.children[1], reference);
  assert.equal(byId('chapter').textContent, 'Call');
  for (const [button, option] of [[reference, 'two'], [synth, 'one']]) {
    button.click();
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(transport.state().option, option);
    assert.equal(transport.state().playing, true);
    assert.equal(transport.now(), 7.25);
    assert.equal(button['aria-pressed'], 'true');
    assert.equal(buttons.children[0], synth);
    assert.equal(buttons.children[1], reference);
  }
  transport.seek(9);
  assert.equal(byId('chapter').hidden, true);
  assert.equal(byId('chapter').textContent, '');
  transport.destroy();
});

test('playing selection primes WebKit gesture unlock silently and preserves playbackRate', async () => {
  const {transport, media} = setup({ready: false});
  transport.setPlaybackRate(0.75);
  assert.equal(transport.state().playbackRate, 0.75);
  const starting = transport.play();
  media[0].metadata();
  await starting;
  transport.seek(18);
  assert.equal(transport.state().playing, true);

  // Switch while playing to an unready element: play() must fire synchronously while muted
  const switching = transport.select('two');
  assert.equal(media[1].playCalls, 1);
  assert.equal(media[1].muted, true);
  assert.equal(transport.state().muted, false);
  media[1].metadata();
  assert.equal(await switching, true);
  assert.equal(media[1].muted, false);
  assert.equal(media[1].currentTime, 18);
  assert.equal(media[1].playbackRate, 0.75);
  assert.equal(transport.state().playing, true);
  transport.destroy();
});

test('bindKeyboard routes pin, zoom, blind, rate, theme and escape hooks', () => {
  const {transport} = setup();
  const listeners = new Map();
  const root = {
    addEventListener: (k, fn) => listeners.set(k, fn),
    removeEventListener: k => listeners.delete(k),
  };
  const sandbox = {
    globalThis: {
      document: {get activeElement() { return {tagName: 'BODY', isContentEditable: false}; }},
    },
  };
  vm.runInNewContext(source, sandbox);
  const hits = [];
  sandbox.globalThis.SetloomAudition.bindKeyboard(transport, root, {
    onPin: () => hits.push('pin'),
    onZoom: () => hits.push('zoom'),
    onBlind: () => hits.push('blind'),
    onRate: () => hits.push('rate'),
    onTheme: () => hits.push('theme'),
    onEscape: () => hits.push('esc'),
  });
  for (const [code, key] of [
    ['KeyN', 'n'], ['KeyZ', 'z'], ['KeyB', 'b'], ['KeyR', 'r'], ['KeyT', 't'], ['Escape', 'Escape'],
  ]) {
    listeners.get('keydown')({code, key, preventDefault() {}});
  }
  assert.deepEqual(hits, ['pin', 'zoom', 'blind', 'rate', 'theme', 'esc']);
  transport.destroy();
});

test('blind mode masks edition labels, status text, and stem console until Reveal', async () => {
  const {transport, context} = setup();
  const elements = new Map();
  const element = () => ({
    children: [], dataset: {}, handlers: {}, hidden: false,
    append(...children) { this.children.push(...children); },
    classList: {toggle() {}, add() {}, remove() {}},
    style: {setProperty() {}, removeProperty() {}},
    appendChild(child) { this.children.push(child); },
    replaceChildren(...children) { this.children = children; },
    setAttribute(name, value) { this[name] = value; },
    toggleAttribute() {},
    addEventListener(name, fn) { this.handlers[name] = fn; },
    click() { if (!this.disabled && this.handlers.click) this.handlers.click(); },
  });
  const byId = id => {
    if (!elements.has(id)) elements.set(id, element());
    return elements.get(id);
  };
  const docRoot = element();
  context.document = {
    documentElement: docRoot,
    getElementById: byId, createElement: element,
    createTextNode: text => ({nodeValue: text}),
    querySelectorAll: () => [], addEventListener() {},
  };
  context.SetloomAudition.Transport = class { constructor() { return transport; } };
  byId('setloom-audition-data').textContent = JSON.stringify({
    session: {options: [...transport.options.values()]},
    presentation: {
      editions: [
        {id: 'ref', label: 'Reference', mixOption: 'one'},
        {id: 'rep', label: 'Replay', mixOption: 'two'},
      ],
      parts: [
        {id: 'lead', name: 'Lead', options: {ref: null, rep: 'excerpt'}},
      ],
    },
  });
  vm.runInContext(fs.readFileSync(new URL('../src/setloom/audition/default.js', import.meta.url), 'utf8'), context);
  assert.equal(docRoot['data-edition-slot'], '0');
  assert.equal(docRoot['data-blind'], 'false');
  assert.match(byId('status').textContent, /One/);

  byId('blind-btn').click();
  assert.equal(docRoot['data-blind'], 'true');
  assert.equal(byId('blind-btn').textContent, 'Reveal');
  assert.match(byId('status').textContent, /Deck [AB]/);
  assert.doesNotMatch(byId('status').textContent, /Reference|Replay|One|Two/);
  assert.equal(byId('stems-console').hidden, true);
  assert.equal(byId('blind-console-shield').hidden, false);

  byId('blind-btn').click();
  assert.equal(docRoot['data-blind'], 'false');
  assert.equal(byId('blind-btn').textContent, 'Blind');
  assert.equal(byId('stems-console').hidden, false);
  assert.equal(byId('blind-console-shield').hidden, true);
  transport.destroy();
});

test('seeking outside an active loop cancels the loop while seeking inside preserves it', async () => {
  const {transport} = setup();
  transport.setLoop({start: 10, end: 20});
  await transport.play();
  transport.seek(15);
  assert.equal(transport.state().loop.start, 10);
  assert.equal(transport.state().loop.end, 20);
  // Seeking past loop.end clears the loop instead of snapping back on the next tick.
  transport.seek(45);
  assert.equal(transport.state().loop, null);
  assert.equal(transport.now(), 45);
  transport.media.currentTime = 45.2;
  transport.media.emit('timeupdate');
  assert.equal(transport.now(), 45.2);
  transport.destroy();
});

test('mountWebGLStage throttles playback draws to 24fps even under 120Hz transport emits', async () => {
  const {transport} = setup();
  let nowMs = 1000;
  let drawCount = 0;
  const timers = new Map();
  let nextTimerId = 1;
  const rafQueue = [];
  const clockCtx = vm.createContext({
    console,
    performance: {now: () => nowMs},
    setTimeout: (fn, delay) => {
      const id = nextTimerId++;
      timers.set(id, {at: nowMs + Math.max(0, Number(delay) || 0), fn});
      return id;
    },
    clearTimeout: id => timers.delete(id),
    requestAnimationFrame: fn => {
      rafQueue.push(fn);
      return rafQueue.length;
    },
    cancelAnimationFrame: () => {},
  });
  vm.runInContext(source, clockCtx);
  const fakeCanvas = {
    width: 0, height: 0,
    getBoundingClientRect: () => ({width: 600, height: 150}),
    getContext: kind => kind === '2d' ? {
      setTransform() { drawCount += 1; },
      fillRect() {},
      createLinearGradient: () => ({addColorStop() {}}),
    } : null,
  };
  const stage = clockCtx.SetloomAudition.mountWebGLStage(fakeCanvas, transport, () => [[50, 30, 30]], {fps: 24});
  assert.equal(stage.fps, 24);
  // Flush initial mount frame
  while (rafQueue.length) rafQueue.shift()(nowMs);
  assert.equal(drawCount, 1);

  await transport.play();
  // Simulate 500ms of 120Hz (8.33ms step) transport emits
  for (let step = 0; step < 60; step++) {
    nowMs += 8.333;
    transport.media.currentTime += 0.008333;
    transport.emit();
    for (const [id, t] of [...timers]) {
      if (t.at <= nowMs) {
        timers.delete(id);
        t.fn();
      }
    }
    while (rafQueue.length) rafQueue.shift()(nowMs);
  }
  // 500ms at 24fps = ~12 frames (strictly throttled far below 60 120Hz emits)
  assert.ok(drawCount >= 10 && drawCount <= 15, `expected ~12-13 draws at 24fps over 500ms, got ${drawCount}`);
  stage.destroy();
  transport.destroy();
});

test('indexed MP3 trims metadata and encoder delay, waits for append and keeps the playhead', async () => {
  const {context, media, transport} = setup({ready: false});
  transport.destroy();
  const sources = [];
  const revoked = [];
  class MediaSource {
    static isTypeSupported(type) { return type === 'audio/mpeg'; }
    constructor() {
      this.sourceBuffers = [];
      this.readyState = 'open';
      sources.push(this);
    }
    addEventListener(name, fn) { this[name] = fn; }
    addSourceBuffer() {
      const buffer = {
        addEventListener(name, fn) { this[name] = fn; },
        appendBuffer(bytes) { this.bytes = Array.from(bytes); },
      };
      this.sourceBuffers.push(buffer);
      return buffer;
    }
    endOfStream() { this.readyState = 'ended'; }
  }
  const ids = [];
  Object.assign(context, {
    window: {MediaSource}, MediaSource, AbortController, atob,
    location: {protocol: 'file:'},
    document: {getElementById(id) {
      ids.push(id);
      return {textContent: 'AAECAwQ='};
    }},
    URL: {
      createObjectURL: () => 'blob:' + sources.length,
      revokeObjectURL: url => revoked.push(url),
    },
  });
  vm.runInContext(fs.readFileSync(new URL('../src/setloom/audition/indexed_mp3.js', import.meta.url), 'utf8'), context);
  const session = {
    default: 'mix',
    options: ['mix', 'keys'].map(id => ({id, path: id + '.mp3', duration: 64, offset: 0, gain: 1})),
  };
  const player = context.makePlayer(media[0], session, {mix:[2, .024], keys:[3, .012]});
  await sources[0].sourceopen();
  const buffer = sources[0].sourceBuffers[0];
  assert.deepEqual(buffer.bytes, [2, 3, 4]);
  assert.equal(buffer.timestampOffset, -.024);
  buffer.updateend();
  media[0].metadata();
  player.seek(27);
  const selected = player.select('keys');
  await sources[1].sourceopen();
  media[1].metadata();
  await Promise.resolve();
  assert.equal(player.state().loading, true);
  const next = sources[1].sourceBuffers[0];
  assert.deepEqual(next.bytes, [3, 4]);
  assert.equal(next.timestampOffset, -.012);
  next.updateend();
  assert(await selected);
  assert.equal(player.now(), 27);
  assert.equal(media[1].playCalls, 0);
  assert(ids.every(id => ['file-mix','file-keys'].includes(id)));
  player.destroy();
  assert.deepEqual(revoked, ['blob:1','blob:2']);
  assert.deepEqual(session.options.map(o => o.path), ['mix.mp3','keys.mp3']);
});

test('tube morph keeps separate strokes and reproduces a pose after a seek', () => {
  const context = vm.createContext({});
  vm.runInContext(fs.readFileSync(new URL('../src/setloom/audition/tube_morph.js', import.meta.url), 'utf8'), context);
  const tube = d => ({d, w: 2, l: 1, c: 'mint'});
  const frames = {
    a:[tube('M0 0L80 0M0 25L80 25')],
    b:[tube('M0 0Q40 45 80 0M0 25C25 50 55 50 80 25')],
  };
  const bend = context.tubeMorph({mint: ['#54bcb1','#9ce8dc','#d5ffef']});
  const pose = u => bend('a', 'b', frames.a, frames.b, u, key => frames[key]);
  const mid = pose(.5);
  assert.equal(mid.length, 2);
  assert(mid.every(p => p.d.match(/M/g).length === 1 && !p.d.includes('NaN')));
  assert.notDeepEqual(mid, pose(0));
  assert.notDeepEqual(mid, pose(1));
  assert.deepEqual(mid, pose(.5));
});
