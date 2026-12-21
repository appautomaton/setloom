/* SPDX-License-Identifier: AGPL-3.0-only */
import { Transport, formatTime, mountWaveform, bindKeyboard } from './transport.js';
import { makePlayer } from './indexed-mp3.js';
import { MultiSolo } from './multi-solo.js';

const SVG_NS = 'http://www.w3.org/2000/svg';

function svgIcon(doc, className, children) {
  const svg = doc.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('class', className);
  svg.setAttribute('width', '12');
  svg.setAttribute('height', '12');
  svg.setAttribute('viewBox', '0 0 12 12');
  svg.setAttribute('fill', 'currentColor');
  svg.setAttribute('aria-hidden', 'true');
  for (const [tag, attrs] of children) {
    const node = doc.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
    svg.appendChild(node);
  }
  return svg;
}

function el(doc, tag, attrs = {}, text = '') {
  const node = doc.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === false || v === null || v === undefined) continue;
    if (v === true) node.setAttribute(k, '');
    else node.setAttribute(k, String(v));
  }
  if (text) node.textContent = text;
  return node;
}

// Spectral bins store amplitude in percentage points, followed by color weights.
function binLevel(bin) {
  return Array.isArray(bin) ? (bin[0] || 0) / 100 : Math.abs(Number(bin) || 0);
}

function sameStems(a, b) {
  return a === b || (a?.length === b?.length && a.every((id, i) => id === b[i]));
}

function buildStemPreviewSvg(doc, rawBins) {
  const bins = Array.isArray(rawBins) ? rawBins : rawBins?.bins;
  if (!Array.isArray(bins) || !bins.length) return null;
  const barCount = 48;
  const width = 144;
  const height = 18;
  const svg = doc.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('class', 'sl-stem-preview');
  svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
  svg.setAttribute('preserveAspectRatio', 'none');
  svg.setAttribute('aria-hidden', 'true');

  const dParts = [];
  for (let i = 0; i < barCount; i++) {
    const a = Math.floor((i / barCount) * bins.length);
    const b = Math.max(a + 1, Math.floor(((i + 1) / barCount) * bins.length));
    let peak = 0;
    for (let k = a; k < b; k++) {
      const mag = binLevel(bins[k]);
      if (mag > peak) peak = mag;
    }
    if (peak < 0.015) continue;
    const h = Math.max(1.4, Math.min(1, peak) * (height - 2));
    const x = (i + 0.5) * (width / barCount);
    const y0 = (height - h) / 2;
    const y1 = y0 + h;
    dParts.push(`M${x.toFixed(1)} ${y0.toFixed(1)}V${y1.toFixed(1)}`);
  }
  const rail = doc.createElementNS(SVG_NS, 'line');
  rail.setAttribute('class', 'sl-stem-preview-rail');
  rail.setAttribute('x1', '0');
  rail.setAttribute('y1', String(height / 2));
  rail.setAttribute('x2', String(width));
  rail.setAttribute('y2', String(height / 2));
  svg.appendChild(rail);
  if (dParts.length) {
    const path = doc.createElementNS(SVG_NS, 'path');
    path.setAttribute('class', 'sl-stem-preview-bars');
    path.setAttribute('d', dParts.join(''));
    svg.appendChild(path);
  }
  return svg;
}

function combineWaveforms(arrays) {
  if (!arrays.length) return [];
  const len = arrays[0].length;
  if (!len || !arrays.every(a => Array.isArray(a) && a.length === len)) {
    return null;
  }
  const out = new Array(len);
  let peak = 0;
  for (let i = 0; i < len; i++) {
    let sumSq = 0;
    for (let j = 0; j < arrays.length; j++) {
      const v = binLevel(arrays[j][i]);
      sumSq += v * v;
    }
    const rms = Math.sqrt(sumSq);
    out[i] = rms;
    if (rms > peak) peak = rms;
  }
  if (peak > 1) {
    for (let i = 0; i < len; i++) out[i] = Number((out[i] / peak).toFixed(4));
  }
  return out;
}

/**
 * Mount a self-contained, accessible audio player inside ``container``.
 * Never autoplays and never mutates caller-owned ``session`` or option objects.
 */
function mountPlayer(container, session, options = {}) {
  if (!container || typeof container.appendChild !== 'function') {
    throw new TypeError('mountPlayer requires a DOM container element.');
  }
  if (!session || !Array.isArray(session.options) || !session.options.length) {
    throw new TypeError('mountPlayer requires a session with at least one audio option.');
  }

  const doc = container.ownerDocument || globalThis.document;
  const localSession = {
    ...session,
    options: session.options.map(option => ({...option})),
  };
  const optionList = localSession.options;
  const optionMap = new Map(optionList.map(opt => [opt.id, opt]));
  const passages = Array.isArray(options.passages)
    ? options.passages.map(p => ({...p}))
    : [];
  const showTitle = options.showTitle !== false;

  // Validate session & construct transport / optional MultiSolo BEFORE mutating host DOM.
  const defaultOpt = optionMap.get(localSession.default);
  if (!options.transport && !defaultOpt) {
    throw new Error('The default listening view is unavailable.');
  }

  let ownTransport = !options.transport;
  let audioEl = null;
  if (!options.transport) {
    audioEl = el(doc, 'audio', {
      class: 'sl-audio',
      preload: 'metadata',
      src: defaultOpt.path,
    });
  } else if (options.ownTransport === true) {
    ownTransport = true;
  }

  const baseTransport = options.transport
    || (options.indices
      ? makePlayer(audioEl, localSession, options.indices)
      : new Transport(localSession, audioEl));

  let multiSolo = null;
  if (options.multiSolo) {
    try {
      multiSolo = new MultiSolo(baseTransport, {
        ...options.multiSolo,
        ownTransport,
      });
    } catch (err) {
      if (ownTransport) baseTransport.destroy();
      throw err;
    }
  }
  const controller = multiSolo || baseTransport;

  const eligibleStems = multiSolo ? multiSolo.eligibleStems() : [];
  const eligibleIdSet = new Set(eligibleStems.map(s => s.id));
  const preparedViews = multiSolo
    ? optionList.filter(opt => !eligibleIdSet.has(opt.id))
    : optionList;
  const mixOpt = multiSolo ? optionMap.get(multiSolo.mixId) : null;

  const root = el(doc, 'section', {
    class: options.className ? `sl-player ${options.className}` : 'sl-player',
    role: 'region',
    'aria-label': options.ariaLabel || localSession.title || 'Audio player',
    tabindex: '-1',
  });
  if (options.theme === 'dark' || options.theme === 'light') {
    root.setAttribute('data-sl-theme', options.theme);
  }
  if (!showTitle) root.classList.add('is-embedded');

  // Optional title header (hidden when host page already provides a single H1).
  const header = el(doc, 'div', {class: 'sl-header', hidden: !showTitle});
  const titleEl = el(doc, 'p', {class: 'sl-title'}, localSession.title || 'Audio');
  header.appendChild(titleEl);

  // Control bar: Play/Pause, tabular clock, excerpt/layer badge, Loop, Mute, Volume.
  const controls = el(doc, 'div', {class: 'sl-controls'});
  const controlsLeft = el(doc, 'div', {class: 'sl-controls-primary'});

  const playBtn = el(doc, 'button', {
    type: 'button',
    class: 'sl-play',
    'aria-label': 'Play',
    'aria-pressed': 'false',
  });
  const playIcon = svgIcon(doc, 'sl-icon sl-icon-play', [['path', {d: 'M2.5 1.8L10.2 6L2.5 10.2V1.8Z'}]]);
  const pauseIcon = svgIcon(doc, 'sl-icon sl-icon-pause', [
    ['rect', {x: '2.2', y: '1.8', width: '2.6', height: '8.4', rx: '0.5'}],
    ['rect', {x: '7.2', y: '1.8', width: '2.6', height: '8.4', rx: '0.5'}],
  ]);
  pauseIcon.setAttribute('hidden', '');
  const playText = el(doc, 'span', {class: 'sl-play-text'}, 'Play');
  playBtn.appendChild(playIcon);
  playBtn.appendChild(pauseIcon);
  playBtn.appendChild(playText);

  const timeBlock = el(doc, 'div', {class: 'sl-time'});
  const clockEl = el(doc, 'span', {class: 'sl-clock'}, '0:00');
  const sepEl = el(doc, 'span', {class: 'sl-sep', 'aria-hidden': 'true'}, '/');
  const durationEl = el(doc, 'span', {class: 'sl-duration'}, '0:00');
  timeBlock.appendChild(clockEl);
  timeBlock.appendChild(sepEl);
  timeBlock.appendChild(durationEl);

  const boundsBadge = el(doc, 'span', {class: 'sl-bounds-badge', hidden: true});
  controlsLeft.appendChild(playBtn);
  controlsLeft.appendChild(timeBlock);
  controlsLeft.appendChild(boundsBadge);

  const util = el(doc, 'div', {class: 'sl-util'});
  const loopBtn = el(doc, 'button', {
    type: 'button',
    class: 'sl-btn sl-loop',
    'aria-pressed': 'false',
    hidden: passages.length === 0,
  }, 'Loop');
  const muteBtn = el(doc, 'button', {
    type: 'button',
    class: 'sl-btn sl-mute',
    'aria-label': 'Mute',
    'aria-pressed': 'false',
  }, 'Mute');
  const volumeInput = el(doc, 'input', {
    type: 'range',
    class: 'sl-volume',
    min: '0',
    max: '1',
    step: '0.01',
    value: '1',
    'aria-label': 'Volume',
  });
  util.appendChild(loopBtn);
  util.appendChild(muteBtn);
  util.appendChild(volumeInput);

  controls.appendChild(controlsLeft);
  controls.appendChild(util);

  // Full-width timeline / waveform strip beneath the control bar.
  const scrubWrap = el(doc, 'div', {class: 'sl-scrub-wrap'});
  const waveCanvas = el(doc, 'canvas', {
    class: 'sl-waveform',
    hidden: true,
    'aria-hidden': 'true',
  });
  const seekInput = el(doc, 'input', {
    type: 'range',
    class: 'sl-seek',
    min: '0',
    max: '1',
    step: '0.01',
    value: '0',
    'aria-label': 'Playback position',
  });
  scrubWrap.appendChild(waveCanvas);
  scrubWrap.appendChild(seekInput);

  // Listening options group (created once; never rebuilt on playback frames).
  const optionsGroup = el(doc, 'div', {
    class: 'sl-options',
    role: 'group',
    'aria-label': multiSolo ? 'Prepared views' : 'Listening options',
    hidden: preparedViews.length <= (multiSolo ? 0 : 1),
  });
  const optionButtons = new Map();
  for (const opt of preparedViews) {
    const btn = el(doc, 'button', {
      type: 'button',
      class: 'sl-option',
      'data-sl-option': opt.id,
      'aria-pressed': 'false',
    });
    const labelSpan = el(doc, 'span', {class: 'sl-option-label'}, opt.label);
    btn.appendChild(labelSpan);
    if (Number.isFinite(opt.offset) && opt.offset > 0 && Number.isFinite(opt.duration)) {
      const span = el(
        doc,
        'span',
        {class: 'sl-option-range'},
        `${formatTime(opt.offset)}–${formatTime(opt.offset + opt.duration)}`
      );
      btn.appendChild(span);
    }
    optionsGroup.appendChild(btn);
    optionButtons.set(opt.id, btn);
  }

  // Optional passages strip.
  const passagesGroup = el(doc, 'div', {
    class: 'sl-passages',
    role: 'group',
    'aria-label': 'Passages',
    hidden: passages.length === 0,
  });
  const passageRefs = [];
  for (const passage of passages) {
    const btn = el(doc, 'button', {
      type: 'button',
      class: 'sl-passage',
      'aria-pressed': 'false',
    });
    btn.appendChild(el(doc, 'span', {class: 'sl-passage-name'}, passage.name));
    btn.appendChild(
      el(doc, 'span', {class: 'sl-passage-range'}, `${formatTime(passage.start)}–${formatTime(passage.end)}`)
    );
    passagesGroup.appendChild(btn);
    passageRefs.push({passage, btn});
  }

  // Optional individual stem rows beneath the timeline (flat or author-grouped).
  const stemsSection = el(doc, 'div', {
    class: 'sl-stems',
    hidden: !multiSolo,
  });
  const stemsHead = el(doc, 'div', {class: 'sl-stems-head'});
  const stemsHeadingWrap = el(doc, 'div', {class: 'sl-stems-heading'});
  const stemsTitle = el(doc, 'span', {class: 'sl-stems-title'}, 'Stems');
  const stemsMeta = el(doc, 'span', {class: 'sl-stems-meta'}, '');
  stemsHeadingWrap.appendChild(stemsTitle);
  stemsHeadingWrap.appendChild(stemsMeta);

  const returnMixBtn = el(doc, 'button', {
    type: 'button',
    class: 'sl-btn sl-return-mix',
    'aria-label': `Return to ${mixOpt?.label || 'prepared mix'}`,
    hidden: true,
  }, mixOpt?.label ? `Return to ${mixOpt.label}` : 'Full mix');
  stemsHead.appendChild(stemsHeadingWrap);
  stemsHead.appendChild(returnMixBtn);

  const stemsList = el(doc, 'div', {
    class: 'sl-stems-list',
    role: 'group',
    'aria-label': 'Selectable stems',
  });
  const stemButtons = new Map();

  if (multiSolo) {
    const hasGroups = eligibleStems.some(s => Boolean(s.group));
    const groupOrder = [];
    const groupMap = new Map();
    for (const stem of eligibleStems) {
      const key = hasGroups ? stem.group : '';
      if (!groupMap.has(key)) {
        groupMap.set(key, []);
        groupOrder.push(key);
      }
      groupMap.get(key).push(stem);
    }

    const waveformMap = options.waveforms && typeof options.waveforms === 'object'
      ? options.waveforms
      : null;

    for (const groupName of groupOrder) {
      const containerEl = hasGroups && groupName
        ? el(doc, 'div', {class: 'sl-stem-group', role: 'group', 'aria-label': groupName})
        : stemsList;
      if (hasGroups && groupName) {
        containerEl.appendChild(el(doc, 'p', {class: 'sl-stem-group-label'}, groupName));
        stemsList.appendChild(containerEl);
      }
      for (const stem of groupMap.get(groupName)) {
        const row = el(doc, 'div', {class: 'sl-stem-row', 'data-sl-stem-row': stem.id});
        const btn = el(doc, 'button', {
          type: 'button',
          class: 'sl-stem-btn',
          'data-sl-stem': stem.id,
          'aria-pressed': 'false',
        });
        const info = el(doc, 'span', {class: 'sl-stem-info'});
        info.appendChild(el(doc, 'span', {class: 'sl-stem-name'}, stem.label));
        if (stem.role) {
          info.appendChild(el(doc, 'span', {class: 'sl-stem-role'}, stem.role));
        }
        btn.appendChild(info);

        const preview = waveformMap && waveformMap[stem.id]
          ? buildStemPreviewSvg(doc, waveformMap[stem.id])
          : null;
        if (preview) {
          btn.classList.add('has-preview');
          btn.appendChild(preview);
        }

        const pill = el(doc, 'span', {class: 'sl-stem-state'}, 'Solo');
        btn.appendChild(pill);
        row.appendChild(btn);
        containerEl.appendChild(row);
        stemButtons.set(stem.id, {row, btn, pill, stem});
      }
    }

    stemsSection.appendChild(stemsHead);
    stemsSection.appendChild(stemsList);
  }

  const statusEl = el(doc, 'p', {
    class: 'sl-status',
    role: 'status',
    'aria-live': 'polite',
    hidden: true,
  });

  if (showTitle) root.appendChild(header);
  root.appendChild(controls);
  root.appendChild(scrubWrap);
  if (preparedViews.length > (multiSolo ? 0 : 1)) root.appendChild(optionsGroup);
  if (passages.length > 0) root.appendChild(passagesGroup);
  if (multiSolo) root.appendChild(stemsSection);
  root.appendChild(statusEl);
  let nativeControls;
  if (audioEl) {
    if (options.showNativeAudio) {
      audioEl.setAttribute('controls', '');
      const details = el(doc, 'details', {class: 'sl-native'});
      nativeControls = details;
      details.appendChild(el(doc, 'summary', {}, 'Audio element'));
      details.appendChild(audioEl);
      root.appendChild(details);
    } else {
      audioEl.setAttribute('hidden', '');
      root.appendChild(audioEl);
    }
  }

  container.appendChild(root);

  let activePassage = null;
  let destroyed = false;
  let userError = '';

  const showError = err => {
    userError = err?.message || String(err);
    statusEl.textContent = userError;
    statusEl.hidden = false;
    root.classList?.add?.('has-error');
  };

  const guarded = fn => {
    userError = '';
    try {
      return Promise.resolve(fn()).catch(err => {
        showError(err);
        return false;
      });
    } catch (err) {
      showError(err);
      return Promise.resolve(false);
    }
  };

  const toggleLoop = () => {
    const state = controller.state();
    if (state.loop) {
      controller.setLoop(null);
      return;
    }
    const now = controller.now();
    const target = passages.find(p => now >= p.start && now < p.end)
      || activePassage
      || passages[0]
      || {start: state.bounds[0], end: state.bounds[1]};
    if (target && target.end > target.start) {
      activePassage = target;
      controller.setLoop({start: target.start, end: target.end});
    }
  };

  const applyMuted = next => {
    if (typeof controller.setMuted === 'function') {
      controller.setMuted(next);
      return;
    }
    controller.muted = next;
    if (controller.media) controller.media.muted = next;
    controller.emit();
  };

  const cleanups = [];
  const on = (target, type, fn) => {
    target.addEventListener(type, fn);
    cleanups.push(() => target.removeEventListener(type, fn));
  };

  on(playBtn, 'click', () => guarded(() => controller.toggle()));
  on(seekInput, 'input', () => {
    const next = Number(seekInput.value);
    if (Number.isFinite(next)) controller.seek(next);
  });
  on(loopBtn, 'click', () => guarded(toggleLoop));
  on(muteBtn, 'click', () => {
    const st = controller.state();
    if (st.muted || st.volume === 0) {
      applyMuted(false);
      if (st.volume === 0) controller.setVolume(0.8);
    } else {
      applyMuted(true);
    }
  });
  on(volumeInput, 'input', () => {
    const next = Number(volumeInput.value);
    if (!Number.isFinite(next)) return;
    if (controller.state().muted) applyMuted(false);
    controller.setVolume(next);
  });

  for (const [id, btn] of optionButtons.entries()) {
    on(btn, 'click', () => guarded(() => controller.select(id)));
  }

  for (const {passage, btn} of passageRefs) {
    on(btn, 'click', () => {
      userError = '';
      activePassage = passage;
      if (controller.state().loop) {
        controller.setLoop({start: passage.start, end: passage.end});
      }
      controller.seek(passage.start);
    });
  }

  let pointedStem = null;
  if (multiSolo) {
    on(returnMixBtn, 'click', () => guarded(() => multiSolo.returnToMix()));
    for (const [id, {btn}] of stemButtons.entries()) {
      on(btn, 'click', () => guarded(() => multiSolo.toggleStem(id)));
      if (options.keyboard === false) continue;
      // A list scrolling underneath a stationary pointer must not choose a new stem.
      on(btn, 'pointermove', event => {
        if (event.pointerType === 'mouse') pointedStem = id;
      });
      on(btn, 'pointerleave', () => { if (pointedStem === id) pointedStem = null; });
      on(btn, 'focus', () => { pointedStem = null; });
      btn.setAttribute('aria-keyshortcuts', 'S');
    }
  }

  // Optional waveform overlay backed by the shared mountWaveform primitive.
  let waveformMount = null;
  if (options.waveforms) {
    const sessionDuration = Math.max(
      ...optionList.map(opt => (opt.offset || 0) + (opt.duration || 0)),
      0.001
    );
    // Retain only the current selection's envelope, even for a large stem library.
    let combinedIds;
    let combinedBins;
    const getBins = typeof options.waveforms === 'function'
      ? options.waveforms
      : state => {
        if (state.mode === 'multi' && Array.isArray(state.activeStems) && state.activeStems.length) {
          if (!sameStems(combinedIds, state.activeStems)) {
            combinedIds = state.activeStems;
            const tracks = combinedIds.map(id => options.waveforms[id]);
            const arrays = tracks.map(track => Array.isArray(track) ? track : track?.bins);
            combinedBins = arrays.every(Boolean) ? combineWaveforms(arrays) : null;
          }
          return combinedBins || options.waveforms[localSession.default] || [];
        }
        return options.waveforms[state.option] || options.waveforms[localSession.default] || [];
      };
    waveCanvas.hidden = false;
    scrubWrap.classList.add('has-waveform');
    // Passage names are already interactive buttons below this waveform.
    waveformMount = mountWaveform(waveCanvas, controller, getBins, {
      getDuration: () => sessionDuration,
      getViewRange: () => controller.state().bounds,
    });
  }

  // Optional keyboard shortcuts scoped to the mounted player root.
  let unbindKeys = null;
  if (options.keyboard !== false) {
    const keyTarget = options.keyboardTarget || root;
    const digitPool = preparedViews.length > 1 ? preparedViews : optionList;
    unbindKeys = bindKeyboard(controller, keyTarget, {
      onToggleLoop: passages.length ? toggleLoop : null,
      onFullMix: multiSolo ? () => void guarded(() => multiSolo.returnToMix()) : null,
      onToggleStem: multiSolo ? () => {
        const id = pointedStem ?? doc.activeElement?.getAttribute?.('data-sl-stem');
        if (!stemButtons.has(id) || (!pointedStem && stemButtons.get(id).btn !== doc.activeElement)) {
          return false;
        }
        void guarded(() => multiSolo.toggleStem(id));
        return true;
      } : null,
      onDigit: digitPool.length > 1
        ? idx => {
          const opt = digitPool[idx];
          if (opt) void guarded(() => controller.select(opt.id));
        }
        : null,
    });
  }

  let previous;
  const unsubscribe = controller.subscribe(state => {
    if (destroyed) return;
    const last = previous;
    previous = state;
    const [start, end] = state.bounds;
    const activeStems = state.activeStems || [];
    const selectionChanged = !last || last.option !== state.option || last.mode !== state.mode
      || !sameStems(last.activeStems || [], activeStems);
    const boundsChanged = !last || last.bounds[0] !== start || last.bounds[1] !== end;

    // A playback frame usually changes only the slider position.
    if (boundsChanged) {
      seekInput.min = String(start);
      seekInput.max = String(end);
      durationEl.textContent = formatTime(end);
    }
    seekInput.value = String(state.position);
    if (boundsChanged || Math.floor(last.position) !== Math.floor(state.position)) {
      const time = formatTime(state.position);
      clockEl.textContent = time;
      seekInput.setAttribute('aria-valuetext', `${time} of ${formatTime(end)}`);
    }
    if (!last || last.wanted !== state.wanted) {
      const label = state.wanted ? 'Pause' : 'Play';
      playBtn.setAttribute('aria-pressed', String(state.wanted));
      playBtn.setAttribute('aria-label', label);
      playIcon.toggleAttribute('hidden', state.wanted);
      pauseIcon.toggleAttribute('hidden', !state.wanted);
      playText.textContent = label;
    }
    if (selectionChanged || boundsChanged) {
      const isMulti = state.mode === 'multi';
      if (nativeControls) nativeControls.hidden = isMulti;
      boundsBadge.hidden = !isMulti && start === 0;
      if (!boundsBadge.hidden) {
        boundsBadge.textContent = isMulti
          ? `${activeStems.length} stems`
          : `Excerpt ${formatTime(start)}–${formatTime(end)}`;
      }
      for (const [id, btn] of optionButtons) {
        const selected = !isMulti && id === state.option;
        btn.setAttribute('aria-pressed', String(selected));
        btn.classList.toggle('is-active', selected);
      }
    }
    if (!last || last.muted !== state.muted || last.volume !== state.volume) {
      const mutedNow = state.muted || state.volume === 0;
      muteBtn.setAttribute('aria-pressed', String(mutedNow));
      muteBtn.setAttribute('aria-label', mutedNow ? 'Unmute' : 'Mute');
      muteBtn.textContent = mutedNow ? 'Muted' : 'Mute';
      volumeInput.value = String(mutedNow ? 0 : state.volume);
    }
    const loopChanged = !last || last.loop?.start !== state.loop?.start || last.loop?.end !== state.loop?.end;
    if (loopChanged) {
      const hasLoop = Boolean(state.loop);
      loopBtn.hidden = !hasLoop && passages.length === 0;
      loopBtn.setAttribute('aria-pressed', String(hasLoop));
      loopBtn.textContent = hasLoop ? 'Looping' : 'Loop';
    }

    if (multiSolo && selectionChanged) {
      const activeStemSet = new Set(activeStems);
      const atCap = activeStems.length >= multiSolo.maxActive;
      const hasAnyStem = activeStems.length > 0;
      const isMulti = state.mode === 'multi';
      returnMixBtn.hidden = !hasAnyStem;
      stemsMeta.textContent = isMulti
        ? `${activeStems.length} of ${multiSolo.maxActive} layered`
        : hasAnyStem
          ? '1 solo · select more to layer'
          : `Select up to ${multiSolo.maxActive} to layer`;

      for (const [id, {row, btn, pill}] of stemButtons.entries()) {
        const selected = activeStemSet.has(id);
        const capped = !selected && atCap;
        btn.setAttribute('aria-pressed', String(selected));
        if (capped) btn.setAttribute('aria-disabled', 'true');
        else btn.removeAttribute('aria-disabled');
        row.classList?.toggle?.('is-active', selected);
        row.classList?.toggle?.('is-dimmed', hasAnyStem && !selected);
        row.classList?.toggle?.('is-capped', capped);
        pill.textContent = selected
          ? (isMulti ? 'Active' : 'Solo')
          : (capped ? `Max ${multiSolo.maxActive}` : (hasAnyStem ? '+ Layer' : 'Solo'));
      }
    }

    for (const {passage, btn} of passageRefs) {
      const current = state.position >= passage.start && state.position < passage.end;
      if (loopChanged) {
        const looped = state.loop?.start === passage.start && state.loop?.end === passage.end;
        btn.setAttribute('aria-pressed', String(looped));
      }
      if (last && current === (last.position >= passage.start && last.position < passage.end)) continue;
      if (current) btn.setAttribute('aria-current', 'true');
      else btn.removeAttribute('aria-current');
      btn.classList?.toggle?.('is-current', current);
    }

    if ((last && !last.playing && state.playing) || (last && selectionChanged) || state.loading || state.error) {
      userError = '';
    }
    const message = state.error || userError || (state.loading ? `Loading ${state.label}…` : '');
    if (statusEl.textContent !== message) {
      statusEl.textContent = message;
      statusEl.hidden = !message;
    }
    root.classList?.toggle?.('is-playing', state.playing);
    root.classList?.toggle?.('is-loading', state.loading);
    root.classList?.toggle?.('is-multi-solo', state.mode === 'multi');
    root.classList?.toggle?.('has-error', Boolean(state.error || userError));
  });

  return {
    transport: controller,
    multiSolo,
    element: root,
    select: id => controller.select(id),
    play: () => controller.play(),
    pause: () => controller.pause(),
    seek: (time, opts) => controller.seek(time, opts),
    setLoop: range => controller.setLoop(range),
    redraw: () => { if (!destroyed) waveformMount?.redraw(); },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      unsubscribe();
      waveformMount?.destroy?.();
      unbindKeys?.();
      for (const fn of cleanups) fn();
      cleanups.length = 0;
      if (multiSolo) multiSolo.destroy();
      else if (ownTransport) baseTransport.destroy();
      root.remove();
    },
  };
}

export { mountPlayer };
