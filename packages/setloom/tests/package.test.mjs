// SPDX-License-Identifier: AGPL-3.0-only
// Focused verification for @appautomaton/setloom: ESM zero-global imports,
// classic browser bundle, scoped CSS, accessible mountPlayer lifecycle, and package metadata.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const PKG_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST_DIR = path.join(PKG_DIR, 'dist');

// Ensure dist/ is built before module imports.
execFileSync(process.execPath, [path.join(PKG_DIR, 'scripts', 'build.mjs')], {stdio: 'pipe'});

function createMiniDom() {
  const raf = new Map();
  let rafId = 0;

  class ClassList {
    constructor(node) { this.node = node; this.set = new Set(); }
    sync() { this.node.attrs.set('class', [...this.set].join(' ')); }
    add(...names) { for (const n of names) if (n) this.set.add(n); this.sync(); }
    remove(...names) { for (const n of names) this.set.delete(n); this.sync(); }
    toggle(name, force) {
      const next = force === undefined ? !this.set.has(name) : Boolean(force);
      if (next) this.set.add(name); else this.set.delete(name);
      this.sync();
      return next;
    }
    contains(name) { return this.set.has(name); }
  }

  class Node {
    constructor(tag, doc) {
      this.tagName = tag.toUpperCase();
      this.ownerDocument = doc;
      this.parentNode = null;
      this.children = [];
      this.attrs = new Map();
      this.listeners = new Map();
      this.classList = new ClassList(this);
      this.style = {
        props: new Map(),
        setProperty(k, v) { this.props.set(k, v); },
        getPropertyValue(k) { return this.props.get(k) || ''; },
      };
      this.textContent = '';
      this.value = '';
      this.min = '';
      this.max = '';
      this.hidden = false;
    }
    setAttribute(name, value) {
      const str = String(value);
      this.attrs.set(name, str);
      if (name === 'class') {
        this.classList.set = new Set(str.split(/\s+/).filter(Boolean));
      } else if (name === 'hidden') {
        this.hidden = true;
      } else if (name === 'value' || name === 'min' || name === 'max') {
        this[name] = str;
      }
    }
    getAttribute(name) { return this.attrs.has(name) ? this.attrs.get(name) : null; }
    removeAttribute(name) {
      this.attrs.delete(name);
      if (name === 'hidden') this.hidden = false;
      if (name === 'src') this.src = '';
    }
    toggleAttribute(name, force) {
      const has = this.attrs.has(name);
      const next = force === undefined ? !has : Boolean(force);
      if (next) this.setAttribute(name, '');
      else this.removeAttribute(name);
      return next;
    }
    appendChild(child) {
      if (child.parentNode) child.remove();
      child.parentNode = this;
      this.children.push(child);
      return child;
    }
    remove() {
      if (!this.parentNode) return;
      const idx = this.parentNode.children.indexOf(this);
      if (idx >= 0) this.parentNode.children.splice(idx, 1);
      this.parentNode = null;
    }
    replaceWith(next) {
      if (!this.parentNode) return;
      const parent = this.parentNode;
      const idx = parent.children.indexOf(this);
      if (idx >= 0) {
        next.parentNode = parent;
        parent.children[idx] = next;
        this.parentNode = null;
      }
    }
    addEventListener(type, fn) {
      if (!this.listeners.has(type)) this.listeners.set(type, new Set());
      this.listeners.get(type).add(fn);
    }
    removeEventListener(type, fn) { this.listeners.get(type)?.delete(fn); }
    dispatch(type, event = {}) {
      for (const fn of [...(this.listeners.get(type) || [])]) fn(event);
    }
    focus() {
      this.ownerDocument.activeElement = this;
      this.dispatch('focus', {});
    }
    click() { this.dispatch('click', {}); }
    query(pred) {
      for (const child of this.children) {
        if (pred(child)) return child;
        const hit = child.query(pred);
        if (hit) return hit;
      }
      return null;
    }
    queryAll(pred, out = []) {
      for (const child of this.children) {
        if (pred(child)) out.push(child);
        child.queryAll(pred, out);
      }
      return out;
    }
    byClass(cls) { return this.query(n => n.classList.contains(cls)); }
    allByClass(cls) { return this.queryAll(n => n.classList.contains(cls)); }
  }

  const audioElements = [];
  class AudioNode extends Node {
    constructor(doc) {
      super('audio', doc);
      this.readyState = 1;
      this.duration = 100;
      this._currentTime = 0;
      this.currentTimeWrites = [];
      this.paused = true;
      this.ended = false;
      this.muted = false;
      this.seeking = false;
      this.volume = 1;
      this.playbackRate = 1;
      this.playCalls = 0;
      this.src = '';
      audioElements.push(this);
    }
    get currentTime() { return this._currentTime; }
    set currentTime(v) { this.currentTimeWrites.push(v); this._currentTime = v; }
    load() {}
    cloneNode() {
      const copy = new AudioNode(this.ownerDocument);
      copy.readyState = this.readyState;
      copy.duration = this.duration;
      return copy;
    }
    pause() { const wasPlaying = !this.paused; this.paused = true; if (wasPlaying) this.dispatch('pause'); }
    async play() { this.playCalls += 1; this.paused = false; this.dispatch('play'); }
  }

  const doc = {
    activeElement: null,
    createElement(tag) {
      const lower = tag.toLowerCase();
      if (lower === 'audio') return new AudioNode(doc);
      const node = new Node(tag, doc);
      if (lower === 'canvas') {
        node.width = 0;
        node.height = 0;
        node.getContext = type => (type === '2d'
          ? {canvas: node, clearRect() {}, save() {}, restore() {}}
          : null);
      }
      return node;
    },
    createElementNS(_ns, tag) { return new Node(tag, doc); },
  };

  return {
    doc,
    audioElements,
    createHost: () => new Node('div', doc),
    raf,
    installRaf() {
      const prevR = globalThis.requestAnimationFrame;
      const prevC = globalThis.cancelAnimationFrame;
      globalThis.requestAnimationFrame = fn => { const id = ++rafId; raf.set(id, fn); return id; };
      globalThis.cancelAnimationFrame = id => raf.delete(id);
      return () => {
        globalThis.requestAnimationFrame = prevR;
        globalThis.cancelAnimationFrame = prevC;
      };
    },
  };
}

test('single-source build skips unchanged writes, rejects unexpected entries, and keeps --check read-only', () => {
  const buildScript = path.join(PKG_DIR, 'scripts', 'build.mjs');
  const runBuild = (...args) => spawnSync(process.execPath, [buildScript, ...args], {encoding: 'utf8'});

  const checkOk = runBuild('--check');
  assert.equal(checkOk.status, 0, checkOk.stderr);

  // Second build with unchanged dist/ must write zero files and keep exact mtime/inode.
  const untouchedFile = path.join(DIST_DIR, 'esm', 'index.js');
  const origUntouched = fs.statSync(untouchedFile);
  const sentinelTime = new Date(Date.now() - 15_000);
  fs.utimesSync(untouchedFile, sentinelTime, sentinelTime);
  const beforeUntouched = fs.statSync(untouchedFile);

  try {
    const noopRun = runBuild();
    assert.equal(noopRun.status, 0, noopRun.stderr);
    assert.match(noopRun.stdout, /\(0 written, \d+ unchanged\)/);
    const afterUntouched = fs.statSync(untouchedFile);
    assert.equal(afterUntouched.mtimeMs, beforeUntouched.mtimeMs);
    assert.equal(afterUntouched.ino, beforeUntouched.ino);

    // --check must stay read-only when a file is stale, and build rewrites only the stale file.
    const cssTypesFile = path.join(DIST_DIR, 'types', 'css.d.ts');
    const originalCssTypes = fs.readFileSync(cssTypesFile, 'utf8');
    try {
      fs.writeFileSync(cssTypesFile, '/* stale */\n', 'utf8');
      const staleCheck = runBuild('--check');
      assert.notEqual(staleCheck.status, 0);
      assert.match(staleCheck.stderr, /stale: dist\/types\/css\.d\.ts/);
      assert.equal(fs.readFileSync(cssTypesFile, 'utf8'), '/* stale */\n');

      const partialBuild = runBuild();
      assert.equal(partialBuild.status, 0, partialBuild.stderr);
      assert.match(partialBuild.stdout, /\(1 written, \d+ unchanged\)/);
      assert.equal(fs.readFileSync(cssTypesFile, 'utf8'), originalCssTypes);
      const stillUntouched = fs.statSync(untouchedFile);
      assert.equal(stillUntouched.mtimeMs, beforeUntouched.mtimeMs);
      assert.equal(stillUntouched.ino, beforeUntouched.ino);
    } finally {
      if (fs.readFileSync(cssTypesFile, 'utf8') !== originalCssTypes) {
        fs.writeFileSync(cssTypesFile, originalCssTypes, 'utf8');
      }
    }

    // Unexpected files and empty directories must fail both build and --check without deleting them.
    const strayFile = path.join(DIST_DIR, 'stray-before-pack.txt');
    const strayDir = path.join(DIST_DIR, 'stray-empty-dir');
    try {
      fs.writeFileSync(strayFile, 'unexpected\n', 'utf8');
      fs.mkdirSync(strayDir);

      const badBuild = runBuild();
      assert.notEqual(badBuild.status, 0);
      assert.match(badBuild.stderr, /dist\/stray-before-pack\.txt/);
      assert.match(badBuild.stderr, /dist\/stray-empty-dir\//);
      assert.equal(fs.existsSync(strayFile), true);
      assert.equal(fs.existsSync(strayDir), true);

      const badCheck = runBuild('--check');
      assert.notEqual(badCheck.status, 0);
      assert.match(badCheck.stderr, /unexpected: dist\/stray-before-pack\.txt/);
      assert.match(badCheck.stderr, /unexpected: dist\/stray-empty-dir\//);
      assert.equal(fs.existsSync(strayFile), true);
      assert.equal(fs.existsSync(strayDir), true);
    } finally {
      fs.rmSync(strayFile, {force: true});
      fs.rmSync(strayDir, {recursive: true, force: true});
    }
  } finally {
    fs.utimesSync(untouchedFile, origUntouched.atime, origUntouched.mtime);
  }

  const finalCheck = runBuild('--check');
  assert.equal(finalCheck.status, 0, finalCheck.stderr);
});

test('named ESM imports work across all entrypoints with zero global pollution', async () => {
  assert.equal('SetloomAudition' in globalThis, false);
  assert.equal('makePlayer' in globalThis, false);
  assert.equal('tubeMorph' in globalThis, false);
  assert.equal('mountPlayer' in globalThis, false);

  const rootMod = await import(pathToFileURL(path.join(DIST_DIR, 'esm', 'index.js')).href);
  const transportMod = await import(pathToFileURL(path.join(DIST_DIR, 'esm', 'transport.js')).href);
  const indexedMod = await import(pathToFileURL(path.join(DIST_DIR, 'esm', 'indexed-mp3.js')).href);
  const multiMod = await import(pathToFileURL(path.join(DIST_DIR, 'esm', 'multi-solo.js')).href);
  const tubeMod = await import(pathToFileURL(path.join(DIST_DIR, 'esm', 'tube-morph.js')).href);
  const scenesMod = await import(pathToFileURL(path.join(DIST_DIR, 'esm', 'scenes.js')).href);
  const playerMod = await import(pathToFileURL(path.join(DIST_DIR, 'esm', 'player.js')).href);

  assert.equal(rootMod.Transport, transportMod.Transport);
  assert.equal(rootMod.EditionMatrix, transportMod.EditionMatrix);
  assert.equal(rootMod.makePlayer, indexedMod.makePlayer);
  assert.equal(rootMod.MultiSolo, multiMod.MultiSolo);
  assert.equal(rootMod.tubeMorph, tubeMod.tubeMorph);
  assert.equal(rootMod.mountScene, scenesMod.mountScene);
  assert.equal(rootMod.aperture, scenesMod.aperture);
  assert.equal(rootMod.folio, scenesMod.folio);
  assert.equal(rootMod.mountPlayer, playerMod.mountPlayer);
  assert.equal(typeof rootMod.formatTime, 'function');
  assert.equal(typeof rootMod.mountWaveform, 'function');
  assert.equal(typeof rootMod.mountScene, 'function');
  assert.equal(typeof rootMod.aperture, 'function');
  assert.equal(typeof rootMod.folio, 'function');

  // ESM imports must not pollute globalThis.
  assert.equal('SetloomAudition' in globalThis, false);
  assert.equal('makePlayer' in globalThis, false);
  assert.equal('MultiSolo' in globalThis, false);
  assert.equal('tubeMorph' in globalThis, false);
  assert.equal('mountScene' in globalThis, false);
  assert.equal('aperture' in globalThis, false);
  assert.equal('folio' in globalThis, false);
  assert.equal('mountPlayer' in globalThis, false);
});

test('classic browser bundle exposes SetloomAudition cleanly and CSS stays scoped to .sl-player', () => {
  const bundle = fs.readFileSync(path.join(DIST_DIR, 'browser', 'setloom.js'), 'utf8');
  assert.equal(bundle.toLowerCase().includes('</script'), false);

  const sandbox = {console, setTimeout, clearTimeout};
  sandbox.globalThis = sandbox;
  vm.runInNewContext(bundle, sandbox);

  assert.equal(typeof sandbox.SetloomAudition.Transport, 'function');
  assert.equal(typeof sandbox.SetloomAudition.EditionMatrix, 'function');
  assert.equal(typeof sandbox.SetloomAudition.makePlayer, 'function');
  assert.equal(typeof sandbox.SetloomAudition.MultiSolo, 'function');
  assert.equal(typeof sandbox.SetloomAudition.tubeMorph, 'function');
  assert.equal(typeof sandbox.SetloomAudition.mountScene, 'function');
  assert.equal(typeof sandbox.SetloomAudition.aperture, 'function');
  assert.equal(typeof sandbox.SetloomAudition.folio, 'function');
  assert.equal(typeof sandbox.SetloomAudition.mountPlayer, 'function');
  assert.equal('makePlayer' in sandbox, false);
  assert.equal('MultiSolo' in sandbox, false);
  assert.equal('tubeMorph' in sandbox, false);
  assert.equal('mountScene' in sandbox, false);
  assert.equal('aperture' in sandbox, false);
  assert.equal('folio' in sandbox, false);
  assert.equal('mountPlayer' in sandbox, false);

  // Every CSS selector rule must stay scoped under .sl-player.
  const css = fs.readFileSync(path.join(DIST_DIR, 'browser', 'setloom.css'), 'utf8');
  assert.match(css, /--audition-wave-played:\s*var\(--sl-ink\)/);
  assert.match(css, /--audition-active-accent:\s*var\(--sl-accent\)/);
  assert.match(css, /\.sl-scrub-wrap\.has-waveform:has\(\.sl-seek:focus-visible\)/);
  const stripped = css.replace(/\/\*[\s\S]*?\*\//g, '').replace(/@media[^{]*\{([\s\S]*?\})\s*\}/g, '$1');
  for (const match of stripped.matchAll(/([^{}]+)\{/g)) {
    const selectors = match[1].split(',').map(s => s.trim()).filter(Boolean);
    for (const sel of selectors) {
      assert.ok(sel.startsWith('.sl-player'), `Unscoped CSS selector found: ${sel}`);
    }
  }
});

test('mountPlayer supports paused startup, minimal options, seek, offset switch, loop, mute, multi-instance, and cleanup', async () => {
  const {mountPlayer} = await import(pathToFileURL(path.join(DIST_DIR, 'esm', 'player.js')).href);
  const dom = createMiniDom();
  const restoreRaf = dom.installRaf();
  try {
    const session = Object.freeze({
      title: 'Chamber Proof',
      default: 'master-take',
      options: Object.freeze([
        // Intentionally omit offset & gain on master-take to test 0/1 defaults end-to-end.
        Object.freeze({id: 'master-take', label: 'Full Ensemble', path: 'master-take.wav', duration: 8}),
        Object.freeze({id: 'reed-solo', label: 'Reed Solo', path: 'reed-solo.wav', duration: 8, offset: 0, gain: 1}),
        Object.freeze({id: 'bridge-cut', label: 'Bridge Excerpt', path: 'bridge-cut.wav', duration: 3, offset: 3, gain: 0.8}),
      ]),
    });
    const passages = [
      {name: 'Opening', start: 0, end: 3},
      {name: 'Bridge', start: 3, end: 6},
    ];

    const hostA = dom.createHost();
    const hostB = dom.createHost();
    const pA = mountPlayer(hostA, session, {passages, theme: 'dark'});
    const pB = mountPlayer(hostB, session);

    // Paused startup, zero autoplay, minimal defaults (offset=0, gain=1).
    assert.equal(pA.transport.state().playing, false);
    assert.equal(pA.transport.now(), 0);
    assert.deepEqual(pA.transport.state().bounds, [0, 8]);
    assert.equal(dom.audioElements[0].playCalls, 0);
    assert.equal(pA.element.getAttribute('data-sl-theme'), 'dark');
    assert.equal(pA.element.byClass('sl-play').getAttribute('aria-pressed'), 'false');

    // Play, seek to 4.5s, and switch to offset excerpt [3, 6] preserving session position.
    await pA.play();
    assert.equal(pA.transport.state().playing, true);
    assert.equal(pA.element.byClass('sl-play').getAttribute('aria-pressed'), 'true');
    assert.equal(pB.transport.state().playing, false); // Independent second instance.

    const seekEl = pA.element.byClass('sl-seek');
    seekEl.value = '4.5';
    seekEl.dispatch('input');
    assert.equal(pA.transport.now(), 4.5);

    const optBtns = pA.element.allByClass('sl-option');
    assert.equal(optBtns.length, 3);
    assert.equal(optBtns[0].getAttribute('aria-pressed'), 'true');
    optBtns[2].click();
    await new Promise(resolve => setImmediate(resolve));

    assert.equal(pA.transport.state().option, 'bridge-cut');
    assert.equal(pA.transport.now(), 4.5);
    assert.equal(pA.transport.media.currentTime, 1.5);
    assert.equal(pA.transport.media.volume, 0.8);
    assert.equal(seekEl.min, '3');
    assert.equal(seekEl.max, '6');
    assert.equal(pA.element.byClass('sl-bounds-badge').hidden, false);
    assert.equal(optBtns[2].getAttribute('aria-pressed'), 'true');

    // Mute must operate on the newly cloned transport.media after select().
    const muteBtn = pA.element.byClass('sl-mute');
    muteBtn.click();
    assert.equal(pA.transport.media.muted, true);
    assert.equal(muteBtn.getAttribute('aria-pressed'), 'true');
    muteBtn.click();
    assert.equal(pA.transport.media.muted, false);

    // Loop toggle on active passage (Bridge: 3-6s) and return to master-take.
    pA.element.byClass('sl-loop').click();
    assert.deepEqual(pA.transport.state().loop, {start: 3, end: 6});
    optBtns[0].click();
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(pA.transport.state().option, 'master-take');
    assert.equal(pA.transport.now(), 4.5);
    assert.deepEqual(pA.transport.state().loop, {start: 3, end: 6});

    // Teardown removes DOM cleanly, survives double-destroy, and supports remount.
    pA.destroy();
    pA.destroy();
    assert.equal(hostA.children.length, 0);
    assert.equal(pA.transport.listeners.size, 0);
    assert.equal('offset' in session.options[0], false);

    const remounted = mountPlayer(hostA, session, {passages});
    assert.equal(hostA.children.length, 1);
    assert.equal(remounted.transport.state().playing, false);
    assert.equal(remounted.transport.now(), 0);
    remounted.destroy();
    pB.destroy();
    assert.equal(dom.raf.size, 0);
  } finally {
    restoreRaf();
  }
});

test('mountPlayer validates session before appending to host (zero orphan nodes on throw)', async () => {
  const {mountPlayer} = await import(pathToFileURL(path.join(DIST_DIR, 'esm', 'player.js')).href);
  const dom = createMiniDom();
  const host = dom.createHost();

  assert.throws(
    () => mountPlayer(host, {
      title: 'Missing Default',
      default: 'nonexistent',
      options: [{id: 'master', label: 'Master', path: 'master.wav', duration: 8}],
    }),
    /default listening view is unavailable/i
  );
  assert.equal(host.children.length, 0);

  assert.throws(
    () => mountPlayer(host, {
      title: 'Invalid Offset',
      default: 'master',
      options: [{id: 'master', label: 'Master', path: 'master.wav', duration: 8, offset: -2}],
    }),
    /offset/i
  );
  assert.equal(host.children.length, 0);

  // Invalid multiSolo config (including mix or offset excerpt) must also leave zero orphan nodes.
  assert.throws(
    () => mountPlayer(host, {
      title: 'Bad MultiSolo',
      default: 'master',
      options: [
        {id: 'master', label: 'Master', path: 'master.wav', duration: 8},
        {id: 'cut', label: 'Cut', path: 'cut.wav', duration: 3, offset: 3},
      ],
    }, {multiSolo: {stems: ['cut']}}),
    /offset/i
  );
  assert.equal(host.children.length, 0);
});

test('mountPlayer optional Multi-Solo supports flat & author-grouped rows, cross-group layering, cap, and error display', async () => {
  const {mountPlayer} = await import(pathToFileURL(path.join(DIST_DIR, 'esm', 'player.js')).href);
  const dom = createMiniDom();
  const restoreRaf = dom.installRaf();
  const makeFakeCtx = () => ({
    currentTime: 0,
    state: 'running',
    destination: {},
    async resume() { this.state = 'running'; },
    async suspend() { this.state = 'suspended'; },
    async close() { this.state = 'closed'; },
    createGain: () => ({gain: {value: 1, setValueAtTime(v) { this.value = v; }}, connect() {}, disconnect() {}}),
    createBuffer: (ch, len, sr) => ({
      numberOfChannels: ch, length: len, sampleRate: sr, duration: len / sr,
      getChannelData: () => new Float32Array(len),
    }),
    createBufferSource: () => ({
      buffer: null, loop: false, loopStart: 0, loopEnd: 0,
      playbackRate: {value: 1, setValueAtTime(v) { this.value = v; }},
      connect() {}, disconnect() {}, start() {}, stop() {}, onended: null,
    }),
  });

  const session = {
    title: 'D Minor Study',
    default: 'master-take',
    options: [
      {id: 'master-take', label: 'Full Ensemble', path: 'master.wav', duration: 8},
      {id: 'bridge-cut', label: 'Bridge Excerpt', path: 'bridge.wav', duration: 3, offset: 3},
      {id: 'bass-pulse', label: 'Bass Pulse', path: 'bass.wav', duration: 8},
      {id: 'pad-stem', label: 'Chord Pad', path: 'pad.wav', duration: 8},
      {id: 'reed-solo', label: 'Reed Solo', path: 'reed.wav', duration: 8, gain: 0.73},
    ],
  };

  try {
    // 1. Grouped stems (author order, cross-group selection, maxActive=2, showTitle=false).
    const hostGrouped = dom.createHost();
    const loaded = [];
    const p = mountPlayer(hostGrouped, session, {
      showTitle: false,
      multiSolo: {
        stems: [
          {id: 'bass-pulse', group: 'Foundation', role: 'Low pulse'},
          {id: 'pad-stem', group: 'Foundation'},
          {id: 'reed-solo', group: 'Melodic'},
        ],
        maxActive: 2,
        createContext: makeFakeCtx,
        loadBuffer: id => {
          loaded.push(id);
          return {samples: new Float32Array(8000), sampleRate: 1000};
        },
      },
    });

    assert.equal(p.multiSolo !== null, true);
    assert.equal(p.transport, p.multiSolo);
    assert.equal(p.element.byClass('sl-header'), null);
    assert.deepEqual(
      p.element.allByClass('sl-option').map(b => b.getAttribute('data-sl-option')),
      ['master-take', 'bridge-cut']
    );
    assert.deepEqual(
      p.element.allByClass('sl-stem-group-label').map(n => n.textContent),
      ['Foundation', 'Melodic']
    );
    const stemBtns = p.element.allByClass('sl-stem-btn');
    assert.deepEqual(
      stemBtns.map(b => b.getAttribute('data-sl-stem')),
      ['bass-pulse', 'pad-stem', 'reed-solo']
    );

    // Cross-group layering: Foundation (bass-pulse) + Melodic (reed-solo).
    stemBtns[0].click();
    await new Promise(r => setImmediate(r));
    assert.deepEqual(p.multiSolo.activeStems(), ['bass-pulse']);
    assert.deepEqual(loaded, []); // Single stem stays single-source!

    stemBtns[2].click();
    await new Promise(r => setImmediate(r));
    assert.equal(p.multiSolo.mode, 'multi');
    assert.deepEqual(p.multiSolo.activeStems(), ['bass-pulse', 'reed-solo']);
    assert.deepEqual(loaded, ['bass-pulse', 'reed-solo']);
    assert.equal(stemBtns[0].getAttribute('aria-pressed'), 'true');
    assert.equal(stemBtns[2].getAttribute('aria-pressed'), 'true');
    // Unselected 3rd stem reflects maxActive=2 cap cleanly.
    assert.equal(stemBtns[1].getAttribute('aria-disabled'), 'true');
    assert.equal(p.element.byClass('sl-return-mix').hidden, false);

    // Clicking capped 3rd stem while playing shows clear error status and survives playback progress frames.
    await p.play();
    stemBtns[1].click();
    await new Promise(r => setImmediate(r));
    p.transport.emit(); // Simulated playback progress frame while playing.
    assert.equal(p.element.classList.contains('has-error'), true);
    assert.match(p.element.byClass('sl-status').textContent, /at most 2/i);
    assert.deepEqual(p.multiSolo.activeStems(), ['bass-pulse', 'reed-solo']);

    // One-click Return to prepared mix clears layer cleanly.
    p.element.byClass('sl-return-mix').click();
    await new Promise(r => setImmediate(r));
    assert.equal(p.multiSolo.mode, 'single');
    assert.equal(p.transport.state().option, 'master-take');
    assert.equal(p.element.byClass('sl-return-mix').hidden, true);

    // S shortcut toggles the mouse-pointed or keyboard-focused stem and ignores key repeat.
    const prevDoc = globalThis.document;
    globalThis.document = dom.doc;
    const pressS = (repeat = false) => {
      let prevented = false;
      p.element.dispatch('keydown', {
        key: 's',
        code: 'KeyS',
        repeat,
        preventDefault() { prevented = true; },
      });
      return prevented;
    };
    try {
      // Touch pointermove must not arm S.
      stemBtns[0].dispatch('pointermove', {pointerType: 'touch'});
      assert.equal(pressS(), false);
      assert.deepEqual(p.multiSolo.activeStems(), []);

      // Mouse pointermove arms S; repeat=true must not retrigger; pointerleave disarms.
      stemBtns[0].dispatch('pointermove', {pointerType: 'mouse'});
      assert.equal(pressS(), true);
      await new Promise(r => setImmediate(r));
      assert.deepEqual(p.multiSolo.activeStems(), ['bass-pulse']);

      assert.equal(pressS(true), false);
      await new Promise(r => setImmediate(r));
      assert.deepEqual(p.multiSolo.activeStems(), ['bass-pulse']);

      stemBtns[0].dispatch('pointerleave');
      assert.equal(pressS(), false);
      assert.deepEqual(p.multiSolo.activeStems(), ['bass-pulse']);

      // Keyboard focus on another stem arms S for cross-group layering; repeat=true does not retrigger.
      stemBtns[2].focus();
      assert.equal(pressS(), true);
      await new Promise(r => setImmediate(r));
      assert.deepEqual(p.multiSolo.activeStems(), ['bass-pulse', 'reed-solo']);

      assert.equal(pressS(true), false);
      await new Promise(r => setImmediate(r));
      assert.deepEqual(p.multiSolo.activeStems(), ['bass-pulse', 'reed-solo']);

      assert.equal(pressS(), true);
      await new Promise(r => setImmediate(r));
      assert.deepEqual(p.multiSolo.activeStems(), ['bass-pulse']);
    } finally {
      globalThis.document = prevDoc;
    }

    p.destroy();
    assert.equal(hostGrouped.children.length, 0);

    // 2. Ungrouped stems render flat (zero group labels) and surface Web Audio unavailable error in UI.
    const hostFlat = dom.createHost();
    const pFlat = mountPlayer(hostFlat, session, {
      multiSolo: {
        stems: ['reed-solo', 'bass-pulse'],
        createContext: () => { throw new Error('AudioContext unavailable'); },
      },
    });
    assert.equal(pFlat.element.allByClass('sl-stem-group-label').length, 0);
    assert.deepEqual(
      pFlat.element.allByClass('sl-stem-btn').map(b => b.getAttribute('data-sl-stem')),
      ['reed-solo', 'bass-pulse']
    );
    await pFlat.multiSolo.setStems(['reed-solo', 'bass-pulse']);
    assert.equal(pFlat.element.classList.contains('has-error'), true);
    assert.match(pFlat.element.byClass('sl-status').textContent, /AudioContext unavailable/);
    pFlat.destroy();
    assert.equal(hostFlat.children.length, 0);
  } finally {
    restoreRaf();
  }
});

test('mountScene validates scene names, subscribes custom painters to transport time, and cleans up on teardown/remount', async () => {
  const {mountScene} = await import(pathToFileURL(path.join(DIST_DIR, 'esm', 'scenes.js')).href);
  const {Transport} = await import(pathToFileURL(path.join(DIST_DIR, 'esm', 'transport.js')).href);
  const dom = createMiniDom();
  const host = dom.createHost();
  host.clientWidth = 600;
  host.clientHeight = 240;

  const session = {
    title: 'Scene Test',
    default: 'mix',
    options: [{id: 'mix', label: 'Mix', path: 'mix.wav', duration: 8}],
  };
  const transport = new Transport(session, dom.doc.createElement('audio'));

  const observers = [];
  const motionListeners = new Set();
  const motion = {
    matches: false,
    addEventListener(type, fn) { if (type === 'change') motionListeners.add(fn); },
    removeEventListener(type, fn) { if (type === 'change') motionListeners.delete(fn); },
  };
  const prevRO = globalThis.ResizeObserver;
  const prevMM = globalThis.matchMedia;
  const prevDPR = globalThis.devicePixelRatio;
  globalThis.ResizeObserver = class FakeResizeObserver {
    constructor(cb) {
      this.cb = cb;
      this.observed = [];
      this.disconnected = false;
      observers.push(this);
    }
    observe(target) { this.observed.push(target); }
    disconnect() { this.disconnected = true; }
  };
  globalThis.matchMedia = () => motion;
  globalThis.devicePixelRatio = 1;

  try {
    // Unknown scenes throw synchronously without leaving orphan canvas nodes.
    assert.throws(() => mountScene(host, transport, {scene: 'nonexistent'}), /Unknown Setloom scene/);
    assert.throws(() => mountScene(host, transport, {scene: null}), /Unknown Setloom scene/);
    assert.equal(host.children.length, 0);

    assert.throws(() => mountScene(host, transport, {
      scene() { throw new Error('Bad drawing'); },
    }), /Bad drawing/);
    assert.equal(host.children.length, 0);
    assert.equal(transport.listeners.size, 0);
    assert.equal(observers.pop().disconnected, true);

    // Custom painter receives clamped cues at current time, resize updates, and reduced-motion changes.
    const frames = [];
    const unmount = mountScene(host, transport, {
      scene: (_ctx, frame) => frames.push(frame),
      cues: state => ({
        sustain: state.position / 8,
        pulse: 2,
        voice: -1,
        pitch: 0.5,
        lift: state.position >= 3 ? 1 : 0,
      }),
    });
    assert.equal(host.children.length, 1);
    assert.equal(observers.length, 1);
    assert.deepEqual(observers[0].observed, [host]);
    assert.equal(motionListeners.size, 1);
    assert.equal(transport.listeners.size, 1);
    assert.equal(frames.length, 1);
    assert.equal(frames.at(-1).state.position, 0);
    assert.equal(frames.at(-1).width, 600);
    assert.equal(frames.at(-1).height, 240);
    assert.equal(frames.at(-1).reducedMotion, false);
    assert.deepEqual(frames.at(-1).cues, {sustain: 0, pulse: 1, voice: 0, pitch: 0.5, lift: 0});

    transport.seek(4.25);
    assert.equal(frames.at(-1).state.position, 4.25);
    assert.equal(frames.at(-1).cues.lift, 1);
    assert.ok(Math.abs(frames.at(-1).cues.sustain - 4.25 / 8) < 1e-6);

    host.clientWidth = 320;
    host.clientHeight = 160;
    observers[0].cb();
    assert.equal(frames.at(-1).width, 320);
    assert.equal(frames.at(-1).height, 160);

    motion.matches = true;
    for (const fn of [...motionListeners]) fn();
    assert.equal(frames.at(-1).reducedMotion, true);

    // Teardown (idempotent) removes canvas, ResizeObserver, reduced-motion listener, and transport subscription.
    const countBeforeUnmount = frames.length;
    unmount();
    unmount();
    assert.equal(host.children.length, 0);
    assert.equal(observers[0].disconnected, true);
    assert.equal(motionListeners.size, 0);
    assert.equal(transport.listeners.size, 0);
    transport.seek(1.5);
    assert.equal(frames.length, countBeforeUnmount);

    // Clean remount on the same host re-subscribes and cleans up again.
    const remountedFrames = [];
    const unmount2 = mountScene(host, transport, {
      scene: (_ctx, frame) => remountedFrames.push(frame),
      cues: state => ({sustain: state.position / 8}),
    });
    assert.equal(host.children.length, 1);
    assert.equal(observers.length, 2);
    assert.equal(motionListeners.size, 1);
    assert.equal(remountedFrames.at(-1).state.position, 1.5);
    transport.seek(6.0);
    assert.equal(remountedFrames.at(-1).state.position, 6.0);
    unmount2();
    assert.equal(host.children.length, 0);
    assert.equal(observers[1].disconnected, true);
    assert.equal(motionListeners.size, 0);
    assert.equal(transport.listeners.size, 0);
  } finally {
    transport.destroy();
    globalThis.ResizeObserver = prevRO;
    globalThis.matchMedia = prevMM;
    globalThis.devicePixelRatio = prevDPR;
  }
});

test('score-plate example derives honest PCM RMS waveforms and cues with real rests and solo isolation', () => {
  const scoreSrc = fs.readFileSync(path.join(PKG_DIR, 'examples', 'score-plate', 'score.js'), 'utf8');
  const sandbox = {};
  sandbox.globalThis = sandbox;
  vm.runInNewContext(scoreSrc, sandbox);
  const {rmsBins, cuesAt} = sandbox.ScorePlate;
  const reedBins = rmsBins('reed-solo', 64);
  const bassBins = rmsBins('bass-pulse', 64);
  const padBins = rmsBins('pad-stem', 64);
  const masterBins = rmsBins('master-take', 64);

  assert.equal(reedBins.length, 64);
  assert.equal(bassBins.length, 64);
  assert.equal(padBins.length, 64);
  assert.equal(masterBins.length, 64);
  // Reed rests for the first second (bins 0..7) and final second (bins 56..63), active in bridge (bins 24..47).
  assert.ok(reedBins.slice(0, 7).every(v => v === 0));
  assert.ok(reedBins.slice(24, 47).some(v => v > 0.7));
  assert.ok(reedBins.slice(57).every(v => v === 0));
  // Bass pulse is active in opening & bridge and rests at the final coda tail.
  assert.ok(bassBins.slice(0, 8).some(v => v > 0.5));
  assert.ok(bassBins.slice(58).every(v => v === 0));
  // Full ensemble and pad are audible during opening bar 1 while reed rests.
  assert.ok(padBins.slice(2, 7).some(v => v > 0.2));
  assert.ok(masterBins.slice(2, 7).some(v => v > 0.2));

  // Score cues reflect real opening/closing rests, bridge lift, and solo/multi-solo isolation.
  const openFull = cuesAt(0.5, []);
  assert.equal(openFull.voice, 0);
  assert.equal(openFull.pitch, 0);
  assert.equal(openFull.lift, 0);
  assert.ok(openFull.sustain > 0.9);
  assert.ok(openFull.pulse > 0);

  const bridgeFull = cuesAt(4.1, []);
  assert.ok(bridgeFull.sustain > 0.9);
  assert.ok(bridgeFull.lift > 0.9);
  assert.ok(bridgeFull.voice > 0.5);
  assert.ok(bridgeFull.pitch > 0.8);
  assert.ok(bridgeFull.pulse > 0);

  const codaRest = cuesAt(7.5, []);
  assert.equal(codaRest.voice, 0);
  assert.equal(codaRest.pulse, 0);
  assert.equal(codaRest.lift, 0);
  assert.ok(codaRest.sustain > 0);

  // Soloing one or two stems silences cues for inactive stems completely.
  const soloReedOpen = cuesAt(0.5, ['reed-solo']);
  assert.deepEqual({...soloReedOpen}, {sustain: 0, lift: 0, pulse: 0, voice: 0, pitch: 0});

  const soloReedBridge = cuesAt(4.1, ['reed-solo']);
  assert.equal(soloReedBridge.sustain, 0);
  assert.equal(soloReedBridge.lift, 0);
  assert.equal(soloReedBridge.pulse, 0);
  assert.ok(soloReedBridge.voice > 0.5);
  assert.ok(soloReedBridge.pitch > 0.8);

  const soloPadBridge = cuesAt(4.1, ['pad-stem']);
  assert.equal(soloPadBridge.voice, 0);
  assert.equal(soloPadBridge.pitch, 0);
  assert.equal(soloPadBridge.pulse, 0);
  assert.ok(soloPadBridge.sustain > 0.9);
  assert.ok(soloPadBridge.lift > 0.9);

  const layerBassReed = cuesAt(4.1, ['bass-pulse', 'reed-solo']);
  assert.equal(layerBassReed.sustain, 0);
  assert.equal(layerBassReed.lift, 0);
  assert.ok(layerBassReed.pulse > 0);
  assert.ok(layerBassReed.voice > 0.5);
});

test('visuals import without a browser or globals, and the classic bundle offers the same pieces', async () => {
  const visuals = await import(pathToFileURL(path.join(DIST_DIR, 'esm', 'visuals.js')).href);
  assert.equal('Loom' in globalThis, false);
  assert.equal('SetloomVisuals' in globalThis, false);
  for (const [name, value] of Object.entries(visuals)) assert.notEqual(value, undefined, `${name} is exported but does not exist`);

  const bundle = fs.readFileSync(path.join(DIST_DIR, 'browser', 'visuals.js'), 'utf8');
  assert.equal(bundle.toLowerCase().includes('</script'), false);
  const sandbox = {btoa, atob};
  sandbox.globalThis = sandbox;
  vm.runInNewContext(bundle, sandbox);
  assert.deepEqual(Object.keys(sandbox).sort(), ['SetloomVisuals', 'atob', 'btoa', 'globalThis']);
  for (const kind of ['forms', 'looks', 'palettes']) {
    assert.deepEqual(Object.keys(sandbox.SetloomVisuals[kind]), Object.keys(visuals[kind]));
  }
  // The names written into the types are the names there are.
  const types = fs.readFileSync(path.join(DIST_DIR, 'types', 'visuals.d.ts'), 'utf8');
  for (const name of [...Object.keys(visuals.forms), ...Object.keys(visuals.scenes), ...Object.keys(visuals.looks), ...Object.keys(visuals.palettes)]) assert.match(types, new RegExp(`'${name}'`));
  for (const name of Object.keys(visuals)) assert.match(types, new RegExp(`export (?:function|const) ${name}\\b`), `${name} has no type`);
});

test('makeScore reads notes and measured levels, and says what is wrong with a song it cannot read', async () => {
  const {makeScore, createSound, addSong} = await import(pathToFileURL(path.join(DIST_DIR, 'esm', 'visuals.js')).href);
  const score = makeScore({bpm: 120, duration: 4, parts: [
    {id: 'bass', name: 'Bass', notes: [[2, 1, 36, 127], [0, 0.5, 48, 64]]},
    {name: 'Voice', levels: Float32Array.from({length: 125}, (_, i) => i < 60 ? 0 : 0.5)},
  ]});
  assert.deepEqual(JSON.parse(JSON.stringify(score)), score);   // It can be stored.
  assert.deepEqual(score.parts.map(p => p.id), ['bass', 2]);
  assert.deepEqual(score.notes.map(n => [n[4], n[0]]), [[0, 0], [1, 1.92], [0, 2]]);   // The voice has no notes, so its one entry is guessed.

  const sound = createSound(score), bass = sound.row('bass'), voice = sound.row(2);
  assert.ok(sound.level(bass, 2.05) > 0.8 && sound.level(bass, 1.6) < 0.02);
  assert.ok(sound.level(bass, 3.02) > sound.level(bass, 3.3));
  assert.ok(sound.level(voice, 1) === 0 && Math.abs(sound.level(voice, 3) - 0.5) < 0.01);
  assert.throws(() => sound.row('drums'), /Unknown part: drums/);

  assert.throws(() => makeScore({parts: [{notes: [[0, 1, 60, 90]]}]}), /bpm/);
  assert.throws(() => makeScore({bpm: 120, parts: []}), /parts/);
  assert.throws(() => makeScore({bpm: 120, parts: [{name: 'Pad'}]}), /"Pad" has neither/);
  assert.throws(() => makeScore({bpm: 120, parts: [{name: 'Pad', notes: [[0, 1, 60]]}]}), /"Pad" has a note that is not/);
  assert.throws(() => makeScore({bpm: 120, parts: [{id: 1, notes: [[0, 1, 60, 90]]}, {id: 1, notes: [[0, 1, 60, 90]]}]}), /Two parts have the id 1/);
  assert.throws(() => addSong('poem', {}), /"poem" needs `groups`/);
});

test('every form draws in every part of the study, and the same second gives the same drawing', async () => {
  const catalog = path.join(PKG_DIR, 'bin', 'catalog.mjs');
  const checked = spawnSync(process.execPath, [catalog, '--check'], {encoding: 'utf8'});
  assert.equal(checked.status, 0, checked.stdout + checked.stderr);

  const listed = JSON.parse(execFileSync(process.execPath, [catalog, '--json'], {encoding: 'utf8'}));
  const {forms, scenes, looks, study, createSound, motion} = await import(pathToFileURL(path.join(DIST_DIR, 'esm', 'visuals.js')).href);
  assert.deepEqual(Object.keys(listed.form), Object.keys(forms));
  assert.deepEqual(Object.keys(listed.look), ['cloth', ...Object.keys(looks)]);
  for (const name of [...Object.keys(scenes), 'city', 'palms']) assert.ok(listed.behind[name], `${name} is not in the catalogue`);

  const {score, recipe} = study(), at = t => motion(createSound(score), recipe, t);
  for (const [name, form] of Object.entries(forms)) {
    const first = JSON.stringify(form.draw(at(41.3)));
    form.draw(at(12));
    assert.equal(JSON.stringify(form.draw(at(41.3))), first, `${name} remembers an earlier frame`);
  }
});

test('a shot frames the figure and the sun, travels while the scene lasts, and is checked', async () => {
  const {createSound, figures, forms, motion, study} = await import(pathToFileURL(path.join(DIST_DIR, 'esm', 'visuals.js')).href);
  const {score, recipe} = study(), sound = createSound(score), at = t => motion(sound, recipe, t, 16 / 9);
  for (const [name, {shots}] of Object.entries(forms)) assert.equal(shots?.length, 3, `${name} can only be seen in one way`);
  const cast = (scenes, t) => figures.cast(scenes, t, at, 16 / 9).at(-1), scenes = [{at: 0, form: 'piano', shot: {size: [1, 4], x: [0.2, 0.6], sun: {at: 0.75, size: 0.5, high: 0.1}}}, {at: 20, form: 'whale'}];
  const [first, half, last] = [0, 10, 19.9].map(t => cast(scenes, t));
  assert.deepEqual([first.frame, half.frame], [{size: 1, x: 0.2}, {size: 2, x: 0.4}], 'half way it is twice as large, so it comes closer at an even pace');
  assert.ok(last.frame.size > 3.9 && last.frame.x > 0.59);
  assert.deepEqual(first.sun.map(v => +v.toFixed(3)), [0.889, 0.44, 0.36]);
  assert.deepEqual(cast(scenes, 40).sun, at(40).sun, 'a scene without a shot has the sun in its usual place');
  assert.deepEqual([20.4, 21.4].map(t => cast(scenes, t).like.form), [forms.piano, forms.whale], 'glass is cut in the units of the figure that a changing one is most like');
  const [now, later, soon] = [20.4, 40, 60].map(t => figures.cast(scenes, t, at, 16 / 9)), again = figures.morph(figures.become(now, later, 16 / 9), soon, 0.1);
  assert.equal(again.at(-1).like.form, forms.piano, 'also when someone picks another figure before it has finished');

  const room = fs.mkdtempSync(path.join(os.tmpdir(), 'setloom-shot-')), file = path.join(room, 'song.mjs');
  const check = shot => { fs.writeFileSync(file, `import {study} from ${JSON.stringify(pathToFileURL(path.join(DIST_DIR, 'esm', 'visuals.js')).href)};\nexport const {score, recipe} = study();\nrecipe.forms[1].shot = ${JSON.stringify(shot)};`); return spawnSync(process.execPath, [path.join(PKG_DIR, 'bin', 'catalog.mjs'), file, '--check'], {encoding: 'utf8'}).stdout; };
  try {
    assert.match(check({size: [2, 1.5], x: 0.3, sun: {at: 0.2}}), /are in order/);
    for (const [shot, message] of [[{zoom: 2}, /no "zoom"/], [{size: 0}, /larger than 0/], [{x: 'left'}, /`x` of a shot is one number/], [{sun: {y: 1}}, /no "y"/]]) assert.match(check(shot), message);
  } finally { fs.rmSync(room, {recursive: true, force: true}); }
});

test('the piano plays the notes of the song, and the tree grows with it', async () => {
  const {forms, makeScore, addSong, createSound, motion, study} = await import(pathToFileURL(path.join(DIST_DIR, 'esm', 'visuals.js')).href);
  const score = makeScore({bpm: 120, duration: 8, parts: [
    {id: 'keys', notes: [[1, 1, 60, 90], [1, 1, 64, 90], [3, 1, 72, 90]]}, {id: 'drum', notes: [[0, 6, 36, 90]]},
  ]});
  const recipe = addSong('three-notes', {groups: {low: {parts: ['drum']}, voice: {parts: ['keys']}}}), sound = createSound(score);
  // Where each key that is down has its left edge. The drum has one pitch, so it stays off the keyboard.
  const down = t => forms.piano.draw(motion(sound, recipe, t)).filter(p => p.role === 'mass').map(p => +/^M(-?[\d.]+)/.exec(p.d)[1]);
  const [[c4, e4], [c5]] = [down(1.5), down(3.5)];
  assert.deepEqual([down(0.5), down(1.5), down(2.5), down(3.5), down(6)].map(keys => keys.length), [0, 2, 0, 1, 0]);
  assert.ok(Math.abs((e4 - c4) / (c5 - c4) - 2 / 7) < 0.02, 'E is two of the seven white keys above C');
  sound.weight[0] = 0;
  assert.equal(down(1.5).length, 0, 'a part that is not lit presses nothing');

  const song = study(), heard = createSound(song.score), wood = t => forms.tree.draw(motion(heard, song.recipe, t)).filter(p => p.role === 'figure').length;
  assert.ok(wood(2) < wood(20) && wood(20) < wood(60), 'every part that comes in grows a branch');
});

test('the motion says where the song is as a whole', async () => {
  const {makeScore, createSound, study} = await import(pathToFileURL(path.join(DIST_DIR, 'esm', 'visuals.js')).href);
  const {score} = study(), sound = createSound(score), at = Array.from({length: 45}, (_, i) => sound.story(i * score.duration / 44));
  assert.ok(at.every((now, i) => !i || now.grown >= at[i - 1].grown && now.ebb >= at[i - 1].ebb), 'grown and ebb never go back');
  assert.ok(at.every(now => Object.values(now).every(x => x >= 0 && x <= 1)));
  assert.deepEqual([at[0].grown, at[0].ebb, at.at(-1).grown, at.at(-1).ebb], [0, 0, 1, 1]);
  assert.ok(Math.max(...at.map(now => now.full)) > 0.95 && at[1].full < 0.4 && at[30].ebb === 0);
  sound.weight.fill(0);
  assert.deepEqual(sound.story(40), createSound(score).story(40), 'a solo does not change where the song is');

  const silent = createSound(makeScore({bpm: 120, parts: [{levels: new Float32Array(300)}]}));
  assert.deepEqual(silent.story(5), {grown: 0, full: 0, ebb: 0}, 'silence has nothing to lose');
});

test('a song with levels and no notes still moves, and a song without a lead still draws', async () => {
  const {forms, makeScore, addSong, createSound, motion} = await import(pathToFileURL(path.join(DIST_DIR, 'esm', 'visuals.js')).href);
  const names = ['Drums', 'Bass', 'Piano', 'Voice'], hits = [0.5, 1, 2, 1.5];
  // Each part is struck every `gap` seconds and dies away, as a stem's level would.
  const stem = gap => Float32Array.from({length: 1250}, (_, i) => 0.9 * Math.exp(-(i / 31.25 % gap) * 3));
  const score = makeScore({bpm: 120, parts: names.map((name, i) => ({id: name, name, levels: stem(hits[i])}))});
  for (const [i, gap] of hits.entries()) {
    const starts = score.notes.filter(n => n[4] === i).map(n => n[0]);
    assert.ok(Math.abs(starts.length - 40 / gap) <= 1, `${names[i]} was struck ${40 / gap} times and ${starts.length} were found`);
    for (const at of starts) assert.ok(Math.min(at % gap, gap - at % gap) < 0.05, `${names[i]} was not struck at ${at}`);
  }
  assert.equal(makeScore({bpm: 120, parts: [{levels: new Float32Array(300)}, {notes: [[0, 1, 60, 90]]}]}).notes.length, 1);   // Silence has no notes.

  const recipe = addSong('stems', {groups: {low: {parts: ['Drums', 'Bass']}, voice: {parts: []}}});
  const seen = (form, role) => forms[form].draw(motion(createSound(score), recipe, 20.1)).filter(p => p.role === role).length;
  assert.equal(seen('whale', 'accent'), names.length);
  assert.ok(seen('rooms', 'light') > 2 && seen('city', 'light') > 0 && seen('jellyfish', 'thread') > 0);
  for (const groups of [recipe.groups, {low: {parts: []}, voice: {parts: []}}]) for (const [name, form] of Object.entries(forms)) {
    const now = motion(createSound(score), {groups}, 20.1);
    for (const p of [...form.draw(now), ...(form.far?.(now) || [])]) assert.doesNotMatch([p.d, p.tube, p.m, p.o].join(' '), /NaN|Infinity|undefined/, name);
  }
});

test('the stage keeps up with a player, rests while it is paused, and redraws what changed', async () => {
  const {createStage, study} = await import(pathToFileURL(path.join(DIST_DIR, 'esm', 'visuals.js')).href);
  const {doc, createHost, raf, installRaf} = createMiniDom(), restoreRaf = installRaf();
  let frames = 0, webgl = true;
  const shaders = [];
  // Just enough of WebGL to count finished pictures. The last thing each one does is draw to the screen.
  const gl = new Proxy({
    getExtension: () => ({loseContext() {}, COMPLETION_STATUS_KHR: 'COMPLETED'}), getShaderParameter: () => true, isContextLost: () => false,
    getProgramParameter: (_, what) => what === 'LINK_STATUS' || what === 'COMPLETED' ? true : 0,
    bindFramebuffer: (_, target) => { if (target === null) frames++; },
    shaderSource: (_, text) => shaders.push(text),
  }, {get: (own, key) => own[key] ?? (/^[A-Z0-9_]+$/.test(key) ? key : () => ({}))});
  const paper = new Proxy({}, {get: (own, key) => own[key] ?? (() => {})});
  const dress = node => Object.assign(Object.defineProperty(node, 'className', {set: name => node.setAttribute('class', name)}), {
    append(...list) { for (const n of list) node.appendChild(n); },
    cloneNode: () => dress(doc.createElement(node.tagName)), innerHTML: '',
    animate: () => ({finished: new Promise(() => {})}),
    querySelector: selector => node.byClass(selector.slice(1)), querySelectorAll: selector => node.allByClass(selector.slice(1)),
    ...(node.tagName === 'CANVAS' && {getContext: type => type === '2d' ? paper : webgl ? gl : null}),
  });
  const had = ['document', 'getComputedStyle', 'Path2D', 'devicePixelRatio'].map(name => [name, Object.getOwnPropertyDescriptor(globalThis, name)]);
  const put = (name, value) => Object.defineProperty(globalThis, name, {value, configurable: true, writable: true});
  put('document', {createElement: tag => dress(doc.createElement(tag)), createElementNS: (_, tag) => dress(doc.createElement(tag))});
  put('getComputedStyle', () => ({position: 'static'})); put('Path2D', class {}); put('devicePixelRatio', 1);
  try {
    const box = Object.assign(dress(createHost()), {clientWidth: 640, clientHeight: 360}), {score, recipe} = study();
    let now = 0, player = {position: 20, playing: false};
    // The screen offers 120 frames a second.
    const run = seconds => { const before = frames; for (let i = 0; i < seconds * 120; i++) { now += 1000 / 120; if (player.playing) player.position += 1 / 120; const due = [...raf.values()]; raf.clear(); due.forEach(fn => fn(now)); } return frames - before; };

    // Only the last scene of this song has a backdrop that is a scene.
    recipe.forms = recipe.forms.map((cue, i, {length}) => ({...cue, behind: i === length - 1 ? 'mountains' : undefined}));
    const stage = createStage(box, score, recipe);
    stage.set({look: 'silk'}, true);
    stage.follow({state: () => ({...player})});
    assert.equal(run(1), 1, 'one picture when it starts, and none while nothing changes');
    player.playing = true;
    const drawn = run(2);
    assert.ok(drawn >= 58 && drawn <= 61, `${drawn} pictures in two seconds`);
    player.playing = false;
    run(0.1);
    assert.equal(run(1), 0);

    stage.set({look: 'neon'});
    assert.equal(run(1), 1, 'a new look shows while the player is paused');
    assert.deepEqual([stage.scene().songLook, stage.set({look: null}, true).look, stage.scene().songLook], [false, 'cloth', true], 'the look goes back to the song');
    stage.set({look: 'neon'}, true);
    stage.set({form: 'whale', palette: 'nebula'}, true);
    assert.equal(run(1), 1, 'so do a form and a palette that change at once');
    player.position = 40;
    assert.equal(run(1), 1, 'and a seek');
    box.clientWidth = 800;
    assert.equal(run(1), 1, 'and a new window size');
    stage.view.dispatch('webglcontextrestored');
    assert.equal(run(1), 1, 'and a graphics card that comes back');

    // What the song comes to later is made ready while it is paused. Any other scene costs nothing until someone asks for it, and
    // two looks share the work it has done.
    const {scenes} = await import(pathToFileURL(path.join(DIST_DIR, 'esm', 'visuals.js')).href);
    for (const [name, {glsl}] of Object.entries(scenes)) {
      const made = () => shaders.filter(text => text.endsWith(glsl)).length;
      if (name === 'mountains') { assert.ok(made() > 0, 'a scene at the end of the song is not ready'); continue; }
      assert.equal(made(), 0);
      stage.set({look: 'silk', form: 'coupe', behind: name}, true);
      assert.equal(run(1), 1);
      stage.set({look: 'ink'}, true);
      assert.equal(run(1), 1);
      assert.equal(made(), 1, `${name} was made again for the second look`);
    }

    stage.destroy();
    player.playing = true;
    assert.equal(run(1), 0);
    assert.equal(box.children.length, 0);

    webgl = false;
    assert.throws(() => createStage(box, score, recipe), /WebGL2/);
    assert.equal(box.children.length, 0, 'nothing is left lying over the page');
  } finally {
    restoreRaf();
    for (const [name, own] of had) if (own) Object.defineProperty(globalThis, name, own); else delete globalThis[name];
  }
});

// A small MIDI file: a track with the title and two tempos, a melody that gives its status byte only once, and a drum.
const MIDI = Buffer.concat([[0, 1, 0, 3, 0, 96]].map(head => Buffer.concat([Buffer.from('MThd'), Buffer.from([0, 0, 0, 6]), Buffer.from(head)])).concat([
  [0, 0xff, 3, 4, ...Buffer.from('Poem'), 0, 0xff, 0x51, 3, 0x07, 0xa1, 0x20, 0x83, 0, 0xff, 0x51, 3, 0x0f, 0x42, 0x40, 0, 0xff, 0x2f, 0],   // 120 BPM for four beats, then 60.
  [0, 0xff, 3, 4, ...Buffer.from('Lead'), 0, 0x90, 72, 90, 96, 72, 0, 0, 76, 80, 0x82, 0x20, 76, 0, 96, 79, 70, 96, 79, 0, 0, 0xff, 0x2f, 0],
  [0, 0xff, 3, 4, ...Buffer.from('Kick'), 0, 0x99, 36, 100, 48, 0x89, 36, 0, 0x87, 0x10, 0x99, 36, 100, 48, 0x89, 36, 0, 0, 0xff, 0x2f, 0],
].map(track => Buffer.concat([Buffer.from('MTrk'), Buffer.from([0, 0, 0, track.length]), Buffer.from(track)]))));

test('a MIDI file becomes a score and a recipe that is ready to play', async () => {
  const {readMidi, makeScore, draftRecipe, changes, addSong, createSound, motion, forms, study} = await import(pathToFileURL(path.join(DIST_DIR, 'esm', 'visuals.js')).href);
  const midi = readMidi(MIDI);
  assert.deepEqual([midi.title, midi.bpm, midi.parts.map(p => [p.name, p.group])], ['Poem', 60, [['Lead', ''], ['Kick', 'Drums']]]);
  assert.deepEqual(midi.parts[0].notes, [[0, 0.5, 72, 90], [0.5, 1.5, 76, 80], [3, 1, 79, 70]]);
  assert.deepEqual(readMidi(MIDI.buffer.slice(MIDI.byteOffset, MIDI.byteOffset + MIDI.length)), midi, 'an ArrayBuffer reads the same');
  assert.throws(() => readMidi(Buffer.from('RIFF....WAVEfmt ')), /not a MIDI file/);

  const score = makeScore(midi), recipe = addSong('poem', draftRecipe(score));
  assert.deepEqual(recipe.groups.low.parts, [2]);
  assert.ok(forms[recipe.forms[0].form].draw(motion(createSound(score), recipe, 1)).length);

  const long = study().score, drafted = draftRecipe(long), cuts = drafted.forms.slice(1).map(f => f.at);
  assert.ok(cuts.length && cuts.every(at => changes(long).some(c => c.at === at)), 'a scene begins where the music changes');
  assert.deepEqual(drafted.chapters.slice(1).map(c => c.at), cuts);
});

test('a track is one part even when it uses several channels, and a file with one track is taken apart', async () => {
  const {readMidi} = await import(pathToFileURL(path.join(DIST_DIR, 'esm', 'visuals.js')).href);
  const file = tracks => Buffer.concat([Buffer.from([...Buffer.from('MThd'), 0, 0, 0, 6, 0, 1, 0, tracks.length, 0, 96]), ...tracks.map(track => Buffer.from([...Buffer.from('MTrk'), 0, 0, 0, track.length, ...track]))]);
  const choir = [0, 0xff, 3, 5, ...Buffer.from('Choir'), 0, 0x90, 60, 90, 0, 0x91, 64, 90, 96, 0x80, 60, 0, 0, 0x81, 64, 0], bass = [0, 0xff, 3, 4, ...Buffer.from('Bass'), 0, 0x92, 36, 90, 96, 0x82, 36, 0];
  assert.deepEqual(readMidi(file([choir, bass])).parts.map(p => [p.name, p.notes.length]), [['Choir', 2], ['Bass', 1]]);
  assert.deepEqual(readMidi(file([choir])).parts.map(p => [p.name, p.notes.length]), [['Choir Channel 1', 1], ['Choir Channel 2', 1]]);
});

test('the hands on the controllers and the sung words come along', async () => {
  const {createSound, makeScore, readMidi} = await import(path.join(DIST_DIR, 'esm', 'visuals.js'));
  const track = (...events) => { const body = Buffer.concat([...events, [0, 0xff, 0x2f, 0]].map(e => Buffer.from(e))), size = Buffer.alloc(4); size.writeUInt32BE(body.length); return Buffer.concat([Buffer.from('MTrk'), size, body]); };
  const word = text => [0, 0xff, 0x05, Buffer.byteLength(text), ...Buffer.from(text)];
  // 96 ticks are half a second. The filter turns from 0 to 96 in close steps, holds, and jumps to 12 two seconds later.
  const turn = Array.from({length: 24}, (_, i) => [i ? 4 : 0, 0xb0, 74, i * 4]);
  const midi = readMidi(Buffer.concat([Buffer.from('MThd'), Buffer.from([0, 0, 0, 6, 0, 1, 0, 3, 0, 96]),
    track([0, 0xff, 0x03, 4, ...Buffer.from('Wave')], word('pale '), word('蓝'), ...turn, [0, 0x90, 60, 90], [0x83, 0, 0xb0, 74, 12], [0, 0x80, 60, 0]),
    track([0, 0xff, 0x03, 4, ...Buffer.from('Deck')], [0, 0xb0, 1, 127], [96, 0xb0, 123, 0]),
    track([0, 0x91, 62, 80], [96, 0x81, 62, 0]),
  ]));
  assert.deepEqual(midi.parts.map(p => [p.name, p.notes.length, Object.keys(p.controls || {})]), [['Wave', 1, ['74']], ['Channel 2', 1, []], ['Deck', 0, ['1']]], 'a track without notes comes last, and "all notes off" is no controller');
  assert.deepEqual(midi.parts[0].words, [[0, 'pale '], [0, '蓝']], 'the space between two words stays');
  const score = makeScore({...midi, parts: midi.parts.map(p => ({...p, id: p.name}))}), sound = createSound(JSON.parse(JSON.stringify(score))), near = (a, b) => assert.ok(Math.abs(a - b) < 0.012, `${a} is not ${b}`);
  assert.deepEqual([score.parts.map(p => p.id), score.words], [['Wave', 'Channel 2'], [[0, 'pale ', 'Wave'], [0, '蓝', 'Wave']]], 'who plays nothing is no part of the picture');
  assert.ok(score.controls.Wave[74].length <= 10, 'a straight turn takes few points');
  near(sound.control('Wave', 74, 0.24), 46 / 127);
  near(sound.control('Wave', 74, 2), 92 / 127);
  near(sound.control('Wave', 74, 9), 12 / 127);
  assert.deepEqual([sound.control('Deck', 1, 0), sound.control('Wave', 1, 0), sound.control('Nobody', 1, 0)], [1, null, null]);
  assert.throws(() => makeScore({bpm: 60, parts: [{name: 'Deck', controls: {1: [[0, 1]]}}]}), /at least one part/);
});

test('a song in several files runs in a page and in the catalogue', async () => {
  const {include} = await import(path.join(DIST_DIR, 'esm', 'visuals.js')), written = [];
  assert.throws(() => include('film.js'), /belongs in the first lines/);
  globalThis.document = {currentScript: {src: 'file:///music/a%20song/song.js'}, write: text => written.push(text)};
  try { include('film.js', '../shared/"odd".js'); } finally { delete globalThis.document; }
  assert.deepEqual(written, ['<script src="file:///music/a%20song/film.js"></script>', '<script src="file:///music/shared/%22odd%22.js"></script>']);

  const room = fs.mkdtempSync(path.join(os.tmpdir(), 'setloom-files-')), check = () => spawnSync(process.execPath, [path.join(PKG_DIR, 'bin', 'setloom.mjs'), 'catalog', path.join(room, 'song.js'), '--check'], {encoding: 'utf8'});
  try {
    fs.writeFileSync(path.join(room, 'song.js'), `SetloomVisuals.include('sizes.js', 'mast.js');
      globalThis.SONG = (() => { const {score, recipe} = SetloomVisuals.study(); return {score, recipe: {...recipe, forms: [{at: 0, form: 'mast'}]}}; })();`);
    fs.writeFileSync(path.join(room, 'sizes.js'), 'const HIGH = 300;');
    fs.writeFileSync(path.join(room, 'mast.js'), "SetloomVisuals.forms.mast = {about: 'A mast.', box: [40, HIGH], fill: [.2, .6], at: .5, ground: 0, draw: () => [{d: `M-9 0V-${HIGH}H9V0Z`, role: 'body', tier: 1}]};");
    const good = check();
    assert.equal(good.status, 0, good.stderr + good.stdout);
    fs.writeFileSync(path.join(room, 'mast.js'), '');
    assert.match(check().stdout, /unknown form "mast"/);
  } finally { fs.rmSync(room, {recursive: true, force: true}); }
});

test('a scene brings its look and its colours, and the shuffle deals the same hand twice', async () => {
  const {draftRecipe, figures, forms, looks, makeScore, palette, study, tone} = await import(path.join(DIST_DIR, 'esm', 'visuals.js'));
  const {score, recipe} = study(), song = {...recipe, look: 'silk', forms: [{at: 0, form: 'whale'}, {at: 20, form: 'coupe', look: 'neon', palette: 'prism', over: 0}, {at: 40, form: 'whale', palette: 'song', over: 4}]};
  assert.deepEqual([0, 19.9, 20, 60].map(t => figures.lookAt(song, t)), ['silk', 'silk', 'neon', 'neon'], 'a look stays until another scene brings one');
  assert.deepEqual([tone(song, 'song', 19.9), tone(song, 'song', 20), tone(song, 'song', 44)], [tone(recipe, 'song', 19.9), tone(recipe, 'prism', 20), tone(recipe, 'song', 44)], 'and so do the colours, at once after a cut');
  assert.notDeepEqual(tone(song, 'song', 42), tone(recipe, 'song', 42), 'while the change lasts they are mixed');
  assert.deepEqual(tone(song, 'peony', 42), tone(recipe, 'peony', 42), 'a palette someone picks holds for all scenes');

  const dealt = draftRecipe(score, {shuffle: 7}).forms;
  assert.deepEqual(draftRecipe(score, {shuffle: 7}).forms, dealt);
  assert.notDeepEqual(draftRecipe(score, {shuffle: 8}).forms, dealt);
  for (const number of [0, 1, 2, 3, 4, 5]) draftRecipe(score, {shuffle: number}).forms.forEach((now, i, all) => {
    assert.ok(looks[now.look] && palette(now.palette) && now.form !== now.behind);
    if (i) for (const key of ['form', 'behind', 'look', 'palette']) assert.notEqual(now[key], all[i - 1][key], `${key} comes twice in a row`);
    const kin = (of, name) => of[name].kin || name;
    if (i) for (const [key, of] of [['form', forms], ['look', looks]]) assert.notEqual(kin(of, now[key]), kin(of, all[i - 1][key]), `two of one family follow each other as ${key}`);
  });
  const long = draftRecipe(makeScore({bpm: 120, duration: 300, parts: [{name: 'Kick', notes: Array.from({length: 600}, (_, i) => [i / 2, 0.2, 36, 100])}, {name: 'Pad', notes: [[200, 90, 60, 50]]}]}), {shuffle: 1}).forms.map(f => f.at);
  assert.ok([...long, 300].every((at, i, all) => !i || at - all[i - 1] <= 44), `a scene stays too long: ${long}`);
  // Eight bars of kick, eight of a lone pad, and the kick again from 32 seconds on.
  const beats = (from, to) => Array.from({length: (to - from) * 2}, (_, i) => [from + i / 2, 0.2, 36, 120]);
  const drop = makeScore({bpm: 120, duration: 70, parts: [{name: 'Kick', notes: [...beats(0, 16), ...beats(32, 70)]}, {name: 'Pad', notes: [[16, 16, 60, 50]]}]});
  assert.deepEqual(draftRecipe(drop, {shuffle: 1}).forms.slice(1).map(({at, over}) => [at, over]), [[16, undefined], [32, 0]], 'the picture cuts where the music drops');
});

test('a scene that a page brings is in the shaders of every look', async () => {
  const {scenes, looks, recipeFor, study} = await import(pathToFileURL(path.join(DIST_DIR, 'esm', 'visuals.js')).href), {recipe} = study();
  const shaders = look => recipeFor(recipe, look).ingredient.passes, before = shaders('silk');
  assert.equal(shaders('silk'), before, 'nothing is made again while the scenes stay the same');
  scenes.haze = {about: 'Mist.', glsl: 'void main() { o = vec4(0.); }'};
  try {
    for (const look of Object.keys(looks)) {
      assert.ok(shaders(look).some(p => p.name === 'hazeScene'), `${look} never works the scene out`);
      assert.ok(shaders(look).some(p => p.glsl.includes('uniform sampler2D hazeScene;') && p.glsl.includes('plain_')), `${look} never paints it`);
    }
  } finally { delete scenes.haze; }
  assert.ok(!shaders('silk').some(p => p.name === 'hazeScene'));
});

test('the catalogue says which roles a look paints', async () => {
  const {looks, roles, painted} = await import(pathToFileURL(path.join(DIST_DIR, 'esm', 'visuals.js')).href);
  const table = JSON.parse(execFileSync(process.execPath, [path.join(PKG_DIR, 'bin', 'setloom.mjs'), 'catalog', '--roles', '--json'], {encoding: 'utf8'}));
  assert.deepEqual(Object.keys(table), Object.keys(roles));
  for (const look of Object.keys(looks)) assert.ok(painted(look, 'body') || painted(look, 'contour'), `${look} draws neither the body nor its outline`);
  for (const [name, {reading, tinted, mirror}] of Object.entries(looks)) assert.ok(reading || tinted || mirror?.body, `${name} hands a wet street nothing to mirror`);
  assert.equal(table.contour.sketch, 'line');
});

test('one command turns a recording and its MIDI into a page', {skip: spawnSync('ffmpeg', ['-version']).error ? 'FFmpeg is not installed' : false}, () => {
  const room = fs.mkdtempSync(path.join(os.tmpdir(), 'setloom-page-')), at = name => path.join(room, name), cli = path.join(PKG_DIR, 'bin', 'setloom.mjs');
  const run = (...args) => spawnSync(process.execPath, [cli, ...args], {encoding: 'utf8'});
  try {
    fs.mkdirSync(at('stems'));
    fs.writeFileSync(at('poem.mid'), MIDI);
    for (const [file, hz] of [['mix.wav', 440], ['stems/01 Lead.wav', 880], ['stems/02 Bass.wav', 55]]) execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', `sine=frequency=${hz}:duration=9`, at(file)]);

    const made = run('page', at('mix.wav'), '--midi', at('poem.mid'), '--stems', at('stems'), '--title', 'A "poem" </script>', '--look', 'ink', '--out', at('out'));
    assert.equal(made.status, 0, made.stderr);
    assert.deepEqual(fs.readdirSync(at('out')).sort(), ['index.html', 'mix.mp3', 'song.js', 'tracks']);
    assert.deepEqual(fs.readdirSync(at('out/tracks')), ['01-lead.mp3', '02-bass.mp3']);
    const checked = run('catalog', at('out/song.js'), '--check'), {parts} = JSON.parse(run('catalog', at('out/song.js'), '--json').stdout);
    assert.equal(checked.status, 0, checked.stdout + checked.stderr);
    assert.deepEqual(parts.map(p => p.id), ['Lead', 'Kick', 'Bass'], 'a stem with the name of a track belongs to it');
    assert.deepEqual([parts[0].notes, parts[0].lowest, parts[0].highest, parts[1].in, parts[0].sounds.length], [3, 72, 79, ['low'], 40]);
    const page = fs.readFileSync(at('out/index.html'), 'utf8'), song = fs.readFileSync(at('out/song.js'), 'utf8');
    assert.ok(page.includes('<h1>A &quot;poem&quot; &lt;/script&gt;</h1>') && page.includes('aria-label="Play A &quot;poem&quot;') && !page.includes('<!-- put') && !song.includes('"A \\"poem\\" </script>'));
    assert.match(song, /look: "ink"/);
    assert.equal(fs.statSync(at('out')).mode & 0o777, 0o755);

    // A form written into song.js counts like the package's own, and the check draws it.
    const own = body => fs.writeFileSync(at('out/song.js'), song.replace('const recipe', `SetloomVisuals.forms.dot = {about: 'A dot.', box: [2, 2], fill: [1, 1], at: 0.5, ground: 0, draw: ({kick}) => [{d: ${body}, role: 'body', tier: 1}]};\nconst recipe`).replace('form: "tree"', 'form: "dot"'));
    own('`M0 0V${-1 - kick}H1Z`');
    assert.equal(run('catalog', at('out/song.js'), '--check').status, 0);
    own('`M0 0V${kick.much}H1Z`');
    assert.match(run('catalog', at('out/song.js'), '--check').stdout, /form dot .* not a number/);

    // Made again in the same folder, the page keeps what was written by hand, reuses unchanged audio, and takes the song's new parts.
    fs.writeFileSync(at('out/song.js'), song.replace('look: "ink"', 'look: "neon"'));
    fs.rmSync(at('stems/02 Bass.wav'));
    const backdated = new Date(Date.now() - 5_000);
    for (const file of ['out/mix.mp3', 'out/tracks/01-lead.mp3']) fs.utimesSync(at(file), backdated, backdated);
    const mixBefore = fs.statSync(at('out/mix.mp3')), leadBefore = fs.statSync(at('out/tracks/01-lead.mp3'));
    const leadBytesBefore = fs.readFileSync(at('out/tracks/01-lead.mp3'));
    const again = run('page', at('mix.wav'), '--midi', at('poem.mid'), '--stems', at('stems'), '--out', at('out')), renewed = fs.readFileSync(at('out/song.js'), 'utf8');
    assert.equal(again.status, 0, again.stderr);
    assert.ok(renewed.includes('look: "neon"') && renewed.includes('// Parts: Lead, Kick\n') && !renewed.includes('Bass'), renewed.slice(0, 900));
    assert.equal(renewed.split('Everything below is measured').length, 2);
    assert.deepEqual(fs.readdirSync(at('out')).sort(), ['index.html', 'mix.mp3', 'song.js', 'tracks']);
    assert.deepEqual(fs.readdirSync(at('out/tracks')), ['01-lead.mp3'], 'the track of a stem that is gone leaves the page');
    assert.ok(fs.readFileSync(at('out/index.html'), 'utf8').includes('<h1>A &quot;poem&quot; &lt;/script&gt;</h1>'), 'the title stays too');
    const mixAfter = fs.statSync(at('out/mix.mp3')), leadAfter = fs.statSync(at('out/tracks/01-lead.mp3'));
    assert.deepEqual([mixAfter.ino, mixAfter.mtimeMs], [mixBefore.ino, mixBefore.mtimeMs], 'unchanged mix.mp3 is not rewritten');
    assert.deepEqual([leadAfter.ino, leadAfter.mtimeMs], [leadBefore.ino, leadBefore.mtimeMs], 'unchanged stem mp3 is not rewritten');

    // Overwriting one stem updates only that stem while keeping mix.mp3 untouched.
    execFileSync('ffmpeg', ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'sine=frequency=660:duration=9', at('stems/01 Lead.wav')]);
    const refreshed = run('page', at('mix.wav'), '--midi', at('poem.mid'), '--stems', at('stems'), '--out', at('out'));
    assert.equal(refreshed.status, 0, refreshed.stderr);
    const mixAfterStem = fs.statSync(at('out/mix.mp3')), leadAfterStem = fs.statSync(at('out/tracks/01-lead.mp3'));
    assert.deepEqual([mixAfterStem.ino, mixAfterStem.mtimeMs], [mixBefore.ino, mixBefore.mtimeMs], 'unchanged mix.mp3 stays untouched when a stem changes');
    assert.ok(leadAfterStem.ino !== leadBefore.ino || leadAfterStem.mtimeMs !== leadBefore.mtimeMs, 'changed stem mp3 is rewritten');
    assert.equal(fs.readFileSync(at('out/tracks/01-lead.mp3')).equals(leadBytesBefore), false, 'changed stem mp3 has new audio bytes');
    const current = fs.readFileSync(at('out/song.js'), 'utf8');

    fs.writeFileSync(at('out/song.js'), current.replace('return {score', 'score.mine = 1;\nreturn {score'));
    assert.match(run('page', at('mix.wav'), '--midi', at('poem.mid'), '--out', at('out')).stderr, /changed the measured half/);
    assert.ok(fs.readFileSync(at('out/song.js'), 'utf8').includes('score.mine = 1'), 'and nothing was lost');
    fs.writeFileSync(at('out/song.js'), current);

    // The stems stay out of a page when someone wants that, also when they were in it before.
    const listed = () => JSON.parse(/^const tracks = (.*);$/m.exec(fs.readFileSync(at('out/song.js'), 'utf8'))[1]);
    assert.deepEqual(listed().map(({id, path: file}) => [id, file]), [['Lead', 'tracks/01-lead.mp3']]);
    assert.equal(run('page', at('mix.wav'), '--midi', at('poem.mid'), '--stems', at('stems'), '--mix-only', '--out', at('out')).status, 0);
    assert.deepEqual([listed(), fs.readdirSync(at('out')).filter(f => f === 'tracks')], [[], []]);
    assert.equal(run('page', at('mix.wav'), '--midi', at('poem.mid'), '--layout', 'bare', '--out', at('out')).status, 0);
    assert.ok(!fs.readFileSync(at('out/index.html'), 'utf8').includes('id="cover"'));

    assert.equal(run('page', at('mix.wav'), '--out', at('quiet')).status, 0);
    assert.deepEqual(fs.readdirSync(at('quiet')).sort(), ['index.html', 'mix.mp3']);

    // What someone did wrong is one sentence, and nothing of theirs is overwritten.
    for (const [args, message] of [[['page', at('mix.wav'), '--out', at('stems')], /is there already/], [['page', at('mix.wav'), '--out', at('out')], /say again where/], [['page', at('no.wav'), '--out', at('x')], /no recording at/], [['page', at('mix.wav'), '--out', at('x'), '--look', 'oil'], /Unknown look "oil"/], [['page', at('mix.wav'), '--midi', at('poem.mid'), '--layout', 'folio', '--out', at('x')], /--layout is cover or bare/], [['paint'], /no command "paint"/]]) {
      const {status, stderr} = run(...args);
      assert.ok(status === 1 && message.test(stderr) && !/\n\s+at /.test(stderr), stderr);
    }
    assert.deepEqual(fs.readdirSync(room).sort(), ['mix.wav', 'out', 'poem.mid', 'quiet', 'stems']);
  } finally { fs.rmSync(room, {recursive: true, force: true}); }
});

test('package.json maintains zero runtime deps, strict tarball allowlist, valid exports, and AGPL licensing', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(PKG_DIR, 'package.json'), 'utf8'));
  assert.equal(pkg.name, '@appautomaton/setloom');
  assert.equal(pkg.license, 'AGPL-3.0-only');
  assert.equal(pkg.dependencies, undefined);
  assert.deepEqual(pkg.files, [
    'dist/', 'bin/', 'guides/', 'vj/', '!vj/type/', '!vj/songs/*.mp3', '!vj/scenes/tokyo/signs/fonts/*.ttf',
    '!vj/scenes/tokyo/signs/sheet.webp', '!vj/scenes/tokyo/signs/stills.js', 'scripts/build.mjs',
    'examples/score-plate/app.js', 'examples/score-plate/generate-audio.mjs',
    'examples/score-plate/index.html', 'examples/score-plate/score.js', 'examples/score-plate/style.css',
    'examples/visuals/live.html', 'examples/visuals/own-form.html', 'examples/visuals/sheet.html',
    'LICENSE', 'NOTICE', 'README.md',
  ]);
  execFileSync(process.execPath, [path.join(PKG_DIR, 'scripts', 'build.mjs'), '--from-package', '--check']);

  for (const required of ['LICENSE', 'NOTICE', 'README.md']) {
    assert.equal(fs.existsSync(path.join(PKG_DIR, required)), true, `Missing ${required}`);
  }
  const license = fs.readFileSync(path.join(PKG_DIR, 'LICENSE'), 'utf8');
  assert.match(license, /GNU AFFERO GENERAL PUBLIC LICENSE/);

  for (const [subpath, target] of Object.entries(pkg.exports)) {
    const entries = typeof target === 'string' ? [target] : Object.values(target);
    for (const rel of entries) {
      assert.equal(
        fs.existsSync(path.join(PKG_DIR, rel.replace(/\*$/, ''))),
        true,
        `Export ${subpath} -> ${rel} missing from dist/`
      );
    }
  }

  // All CSS aliases expose TypeScript declarations first (for --noUncheckedSideEffectImports)
  // while keeping runtime/bundler resolution pointed at the corresponding stylesheet.
  for (const [subpath, targetRel] of [
    ['./player.css', 'browser/setloom.css'],
    ['./browser.css', 'browser/setloom.css'],
    ['./layouts.css', 'browser/layouts.css'],
  ]) {
    const entry = pkg.exports[subpath];
    assert.equal(typeof entry, 'object');
    assert.equal(Object.keys(entry)[0], 'types', `${subpath} must list "types" condition first`);
    assert.equal(entry.types, './dist/types/css.d.ts');
    assert.equal(entry.default, `./dist/${targetRel}`);
    assert.equal(
      import.meta.resolve(`@appautomaton/setloom/${subpath.slice(2)}`),
      pathToFileURL(path.join(DIST_DIR, targetRel)).href
    );
  }
  const cssDts = fs.readFileSync(path.join(DIST_DIR, 'types', 'css.d.ts'), 'utf8');
  assert.match(cssDts, /^\s*export\s*\{\s*\};/m);
});
