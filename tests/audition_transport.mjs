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
    emit(name) {
      let stopped = false;
      for (const listener of [...(this.events.get(name) || [])]) {
        listener({stopImmediatePropagation() { stopped = true; }});
        if (stopped) break;
      }
    }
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

test('direct-file MP3 seeks use the sample table and keep the session URLs unchanged', async () => {
  const {transport, media, context} = setup({ready:false});
  transport.destroy();
  context.location = {protocol:'file:'};
  media[0].canPlayType = mime => mime === 'audio/mp4; codecs="mp4a.6B"' ? 'probably' : '';
  const options = [
    {id:'a', path:'mix.mp3', seekPath:'.setloom-seek/mix.m4a', duration:100},
    {id:'b', path:'hit.mp3', seekPath:'.setloom-seek/hit.m4a', duration:10, offset:40, gain:.5},
  ];
  const player = new context.SetloomAudition.Transport({options, default:'a'}, media[0]);
  assert.equal(media[0].src, options[0].seekPath);
  assert.equal(options[0].path, 'mix.mp3');
  media[0].metadata();
  player.seek(42);
  const pending = player.select('b');
  assert.equal(media[1].src, options[1].seekPath);
  media[1].emit('error');
  assert.equal(media[1].src, 'hit.mp3');
  media[1].metadata();
  assert.equal(await pending, true);
  assert.equal(media[1].currentTime, 2);
  assert.equal(media[1].volume, .35);
  assert.equal(media[1].playCalls, 0);
  assert.equal(player.state().error, '');
  media[1].emit('error');
  assert.match(player.state().error, /could not open/);
  player.destroy();
});

test('hosted and unsupported players use the original MP3', () => {
  for (const [protocol, capability] of [['https:', 'probably'], ['file:', '']]) {
    const {transport, media, context} = setup();
    transport.destroy();
    context.location = {protocol};
    media[0].canPlayType = () => capability;
    media[0].src = 'mix.mp3';
    const options = [{id:'a', path:'mix.mp3', seekPath:'index.m4a', duration:100}];
    const player = new context.SetloomAudition.Transport({options, default:'a'}, media[0]);
    assert.equal(player.option.path, 'mix.mp3');
    assert.equal(media[0].src, 'mix.mp3');
    player.destroy();
  }
});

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

// The page of the Booth on a document that is just large enough for it. `fire` sends an event to an element.
function booth(presentation) {
  const {transport, media, context, raf, pageEvents} = setup();
  const keyHandlers = [], baselines = new Set();
  const register = context.addEventListener;
  context.addEventListener = (type, fn) => type === 'keydown' ? keyHandlers.push(fn) : register(type, fn);
  const elements = new Map(), paint = new Proxy({}, {get: () => () => {}, set: () => true});
  const element = () => ({
    children: [], dataset: {}, style: {setProperty() {}}, clientWidth: 900, offsetWidth: 60, hidden: false, on: new Map(), inside: new Map(),
    classList: {toggle() {}}, append(...kids) { this.children.push(...kids); }, replaceChildren(...kids) { this.children = kids; }, remove() {}, setPointerCapture() {},
    querySelector(what) { if (!this.inside.has(what)) this.inside.set(what, element()); return this.inside.get(what); }, querySelectorAll: () => [], get lastChild() { return this.children.at(-1); },
    setAttribute(name, value) { this[name] = value; }, addEventListener(type, listener) { this.on.set(type, listener); },
    getBoundingClientRect: () => ({left: 0, top: 0, width: 900, height: 90}), getContext: () => paint,
  });
  const byId = id => { if (!elements.has(id)) elements.set(id, element()); return elements.get(id); };
  byId('tape').getContext = () => new Proxy(paint, {get: (ctx, name) => {
    if (name === 'clearRect') return () => baselines.clear();
    if (name === 'moveTo') return (_, y) => baselines.add(y);
    return ctx[name];
  }});
  context.document = {getElementById: byId, createElement: element, querySelectorAll: () => [], addEventListener() {}};
  context.ResizeObserver = class { observe() {} };
  context.getComputedStyle = () => ({columnGap: '8px', paddingLeft: '20px', paddingRight: '20px', fontSize: '16px'}); context.innerHeight = 800;
  context.performance ??= performance;
  context.SetloomAudition.Transport = class { constructor() { return transport; } };
  const editions = [{id: 'a', label: 'Reference', mixOption: 'one'}, {id: 'b', label: 'Replay', mixOption: 'two'}];
  byId('setloom-audition-data').textContent = JSON.stringify({session: {options: [...transport.options.values()]}, presentation: {editions, ...presentation}});
  vm.runInContext(fs.readFileSync(new URL('../src/setloom/audition/default.js', import.meta.url), 'utf8'), context);
  const settle = () => new Promise(resolve => setImmediate(resolve)), fire = (target, type, event = {}) => target.on.get(type)?.({type, button: 0, pointerId: 1, clientX: 450, clientY: 80, ...event});
  const click = async button => { button.onclick(); await settle(); };
  const key = async letter => {
    const event = {key: letter, code: 'Key' + letter.toUpperCase(), preventDefault() { this.defaultPrevented = true; }};
    for (const fn of keyHandlers) fn(event);
    await settle();
    return event.defaultPrevented;
  };
  return {transport, media, raf, pageEvents, byId, fire, click, key, baselines, settle, editions: byId('editions').children, banks: byId('pads').children};
}
const lit = button => button['aria-pressed'] === 'true';

test('three mix rows stay aligned through pointer, button and letter switches', async () => {
  const ids = ['one', 'two', 'excerpt'];
  const versions = ids.map(id => ({id, label: id, mixOption: id}));
  const {transport, byId, fire, click, key, settle, editions, baselines} = booth({editions: versions});
  transport.seek(43.125); // All three options cover this session time.
  const tape = byId('tape');
  const check = i => {
    assert.deepEqual([...baselines], [15, 45, 75]);
    assert.deepEqual(editions.map(lit), ids.map((_, j) => j === i));
    assert.equal(transport.state().option, ids[i]);
    assert.equal(transport.now(), 43.125);
    assert.equal(transport.state().playing, false);
  };
  await click(editions[2]);
  check(2);
  for (const [i, clientY] of [[1, 33], [0, 15], [2, 75], [1, 55]]) {
    fire(tape, 'pointerdown', {clientY});
    fire(tape, 'pointerup', {clientY});
    await settle();
    check(i);
  }
  for (const [i, letter] of [[2, 'c'], [1, 'B'], [0, 'a']]) {
    assert.ok(await key(letter));
    check(i);
  }
  transport.destroy();
});

test('one or two editions keep a single baseline and A toggles a pair', async () => {
  const one = booth({editions: [{id:'a', label:'One', mixOption:'one'}]});
  assert.deepEqual([...one.baselines], [45]);
  one.transport.destroy();
  const pair = booth({});
  assert.deepEqual([...pair.baselines], [45]);
  await pair.key('a');
  assert.equal(pair.transport.state().option, 'two');
  await pair.key('a');
  assert.equal(pair.transport.state().option, 'one');
  pair.transport.destroy();
});

test('a tape click seeks at the displayed zoom, a drag scrubs without changing editions', async () => {
  const {transport, byId, fire, settle, click, editions} = booth({});
  const tape = byId('tape');
  transport.seek(9);
  const press = async (clientX, clientY) => {
    fire(tape, 'pointerdown', {clientX, clientY});
    fire(tape, 'pointerup', {clientX, clientY});
    await settle();
  };
  await press(675, 80);
  assert.equal(transport.now(), 11);
  assert.equal(transport.state().option, 'two');
  assert.equal(transport.state().wanted, false);
  await click(editions[0]);
  assert.equal(transport.now(), 11);
  await click(byId('in'));
  await press(225, 10);
  assert.equal(transport.now(), 10);
  await transport.play();
  fire(tape, 'pointerdown', {clientX:675, clientY:80});
  fire(tape, 'pointermove', {clientX:450, clientY:80});
  fire(tape, 'pointerup', {clientX:450, clientY:80});
  await settle();
  assert.equal(transport.now(), 11);
  assert.equal(transport.state().playing, true);
  assert.equal(transport.state().option, 'one');
  await press(675, 80);
  assert.equal(transport.now(), 12);
  assert.equal(transport.state().playing, true);
  assert.equal(transport.state().option, 'two');
  transport.destroy();
});

test('a tap seeks inside a single mix and never passes either end', async () => {
  const {transport, byId, fire} = booth({editions:[{id:'a', label:'One', mixOption:'one'}]});
  const tape = byId('tape');
  for (const [start, clientX, end] of [[9, 675, 11], [1, 0, 0], [98, 900, 100]]) {
    transport.seek(start);
    fire(tape, 'pointerdown', {clientX, pointerType:'touch'});
    fire(tape, 'pointerup', {clientX, pointerType:'touch'});
    assert.equal(transport.now(), end);
    assert.equal(transport.state().wanted, false);
  }
  transport.destroy();
});

test('the Booth switches versions in place while playing and brings the full mix back after a solo', async () => {
  const {transport, media, raf, byId, click, editions: [reference, replay], banks} = booth({
    passages: [{name: 'Call', start: 6, end: 8}, {name: 'Answer', start: 11, end: 13}],
    parts: [{id: 'lead', name: 'Lead', options: {a: null, b: 'excerpt'}}],
  });
  await transport.play();
  media[0].currentTime = 7.25;
  for (const [id, frame] of [...raf]) { raf.delete(id); frame(performance.now()); }
  assert.equal(byId('now-name').textContent, 'Call');
  const lead = banks[0].children[0];
  for (const [button, option] of [[replay, 'two'], [reference, 'one'], [replay, 'two']]) {
    await click(button);
    assert.equal(transport.state().option, option);
    assert.equal(transport.state().playing, true);
    assert.equal(transport.now(), 7.25);
    assert.equal(lit(button), true);
  }
  // Only the replay has the lead alone. From the reference it is played there, and the full mix comes back on the reference.
  await click(reference);
  await click(lead);
  assert.equal(transport.state().option, 'excerpt');
  assert.equal(byId('now-name').textContent, 'Lead');
  assert.equal(reference.children.at(-1).textContent, 'Not here');
  assert.equal(reference.disabled, true);
  await click(lead);
  assert.equal(transport.state().option, 'one');
  await click(replay);
  byId('loop').onclick();   // Without a tempo the loop is the passage, here the last one before this moment.
  assert.deepEqual({...transport.state().loop}, {start: 11, end: 13});
  transport.destroy();
});

test('one part of a group is held against the stem that the original has for the whole group', async () => {
  // The group shares its id with one of its parts, as songs do.
  const {transport, byId, click, editions: [reference, replay], banks} = booth({
    parts: [{id: 'lead', name: 'Lead', options: {a: null, b: 'excerpt'}}, {id: 'pluck', name: 'Pluck', options: {a: null, b: 'excerpt'}}],
    groups: [{id: 'lead', name: 'Synth', parts: ['lead', 'pluck'], options: {a: 'one', b: 'two'}}],
  });
  const [head, lead] = banks[0].children, [stem, ours] = head.children;
  await click(replay);
  await click(lead);
  assert.equal(transport.state().option, 'excerpt');
  assert.equal(reference.children.at(-1).textContent, 'Whole Synth stem');
  await click(reference);
  assert.equal(transport.state().option, 'one');
  assert.equal(byId('now-name').textContent, 'Lead');
  assert.deepEqual([stem, ours, lead].map(lit), [true, false, true]);
  await click(stem);   // The same recording, now chosen as the stem and no longer as the answer to the lead.
  assert.equal(transport.state().option, 'one');
  assert.equal(byId('now-name').textContent, 'Synth');
  assert.deepEqual([stem, ours, lead].map(lit), [true, false, false]);
  await click(ours);
  assert.equal(transport.state().option, 'two');
  assert.equal(byId('now-name').textContent, 'Synth');
  assert.deepEqual([stem, ours, lead].map(lit), [false, true, false]);
  await click(stem);
  assert.equal(transport.state().option, 'one');
  await click(byId('all'));
  assert.equal(byId('all').hidden, true);
  assert.equal(transport.state().option, 'one');
  transport.destroy();
});

test('a group of one part and that part are the same thing on the pads', async () => {
  const {transport, byId, click, editions: [reference], banks} = booth({
    parts: [{id: 'ticks', name: 'Fine ticks', number: 15, options: {a: 'one', b: 'excerpt'}}],
    groups: [{id: 'ticks', name: 'Ticks', parts: ['ticks'], options: {a: null, b: null}}],
  });
  const [head, pad] = banks[0].children, [stem, ours] = head.children, row = byId('tracks').querySelector('.names').children[0].children[0];
  await click(pad);
  assert.equal(transport.state().option, 'excerpt');
  assert.deepEqual([stem, ours, pad, row].map(lit), [false, true, true, true]);
  await click(reference);
  assert.equal(transport.state().option, 'one');
  assert.deepEqual([stem, ours, pad, row].map(lit), [true, false, false, true]);
  await click(ours);
  assert.equal(transport.state().option, 'excerpt');
  assert.equal(byId('now-number').textContent, 15);
  await click(pad);
  assert.equal(byId('all').hidden, true);
  transport.destroy();
});

test('scrolling a touch screen over the Booth changes neither the version nor the position', async () => {
  const {transport, byId, fire, settle} = booth({parts: [{id: 'lead', name: 'Lead', options: {b: 'excerpt'}}]});
  transport.seek(30);
  const tape = byId('tape'), rows = byId('tracks').querySelector('canvas');
  fire(tape, 'pointerdown'); fire(tape, 'pointermove', {clientY: 20}); fire(tape, 'pointercancel', {clientY: 80}); await settle();
  assert.equal(transport.state().option, 'one');
  fire(tape, 'pointerdown'); fire(tape, 'pointerup'); await settle();
  assert.equal(transport.state().option, 'two');
  fire(rows, 'pointerdown', {clientX: 810}); fire(rows, 'pointercancel', {clientX: 810});
  assert.equal(transport.now(), 30);
  fire(rows, 'click', {clientX: 450});
  assert.notEqual(transport.now(), 30);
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

function setupIndexedHarness({protocol = 'https:', fetchImpl = null, resetReadyOnSrc = true} = {}) {
  const {context, transport} = setup({ready: false});
  transport.destroy();
  const sources = [];
  const revoked = [];
  const mediaList = [];
  class TrackedMedia {
    constructor() {
      this.events = new Map();
      this.readyState = 0;
      this.duration = 100;
      this._currentTime = 0;
      this.currentTimeWrites = [];
      this.paused = true;
      this.ended = false;
      this.muted = false;
      this.seeking = false;
      this.volume = 1;
      this.playbackRate = 1;
      this.preload = 'metadata';
      this.playCalls = 0;
      this._src = '';
      mediaList.push(this);
    }
    get currentTime() { return this._currentTime; }
    set currentTime(value) {
      this.currentTimeWrites.push(value);
      this._currentTime = value;
    }
    get src() { return this._src; }
    set src(value) {
      this._src = value;
      if (resetReadyOnSrc) this.readyState = 0;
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
    cloneNode() {
      const next = new TrackedMedia();
      next.preload = this.preload;
      return next;
    }
    pause() { const wasPlaying = !this.paused; this.paused = true; if (wasPlaying) this.emit('pause'); }
    async play() {
      this.playCalls++;
      this.paused = false;
      this.emit('play');
    }
    metadata(duration) {
      if (duration !== undefined) this.duration = duration;
      this.readyState = 1;
      this.emit('loadedmetadata');
    }
  }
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
  Object.assign(context, {
    window: {MediaSource},
    MediaSource,
    AbortController,
    atob,
    location: {protocol},
    document: {getElementById: () => null},
    fetch: fetchImpl || (async () => ({ok: true, arrayBuffer: async () => new Uint8Array([0, 1, 2, 3, 4, 5]).buffer})),
    URL: {
      createObjectURL: () => 'blob:' + sources.length,
      revokeObjectURL: url => revoked.push(url),
    },
  });
  vm.runInContext(
    fs.readFileSync(new URL('../src/setloom/audition/indexed_mp3.js', import.meta.url), 'utf8'),
    context
  );
  return {context, TrackedMedia, mediaList, sources, revoked};
}

test('indexed MP3 fallback with offset never writes session time as file time (46 vs 6)', async () => {
  // Case 1: Fallback during select() before metadata arrives (fetch failure), paused.
  const h1 = setupIndexedHarness({
    fetchImpl: async url => {
      if (url === 'excerpt.mp3') throw new Error('network down');
      return {ok: true, arrayBuffer: async () => new Uint8Array([0, 1, 2, 3, 4, 5]).buffer};
    },
  });
  const session = {
    default: 'master',
    options: [
      {id: 'master', label: 'Master', path: 'master.mp3', duration: 100, offset: 0, gain: 1},
      {id: 'excerpt', label: 'Excerpt', path: 'excerpt.mp3', duration: 10, offset: 40, gain: 1},
    ],
  };
  const indices = {master: [2, 0.024], excerpt: [2, 0.012]};
  const p1 = h1.context.makePlayer(new h1.TrackedMedia(), session, indices);
  await h1.sources[0].sourceopen();
  h1.sources[0].sourceBuffers[0].updateend();
  h1.mediaList[0].metadata(100);
  p1.seek(46);

  const switching = p1.select('excerpt');
  const excerptEl = h1.mediaList[1];
  await h1.sources[1].sourceopen();
  // Fallback switched src to original without ever writing 46 to currentTime.
  assert.equal(excerptEl.src, 'excerpt.mp3');
  assert.equal(excerptEl.preload, 'metadata');
  assert.deepEqual(excerptEl.currentTimeWrites, []);
  excerptEl.metadata(10);
  assert.equal(await switching, true);
  assert.deepEqual(excerptEl.currentTimeWrites, [6]);
  assert.equal(p1.now(), 46);
  assert.equal(excerptEl.playCalls, 0);
  p1.destroy();
  // Each blob URL is revoked strictly once (fallback already revoked blob:2).
  assert.deepEqual(h1.revoked, ['blob:1', 'blob:2']);

  // Case 2: Fallback during playing select() AFTER blob metadata arrived (SourceBuffer error).
  const h2 = setupIndexedHarness();
  const p2 = h2.context.makePlayer(new h2.TrackedMedia(), session, indices);
  await h2.sources[0].sourceopen();
  h2.sources[0].sourceBuffers[0].updateend();
  h2.mediaList[0].metadata(100);
  p2.seek(46);
  await p2.play();

  const sw2 = p2.select('excerpt');
  const ex2 = h2.mediaList[1];
  await h2.sources[1].sourceopen();
  // Blob fires metadata first, then SourceBuffer errors and triggers fallback.
  ex2.metadata(10);
  await Promise.resolve();
  h2.sources[1].sourceBuffers[0].error();
  assert.equal(ex2.src, 'excerpt.mp3');
  assert.equal(ex2.readyState, 0);
  assert.deepEqual(ex2.currentTimeWrites, []);
  // Select waits for native metadata before seeking and resuming playback.
  ex2.metadata(10);
  assert.equal(await sw2, true);
  assert.deepEqual(ex2.currentTimeWrites, [6]);
  assert.equal(p2.now(), 46);
  assert.equal(p2.state().playing, true);
  p2.destroy();
  assert.deepEqual(h2.revoked, ['blob:1', 'blob:2']);

  // Case 3a: Fallback while paused outside loading (!loading) before metadata arrives.
  const h3a = setupIndexedHarness({
    fetchImpl: async () => { throw new Error('offline'); },
  });
  const offsetOnly = {
    default: 'excerpt',
    options: [{id: 'excerpt', label: 'Excerpt', path: 'excerpt.mp3', duration: 10, offset: 40, gain: 1}],
  };
  const el3a = new h3a.TrackedMedia();
  const p3a = h3a.context.makePlayer(el3a, offsetOnly, {excerpt: [2, 0.012]});
  p3a.seek(46);
  await h3a.sources[0].sourceopen();
  assert.equal(el3a.src, 'excerpt.mp3');
  assert.deepEqual(el3a.currentTimeWrites, []);
  el3a.metadata(10);
  assert.deepEqual(el3a.currentTimeWrites, [6]);
  assert.equal(el3a.playCalls, 0);
  assert.equal(p3a.now(), 46);
  p3a.destroy();
  assert.deepEqual(h3a.revoked, ['blob:1']);

  // Case 3b: Fallback while !loading when a mock keeps readyState >= 1 across src reset.
  const h3b = setupIndexedHarness({
    fetchImpl: async () => { throw new Error('offline'); },
    resetReadyOnSrc: false,
  });
  const el3b = new h3b.TrackedMedia();
  const p3b = h3b.context.makePlayer(el3b, offsetOnly, {excerpt: [2, 0.012]});
  el3b.metadata(10);
  p3b.seek(46);
  el3b.currentTimeWrites.length = 0;
  await h3b.sources[0].sourceopen();
  assert.deepEqual(el3b.currentTimeWrites, [6]);
  assert.equal(el3b.playCalls, 0);
  assert.equal(p3b.now(), 46);
  p3b.destroy();
  assert.deepEqual(h3b.revoked, ['blob:1']);
});

test('indexed MP3 never mutates caller session or options across concurrent players', async () => {
  const h = setupIndexedHarness();
  const session = Object.freeze({
    default: 'lead',
    options: Object.freeze([
      Object.freeze({id: 'lead', label: 'Lead', path: 'lead.mp3', duration: 60, offset: 0, gain: 1}),
      Object.freeze({id: 'harmony', label: 'Harmony', path: 'harmony.mp3', duration: 60, offset: 0, gain: 1}),
    ]),
  });
  const indices = {lead: [1, 0.01], harmony: [2, 0.02]};
  const pA = h.context.makePlayer(new h.TrackedMedia(), session, indices);
  const pB = h.context.makePlayer(new h.TrackedMedia(), session, indices);

  assert.equal(session.options[0].path, 'lead.mp3');
  assert.equal(session.options[1].path, 'harmony.mp3');
  assert.equal(h.mediaList[0].src, 'blob:1');
  assert.equal(h.mediaList[1].src, 'blob:2');

  await h.sources[0].sourceopen();
  h.sources[0].sourceBuffers[0].updateend();
  h.mediaList[0].metadata(60);
  await h.sources[1].sourceopen();
  h.sources[1].sourceBuffers[0].updateend();
  h.mediaList[1].metadata(60);

  const selA = pA.select('harmony');
  await h.sources[2].sourceopen();
  h.sources[2].sourceBuffers[0].updateend();
  h.mediaList[2].metadata(60);
  assert.equal(await selA, true);
  assert.equal(session.options[1].path, 'harmony.mp3');
  assert.equal(pB.state().option, 'lead');

  pA.destroy();
  pB.destroy();
  assert.deepEqual(h.revoked, ['blob:1', 'blob:3', 'blob:2']);
});

test('indexed MP3 caches session.default instead of literal mix', async () => {
  const fetched = [];
  const h = setupIndexedHarness({
    fetchImpl: async url => {
      fetched.push(url);
      return {ok: true, arrayBuffer: async () => new Uint8Array([0, 1, 2, 3, 4, 5]).buffer};
    },
  });
  const ids = ['master-v2', 'mix', 'bass', 'lead'];
  const session = {
    default: 'master-v2',
    options: ids.map(id => ({id, label: id, path: id + '.mp3', duration: 60, offset: 0, gain: 1})),
  };
  const indices = Object.fromEntries(ids.map(id => [id, [1, 0.01]]));
  const player = h.context.makePlayer(new h.TrackedMedia(), session, indices);

  const finish = async (sourceIdx, mediaIdx) => {
    await h.sources[sourceIdx].sourceopen();
    h.sources[sourceIdx].sourceBuffers[0].updateend();
    h.mediaList[mediaIdx].metadata(60);
  };
  await finish(0, 0); // loads master-v2 -> cache: [master-v2]

  for (const [i, id] of ['mix', 'bass', 'lead'].entries()) {
    const p = player.select(id);
    await finish(i + 1, i + 1);
    assert.equal(await p, true);
  }
  // Cache limit is 3: master-v2 (session.default) stayed pinned, literal 'mix' was evicted.
  assert.deepEqual(fetched, ['master-v2.mp3', 'mix.mp3', 'bass.mp3', 'lead.mp3']);

  const backDefault = player.select('master-v2');
  await finish(4, 4);
  assert.equal(await backDefault, true);
  assert.equal(fetched.length, 4); // cache hit for actual session.default

  const backMix = player.select('mix');
  await finish(5, 5);
  assert.equal(await backMix, true);
  assert.deepEqual(fetched, ['master-v2.mp3', 'mix.mp3', 'bass.mp3', 'lead.mp3', 'mix.mp3']);
  player.destroy();
});

test('indexed MP3 handles rapid switches, pending seeks, and unindexed native options cleanly', async () => {
  const gates = new Map();
  const signals = [];
  const h = setupIndexedHarness({
    fetchImpl: async (url, {signal}) => {
      signals.push({url, signal});
      const gate = deferred();
      gates.set(url, gate);
      await gate.promise;
      return {ok: true, arrayBuffer: async () => new Uint8Array([0, 1, 2, 3, 4, 5]).buffer};
    },
  });
  const session = {
    default: 'master',
    options: [
      {id: 'master', label: 'Master', path: 'master.mp3', duration: 100, offset: 0, gain: 1},
      {id: 'stem', label: 'Stem', path: 'stem.mp3', duration: 100, offset: 0, gain: 1},
      {id: 'excerpt', label: 'Excerpt', path: 'excerpt.mp3', duration: 10, offset: 40, gain: 1},
      {id: 'native', label: 'Native WAV', path: 'native.wav', duration: 100, offset: 0, gain: 1},
    ],
  };
  const indices = {master: [1, 0.01], stem: [1, 0.01], excerpt: [2, 0.02]};
  const player = h.context.makePlayer(new h.TrackedMedia(), session, indices);

  const openMaster = h.sources[0].sourceopen();
  gates.get('master.mp3').resolve();
  await openMaster;
  h.sources[0].sourceBuffers[0].updateend();
  h.mediaList[0].metadata(100);

  // Rapid switch: start stem, seek, immediately switch to offset excerpt and seek to 47.
  const first = player.select('stem');
  const openStem = h.sources[1].sourceopen();
  player.seek(15);
  const second = player.select('excerpt');
  player.seek(47);
  assert.equal(signals[1].signal.aborted, true);
  gates.get('stem.mp3').resolve();
  await openStem;
  assert.equal(await first, false);

  const openExcerpt = h.sources[2].sourceopen();
  gates.get('excerpt.mp3').resolve();
  await openExcerpt;
  h.sources[2].sourceBuffers[0].updateend();
  h.mediaList[2].metadata(10);
  assert.equal(await second, true);
  assert.equal(player.now(), 47);
  assert.deepEqual(h.mediaList[2].currentTimeWrites, [7]);
  assert.equal(h.mediaList[2].playCalls, 0);

  // Switch to unindexed native option: revokes previous blob URL and plays natively.
  const third = player.select('native');
  assert.equal(h.mediaList[3].src, 'native.wav');
  assert.equal(h.mediaList[3].preload, 'metadata');
  h.mediaList[3].metadata(100);
  assert.equal(await third, true);
  assert.equal(player.now(), 47);
  assert.deepEqual(h.mediaList[3].currentTimeWrites, [47]);
  player.destroy();
  assert.deepEqual(h.revoked, ['blob:1', 'blob:2', 'blob:3']);
});

test('minimal options omitting offset and gain default to 0 and 1 in Transport and indexed MP3', async () => {
  const {context, media, transport} = setup({ready: true});
  transport.destroy();
  const raw = Object.freeze({
    default: 'main',
    options: Object.freeze([
      Object.freeze({id: 'main', label: 'Main', path: 'main.mp3', duration: 60}),
      Object.freeze({id: 'alt', label: 'Alt', path: 'alt.mp3', duration: 60}),
    ]),
  });
  const el = media[0].cloneNode();
  const t = new context.SetloomAudition.Transport(raw, el);
  assert.equal(t.now(), 0);
  assert.deepEqual([...t.state().bounds], [0, 60]);
  assert.equal(el.volume, 0.7);
  t.seek(14);
  await t.select('alt');
  assert.equal(t.now(), 14);
  assert.equal(t.media.currentTime, 14);
  assert.equal(t.media.volume, 0.7);
  assert.equal('offset' in raw.options[0], false);
  assert.equal('gain' in raw.options[0], false);
  t.destroy();

  // Verify indexed MP3 preserves option identity, defaults 0/1, and handles fallback cleanly.
  const h = setupIndexedHarness({
    fetchImpl: async url => {
      if (url === 'alt.mp3') throw new Error('network error');
      return {ok: true, arrayBuffer: async () => new Uint8Array([0, 1, 2, 3, 4]).buffer};
    },
  });
  const indexedPlayer = h.context.makePlayer(new h.TrackedMedia(), raw, {
    main: [1, 0.01],
    alt: [2, 0.02],
  });
  assert.equal(indexedPlayer.now(), 0);
  assert.deepEqual([...indexedPlayer.state().bounds], [0, 60]);
  assert.equal(h.mediaList[0].volume, 1);
  assert.equal(h.mediaList[0].src, 'blob:1');
  await h.sources[0].sourceopen();
  h.sources[0].sourceBuffers[0].updateend();
  h.mediaList[0].metadata(60);
  indexedPlayer.seek(22);

  const sw = indexedPlayer.select('alt');
  await h.sources[1].sourceopen();
  assert.equal(h.mediaList[1].src, 'alt.mp3');
  h.mediaList[1].metadata(60);
  assert.equal(await sw, true);
  assert.equal(indexedPlayer.now(), 22);
  assert.deepEqual(h.mediaList[1].currentTimeWrites, [22]);
  assert.equal(h.mediaList[1].volume, 1);
  assert.equal(raw.options[0].path, 'main.mp3');
  assert.equal(raw.options[1].path, 'alt.mp3');
  indexedPlayer.destroy();
  assert.deepEqual(h.revoked, ['blob:1', 'blob:2']);
});

test('indexed MP3 preserves target seek past truncated blob duration and initializes src without MediaSource', async () => {
  // Truncated blob metadata reports duration 2s while user targets 46s on offset 40..50.
  const h = setupIndexedHarness();
  const session = {
    default: 'master',
    options: [
      {id: 'master', label: 'Master', path: 'master.mp3', duration: 100, offset: 0, gain: 1},
      {id: 'excerpt', label: 'Excerpt', path: 'excerpt.mp3', duration: 10, offset: 40, gain: 1},
    ],
  };
  const p = h.context.makePlayer(new h.TrackedMedia(), session, {master: [1, 0.01], excerpt: [1, 0.01]});
  await h.sources[0].sourceopen();
  h.sources[0].sourceBuffers[0].updateend();
  h.mediaList[0].metadata(100);
  p.seek(46);

  const sw = p.select('excerpt');
  const exEl = h.mediaList[1];
  await h.sources[1].sourceopen();
  exEl.metadata(2); // Truncated MSE metadata before SourceBuffer error triggers fallback.
  await Promise.resolve();
  h.sources[1].sourceBuffers[0].error();
  assert.equal(exEl.src, 'excerpt.mp3');
  assert.deepEqual(exEl.currentTimeWrites, []);
  exEl.metadata(10); // Native audio has full 10s duration.
  assert.equal(await sw, true);
  assert.equal(p.now(), 46);
  assert.deepEqual(exEl.currentTimeWrites, [6]);
  p.destroy();

  // Non-MSE browser branch sets media.src when caller leaves it empty.
  const {context, transport} = setup({ready: false});
  transport.destroy();
  context.window = {};
  vm.runInContext(
    fs.readFileSync(new URL('../src/setloom/audition/indexed_mp3.js', import.meta.url), 'utf8'),
    context
  );
  const el = new h.TrackedMedia();
  const nativeP = context.makePlayer(el, session, {master: [1, 0.01]});
  assert.equal(el.src, 'master.mp3');
  assert.equal(el.preload, 'metadata');
  nativeP.destroy();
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

function createFakeAudioContext({initialState = 'suspended', failResume = null} = {}) {
  const createdSources = [];
  const createdGains = [];
  const ctx = {
    currentTime: 10.0,
    state: initialState,
    destination: {kind: 'destination'},
    resumeCalls: 0,
    suspendCalls: 0,
    closeCalls: 0,
    decodedCalls: 0,
    createdSources,
    createdGains,
    async resume() {
      this.resumeCalls += 1;
      if (failResume) throw failResume;
      this.state = 'running';
    },
    async suspend() {
      this.suspendCalls += 1;
      this.state = 'suspended';
    },
    async close() {
      this.closeCalls += 1;
      this.state = 'closed';
    },
    createGain() {
      const node = {
        gain: {
          value: 1,
          events: [],
          setValueAtTime(v, t) { this.value = v; this.events.push([v, t]); },
        },
        connectedTo: null,
        disconnected: false,
        connect(target) { this.connectedTo = target; },
        disconnect() { this.disconnected = true; },
      };
      createdGains.push(node);
      return node;
    },
    createBuffer(channels, length, sampleRate) {
      const data = Array.from({length: channels}, () => new Float32Array(length));
      return {
        numberOfChannels: channels,
        length,
        sampleRate,
        duration: length / sampleRate,
        getChannelData: ch => data[ch],
      };
    },
    async decodeAudioData(arrayBuffer) {
      this.decodedCalls += 1;
      const view = new Uint8Array(arrayBuffer);
      const duration = view[0] > 0 ? view[0] : 8;
      return this.createBuffer(1, Math.round(duration * 1000), 1000);
    },
    createBufferSource() {
      const src = {
        buffer: null,
        loop: false,
        loopStart: 0,
        loopEnd: 0,
        playbackRate: {
          value: 1,
          events: [],
          setValueAtTime(v, t) { this.value = v; this.events.push([v, t]); },
        },
        startedAt: null,
        startedOffset: null,
        startedDuration: null,
        stopped: false,
        disconnected: false,
        onended: null,
        connectedTo: null,
        connect(target) { this.connectedTo = target; },
        disconnect() { this.disconnected = true; },
        start(when = 0, offset = 0, duration) {
          this.startedAt = when;
          this.startedOffset = offset;
          this.startedDuration = duration;
        },
        stop() { this.stopped = true; },
      };
      createdSources.push(src);
      return src;
    },
  };
  return ctx;
}

function setupMultiSoloHarness(extraOptions = []) {
  const baseSession = Object.freeze({
    title: 'Multi-Solo Study',
    default: 'mix',
    options: Object.freeze([
      Object.freeze({id: 'mix', label: 'Full Mix', path: 'mix.wav', offset: 0, gain: 1, duration: 8}),
      Object.freeze({id: 'excerpt', label: 'Bridge Excerpt', path: 'excerpt.wav', offset: 3, gain: 0.9, duration: 3}),
      Object.freeze({id: 'kick', label: 'Kick', path: 'kick.wav', offset: 0, gain: 1, duration: 8}),
      Object.freeze({id: 'bass', label: 'Bass', path: 'bass.wav', offset: 0, gain: 0.8, duration: 8}),
      Object.freeze({id: 'vocal', label: 'Vocal', path: 'vocal.wav', offset: 0, gain: 0.75, duration: 8}),
      ...extraOptions,
    ]),
  });
  const h = setup({ready: true});
  h.transport.destroy();
  h.context.AbortController = AbortController;
  vm.runInContext(
    fs.readFileSync(new URL('../src/setloom/audition/multi_solo.js', import.meta.url), 'utf8'),
    h.context
  );
  const el = h.media[0].cloneNode();
  const transport = new h.context.SetloomAudition.Transport(baseSession, el);
  return {...h, transport, baseSession};
}

test('MultiSolo enforces explicit eligibility, author order, grouping, and bounded cap without mutating config', async () => {
  const {context, transport} = setupMultiSoloHarness();
  const MultiSolo = context.MultiSolo;

  assert.throws(() => new MultiSolo(transport, {}), /explicit non-empty stems/i);
  assert.throws(() => new MultiSolo(transport, {stems: ['mix', 'kick']}), /prepared mix/i);
  assert.throws(() => new MultiSolo(transport, {stems: ['excerpt', 'kick']}), /offset/i);
  assert.throws(() => new MultiSolo(transport, {stems: ['kick', 'kick']}), /duplicate/i);
  assert.throws(() => new MultiSolo(transport, {stems: ['missing']}), /not declared/i);
  assert.throws(() => new MultiSolo(transport, {stems: ['kick', 'bass'], maxActive: 1}), /at least 2/i);

  const rawStems = Object.freeze([
    Object.freeze({id: 'vocal', group: 'Lead', role: 'Main line'}),
    Object.freeze({id: 'kick', group: 'Foundation'}),
    'bass',
  ]);
  const multi = new MultiSolo(transport, {stems: rawStems, maxActive: 2});
  assert.deepEqual(
    [...multi.eligibleStems()].map(s => [s.id, s.group]),
    [['vocal', 'Lead'], ['kick', 'Foundation'], ['bass', '']]
  );
  await assert.rejects(() => multi.setStems(['mix']), /not eligible/i);
  await assert.rejects(() => multi.setStems(['excerpt']), /not eligible/i);
  await assert.rejects(() => multi.setStems(['vocal', 'kick', 'bass']), /at most 2/i);
  assert.throws(() => multi.toggleStem('mix'), /not eligible/i);
  multi.destroy();
  transport.destroy();
});

test('MultiSolo uses ONE AudioContext clock for sample-accurate start, native loop, seek, mute, rate, and bounded lazy loads', async () => {
  const {context, transport} = setupMultiSoloHarness();
  const fakeCtx = createFakeAudioContext();
  const loaded = [];
  const multi = new context.MultiSolo(transport, {
    stems: [
      {id: 'kick', group: 'Foundation'},
      {id: 'bass', group: 'Foundation'},
      {id: 'vocal', group: 'Lead'},
    ],
    maxActive: 3,
    scheduleLeadSec: 0.015,
    createContext: () => fakeCtx,
    loadBuffer: id => {
      loaded.push(id);
      return {samples: new Float32Array(8000), sampleRate: 1000};
    },
  });

  // Single stem delegates to Transport with zero Web Audio buffer loads.
  await multi.toggleStem('kick');
  assert.equal(multi.mode, 'single');
  assert.deepEqual([...multi.activeStems()], ['kick']);
  assert.deepEqual(loaded, []);
  assert.equal(fakeCtx.createdSources.length, 0);

  // Paused switch to Kick + Bass stays paused and loads ONLY those 2 stems (never Vocal).
  multi.seek(2.5);
  multi.setVolume(0.6);
  multi.setPlaybackRate(0.75);
  multi.setLoop({start: 2, end: 5});
  await multi.toggleStem('bass');

  assert.equal(multi.mode, 'multi');
  assert.deepEqual([...multi.activeStems()], ['kick', 'bass']);
  assert.deepEqual(loaded, ['kick', 'bass']);
  assert.equal(multi.state().wanted, false);
  assert.equal(multi.state().playing, false);
  assert.equal(multi.now(), 2.5);
  assert.equal(fakeCtx.createdSources.length, 0);

  // Starting playback schedules BOTH sources at the exact same AudioContext timestamp & offset,
  // with native sample-accurate loop boundaries and per-stem gains.
  await multi.play();
  assert.equal(multi.state().playing, true);
  assert.equal(fakeCtx.createdSources.length, 2);
  const [kickSrc, bassSrc] = fakeCtx.createdSources;
  assert.equal(kickSrc.startedAt, 10.015);
  assert.equal(bassSrc.startedAt, 10.015);
  assert.equal(kickSrc.startedOffset, 2.5);
  assert.equal(bassSrc.startedOffset, 2.5);
  assert.equal(kickSrc.loop, true);
  assert.equal(bassSrc.loop, true);
  assert.equal(kickSrc.loopStart, 2);
  assert.equal(kickSrc.loopEnd, 5);
  assert.equal(kickSrc.playbackRate.value, 0.75);
  assert.equal(bassSrc.playbackRate.value, 0.75);
  // Master gain = 0.6; stem gains = 1.0 (kick) and 0.8 (bass).
  assert.equal(fakeCtx.createdGains[0].gain.value, 0.6);
  assert.equal(fakeCtx.createdGains[1].gain.value, 1);
  assert.equal(fakeCtx.createdGains[2].gain.value, 0.8);

  // Advance shared AudioContext clock across the loop boundary (2.5 + 4s * 0.75 = 5.5 -> wraps to 2.5).
  fakeCtx.currentTime = 14.015;
  assert.ok(Math.abs(multi.now() - 2.5) < 1e-6);

  // Mute / unmute controls master gain cleanly.
  multi.setMuted(true);
  assert.equal(fakeCtx.createdGains[0].gain.value, 0);
  multi.setMuted(false);
  assert.equal(fakeCtx.createdGains[0].gain.value, 0.6);

  // Seek while playing reschedules both stems at the exact same AudioContext time.
  fakeCtx.currentTime = 15.0;
  multi.seek(3.25, {keepLoop: true});
  const [kickSeek, bassSeek] = fakeCtx.createdSources.slice(-2);
  assert.equal(kickSrc.stopped, true);
  assert.equal(bassSrc.stopped, true);
  assert.equal(kickSeek.startedAt, 15.015);
  assert.equal(bassSeek.startedAt, 15.015);
  assert.equal(kickSeek.startedOffset, 3.25);
  assert.equal(bassSeek.startedOffset, 3.25);

  // Return to prepared mix releases all decoded buffers and NEVER suspends caller-owned AudioContext.
  fakeCtx.currentTime = 16.015; // pos = 3.25 + 1.0 * 0.75 = 4.0
  assert.equal(await multi.returnToMix(), true);
  assert.equal(multi.mode, 'single');
  assert.equal(multi.state().option, 'mix');
  assert.deepEqual([...multi.activeStems()], []);
  assert.equal(multi.buffers.size, 0);
  assert.ok(Math.abs(multi.now() - 4.0) < 0.01);
  assert.equal(multi.state().wanted, true);
  assert.equal(fakeCtx.suspendCalls, 0);

  // destroy() NEVER closes caller-owned AudioContext.
  multi.destroy();
  assert.equal(fakeCtx.closeCalls, 0);
  transport.destroy();
});

test('MultiSolo recovers cleanly when a pending 3rd stem is toggled off from a playing pair', async () => {
  const {context, transport} = setupMultiSoloHarness();
  const fakeCtx = createFakeAudioContext({initialState: 'running'});
  let resolveThird;
  let thirdAborted = false;

  const multi = new context.MultiSolo(transport, {
    stems: ['kick', 'bass', 'vocal'],
    scheduleLeadSec: 0.01,
    createContext: () => fakeCtx,
    loadBuffer: (id, _opt, _ctx, signal) => {
      if (id === 'vocal') {
        return new Promise((resolve, reject) => {
          resolveThird = resolve;
          signal?.addEventListener?.('abort', () => {
            thirdAborted = true;
            reject(new Error('aborted'));
          });
        });
      }
      return {samples: new Float32Array(8000), sampleRate: 1000};
    },
  });

  await multi.setStems(['kick', 'bass']);
  await multi.play();
  assert.equal(multi.state().playing, true);
  fakeCtx.currentTime = 12.01; // pos = 2.0s

  // Add pending 3rd stem (Vocal) -> enters loading=true, stops pair during barrier.
  const addThird = multi.toggleStem('vocal');
  assert.equal(multi.state().loading, true);
  assert.equal(multi.state().wanted, true);
  assert.equal(multi.state().playing, false);

  // Immediately toggle Vocal back off while its loadBuffer is still pending!
  const cancelResult = await multi.toggleStem('vocal');
  assert.equal(cancelResult, true);
  assert.equal(thirdAborted, true);
  assert.equal(multi.state().loading, false);
  assert.equal(multi.state().wanted, true);
  assert.equal(multi.state().playing, true);
  assert.deepEqual([...multi.activeStems()], ['kick', 'bass']);
  assert.ok(Math.abs(multi.now() - 2.0) < 0.01);

  // Resolving the stale 3rd promise later must have zero effect.
  resolveThird?.({samples: new Float32Array(8000), sampleRate: 1000});
  assert.equal(await addThird, false);
  assert.equal(multi.state().playing, true);
  assert.deepEqual([...multi.activeStems()], ['kick', 'bass']);

  multi.destroy();
  transport.destroy();
});

test('MultiSolo surfaces Web Audio / createContext errors while staying in single mode and clears on recovery', async () => {
  const {context, transport} = setupMultiSoloHarness();
  const observed = [];
  const multi = new context.MultiSolo(transport, {
    stems: ['kick', 'bass'],
    createContext: () => { throw new Error('Web Audio blocked by policy.'); },
  });
  multi.subscribe(st => observed.push(st));

  const ok = await multi.setStems(['kick', 'bass']);
  assert.equal(ok, false);
  assert.equal(multi.mode, 'single');
  assert.match(multi.error, /Web Audio blocked by policy/);
  assert.match(multi.state().error, /Web Audio blocked by policy/);
  assert.match(observed.at(-1).error, /Web Audio blocked by policy/);

  // Explicit single-source recovery clears the error cleanly.
  await multi.select('kick');
  assert.equal(multi.state().error, '');
  multi.destroy();
  transport.destroy();

  // Also test missing AudioContext global without createContext.
  const h2 = setupMultiSoloHarness();
  h2.context.AudioContext = undefined;
  h2.context.webkitAudioContext = undefined;
  const m2 = new h2.context.MultiSolo(h2.transport, {stems: ['kick', 'bass']});
  assert.equal(await m2.setStems(['kick', 'bass']), false);
  assert.equal(m2.mode, 'single');
  assert.match(m2.state().error, /Web Audio support/i);
  m2.destroy();
  h2.transport.destroy();
});

test('MultiSolo fetches original stem path rather than mutated indexed MP3 blob URL and reports file:// unavailability', async () => {
  const h = setupIndexedHarness();
  vm.runInContext(
    fs.readFileSync(new URL('../src/setloom/audition/multi_solo.js', import.meta.url), 'utf8'),
    h.context
  );
  const session = {
    default: 'mix',
    options: [
      {id: 'mix', label: 'Mix', path: 'audio/mix.mp3', duration: 8, offset: 0, gain: 1},
      {id: 'kick', label: 'Kick', path: 'audio/kick.mp3', duration: 8, offset: 0, gain: 1},
      {id: 'bass', label: 'Bass', path: 'audio/bass.mp3', duration: 8, offset: 0, gain: 1},
    ],
  };
  const indexed = h.context.makePlayer(new h.TrackedMedia(), session, {
    mix: [1, 0.01],
    kick: [1, 0.01],
    bass: [1, 0.01],
  });
  await h.sources[0].sourceopen();
  h.sources[0].sourceBuffers[0].updateend();
  h.mediaList[0].metadata(8);

  const fetchedUrls = [];
  const fakeCtx = createFakeAudioContext({initialState: 'running'});
  const multi = new h.context.MultiSolo(indexed, {
    stems: ['kick', 'bass'],
    createContext: () => fakeCtx,
    fetch: async url => {
      fetchedUrls.push(url);
      return {ok: true, arrayBuffer: async () => new Uint8Array([8, 0, 0, 0]).buffer};
    },
  });

  // Switch single-source to indexed stem 'kick', which mutates transport.options.get('kick').path to 'blob:2'.
  const sel = multi.select('kick');
  await h.sources[1].sourceopen();
  h.sources[1].sourceBuffers[0].updateend();
  h.mediaList[1].metadata(8);
  assert.equal(await sel, true);
  assert.match(indexed.options.get('kick').path, /^blob:/);

  // Layering 'bass' on top of 'kick' MUST fetch the original 'audio/kick.mp3' path, NEVER 'blob:2'!
  assert.equal(await multi.toggleStem('bass'), true);
  assert.deepEqual(fetchedUrls, ['audio/kick.mp3', 'audio/bass.mp3']);
  multi.destroy();
  indexed.destroy();

  // Over file:// with no loadBuffer and no #file-<id> block, report clear unavailable error (never loose followers).
  const hf = setupMultiSoloHarness();
  hf.context.location = {protocol: 'file:'};
  const ownedCtx = createFakeAudioContext();
  hf.context.AudioContext = function AudioContext() { return ownedCtx; };
  const mf = new hf.context.MultiSolo(hf.transport, {stems: ['kick', 'bass']});
  assert.equal(await mf.setStems(['kick', 'bass']), false);
  assert.match(mf.state().error, /unavailable over file:\/\//i);
  assert.equal(ownedCtx.createdSources.length, 0);
  // Owned context suspends on returnToMix and closes on destroy.
  ownedCtx.state = 'running';
  await mf.returnToMix();
  assert.equal(ownedCtx.suspendCalls, 1);
  mf.destroy();
  assert.equal(ownedCtx.closeCalls, 1);
  hf.transport.destroy();
});

test('MultiSolo handles idempotent play, pause during retry decode, failed createGain cleanup, and unequal-stem fast removal', async () => {
  // 1. Idempotent play() while already playing must not recreate active nodes.
  const h = setupMultiSoloHarness();
  const fakeCtx = createFakeAudioContext({initialState: 'running'});
  const multi = new h.context.MultiSolo(h.transport, {
    stems: ['kick', 'bass', 'vocal'],
    scheduleLeadSec: 0,
    createContext: () => fakeCtx,
    loadBuffer: id => ({
      samples: new Float32Array(id === 'vocal' ? 8000 : 4000),
      sampleRate: 1000,
    }),
  });
  await multi.setStems(['kick', 'bass', 'vocal']);
  await multi.play();
  assert.equal(fakeCtx.createdSources.length, 3);
  await multi.play();
  assert.equal(fakeCtx.createdSources.length, 3);

  // Shorter stems (kick, bass = 4s) finish before vocal (8s); removing vocal at 5s must not stay playing over silence.
  const [kickNode, bassNode] = fakeCtx.createdSources;
  fakeCtx.currentTime = 15.0;
  kickNode.onended?.();
  bassNode.onended?.();
  assert.equal(multi.nodes.size, 1);
  await multi.toggleStem('vocal');
  assert.equal(multi.state().playing, false);
  assert.equal(multi.state().wanted, false);
  multi.destroy();
  h.transport.destroy();

  // 2. pause() during play() decode retry clears loading=false and emits cleanly without starting playback.
  const h2 = setupMultiSoloHarness();
  const ctx2 = createFakeAudioContext({initialState: 'running'});
  let attempt = 0;
  let resolveRetry;
  const m2 = new h2.context.MultiSolo(h2.transport, {
    stems: ['kick', 'bass'],
    createContext: () => ctx2,
    loadBuffer: id => {
      if (id === 'bass') {
        attempt += 1;
        if (attempt === 1) return Promise.reject(new Error('transient decode error'));
        return new Promise(resolve => { resolveRetry = resolve; });
      }
      return {samples: new Float32Array(8000), sampleRate: 1000};
    },
  });
  assert.equal(await m2.setStems(['kick', 'bass']), false);
  assert.match(m2.state().error, /transient decode error/);

  const observed = [];
  m2.subscribe(st => observed.push(st));
  const retryPlay = m2.play();
  assert.equal(m2.state().loading, true);
  m2.pause();
  resolveRetry({samples: new Float32Array(8000), sampleRate: 1000});
  await retryPlay;
  assert.equal(m2.state().loading, false);
  assert.equal(m2.state().wanted, false);
  assert.equal(m2.state().playing, false);
  assert.equal(observed.at(-1).loading, false);
  m2.destroy();
  h2.transport.destroy();

  // 3. createGain() throwing closes an owned context and does not cache a broken _ctx.
  const h3 = setupMultiSoloHarness();
  const brokenOwned = createFakeAudioContext();
  brokenOwned.createGain = () => { throw new Error('gain node failed'); };
  h3.context.AudioContext = function AudioContext() { return brokenOwned; };
  const m3 = new h3.context.MultiSolo(h3.transport, {stems: ['kick', 'bass']});
  assert.equal(await m3.setStems(['kick', 'bass']), false);
  assert.equal(brokenOwned.closeCalls, 1);
  assert.equal(m3._ctx, null);
  assert.match(m3.state().error, /gain node failed/);
  // No-op select on current single option clears the surfaced error and emits.
  assert.equal(await m3.select('mix'), true);
  assert.equal(m3.state().error, '');
  m3.destroy();
  h3.transport.destroy();
});
