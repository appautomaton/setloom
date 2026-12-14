/* SPDX-License-Identifier: AGPL-3.0-only */
'use strict';
(() => {
  const $ = id => document.getElementById(id);
  const payload = SetloomAudition.read();
  const view = payload.presentation || {};
  const audioEl = $('audition-audio');
  const transport = new SetloomAudition.Transport(payload.session, audioEl);
  const fmt = SetloomAudition.formatTime;

  SetloomAudition.bindDownloads(payload.exports || {});

  const guarded = fn => {
    try {
      Promise.resolve(fn()).catch(err => { $('status').textContent = err.message; });
    } catch (err) {
      $('status').textContent = err.message;
    }
  };

  if (view.eyebrow) $('eyebrow').textContent = view.eyebrow;
  if (view.subtitle) {
    $('subtitle').textContent = view.subtitle;
    $('subtitle').hidden = false;
  }
  const hasMeta = Array.isArray(view.meta) && view.meta.length > 0;
  if (hasMeta) {
    for (const item of view.meta) {
      const li = document.createElement('li');
      li.textContent = item;
      $('meta').appendChild(li);
    }
    $('meta').hidden = false;
  }
  if (view.verdict || view.question) {
    if (view.verdict) { $('verdict').textContent = view.verdict; $('verdict').hidden = false; }
    if (view.question) { $('question').textContent = view.question; $('question').hidden = false; }
    $('brief').hidden = false;
  }
  if (hasMeta || view.verdict || view.question) {
    $('masthead-specs').hidden = false;
  }

  const score = view.score || null;
  const bpm = Number(view.bpm || score?.bpm) || 0;
  const gridOrigin = Number(view.grid_origin_seconds ?? score?.grid_origin_seconds) || 0;
  if (bpm > 0) $('bar-beat').hidden = false;

  const showHoverTime = seconds => {
    if (seconds === null || !Number.isFinite(seconds)) {
      $('hover-clock').hidden = true;
      return;
    }
    const barInfo = bpm > 0 ? ` · ${SetloomAudition.formatBarBeat(seconds, bpm, gridOrigin)}` : '';
    $('hover-clock').textContent = `→ ${fmt(seconds)}${barInfo}`;
    $('hover-clock').hidden = false;
  };

  const encodeRelPath = rel => String(rel).split('/').map(encodeURIComponent).join('/');
  const passages = view.passages || view.sections || [];
  let activePassage = null;
  const totalDuration = () => view.duration_seconds || transport.state().bounds[1] || 1;
  const passageItems = [];

  // Score inspection setup (decoupled from audio selection)
  const scoreParts = score?.parts || [];
  let inspectedPart = scoreParts[0] || null;
  let rollMount = null;

  const selectScorePart = partId => {
    const found = scoreParts.find(p => p.id === partId);
    if (!found) return;
    inspectedPart = found;
    $('score-part').value = found.id;
    $('score-part-title').textContent = found.name;
    if (found.guide) {
      $('score-guide').textContent = found.guide;
      $('score-guide').hidden = false;
    } else {
      $('score-guide').hidden = true;
    }
    if (found.midi) {
      $('score-midi-link').href = encodeRelPath(found.midi);
      $('score-midi-link').download = found.midi.split('/').at(-1);
      $('score-midi-link').hidden = false;
    } else {
      $('score-midi-link').hidden = true;
    }
    $('note-detail').textContent = 'Click a note capsule to inspect pitch, timing and velocity.';
    rollMount?.redraw();
  };

  if (scoreParts.length) {
    $('score-panel').hidden = false;
    if (view.scoreOpen) $('score-panel').open = true;
    for (const part of scoreParts) {
      const opt = document.createElement('option');
      opt.value = part.id;
      opt.textContent = `${part.name} (${(part.notes || []).length})`;
      $('score-part').appendChild(opt);
    }
    $('score-part').addEventListener('change', e => selectScorePart(e.target.value));
    $('score-zoom').addEventListener('change', () => rollMount?.redraw());
    $('score-panel').addEventListener('toggle', () => rollMount?.redraw());
    rollMount = SetloomAudition.mountPianoRoll(
      $('piano-roll'),
      transport,
      () => inspectedPart ? {
        ...inspectedPart,
        bpm: bpm || 120,
        gridOrigin,
        duration: score?.duration_seconds || totalDuration(),
      } : null,
      {
        isOpen: () => $('score-panel').open,
        getWindowSeconds: () => Number($('score-zoom').value) || 16,
        onSelectNote: hit => {
          const label = inspectedPart?.kind === 'drum' ? `Trigger ${hit.pitch}`
            : inspectedPart?.kind === 'noise' ? `Region (${hit.pitch})` : `${hit.name} (MIDI ${hit.pitch})`;
          $('note-detail').textContent =
            `${label} · ${hit.start.toFixed(3)}–${hit.end.toFixed(3)} s (${hit.duration.toFixed(3)} s) · velocity ${hit.velocity}`;
        },
      }
    );
    selectScorePart(scoreParts[0].id);
  }

  // Edition & Spectral Console
  const editions = Array.isArray(view.editions) ? view.editions : [];
  const parts = Array.isArray(view.parts) ? view.parts : [];
  const versionStackMode = editions.length > 0 && parts.length === 0 && editions.some(e => e.spectral);
  const hasConsole = (editions.length > 0 && parts.length > 0) || versionStackMode;

  const matrix = editions.length > 0 ? new SetloomAudition.EditionMatrix(transport, {
    editions,
    parts,
  }) : null;

  let previousEdition = editions.find(e => e.id !== matrix?.edition)?.id || null;
  const switchEdition = edId => {
    if (!matrix || edId === matrix.edition) return;
    const prior = matrix.edition;
    guarded(async () => {
      if (await matrix.selectEdition(edId)) {
        previousEdition = prior;
      }
    });
  };

  const flipAB = () => {
    if (!matrix || editions.length <= 1) return;
    const fallback = editions.find(e => e.id !== matrix.edition && matrix.available(e.id, matrix.solo))?.id;
    const target = (previousEdition && previousEdition !== matrix.edition && matrix.available(previousEdition, matrix.solo))
      ? previousEdition : fallback;
    if (target) switchEdition(target);
  };

  if (matrix && editions.length > 1) {
    $('ab-btn').hidden = false;
    $('ab-btn').addEventListener('click', flipAB);
  }

  const coveredIds = new Set();
  if (matrix) {
    for (const ed of editions) if (ed.mixOption) coveredIds.add(ed.mixOption);
    for (const p of parts) for (const id of Object.values(p.options || {})) if (id) coveredIds.add(id);
  }

  let hoveredItem = null;
  let stemConsoleMount = null;
  const rowRefs = [];

  // Keep the same click target from pointerdown to pointerup across playback frames.
  const editionButtons = [];
  if (matrix && editions.length > 1) {
    $('editions').hidden = false;
    editions.forEach((ed, i) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      if (i < 9) {
        const key = document.createElement('span');
        key.className = 'ed-key';
        key.textContent = String(i + 1);
        btn.appendChild(key);
      }
      btn.appendChild(document.createTextNode(ed.label));
      btn.addEventListener('click', () => switchEdition(ed.id));
      $('editions').appendChild(btn);
      editionButtons.push({ed, btn});
    });
  }

  const syncEditionsSwitcher = () => {
    for (const {ed, btn} of editionButtons) {
      btn.disabled = !matrix.available(ed.id, matrix.solo);
      btn.title = btn.disabled && matrix.solo ? `Selected solo has no counterpart in ${ed.label}` : '';
      btn.setAttribute('aria-pressed', String(matrix.edition === ed.id));
    }
    const anyAlter = editions.some(e => e.id !== matrix.edition && matrix.available(e.id, matrix.solo));
    $('ab-btn').disabled = !anyAlter;
  };

  const defaultConsoleHint = () => {
    if (!matrix) return '';
    if (versionStackMode) {
      const cur = editions.find(e => e.id === matrix.edition);
      return cur?.note || 'Comparing versions on a shared timeline · click any version lane (or press 1–9 / A) to switch seamlessly.';
    }
    const hasSolos = parts.some(p => Object.values(p.options || {}).some(Boolean));
    if (matrix.solo) {
      const p = parts.find(x => x.id === matrix.solo);
      return p ? `Soloing ${p.name}${p.role ? ' — ' + p.role : ''} · press M for Full mix` : '';
    }
    return hasSolos
      ? 'Full mix active · click a track name to solo, or click/drag inside any spectral lane to seek.'
      : 'Full mix active · spectral lanes show register & arrangement activity; click/drag to seek.';
  };

  const updateStemContext = () => {
    if (!hasConsole) return;
    $('stem-context').textContent = hoveredItem || defaultConsoleHint();
  };

  const syncConsoleState = () => {
    syncEditionsSwitcher();
    if (!hasConsole || !matrix) return;

    const anySolosInSong = parts.some(p => Object.values(p.options || {}).some(Boolean));
    $('full-mix-btn').hidden = !anySolosInSong;
    $('full-mix-btn').setAttribute('aria-pressed', String(matrix.solo === null));
    $('full-mix-btn').disabled = !matrix.available(matrix.edition, null);

    for (const ref of rowRefs) {
      if (ref.kind === 'edition') {
        const active = matrix.edition === ref.ed.id;
        ref.row.classList.toggle('is-solo', active);
        ref.row.classList.toggle('is-muted-by-solo', !active);
        ref.selectBtn.setAttribute('aria-pressed', String(active));
        ref.pill.textContent = active ? 'ACTIVE' : 'Switch';
      } else {
        const {part, row, selectBtn, pill} = ref;
        const isSolo = matrix.solo === part.id;
        const hasAnyAudio = Object.values(part.options || {}).some(Boolean);
        const avail = hasAnyAudio && matrix.available(matrix.edition, part.id);
        row.classList.toggle('is-solo', isSolo);
        row.classList.toggle('is-muted-by-solo', Boolean(matrix.solo && !isSolo));
        if (hasAnyAudio) {
          selectBtn.disabled = !avail;
          selectBtn.setAttribute('aria-pressed', String(isSolo));
          pill.textContent = isSolo ? 'SOLO' : avail ? 'Solo' : (part.unavailableLabel || '—');
        } else {
          selectBtn.disabled = false;
          pill.textContent = scoreParts.some(sp => sp.id === part.id) ? 'MIDI' : '';
        }
      }
    }
    updateStemContext();
    stemConsoleMount?.redraw();
  };

  if (hasConsole && matrix) {
    $('matrix-section').hidden = false;
    $('console-heading').textContent = versionStackMode ? 'Version Comparison' : 'Spectral Stems';
    $('full-mix-btn').addEventListener('click', () => guarded(() => matrix.toggleSolo(null)));

    const laneSpecs = [];
    if (versionStackMode) {
      editions.forEach((ed, idx) => {
        const row = document.createElement('div');
        row.className = 'stem-row';
        const noteText = `${String(idx + 1).padStart(2, '0')} ${ed.label}${ed.note ? ' — ' + ed.note : ''}`;
        row.addEventListener('pointerenter', () => { hoveredItem = noteText; updateStemContext(); });
        row.addEventListener('pointerleave', () => { if (hoveredItem === noteText) { hoveredItem = null; updateStemContext(); } });

        const strip = document.createElement('div');
        strip.className = 'stem-strip';
        const selectBtn = document.createElement('button');
        selectBtn.type = 'button';
        selectBtn.className = 'stem-select';
        const num = document.createElement('span');
        num.className = 'stem-num';
        num.textContent = String(idx + 1).padStart(2, '0');
        const title = document.createElement('span');
        title.className = 'stem-title';
        title.textContent = ed.label;
        const pill = document.createElement('span');
        pill.className = 'stem-pill';
        selectBtn.append(num, title, pill);
        selectBtn.addEventListener('click', () => switchEdition(ed.id));
        strip.appendChild(selectBtn);

        const laneWrap = document.createElement('div');
        laneWrap.className = 'stem-lane-wrap';
        const canvas = document.createElement('canvas');
        canvas.className = 'stem-lane-canvas';
        canvas.addEventListener('dblclick', () => switchEdition(ed.id));
        laneWrap.appendChild(canvas);

        row.append(strip, laneWrap);
        $('stems-console').appendChild(row);
        rowRefs.push({kind: 'edition', ed, row, selectBtn, pill});
        laneSpecs.push({
          canvas,
          getBins: () => Array.isArray(ed.spectral) ? ed.spectral : (ed.spectral?.bins || []),
          isAvailable: () => matrix.available(ed.id, null),
          isAudible: () => matrix.edition === ed.id,
        });
      });
    } else {
      parts.forEach((part, idx) => {
        const row = document.createElement('div');
        row.className = 'stem-row';
        const noteText = `${String(idx + 1).padStart(2, '0')} ${part.name}${part.role ? ' — ' + part.role : ''}`;
        row.addEventListener('pointerenter', () => { hoveredItem = noteText; updateStemContext(); });
        row.addEventListener('pointerleave', () => { if (hoveredItem === noteText) { hoveredItem = null; updateStemContext(); } });

        const strip = document.createElement('div');
        strip.className = 'stem-strip';

        const selectBtn = document.createElement('button');
        selectBtn.type = 'button';
        selectBtn.className = 'stem-select';
        const num = document.createElement('span');
        num.className = 'stem-num';
        num.textContent = String(idx + 1).padStart(2, '0');
        const title = document.createElement('span');
        title.className = 'stem-title';
        title.textContent = part.name;
        selectBtn.append(num, title);

        if (part.change) {
          const delta = document.createElement('span');
          delta.className = 'stem-delta';
          delta.textContent = part.change;
          selectBtn.appendChild(delta);
        }

        const pill = document.createElement('span');
        pill.className = 'stem-pill';
        selectBtn.appendChild(pill);

        const hasAnyAudio = Object.values(part.options || {}).some(Boolean);
        const hasScore = scoreParts.some(sp => sp.id === part.id);
        selectBtn.addEventListener('click', () => {
          if (hasAnyAudio) {
            if (hasScore) selectScorePart(part.id);
            guarded(() => matrix.toggleSolo(part.id));
          } else if (hasScore) {
            $('score-panel').open = true;
            selectScorePart(part.id);
            $('score-panel').scrollIntoView?.({behavior: 'smooth', block: 'nearest'});
          }
        });
        strip.appendChild(selectBtn);

        if (hasAnyAudio && hasScore) {
          const midiBtn = document.createElement('button');
          midiBtn.type = 'button';
          midiBtn.className = 'stem-midi-btn';
          midiBtn.textContent = 'MIDI';
          midiBtn.title = `Inspect ${part.name} MIDI`;
          midiBtn.addEventListener('click', () => {
            $('score-panel').open = true;
            selectScorePart(part.id);
            $('score-panel').scrollIntoView?.({behavior: 'smooth', block: 'nearest'});
          });
          strip.appendChild(midiBtn);
        }

        const laneWrap = document.createElement('div');
        laneWrap.className = 'stem-lane-wrap';
        const canvas = document.createElement('canvas');
        canvas.className = 'stem-lane-canvas';
        laneWrap.appendChild(canvas);
        if (hasAnyAudio) {
          canvas.addEventListener('dblclick', () => {
            if (matrix.available(matrix.edition, part.id)) {
              guarded(() => matrix.toggleSolo(part.id));
            }
          });
        }

        row.append(strip, laneWrap);
        $('stems-console').appendChild(row);
        rowRefs.push({kind: 'part', part, row, selectBtn, pill});

        laneSpecs.push({
          canvas,
          getBins: () => {
            if (part.spectralByEdition?.[matrix.edition]) {
              return part.spectralByEdition[matrix.edition].bins || part.spectralByEdition[matrix.edition];
            }
            const spec = part.spectral;
            return Array.isArray(spec) ? spec : (spec?.bins || []);
          },
          isAvailable: () => !hasAnyAudio || matrix.available(matrix.edition, part.id) || Boolean(part.spectral || part.spectralByEdition?.[matrix.edition]),
          isAudible: () => !matrix.solo || matrix.solo === part.id,
        });
      });
    }

    const dur = totalDuration();
    for (const frac of [0, 0.25, 0.5, 0.75, 1]) {
      const tick = document.createElement('span');
      tick.textContent = fmt(frac === 1 ? Math.round(dur) : dur * frac);
      $('stems-ruler').appendChild(tick);
    }

    stemConsoleMount = SetloomAudition.mountStemConsole(laneSpecs, transport, {
      getDuration: totalDuration,
      getSections: () => passages,
      onHoverTime: showHoverTime,
    });
  }

  const extraOptions = payload.session.options.filter(opt => !coveredIds.has(opt.id));
  if (extraOptions.length) {
    for (const option of extraOptions) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'view-btn';
      button.textContent = option.label;
      button.dataset.option = option.id;
      button.addEventListener('click', () => guarded(() => transport.select(option.id)));
      $('options').appendChild(button);
    }
  } else {
    $('options').hidden = true;
  }

  // Architectural Passages Strip with live progress fill
  const toggleLoop = () => {
    if (transport.state().loop) {
      transport.setLoop(null);
      for (const item of passageItems) item.btn.classList.remove('active');
      return;
    }
    const now = transport.now();
    const chosen = passages.find(s => now >= s.start && now < s.end)
      || activePassage
      || (passages[0] ?? {start: transport.state().bounds[0], end: transport.state().bounds[1]});
    activePassage = chosen;
    for (const item of passageItems) item.btn.classList.toggle('active', item.sec === chosen);
    transport.setLoop({start: chosen.start, end: chosen.end});
  };

  if (passages.length) {
    $('passages-section').hidden = false;
    $('loop-btn').hidden = false;
    passages.forEach((sec, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'passage-tab';

      const top = document.createElement('span');
      top.className = 'passage-top';
      const num = document.createElement('span');
      num.textContent = String(idx + 1).padStart(2, '0');
      const range = document.createElement('span');
      range.textContent = `${fmt(sec.start)}–${fmt(sec.end)}`;
      top.append(num, range);

      const name = document.createElement('span');
      name.className = 'passage-name';
      name.textContent = sec.name || sec.label;

      const fill = document.createElement('span');
      fill.className = 'passage-fill';

      btn.append(top, name, fill);
      btn.addEventListener('click', () => {
        activePassage = sec;
        for (const item of passageItems) item.btn.classList.toggle('active', item.btn === btn);
        if (sec.part && scoreParts.some(sp => sp.id === sec.part)) selectScorePart(sec.part);
        if (transport.state().loop) transport.setLoop({start: sec.start, end: sec.end});
        transport.seek(sec.start);
      });
      $('passages').appendChild(btn);
      passageItems.push({sec, btn, fill});
    });
  } else if (view.allowLoop) {
    $('loop-btn').hidden = false;
  }
  $('loop-btn').addEventListener('click', toggleLoop);

  // Master RGB spectral or scalar waveform timeline
  const hasWaveforms = Boolean(view.spectralWaveform)
    || Boolean(view.spectralWaveforms && Object.keys(view.spectralWaveforms).length > 0)
    || (Array.isArray(view.waveform) && view.waveform.length > 0)
    || (view.waveforms && Object.keys(view.waveforms).length > 0);
  if (hasWaveforms) {
    $('waveform-wrap').hidden = false;
    $('seek').classList.add('has-waveform');
    SetloomAudition.mountWaveform(
      $('waveform'),
      transport,
      state => {
        const mixOpt = matrix ? matrix.optionFor(matrix.edition, null) : null;
        return view.spectralWaveforms?.[state.option]
          || (mixOpt ? view.spectralWaveforms?.[mixOpt] : null)
          || view.spectralWaveform
          || view.waveforms?.[state.option]
          || (mixOpt ? view.waveforms?.[mixOpt] : null)
          || view.waveform
          || [];
      },
      {
        getDuration: totalDuration,
        getSections: () => passages,
        onHoverTime: showHoverTime,
      }
    );
  }

  // Downloads & subtle keyboard shortcut bar
  const downloads = view.downloads || [];
  const shortcutHints = ['Space Play/Pause', '←/→ 5s'];
  if (editions.length > 1) shortcutHints.push(`1–${Math.min(9, editions.length)} Version`, 'A Flip A/B');
  if (passages.length || view.allowLoop) shortcutHints.push('L Loop');
  if (parts.some(p => Object.values(p.options || {}).some(Boolean))) shortcutHints.push('M Full mix');

  if (downloads.length || view.footnote || hasConsole || passages.length) {
    $('downloads-section').hidden = false;
    for (const item of downloads) {
      const a = document.createElement('a');
      a.className = 'download-chip';
      const href = item.href || item.path;
      a.href = encodeRelPath(href);
      if (!item.href && !href.endsWith('.html')) {
        a.download = item.filename || href.split('/').at(-1);
      }
      a.textContent = item.label;
      $('downloads').appendChild(a);
    }
    $('shortcuts').textContent = shortcutHints.join('  ·  ');
    if (view.footnote) {
      $('footnote').textContent = view.footnote;
      $('footnote').hidden = false;
    }
  }

  SetloomAudition.bindKeyboard(transport, globalThis, {
    onToggleLoop: (passages.length || view.allowLoop) ? toggleLoop : null,
    onFullMix: matrix ? () => { if (matrix.solo) guarded(() => matrix.toggleSolo(null)); } : null,
    onFlipAB: (matrix && editions.length > 1) ? flipAB : null,
    onDigit: (matrix && editions.length > 1) ? idx => {
      const ed = editions[idx];
      if (ed && matrix.available(ed.id, matrix.solo)) switchEdition(ed.id);
    } : null,
  });

  // Primary transport bindings
  $('play-btn').addEventListener('click', () => guarded(() => transport.toggle()));
  $('seek').addEventListener('input', e => transport.seek(Number(e.target.value)));
  $('volume').addEventListener('input', e => transport.setVolume(Number(e.target.value)));

  let displayedOption = null;
  transport.subscribe(state => {
    if (matrix && state.option !== displayedOption) {
      displayedOption = state.option;
      matrix.syncFromOption(state.option);
      syncConsoleState();
    }
    for (const button of document.querySelectorAll('[data-option]')) {
      button.setAttribute('aria-pressed', String(button.dataset.option === state.option));
    }
    const end = totalDuration();
    $('seek').min = String(state.bounds[0] || 0);
    $('seek').max = String(end);
    $('seek').value = String(state.position);
    $('volume').value = String(state.volume);
    $('clock').textContent = fmt(state.position, {tenths: true});
    $('total-clock').textContent = `/ ${fmt(Math.round(end))}`;
    if (bpm > 0) {
      $('bar-beat').textContent = SetloomAudition.formatBarBeat(state.position, bpm, gridOrigin);
    }
    $('icon-play').toggleAttribute('hidden', state.wanted);
    $('icon-pause').toggleAttribute('hidden', !state.wanted);
    $('play-label').textContent = state.wanted ? 'Pause' : 'Play';
    $('play-btn').setAttribute('aria-label', state.wanted ? 'Pause' : 'Play');
    $('loop-btn').setAttribute('aria-pressed', String(Boolean(state.loop)));
    $('loop-btn').textContent = state.loop ? 'Looping' : 'Loop';

    if (passages.length) {
      const cur = passages.find(s => state.position >= s.start && state.position < s.end);
      $('chapter').textContent = cur?.name || cur?.label || '';
      $('chapter').hidden = !cur;
      $('passage-focus').textContent = cur?.focus || '';
      for (const item of passageItems) {
        item.btn.classList.toggle('is-current', item.sec === cur);
        const span = Math.max(0.01, item.sec.end - item.sec.start);
        const pct = state.position <= item.sec.start ? 0
          : state.position >= item.sec.end ? 100
          : ((state.position - item.sec.start) / span) * 100;
        item.fill.style.setProperty('--pct', `${pct.toFixed(1)}%`);
      }
    }

    $('status').textContent = state.error ||
      `${state.loading ? 'Loading' : state.playing ? 'Playing' : 'Paused'} · ${state.label}${state.muted ? ' · muted' : ''}`;
  });
})();
