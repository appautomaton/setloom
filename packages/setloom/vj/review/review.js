(() => {
'use strict';

const STAGE = '../stage.html';
const HOME = new URL('../', location.href);
const pieces = [...(globalThis.VJ_CATALOG?.pieces ?? [])].sort((a, b) => a.no - b.no);
const byNo = new Map(pieces.map(p => [p.no, p]));
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const finger = matchMedia('(hover: none)');
const narrow = matchMedia('(max-width: 640px)');
const SAYS = {
  keep: {word: 'Keep', is: 'Kept', many: 'kept'},
  fix: {word: 'Fix', is: 'To fix', many: 'to fix'},
  drop: {word: 'Drop', is: 'Out', many: 'out'},
  open: {is: 'Undecided', many: 'undecided'},
};
const $ = s => document.querySelector(s);
const one = $('#one'), all = $('#all');

function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props ?? {})) {
    if (typeof v === 'function') el.addEventListener(k, v);
    else if (k.startsWith('aria-')) { if (v != null) el.setAttribute(k, v); }
    else if (v != null && v !== false) el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids.flat().filter(k => k != null && k !== false));
  return el;
}

function svg(markup) {
  const box = document.createElement('div');
  box.innerHTML = markup;
  return box.firstElementChild;
}

const button = (label, click, props) => h('button', {type: 'button', click, ...props}, label);
const later = {};
function after(name, ms, run) { clearTimeout(later[name]); later[name] = run && setTimeout(run, ms); }

/* What was said about each piece: the catalogue, and on top of it what was said on this page */

// Only a room with verdicts has something to judge. Everybody else looks at the pieces, and has a memory of their own, because all pages from disk share one.
const JUDGED = pieces.some(p => p.verdict), STORE = JUDGED ? 'setloom.vj.review' : 'setloom.vj.look';
let saved = {verdicts: {}, copied: '', last: null};
try { saved = {...saved, ...JSON.parse(localStorage.getItem(STORE))}; } catch {}
const save = () => { try { localStorage.setItem(STORE, JSON.stringify(saved)); } catch {} };

const recorded = p => ({state: 'open', by: 'agent', words: '', ...p.verdict});
const own = p => saved.verdicts[p.no];
const verdict = p => own(p) ? {...own(p), by: 'user'} : recorded(p);
const decided = p => { const v = verdict(p); return v.by === 'user' ? v.state : 'open'; };

function isNews(p) {
  const mine = own(p), then = recorded(p);
  if (!mine) return false;
  if (then.by !== 'user') return mine.state !== 'open' || !!mine.words;
  return mine.state !== then.state || mine.words !== (then.words ?? '');
}

// What was said about an older version does not count for the new one.
for (const p of pieces) if (own(p) && ((own(p).round ?? 1) !== (p.round ?? 1) || !isNews(p))) delete saved.verdicts[p.no];

const lines = () => pieces.filter(isNews).map(p => {
  const {state, words} = own(p);
  return `${p.no} ${state}${words ? ` "${words.replace(/\s+/g, ' ').replace(/"/g, "'")}"` : ''}`;
});

function judge(p, state) {
  const v = verdict(p);
  saved.verdicts[p.no] = {state, words: v.by === 'user' ? v.words ?? '' : '', round: p.round};
  changed(p, true);
}

function addWords(p, words) {
  const v = verdict(p);
  saved.verdicts[p.no] = {state: v.by === 'user' ? v.state : 'open', words, round: p.round};
  changed(p);
}

function takeBack(p) {
  if (own(p)) delete saved.verdicts[p.no];
  else if (recorded(p).by === 'user') saved.verdicts[p.no] = {state: 'open', words: '', round: p.round};
  changed(p);
}

function changed(p, drawn) {
  if (own(p) && !isNews(p)) delete saved.verdicts[p.no];
  save();
  for (const c of cards()) c.update(p, drawn);
  cells.get(p.no)?.update(drawn);
  tell();
  say(describe(p));
}

async function copy() {
  const text = lines().join('\n');
  if (!text) return;
  try { await navigator.clipboard.writeText(text); }
  catch {
    const box = h('textarea', {style: 'position:fixed;opacity:0'});
    box.value = text;
    document.body.append(box);
    box.select();
    document.execCommand('copy');
    box.remove();
  }
  saved.copied = text;
  save();
  copied = true;
  after('copied', 5000, () => { copied = false; tell(); });
  tell();
  say('Copied');
}
let copied = false;
const tell = () => sum();
const toHandOver = () => { const l = lines(); return l.length && l.join('\n') !== saved.copied ? l.length : 0; };
const copyWords = n => `Copy ${n} ${n === 1 ? 'verdict' : 'verdicts'}`;

const say = text => { $('#said').textContent = text; };
function describe(p) {
  if (!JUDGED) return `${p.no} ${p.title}`;
  const v = verdict(p);
  if (v.by === 'user') return `${p.no} ${p.title}. ${SAYS[v.state].is}.${v.words ? ` ${v.words}` : ''}`;
  return `${p.no} ${p.title}. Undecided.${v.state !== 'open' ? ` Suggested: ${v.state}.` : ''}`;
}

/* The number and its mark. Ink is the user's; dots are only a suggestion. */

const wave = n => `M${50 - n * 9} 88${'q4.5-10 9 0t9 0'.repeat(n)}`;
function plate(no) {
  // The slash lies behind the number: a piece that is out must still be read out loud.
  const el = svg(`<svg class="plate" viewBox="0 0 100 100" aria-hidden="true">
    <path class="drop" pathLength="11" style="--n:11" d="M4 98L96 2"/>
    <text x="50" y="72">${no}</text>
    <path class="keep" pathLength="26" style="--n:26" d="M82.5 17.5A46 46 0 1 1 82.48 17.48Z"/>
    <path class="fix" pathLength="8" style="--n:8" d="${wave(4)}"/></svg>`);
  el.mark = (state, sure, drawn) => {
    el.dataset.mark = state;
    el.toggleAttribute('data-sure', sure);
    el.classList.remove('drawn');
    if (drawn) { el.getBoundingClientRect(); el.classList.add('drawn'); }
  };
  el.verdict = (p, drawn) => { const v = verdict(p); el.mark(v.state, v.by === 'user', drawn); };
  return el;
}

const ARROW = {
  on: '<svg viewBox="0 0 40 40" aria-hidden="true"><path d="M4 20h31M23 8l12 12-12 12"/></svg>',
  back: '<svg viewBox="0 0 40 40" aria-hidden="true"><path d="M36 20H5M17 8L5 20l12 12"/></svg>',
};

/* The choices of a piece */

const firsts = p => Object.fromEntries(Object.entries(p.options ?? {}).map(([k, o]) => [k, Object.keys(o.values)[0]]));
const chosen = new Map();
const choicesOf = p => chosen.get(p.no) ?? chosen.set(p.no, firsts(p)).get(p.no);

/* One picture: its still, and the frame of the stage on top of it */

const frames = new Map();
class Layer {
  constructor(piece, options, under) {
    this.piece = piece;
    this.options = options;
    this.t = piece.moment ?? 0;
    this.el = h('div', {class: 'layer'});
    if (piece.still) this.el.append(h('img', {src: new URL(piece.still, HOME), alt: '', decoding: 'sync', error: e => e.target.replaceWith(h('p', null, 'Getting ready'))}));
    else this.el.append(h('p', null, 'Getting ready'));
    this.under = under;
  }
  into(host) { this.under ? host.prepend(this.el) : host.append(this.el); return this; }
  start(quality, still, whenReady) {
    const q = new URLSearchParams({piece: this.piece.id, ...this.options, t: this.t, quality});
    this.whenReady = whenReady;
    this.frame = h('iframe', {src: `${STAGE}?${q}${still ? '&still' : ''}`, title: this.piece.title, tabindex: -1, inert: true});
    this.el.append(this.frame);
    frames.set(this.frame.contentWindow, this);
    this.patience = setTimeout(() => this.hear({vj: 'failed', message: 'It did not start.'}), 25000);
  }
  send(message) { if (this.ready) this.frame.contentWindow.postMessage(message, '*'); }
  hear(m) {
    if (m.vj === 'ready' || m.vj === 'failed') clearTimeout(this.patience);
    if (m.vj === 'ready' && !this.ready) {
      this.ready = true;
      this.failed = null;
      this.loop = m.loop ?? this.piece.loop;
      this.el.classList.add('live');
      this.whenReady?.(this);
    }
    if (m.vj === 'state' && Number.isFinite(m.t)) this.t = m.t;
    if (m.vj === 'failed' && !this.failed) {
      this.failed = String(m.message ?? '');
      this.el.classList.remove('live');
      for (const c of cards()) if (c.piece === this.piece) c.fail(this.failed);
      this.whenReady?.(this);
    }
    if (m.vj === 'key' && m.key) press(m.key);
  }
  free() {
    clearTimeout(this.patience);
    this.send({vj: 'run', on: false});
    if (this.frame) frames.delete(this.frame.contentWindow);
    this.el.remove();
    this.frame = null;
    this.ready = false;
  }
}
addEventListener('message', e => { if (e.data?.vj) frames.get(e.source)?.hear(e.data); });

/* The card: number and name always, the rest when a hand comes near */

function makeCard() {
  const c = {piece: null};

  const judging = h('div', {class: 'judge', role: 'group', 'aria-label': 'Verdict'}, ['keep', 'fix', 'drop'].map(state =>
    button(SAYS[state].word, () => decide(c, state), {
      'data-state': state, 'aria-keyshortcuts': state[0],
      pointerenter: e => { if (e.pointerType === 'mouse' && decided(c.piece) !== state) number.mark(state, false); },
      pointerleave: () => number.verdict(c.piece),
    })));
  const slot = h('div', {class: 'slot'});
  const field = h('input', {
    type: 'text', name: 'words', placeholder: 'Type what you think, then Enter', 'aria-label': 'Your words', autocomplete: 'off', enterkeyhint: 'done',
    input: () => { kept.textContent = ''; addWords(c.piece, field.value.trim()); },
    blur: () => rest(),
  });
  // The words are stored with every letter. Enter says so, because otherwise nothing seems to happen.
  const kept = h('b', {class: 'kept', role: 'status'});
  c.done = () => {
    field.blur();
    kept.textContent = field.value.trim() ? 'Saved' : '';
    wake(3500);
    after('kept', 3000, () => { kept.textContent = ''; });
  };
  slot.append(field, kept);
  const stop = button('', () => run(!playing), {class: 'stop', 'aria-keyshortcuts': 'Space'});
  const tools = h('div', {class: 'tools'});
  const next = button(svg(ARROW.on), () => step(1));
  const prior = button(svg(ARROW.back), () => step(-1));
  let number;
  const title = h('b');
  const name = button('', () => pin(), {class: 'name'});
  const about = h('div', {class: 'about'});
  const choices = h('div', {class: 'choices'});

  tools.append(button('Present', () => present(true), {'aria-keyshortcuts': 'p'}), stop);

  c.el = h('div', {class: 'card', role: 'group', 'aria-label': 'This piece'},
    h('div', {class: 'say'}, JUDGED && judging, JUDGED && slot, tools,
      button('All', () => showAll(), {class: 'goall', 'aria-keyshortcuts': 'a'})),
    h('div', {class: 'piece'}, name, about, choices, h('div', {class: 'arrows'}, prior, next)));

  c.show = (piece, options) => {
    c.piece = piece;
    number = plate(piece.no);
    title.textContent = piece.title;
    name.replaceChildren(number, h('span', null, title));
    about.replaceChildren(h('p', null, [piece.about, piece.notes].filter(Boolean).join(' ')));
    choices.replaceChildren(...Object.entries(piece.options ?? {}).filter(([, o]) => Object.keys(o.values).length > 1).map(([key, o]) =>
      h('div', {role: 'group', 'aria-label': o.title}, Object.entries(o.values).map(([value, word]) =>
        button(h('span', null, word), () => choose(key, value), {'data-key': key, 'data-value': value})))));
    choices.hidden = !choices.children.length;
    c.options(options);
    const i = walk.indexOf(piece), n = walk[i + 1], b = walk[i - 1];
    next.setAttribute('aria-label', n ? `Next: ${n.no} ${n.title}` : 'All pieces');
    prior.setAttribute('aria-label', b ? `Back: ${b.no} ${b.title}` : 'Back');
    prior.style.visibility = b ? '' : 'hidden';
    field.blur();
    c.writing = false;
    c.update(piece);
    c.runs();
  };
  c.options = options => {
    for (const b of choices.querySelectorAll('button')) b.setAttribute('aria-pressed', options[b.dataset.key] === b.dataset.value);
  };
  c.fail = message => {
    about.replaceChildren(h('p', null, `This one can't be shown right now, only its still. ${message}`));
    c.runs();
  };
  c.update = (piece, drawn) => {
    if (piece !== c.piece) return;
    const v = verdict(piece), mine = v.by === 'user';
    number.verdict(piece, drawn);
    for (const b of judging.children) b.setAttribute('aria-pressed', mine && v.state === b.dataset.state);
    if (document.activeElement !== field) { field.value = mine ? v.words ?? '' : ''; field.lang = han(field.value) ? 'zh-Hans' : 'en'; }
    c.measure();
  };
  c.runs = () => { stop.textContent = now && !now.ready && now.failed == null ? 'Loading' : playing ? 'Stop' : 'Play'; };
  c.write = () => field.focus();
  c.measure = () => {
    if (!c.el.isConnected || !c.el.offsetParent && getComputedStyle(c.el).display === 'none') return;
    const box = c.el.getBoundingClientRect(), n = name.getBoundingClientRect(), beside = !narrow.matches;
    const high = beside && finger.matches;
    // A finger has no way to come near without touching, so what it needs after a verdict stays: the words, and taking it back.
    const words = c.writing && slot.getBoundingClientRect();
    let right = 0;
    if (beside) {
      right = box.right - Math.max(n.right, high ? judging.getBoundingClientRect().right : 0);
      if (c.reading) right = Math.min(right, box.right - about.firstElementChild.getBoundingClientRect().right - 28);
      if (words) right = Math.min(right, box.right - words.right);
    }
    c.el.style.setProperty('--top', `${high ? 0 : Math.max(0, (words && !beside ? words.top : n.top) - box.top)}px`);
    c.el.style.setProperty('--right', `${Math.max(0, right)}px`);
  };
  c.busy = () => document.activeElement === field || c.el.matches(':hover') || !!c.el.querySelector(':focus-visible');
  return c;
}
const han = s => /\p{Script=Han}/u.test(s ?? '');
const cards = () => mode === 'one' ? [main] : [];

/* When the card shows itself */

let pinned = false;
function whole(on) {
  for (const c of cards()) c.el.classList.toggle('whole', on);
  document.body.classList.toggle('resting', !on);
}
function wake(ms = 2400) {
  whole(true);
  after('rest', ms, rest);
}
function rest() {
  if (pinned || !document.body.classList.contains('present') && cards().some(c => c.busy())) return after('rest', 1200, rest);
  main.reading = false;
  whole(false);
  for (const c of cards()) c.measure();
}
function pin() {
  if (!finger.matches && !narrow.matches) return;
  pinned = !pinned;
  main.el.querySelector('.name').setAttribute('aria-expanded', pinned);
  pinned ? whole(true) : rest();
}
addEventListener('pointermove', e => { if (e.pointerType !== 'touch' && (e.movementX || e.movementY)) wake(); });
document.addEventListener('focusin', e => { if (e.target.closest('.card') && e.target.matches(':focus-visible')) wake(); });

/* One piece */

let mode = null, now = null, beside = null, heading = 1, playing = !calm.matches, presenting = false, walk = pieces;
const main = makeCard();
const screen = h('div', {class: 'screen'});
const hand = h('div', {class: 'hand'});
one.append(screen, hand, main.el, button('Leave Present', () => present(false), {class: 'leave'}));

const quality = () => presenting ? 'present' : 'preview';
// What was dropped a moment ago is passed over.
const neighbour = way => { let i = walk.indexOf(now.piece) + way; while (walk[i] && only !== 'drop' && decided(walk[i]) === 'drop') i += way; return walk[i]; };

function open(piece, t) {
  if (!walk.includes(piece)) walk = pieces;
  after('settle');
  after('prepare');
  if (now?.piece !== piece || !now.el.isConnected) {
    const old = now;
    if (beside?.piece === piece) { now = beside; beside = null; now.el.style.transform = ''; }
    else now = new Layer(piece, choicesOf(piece)).into(screen);
    if (t != null) now.t = t;
    old?.free();
    beside?.free();
    beside = null;
  }
  main.show(piece, choicesOf(piece));
  if (now.failed != null) main.fail(now.failed);
  // Somebody leafing through quickly sees stills; only a piece that is looked at gets a frame.
  if (now.ready) started(now);
  else if (!now.frame) after('settle', 160, () => { now.start(quality(), !playing || document.hidden, started); main.runs(); });
  else now.whenReady = started;
  saved.last = piece.no;
  save();
  document.title = `${piece.no} ${piece.title}`;
}

function started(layer) {
  if (layer !== now || mode !== 'one') return;
  now.send({vj: 'run', on: playing && !document.hidden});
  main.runs();
  after('prepare', 900, () => {
    const piece = neighbour(heading);
    if (mode !== 'one' || document.hidden || !piece || beside) return;
    beside = new Layer(piece, choicesOf(piece), true).into(screen);
    beside.start(quality(), true);
  });
}

function step(way) {
  heading = way;
  const piece = neighbour(way);
  if (piece) { open(piece); arrive(); address(); say(describe(piece)); }
  else if (way > 0 && !presenting) showAll();
}

// On arrival the sentence stands beside the name for as long as it takes to read it.
function arrive() {
  main.reading = !presenting;
  pinned = false;
  main.measure();
  if (main.busy()) wake();
  else { whole(false); after('rest', 5000, rest); }
}

function run(on) {
  playing = on;
  if (mode === 'one') now?.send({vj: 'run', on});
  if (mode === 'one') main.runs();
}

// The same word a second time takes it away again.
function decide(card, state) {
  const v = verdict(card.piece);
  if (v.by === 'user' && v.state === state) return takeBack(card.piece);
  judge(card.piece, state);
  if (card !== main) return;
  if (finger.matches || narrow.matches) { card.writing = true; card.measure(); }
  else if (state === 'fix') { wake(6000); card.write(); }
}

function choose(key, value) {
  choicesOf(now.piece)[key] = value;
  now.send({vj: 'set', options: {[key]: value}});
  main.options(choicesOf(now.piece));
  address();
}

function present(on) {
  if (mode !== 'one' || presenting === on) return;
  presenting = on;
  document.body.classList.toggle('present', on);
  for (const layer of [now, beside]) layer?.send({vj: 'quality', name: quality()});
  if (on) document.documentElement.requestFullscreen?.().catch(() => {});
  else if (document.fullscreenElement) document.exitFullscreen();
  wake();
}
document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement) present(false); });

document.addEventListener('visibilitychange', () => {
  if (mode === 'one') now?.send({vj: 'run', on: playing && !document.hidden});
});

/* A finger pulls the next picture in; the same on a trackpad with two */

let pull = null, land = null;
hand.addEventListener('pointerdown', e => {
  if (e.pointerType === 'mouse' || !e.isPrimary) return;
  land?.();
  pull = {x: e.clientX, y: e.clientY, at: e.timeStamp, dx: 0, moved: false};
});
hand.addEventListener('pointermove', e => {
  if (!pull || !e.isPrimary) return;
  const dx = e.clientX - pull.x;
  if (!pull.moved) {
    if (Math.abs(dx) < 10 || Math.abs(dx) < Math.abs(e.clientY - pull.y)) return;
    pull.moved = true;
    hand.setPointerCapture(e.pointerId);
    after('prepare');
  }
  pull.dx = dx;
  const way = dx < 0 ? 1 : -1, piece = neighbour(way);
  if (beside && beside.piece !== piece) { beside.free(); beside = null; }
  if (piece && !beside) beside = new Layer(piece, choicesOf(piece), true).into(screen);
  place(piece ? dx : dx / 4, way);
});
function place(dx, way) {
  now.el.style.transform = dx ? `translateX(${dx}px)` : '';
  if (beside) beside.el.style.transform = `translateX(${dx + way * innerWidth}px)`;
}
hand.addEventListener('pointerup', letGo);
hand.addEventListener('pointercancel', letGo);
function letGo(e) {
  if (!pull) return;
  const {dx, moved, at} = pull, way = dx < 0 ? 1 : -1;
  pull = null;
  if (!moved) return;
  swiped = e.timeStamp;
  const go = e.type === 'pointerup' && beside && (Math.abs(dx) > innerWidth * .22 || Math.abs(dx) / (e.timeStamp - at) > .45);
  let moves = [];
  const done = () => {
    if (land !== done && moves.length) return;
    land = null;
    if (go) step(way);
    else { place(0, way); if (beside) beside.el.style.transform = ''; started(now); }
    for (const m of moves) m.cancel();
  };
  if (calm.matches) return done();
  land = done;
  const move = {duration: 190, easing: 'cubic-bezier(.2,.7,.3,1)', fill: 'forwards'};
  moves = [now.el.animate({transform: `translateX(${go ? -way * innerWidth : 0}px)`}, move)];
  if (beside) moves.push(beside.el.animate({transform: `translateX(${go ? 0 : way * innerWidth}px)`}, move));
  moves[0].onfinish = done;
}
let swiped = 0;
hand.addEventListener('click', e => { if (e.timeStamp - swiped > 80) { run(!playing); wake(1600); } });

let rolled = 0, rolling = 0;
one.addEventListener('wheel', e => {
  if (Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return;
  // One movement of the hand is one step, however long the wheel goes on turning by itself.
  if (e.timeStamp - rolling > 160) rolled = 0;
  rolling = e.timeStamp;
  if (rolled === Infinity) return;
  rolled += e.deltaX;
  if (Math.abs(rolled) > 50) { step(Math.sign(rolled)); rolled = Infinity; }
}, {passive: true});

/* All of them */

const cells = new Map();
const summary = h('div', {class: 'sum'});
const grid = h('div', {class: 'grid'});
let only = null;
all.append(summary, grid, h('p', {class: 'keys'},
  `Arrows go on, Space stops, and a number opens that piece. For everything else the key is the first letter of the word: ${JUDGED ? 'Keep, Fix, Drop, ' : ''}Present, All.`));

for (const p of pieces) {
  const number = plate(p.no), line = h('i');
  const el = button('', () => chooseCell(p), {class: 'cell'});
  el.append(
    h('span', {class: 'pic'}, h('img', {src: new URL(p.still, HOME), alt: '', loading: 'lazy', error: e => e.target.replaceWith(h('span', {class: 'none'}, 'No still yet'))})),
    number, h('span', {class: 'words'}, h('b', null, p.title), line));
  const update = drawn => {
    const v = verdict(p), mine = v.by === 'user';
    number.verdict(p, drawn);
    line.textContent = mine ? v.words ?? '' : '';
    line.hidden = !line.textContent;
    line.lang = han(line.textContent) ? 'zh-Hans' : 'en';
    el.setAttribute('aria-label', describe(p));
  };
  cells.set(p.no, {el, update, piece: p});
  grid.append(el);
  update();
}

function sum() {
  if (mode !== 'all') return;
  const count = {};
  for (const p of pieces) count[decided(p)] = (count[decided(p)] ?? 0) + 1;
  if (only && !count[only]) only = null;
  const filter = (state, words) => button(h('span', null, words), () => { only = state; sum(); }, {'aria-pressed': only === state});
  summary.replaceChildren(
    filter(null, `${pieces.length - (count.drop ?? 0)} pieces`),
    ...['keep', 'fix', 'drop', 'open'].filter(s => JUDGED && count[s]).map(s => filter(s, `${count[s]} ${SAYS[s].many}`)));
  if (pieces.some(p => verdict(p).by !== 'user' && verdict(p).state !== 'open')) summary.append(h('p', {class: 'dots'}, 'Dots are a suggestion, ink is your word.'));
  const n = toHandOver();
  if (n) summary.append(button(copyWords(n), copy, {class: 'copy'}));
  else if (lines().length) summary.append(button(copied ? 'Copied, ready to paste' : 'Copy again', copy, {class: 'again'}));
  for (const {el, piece} of cells.values()) {
    el.hidden = only !== 'drop' && decided(piece) === 'drop';
    el.toggleAttribute('data-other', !!only && decided(piece) !== only);
    el.toggleAttribute('data-sought', !!only && decided(piece) === only);
  }
}

function chooseCell(p) {
  // Whoever picks from the undecided ones wants to go on among them.
  walk = only && decided(p) === only ? pieces.filter(q => decided(q) === only) : pieces;
  showOne(p);
}

// As large as they can be with all of them in sight. When that would make them too small, the page scrolls.
function fit() {
  if (mode !== 'all') return;
  const side = narrow.matches ? 14 : 28, gap = narrow.matches ? 14 : 20, width = all.clientWidth - side * 2, room = all.clientHeight - 100;
  const least = 186, n = pieces.length;
  let cols = Math.max(2, Math.floor((width + gap) / ((narrow.matches ? 150 : 190) + gap)));
  for (let c = 2; (width - (c - 1) * gap) / c >= least; c++) {
    const high = Math.ceil(n / c) * ((width - (c - 1) * gap) / c / 1.6 + 60 + 18);
    if (high <= room) { cols = c; break; }
  }
  grid.style.setProperty('--cols', cols);
}

/* Going from one to the other */

function enter(next) {
  if (mode === next) return;
  if (mode === 'one') {
    if (presenting) present(false);
    after('settle');
    after('prepare');
    beside?.free();
    beside = null;
    now?.send({vj: 'run', on: false});
  }
  mode = next;
  one.hidden = mode !== 'one';
  all.hidden = mode !== 'all';
  document.body.classList.remove('resting');
}

function showOne(piece, t) {
  enter('one');
  open(piece, t);
  arrive();
  address();
}

function showAll() {
  const from = now?.piece ?? byNo.get(saved.last);
  enter('all');
  sum();
  fit();
  document.title = 'All pieces';
  address();
  const cell = from && cells.get(from.no).el;
  cell?.focus({preventScroll: true});
  cell?.scrollIntoView({block: 'nearest'});
}

/* The address says what is seen, so that it can be sent to somebody and survives a reload */

function write(piece, options) {
  const start = firsts(piece);
  return [piece.no, ...Object.entries(options).filter(([k, v]) => v !== start[k]).map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)].join(',');
}
function readSide(text) {
  const [no, ...rest] = text.split(','), piece = byNo.get(+no);
  if (!piece) return null;
  const options = {...choicesOf(piece)};
  for (const r of rest) {
    const [k, v] = r.split('=').map(decodeURIComponent);
    if (piece.options?.[k]?.values[v]) options[k] = v;
  }
  return {piece, options};
}
let routed = null, routing = false;
function address() {
  if (routing) return;
  const hash = mode === 'all' ? '#all' : `#${write(now.piece, choicesOf(now.piece))}`;
  if (hash === location.hash) return;
  history[routed && routed !== mode ? 'pushState' : 'replaceState'](null, '', hash);
  routed = mode;
}
function route() {
  routing = true;
  const text = location.hash.slice(1);
  const a = readSide(text);
  if (text === 'all') showAll();
  else if (a) { chosen.set(a.piece.no, a.options); showOne(a.piece); }
  else showOne(byNo.get(saved.last) ?? pieces[0]);
  routing = false;
  routed = mode;
  if (!text) address();
}

/* Keys */

const looked = () => mode === 'one' ? main.piece : mode === 'all' ? [...cells.values()].find(c => c.el === document.activeElement)?.piece : null;

let typed = '';
function digit(d) {
  typed += d;
  const go = () => {
    const p = byNo.get(+typed);
    typed = '';
    if (!p || presenting && p === now.piece) return;
    if (mode === 'all') chooseCell(p);
    else if (p !== now.piece) { open(p); arrive(); address(); say(describe(p)); }
  };
  if (pieces.filter(p => String(p.no).startsWith(typed)).length < 2) { after('typed'); go(); } else after('typed', 650, go);
}

function press(key) {
  const k = key.toLowerCase(), piece = looked(), state = JUDGED && {k: 'keep', f: 'fix', d: 'drop'}[k];
  if (/^\d$/.test(k)) digit(k);
  else if (mode === 'all') {
    const i = [...cells.values()].findIndex(c => c.piece === piece), cols = +grid.style.getPropertyValue('--cols');
    const to = {arrowright: i + 1, arrowleft: i - 1, arrowdown: i + cols, arrowup: i - cols}[k];
    if (to != null) [...cells.values()][i < 0 ? 0 : to]?.el.focus();
    else if (state && piece) judge(piece, state);
    else if (k === 'escape' && now) history.length > 1 ? history.back() : showOne(now.piece);
    else return false;
  }
  else if (k === ' ') { run(!playing); if (!presenting) wake(1600); }
  else if (k === 'escape') { if (presenting) present(false); else rest(); }
  else if (k === 'arrowright') step(1);
  else if (k === 'arrowleft') step(-1);
  else if (k === 'p') present(!presenting);
  else if (presenting) return false;
  else if (state) decide(main, state);
  else if (k === 'a') showAll();
  else if (k === 'enter' && verdict(piece).by === 'user') { wake(6000); main.write(); }
  else return false;
  return true;
}

addEventListener('keydown', e => {
  // While Chinese is being composed, Enter, Space and the arrows belong to the input method.
  if (e.isComposing || e.keyCode === 229 || !pieces.length) return;
  const field = e.target.closest?.('input'), mod = e.metaKey || e.ctrlKey;
  if (field) {
    if (e.key === 'Enter') return main.done();
    if (e.key === 'Escape') { field.blur(); rest(); return; }
    if (field.value || mod || !['ArrowLeft', 'ArrowRight', ' '].includes(e.key)) return;
    if (e.key !== ' ') field.blur();
  }
  if (mod && !e.shiftKey && e.key === 'c' && !String(getSelection())) return copy();
  if (mod && !e.shiftKey && e.key === 'z' && looked()) { e.preventDefault(); return takeBack(looked()); }
  if (mod || e.altKey) return;
  if ((e.key === 'Enter' || e.key === ' ') && e.target.closest?.('button')) return;
  if (press(e.key)) e.preventDefault();
});

// A click with the mouse must not leave the button holding the space bar.
document.addEventListener('click', e => { if (e.detail && !e.target.closest('input')) document.activeElement?.blur?.(); });

// Dictation tools paste what they heard, and often no field has been chosen.
document.addEventListener('paste', e => {
  const text = e.clipboardData?.getData('text/plain').trim();
  if (mode !== 'one' || presenting || !text || e.target.closest?.('input')) return;
  addWords(main.piece, text);
  wake(5000);
});

addEventListener('storage', e => {
  if (e.key !== STORE || !e.newValue) return;
  saved = {...saved, ...JSON.parse(e.newValue)};
  for (const p of pieces) { for (const c of cards()) c.update(p); cells.get(p.no).update(); }
  tell();
});
addEventListener('resize', () => { fit(); for (const c of cards()) c.measure(); });
addEventListener('popstate', route);

if (pieces.length) {
  route();
  // The first time, all of the card shows for a while, so that one knows what there is.
  if (mode === 'one') wake(6000);
} else {
  document.body.append(h('p', {class: 'nothing'}, 'There is no piece here yet. The list is made with node vj.mjs build.'));
}
})();
