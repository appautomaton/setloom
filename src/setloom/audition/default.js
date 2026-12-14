/* SPDX-License-Identifier: AGPL-3.0-only */
'use strict';
(() => {
  const $ = id => document.getElementById(id);
  const payload = SetloomAudition.read();
  const view = payload.presentation || {};
  const audioEl = $('audition-audio');
  const transport = new SetloomAudition.Transport(payload.session, audioEl);
  const fmt = SetloomAudition.formatTime;
  const roomEl = $('room');

  SetloomAudition.bindDownloads(payload.exports || {});

  const guarded = fn => {
    try {
      Promise.resolve(fn()).catch(err => { $('status').textContent = err.message; });
    } catch (err) {
      $('status').textContent = err.message;
    }
  };

  const encodeRelPath = rel => String(rel).split('/').map(encodeURIComponent).join('/');

  // Masthead metadata, optional artwork & companion estimates link
  if (view.eyebrow) $('eyebrow').textContent = view.eyebrow;
  if (view.subtitle) {
    $('subtitle').textContent = view.subtitle;
    $('subtitle').hidden = false;
  }
  if (view.artwork && $('artwork') && $('artwork-wrap')) {
    $('artwork').src = encodeRelPath(view.artwork);
    $('artwork-wrap').hidden = false;
  }
  if (view.estimatesHref && $('estimates-link')) {
    $('estimates-link').href = encodeRelPath(view.estimatesHref);
    $('estimates-link').textContent = `${view.estimatesLabel || 'Source estimates'} ↗`;
    $('estimates-link').hidden = false;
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

  // Dual-polarity dark / light theme toggle
  const titleKey = String(payload.session?.title || 'room').slice(0, 80);
  const themeStorageKey = `setloom-theme:${titleKey}`;
  let currentTheme = view.defaultTheme === 'dark' ? 'dark' : 'light';
  try {
    const savedTheme = globalThis.localStorage?.getItem(themeStorageKey);
    if (savedTheme === 'dark' || savedTheme === 'light') currentTheme = savedTheme;
  } catch { /* ignore storage restrictions on file:// */ }

  let waveformMount = null;
  let stemConsoleMount = null;
  let rollMount = null;
  let stageMount = null;
  let monochromeWaveforms = view.defaultWaveformMode !== 'spectral';
  let visualEnabled = view.visualEnabled !== false;

  const applyTheme = (theme, persist = false) => {
    currentTheme = theme === 'dark' ? 'dark' : 'light';
    document.documentElement?.setAttribute?.('data-theme', currentTheme);
    if ($('theme-btn')) {
      $('theme-btn').textContent = currentTheme === 'dark' ? 'Light' : 'Dark';
    }
    if (persist) {
      try { globalThis.localStorage?.setItem(themeStorageKey, currentTheme); } catch { /* noop */ }
    }
    waveformMount?.redraw();
    stemConsoleMount?.redraw();
    rollMount?.redraw();
    stageMount?.redraw();
  };
  applyTheme(currentTheme, false);
  $('theme-btn')?.addEventListener('click', () => applyTheme(currentTheme === 'dark' ? 'light' : 'dark', true));

  const score = view.score || null;
  const bpm = Number(view.bpm || score?.bpm) || 0;
  const gridOrigin = Number(view.grid_origin_seconds ?? score?.grid_origin_seconds) || 0;
  if (bpm > 0 && $('bar-beat')) $('bar-beat').hidden = false;

  const showHoverTime = seconds => {
    if (!$('hover-clock')) return;
    if (seconds === null || !Number.isFinite(seconds)) {
      $('hover-clock').hidden = true;
      return;
    }
    const barInfo = bpm > 0 ? ` · ${SetloomAudition.formatBarBeat(seconds, bpm, gridOrigin)}` : '';
    $('hover-clock').textContent = `→ ${fmt(seconds)}${barInfo}`;
    $('hover-clock').hidden = false;
  };

  const passages = view.passages || view.sections || [];
  const lyrics = Array.isArray(view.lyrics) ? view.lyrics : [];
  let activePassage = null;
  let zoomActive = false;
  const totalDuration = () => view.duration_seconds || transport.state().bounds[1] || 1;
  const passageItems = [];

  const currentViewRange = () => {
    const dur = Math.max(0.001, totalDuration());
    if (!zoomActive) return [0, dur];
    const loop = transport.state().loop;
    const now = transport.now();
    const target = loop || activePassage || passages.find(s => now >= s.start && now < s.end) || passages[0];
    if (!target || target.end <= target.start) return [0, dur];
    const pad = Math.min(2.0, Math.max(0.6, (target.end - target.start) * 0.08));
    return [Math.max(0, target.start - pad), Math.min(dur, target.end + pad)];
  };

  const renderRulers = () => {
    const [v0, v1] = currentViewRange();
    const span = Math.max(0.001, v1 - v0);
    for (const id of ['stems-ruler-top', 'stems-ruler']) {
      const el = $(id);
      if (!el) continue;
      const ticks = [];
      for (const frac of [0, 0.25, 0.5, 0.75, 1]) {
        const tick = document.createElement('span');
        const sec = v0 + span * frac;
        tick.textContent = span < 45 ? fmt(sec, {tenths: true}) : fmt(frac === 1 ? Math.round(sec) : sec);
        ticks.push(tick);
      }
      el.replaceChildren(...ticks);
    }
    if ($('zoom-btn')) {
      $('zoom-btn').setAttribute('aria-pressed', String(zoomActive));
      $('zoom-btn').textContent = zoomActive ? 'Full' : 'Zoom';
    }
    if ($('zoom-badge')) {
      if (zoomActive) {
        $('zoom-badge').textContent = `Zoom ${fmt(v0)}–${fmt(v1)} ×`;
        $('zoom-badge').hidden = false;
      } else {
        $('zoom-badge').hidden = true;
      }
    }
  };

  const syncToolsIndicator = () => {
    if (!$('tools-dot')) return;
    const anyActive = Boolean(zoomActive || blindMode || !monochromeWaveforms || (transport.state().playbackRate || 1) < 0.95);
    $('tools-dot').hidden = !anyActive;
  };

  $('tools-btn')?.addEventListener('click', () => {
    const drawer = $('tools-drawer');
    if (!drawer) return;
    const nextOpen = drawer.hidden;
    drawer.hidden = !nextOpen;
    $('tools-btn').setAttribute('aria-expanded', String(nextOpen));
  });

  const syncWaveColorUI = () => {
    if ($('wave-color-btn')) {
      $('wave-color-btn').setAttribute('aria-pressed', String(!monochromeWaveforms));
      $('wave-color-btn').textContent = monochromeWaveforms ? 'Mono' : 'Spectral';
    }
    if ($('spectral-legend')) $('spectral-legend').hidden = monochromeWaveforms;
  };
  syncWaveColorUI();

  $('wave-color-btn')?.addEventListener('click', () => {
    monochromeWaveforms = !monochromeWaveforms;
    syncWaveColorUI();
    syncToolsIndicator();
    waveformMount?.redraw();
    stemConsoleMount?.redraw();
  });

  if ($('visual-btn')) {
    $('visual-btn').setAttribute('aria-pressed', String(visualEnabled));
  }
  $('visual-btn')?.addEventListener('click', () => {
    visualEnabled = !visualEnabled;
    $('visual-btn').setAttribute('aria-pressed', String(visualEnabled));
    if ($('visual-stage')) $('visual-stage').hidden = !visualEnabled;
    if (visualEnabled) stageMount?.redraw();
  });

  $('stage-toggle-btn')?.addEventListener('click', () => {
    const stage = $('visual-stage');
    if (!stage) return;
    const expanded = !stage.classList?.contains?.('is-expanded');
    stage.classList?.toggle?.('is-expanded', expanded);
    $('stage-toggle-btn').textContent = expanded ? 'Compact' : 'Expand';
    stageMount?.redraw();
  });

  const setZoom = next => {
    zoomActive = Boolean(next) && (Boolean(transport.state().loop) || passages.length > 0);
    renderRulers();
    syncToolsIndicator();
    waveformMount?.redraw();
    stemConsoleMount?.redraw();
  };

  // Score inspection setup (decoupled from audio selection)
  const scoreParts = score?.parts || [];
  let inspectedPart = scoreParts[0] || null;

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
        getLyrics: lyrics.length ? () => lyrics : null,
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
  let blindMode = false;
  let blindAlias = new Map();
  let blindOrder = [];

  const editionDisplayName = ed => {
    if (!ed) return '';
    return blindMode ? (blindAlias.get(ed.id) || 'Deck') : ed.label;
  };

  const applyEditionIdentity = () => {
    if (!matrix) return;
    const idx = Math.max(0, editions.findIndex(e => e.id === matrix.edition));
    const ed = editions[idx];
    for (const el of [document.documentElement, roomEl]) {
      if (!el) continue;
      el.setAttribute?.('data-edition-slot', String(idx));
      el.setAttribute?.('data-blind', String(blindMode));
      if (el.dataset) {
        el.dataset.editionSlot = String(idx);
        el.dataset.blind = String(blindMode);
      }
      if (!blindMode && ed?.color && el.style?.setProperty) {
        el.style.setProperty('--audition-active-accent', ed.color);
      } else if (el.style?.removeProperty) {
        el.style.removeProperty('--audition-active-accent');
      }
    }
  };

  const renderStatus = state => {
    if (!$('status')) return;
    $('transport-deck')?.classList?.toggle?.('has-error', Boolean(state.error));
    const curEd = matrix ? editions.find(e => e.id === matrix.edition) : null;
    const statusLabel = blindMode && matrix
      ? `${editionDisplayName(curEd)}${matrix.solo ? ' · ' + (parts.find(p => p.id === matrix.solo)?.name || matrix.solo) : ''}`
      : state.label;
    $('status').textContent = state.error ||
      `${state.loading ? 'Loading' : state.playing ? 'Playing' : 'Paused'} · ${statusLabel}${state.muted ? ' · muted' : ''}`;
    $('status').hidden = !(state.loading || state.error);
  };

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
    if ($('blind-btn')) {
      $('blind-btn').hidden = false;
      $('blind-btn').addEventListener('click', () => {
        blindMode = !blindMode;
        if (blindMode) {
          const shuffled = editions.map(ed => ed.id);
          // Shuffle deck order & labels so neither position nor key reveals identity
          for (let i = shuffled.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
          }
          blindOrder = shuffled;
          blindAlias = new Map(blindOrder.map((id, i) => [id, `Deck ${String.fromCharCode(65 + i)}`]));
          // Return to Full mix if current solo is asymmetric across editions so decks cannot be deduced.
          if (matrix.solo && editions.some(ed => !matrix.available(ed.id, matrix.solo))) {
            guarded(() => matrix.toggleSolo(null));
          }
        }
        syncConsoleState();
        renderPins();
        if ($('pin-drawer') && !$('pin-drawer').hidden && $('pin-stamp')) {
          const edLabel = editionDisplayName(editions.find(e => e.id === matrix.edition));
          const soloName = matrix.solo ? (parts.find(p => p.id === matrix.solo)?.name || matrix.solo) : 'Full mix';
          $('pin-stamp').textContent = `${fmt(pinnedAtTime, {tenths: true})} · ${edLabel} · ${soloName}`;
        }
        renderStatus(transport.state());
        syncToolsIndicator();
        waveformMount?.redraw();
        stageMount?.redraw();
      });
    }
  }

  const coveredIds = new Set();
  if (matrix) {
    for (const ed of editions) if (ed.mixOption) coveredIds.add(ed.mixOption);
    for (const p of parts) for (const id of Object.values(p.options || {})) if (id) coveredIds.add(id);
  }

  let hoveredItem = null;
  let pageScrolling = false;
  let scrollIdleTimer = 0;
  globalThis.addEventListener?.('scroll', () => {
    pageScrolling = true;
    clearTimeout(scrollIdleTimer);
    scrollIdleTimer = setTimeout(() => { pageScrolling = false; }, 140);
  }, {passive: true});
  const rowRefs = [];
  const groupRefs = [];
  const collapsedGroups = new Set();
  let stemFilterMode = 'all';
  let stemSearchQuery = '';
  let showUnavailableInEdition = false;

  // Persistent Edition buttons for both desktop deck and mobile dock
  const editionButtons = [];
  const buildEditionButtons = (container, isMobile) => {
    if (!container || !matrix || editions.length <= 1) return;
    container.hidden = false;
    editions.forEach((ed, i) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      if (ed.color) {
        btn.style?.setProperty?.('--ed-color', ed.color);
      } else {
        btn.style?.setProperty?.('--ed-color', i === 0 ? 'var(--audition-ed-a)' : 'var(--audition-ed-b)');
        btn.style?.setProperty?.('--ed-ink', i === 0 ? 'var(--audition-ed-a-ink)' : 'var(--audition-ed-b-ink)');
      }
      const dot = document.createElement('span');
      dot.className = 'ed-dot';
      btn.appendChild(dot);
      let keySpan = null;
      if (!isMobile && i < 9) {
        keySpan = document.createElement('span');
        keySpan.className = 'ed-key';
        keySpan.textContent = String(i + 1);
        btn.appendChild(keySpan);
      }
      const labelNode = document.createTextNode(ed.label);
      btn.appendChild(labelNode);
      btn.addEventListener('click', () => switchEdition(ed.id));
      container.appendChild(btn);
      editionButtons.push({ed, idx: i, btn, keySpan, labelNode});
    });
  };
  buildEditionButtons($('editions'), false);
  buildEditionButtons($('m-editions'), true);

  const syncEditionsSwitcher = () => {
    applyEditionIdentity();
    for (const {ed, idx, btn, keySpan, labelNode} of editionButtons) {
      const avail = matrix.available(ed.id, matrix.solo);
      const displaySlot = blindMode ? Math.max(0, blindOrder.indexOf(ed.id)) : idx;
      btn.disabled = !avail;
      btn.title = btn.disabled && matrix.solo
        ? `${parts.find(p => p.id === matrix.solo)?.name || 'Selected solo'} is unavailable in ${editionDisplayName(ed)} — exit Solo (M) to switch`
        : '';
      btn.setAttribute('aria-pressed', String(matrix.edition === ed.id));
      btn.style?.setProperty?.('order', String(displaySlot));
      if (keySpan) keySpan.textContent = String(displaySlot + 1);
      if (labelNode && typeof labelNode === 'object' && 'nodeValue' in labelNode) {
        labelNode.nodeValue = editionDisplayName(ed);
      }
    }
    const anyAlter = editions.some(e => e.id !== matrix.edition && matrix.available(e.id, matrix.solo));
    $('ab-btn').disabled = !anyAlter;
    if ($('blind-btn')) {
      $('blind-btn').setAttribute('aria-pressed', String(blindMode));
      $('blind-btn').textContent = blindMode ? 'Reveal' : 'Blind';
    }
  };

  const syncSoloChips = () => {
    const soloPart = matrix?.solo ? parts.find(x => x.id === matrix.solo) : null;
    if ($('mobile-solo-bar')) $('mobile-solo-bar').hidden = !soloPart;
    for (const id of ['active-solo-chip', 'm-solo-chip']) {
      const chip = $(id);
      if (!chip) continue;
      if (soloPart) {
        chip.textContent = `Solo: ${soloPart.name} ×`;
        chip.hidden = false;
      } else {
        chip.hidden = true;
      }
    }
    if (passages.length && $('chapter')) {
      const cur = passages.find(s => transport.now() >= s.start && transport.now() < s.end);
      $('chapter').hidden = !cur || Boolean(soloPart);
    }
  };
  for (const id of ['active-solo-chip', 'm-solo-chip']) {
    $(id)?.addEventListener('click', () => guarded(() => matrix?.toggleSolo(null)));
  }

  const defaultConsoleHint = () => {
    if (!matrix) return '';
    if (versionStackMode) {
      const cur = editions.find(e => e.id === matrix.edition);
      return cur?.note || 'Comparing versions on a shared timeline · click any version lane (or press 1–9 / A) to switch seamlessly.';
    }
    const hasSolos = parts.some(p => Object.values(p.options || {}).some(Boolean));
    if (matrix.solo) {
      const p = parts.find(x => x.id === matrix.solo);
      return p ? `Soloing ${p.name}${p.role ? ' — ' + p.role : ''} · press M or click Solo chip for Full mix` : '';
    }
    return hasSolos
      ? 'Full mix active · select a track to solo, or scrub any lane to seek.'
      : 'Full mix active · spectral lanes show register & arrangement activity; scrub to seek.';
  };

  const updateStemContext = () => {
    if (!hasConsole) return;
    $('stem-context').textContent = hoveredItem || defaultConsoleHint();
  };

  const applyStemVisibility = () => {
    if (!hasConsole || !matrix) return;
    const shield = $('blind-console-shield');
    if (blindMode) {
      if ($('stems-console')) $('stems-console').hidden = true;
      if ($('stems-ruler-top')) $('stems-ruler-top').hidden = true;
      if ($('stems-ruler')) $('stems-ruler').hidden = true;
      if ($('unavailable-banner')) $('unavailable-banner').hidden = true;
      if ($('stem-filters')) $('stem-filters').hidden = true;
      if ($('stem-context')) $('stem-context').hidden = true;
      if (shield) {
        const msg = document.createElement('span');
        msg.textContent = 'Blind A/B active — stem list and version clues are masked until Reveal.';
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'pill-btn pill-compact';
        btn.textContent = 'Reveal (B)';
        btn.addEventListener('click', () => $('blind-btn')?.click());
        shield.replaceChildren(msg, btn);
        shield.hidden = false;
      }
      return;
    }
    if (shield) shield.hidden = true;
    if ($('stems-console')) $('stems-console').hidden = false;
    if ($('stems-ruler-top')) $('stems-ruler-top').hidden = false;
    if ($('stems-ruler')) $('stems-ruler').hidden = false;
    if ($('stem-context')) $('stem-context').hidden = false;
    if (!versionStackMode && parts.length >= 6 && $('stem-filters')) $('stem-filters').hidden = false;
    if (versionStackMode) return;
    const query = stemSearchQuery.trim().toLowerCase();
    let hiddenUnavailable = 0;
    const availableCountInEd = parts.filter(p => {
      const hasAny = Object.values(p.options || {}).some(Boolean);
      return !hasAny || matrix.available(matrix.edition, p.id);
    }).length;
    const autoCompactUnavailable = !showUnavailableInEdition
      && stemFilterMode === 'all'
      && !query
      && (parts.length - availableCountInEd) >= 4
      && availableCountInEd > 0;

    for (const ref of rowRefs) {
      if (ref.kind !== 'part') continue;
      const {part, row, hasAnyAudio, hasScore} = ref;
      const availInEd = !hasAnyAudio || matrix.available(matrix.edition, part.id);
      const isSolo = matrix.solo === part.id;
      let matchFilter = true;
      if (stemFilterMode === 'available') matchFilter = availInEd;
      else if (stemFilterMode === 'replay-only') matchFilter = hasAnyAudio && !matrix.available(editions[0]?.id, part.id);
      else if (stemFilterMode === 'midi') matchFilter = hasScore;

      const matchQuery = !query || `${part.name} ${part.role || ''} ${part.group || ''}`.toLowerCase().includes(query);
      const hiddenByAutoCompact = autoCompactUnavailable && !availInEd && !isSolo;
      if (hiddenByAutoCompact) hiddenUnavailable += 1;

      const groupCollapsed = !query && !isSolo && ref.groupName && collapsedGroups.has(ref.groupName);
      row.hidden = !(matchFilter && matchQuery) || hiddenByAutoCompact || groupCollapsed;
    }

    for (const grp of groupRefs) {
      const totalVisibleByFilter = grp.rows.filter(r => {
        const availInEd = !r.hasAnyAudio || matrix.available(matrix.edition, r.part.id);
        const matchQuery = !query || `${r.part.name} ${r.part.role || ''} ${r.part.group || ''}`.toLowerCase().includes(query);
        let matchFilter = true;
        if (stemFilterMode === 'available') matchFilter = availInEd;
        else if (stemFilterMode === 'replay-only') matchFilter = r.hasAnyAudio && !matrix.available(editions[0]?.id, r.part.id);
        else if (stemFilterMode === 'midi') matchFilter = r.hasScore;
        const hiddenByAuto = autoCompactUnavailable && !availInEd && matrix.solo !== r.part.id;
        return matchFilter && matchQuery && !hiddenByAuto;
      });
      grp.header.hidden = totalVisibleByFilter.length === 0;
      const availInGroup = grp.rows.filter(r => !r.hasAnyAudio || matrix.available(matrix.edition, r.part.id)).length;
      const isCol = !query && collapsedGroups.has(grp.name);
      grp.chevron.textContent = isCol ? '▸' : '▾';
      grp.countEl.textContent = availInGroup === grp.rows.length
        ? `${grp.rows.length}`
        : `${availInGroup}/${grp.rows.length} in ${editionDisplayName(editions.find(e => e.id === matrix.edition))}`;
    }

    const banner = $('unavailable-banner');
    if (banner) {
      if (hiddenUnavailable > 0) {
        const altEd = editions.find(e => e.id !== matrix.edition);
        const curEd = editions.find(e => e.id === matrix.edition);
        const msg = document.createElement('span');
        msg.textContent = `${hiddenUnavailable} stems are unavailable in ${editionDisplayName(curEd)} (hidden to avoid blank rows).`;
        const actions = document.createElement('div');
        actions.className = 'unavailable-actions';
        if (altEd) {
          const sw = document.createElement('button');
          sw.type = 'button';
          sw.className = 'pill-btn pill-compact';
          sw.textContent = `Switch to ${editionDisplayName(altEd)}`;
          sw.addEventListener('click', () => switchEdition(altEd.id));
          actions.appendChild(sw);
        }
        const reveal = document.createElement('button');
        reveal.type = 'button';
        reveal.className = 'pill-btn pill-compact';
        reveal.textContent = `Show all ${parts.length}`;
        reveal.addEventListener('click', () => {
          showUnavailableInEdition = true;
          applyStemVisibility();
          stemConsoleMount?.redraw();
        });
        actions.appendChild(reveal);
        banner.replaceChildren(msg, actions);
        banner.hidden = false;
      } else {
        banner.hidden = true;
      }
    }
  };

  const syncConsoleState = () => {
    syncEditionsSwitcher();
    syncSoloChips();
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
        const {part, row, selectBtn, pill, hasAnyAudio} = ref;
        const isSolo = matrix.solo === part.id;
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
    applyStemVisibility();
    updateStemContext();
    stemConsoleMount?.redraw();
  };

  if (hasConsole && matrix) {
    $('matrix-section').hidden = false;
    $('console-heading').textContent = versionStackMode ? 'Versions' : 'Stems';
    $('full-mix-btn').addEventListener('click', () => guarded(() => matrix.toggleSolo(null)));

    // Search & filter pills when console has >= 6 stems
    if (!versionStackMode && parts.length >= 6 && $('stem-filters')) {
      $('stem-filters').hidden = false;
      $('stem-search')?.addEventListener('input', e => {
        stemSearchQuery = e.target.value || '';
        applyStemVisibility();
        stemConsoleMount?.redraw();
      });
      const filterDefs = [
        ['all', 'All'],
        ['available', 'In edition'],
        ...(editions.length > 1 ? [['replay-only', 'Replay only']] : []),
        ...(scoreParts.length ? [['midi', 'MIDI']] : []),
      ];
      const filterBtns = [];
      for (const [id, label] of filterDefs) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'filter-pill';
        btn.textContent = label;
        btn.setAttribute('aria-pressed', String(id === stemFilterMode));
        btn.addEventListener('click', () => {
          stemFilterMode = id;
          if (id === 'replay-only' && editions.length > 1 && matrix.edition === editions[0].id) {
            showUnavailableInEdition = true;
          }
          for (const b of filterBtns) b.el.setAttribute('aria-pressed', String(b.id === stemFilterMode));
          applyStemVisibility();
          stemConsoleMount?.redraw();
        });
        $('stem-filter-pills')?.appendChild(btn);
        filterBtns.push({id, el: btn});
      }
    }

    const laneSpecs = [];
    if (versionStackMode) {
      editions.forEach((ed, idx) => {
        const row = document.createElement('div');
        row.className = 'stem-row';
        row.style?.setProperty?.('--part-color', ed.color || (idx === 0 ? 'var(--audition-ed-a)' : 'var(--audition-ed-b)'));
        const noteText = `${String(idx + 1).padStart(2, '0')} ${ed.label}${ed.note ? ' — ' + ed.note : ''}`;
        row.addEventListener('pointerenter', () => { if (!pageScrolling) { hoveredItem = noteText; updateStemContext(); } });
        row.addEventListener('pointerleave', () => { if (!pageScrolling && hoveredItem === noteText) { hoveredItem = null; updateStemContext(); } });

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
      const hasGroups = parts.some(p => Boolean(p.group));
      const groupedOrder = [];
      const groupBuckets = new Map();
      parts.forEach((part, idx) => {
        const gName = hasGroups ? (part.group || 'Other') : '';
        if (!groupBuckets.has(gName)) {
          groupBuckets.set(gName, []);
          groupedOrder.push(gName);
        }
        groupBuckets.get(gName).push({part, idx});
      });

      for (const gName of groupedOrder) {
        const items = groupBuckets.get(gName);
        let grpEntry = null;
        if (hasGroups) {
          const header = document.createElement('button');
          header.type = 'button';
          header.className = 'stem-group-head';
          const left = document.createElement('span');
          left.className = 'stem-group-left';
          const chevron = document.createElement('span');
          chevron.className = 'group-chevron';
          chevron.textContent = '▾';
          const dot = document.createElement('span');
          dot.className = 'group-dot';
          dot.style?.setProperty?.('--group-color', items[0]?.part?.color || 'var(--audition-accent)');
          const gLabel = document.createElement('span');
          gLabel.textContent = gName;
          left.append(chevron, dot, gLabel);
          const countEl = document.createElement('span');
          countEl.className = 'group-count';
          header.append(left, countEl);
          header.addEventListener('click', () => {
            if (collapsedGroups.has(gName)) collapsedGroups.delete(gName);
            else collapsedGroups.add(gName);
            applyStemVisibility();
            stemConsoleMount?.redraw();
          });
          $('stems-console').appendChild(header);
          grpEntry = {name: gName, header, chevron, countEl, rows: []};
          groupRefs.push(grpEntry);
        }

        for (const {part, idx} of items) {
          const row = document.createElement('div');
          row.className = 'stem-row';
          if (part.color) row.style?.setProperty?.('--part-color', part.color);
          const noteText = `${String(idx + 1).padStart(2, '0')} ${part.name}${part.role ? ' — ' + part.role : ''}`;
          row.addEventListener('pointerenter', () => { if (!pageScrolling) { hoveredItem = noteText; updateStemContext(); } });
          row.addEventListener('pointerleave', () => { if (!pageScrolling && hoveredItem === noteText) { hoveredItem = null; updateStemContext(); } });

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
          const refObj = {kind: 'part', part, row, selectBtn, pill, hasAnyAudio, hasScore, groupName: gName};
          rowRefs.push(refObj);
          if (grpEntry) grpEntry.rows.push(refObj);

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
            isSolo: () => matrix.solo === part.id,
          });
        }
      }
    }

    renderRulers();
    stemConsoleMount = SetloomAudition.mountStemConsole(laneSpecs, transport, {
      getDuration: totalDuration,
      getViewRange: currentViewRange,
      getSections: () => passages,
      isMonochrome: () => monochromeWaveforms,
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

  // Passages Strip with optional macro-section tabs & live progress fill
  const toggleLoop = () => {
    if (transport.state().loop) {
      transport.setLoop(null);
      for (const item of passageItems) item.btn.classList?.remove?.('active');
      if (zoomActive) setZoom(false);
      return;
    }
    const now = transport.now();
    const chosen = passages.find(s => now >= s.start && now < s.end)
      || activePassage
      || (passages[0] ?? {start: transport.state().bounds[0], end: transport.state().bounds[1]});
    activePassage = chosen;
    for (const item of passageItems) item.btn.classList.toggle('active', item.sec === chosen);
    transport.setLoop({start: chosen.start, end: chosen.end});
    if (zoomActive) renderRulers();
  };

  let activeSectionFilter = 'All';
  const sectionTabRefs = [];

  const applySectionFilter = () => {
    for (const item of passageItems) {
      item.btn.hidden = activeSectionFilter !== 'All' && (item.sec.section || 'Other') !== activeSectionFilter;
    }
    for (const tab of sectionTabRefs) {
      tab.btn.setAttribute('aria-selected', String(tab.name === activeSectionFilter));
    }
  };

  if (passages.length) {
    $('passages-section').hidden = false;
    $('loop-btn').hidden = false;
    if ($('m-loop-btn')) $('m-loop-btn').hidden = false;
    if ($('zoom-btn')) $('zoom-btn').hidden = false;

    const sectionNames = [];
    for (const sec of passages) {
      if (sec.section && !sectionNames.includes(sec.section)) sectionNames.push(sec.section);
    }
    if (sectionNames.length >= 2 && $('passage-sections')) {
      $('passage-sections').hidden = false;
      for (const sName of ['All', ...sectionNames]) {
        const tab = document.createElement('button');
        tab.type = 'button';
        tab.className = 'section-tab';
        tab.textContent = sName;
        tab.setAttribute('role', 'tab');
        tab.setAttribute('aria-selected', String(sName === 'All'));
        tab.addEventListener('click', () => {
          activeSectionFilter = sName;
          applySectionFilter();
          if (sName !== 'All') {
            const first = passages.find(p => p.section === sName);
            if (first) {
              activePassage = first;
              transport.seek(first.start);
              if (zoomActive) { renderRulers(); waveformMount?.redraw(); stemConsoleMount?.redraw(); }
            }
          }
        });
        $('passage-sections').appendChild(tab);
        sectionTabRefs.push({name: sName, btn: tab});
      }
    }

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
        if (zoomActive) { renderRulers(); waveformMount?.redraw(); stemConsoleMount?.redraw(); }
      });
      $('passages').appendChild(btn);
      passageItems.push({sec, btn, fill});
    });
  } else if (view.allowLoop) {
    $('loop-btn').hidden = false;
    if ($('m-loop-btn')) $('m-loop-btn').hidden = false;
  }
  $('loop-btn').addEventListener('click', toggleLoop);
  $('m-loop-btn')?.addEventListener('click', toggleLoop);
  $('zoom-btn')?.addEventListener('click', () => setZoom(!zoomActive));
  $('zoom-badge')?.addEventListener('click', () => setZoom(false));

  // Playback speed toggle (1.0x / 0.75x)
  const toggleRate = () => {
    const next = transport.state().playbackRate < 0.95 ? 1.0 : 0.75;
    transport.setPlaybackRate(next);
  };
  $('rate-btn')?.addEventListener('click', toggleRate);

  // Native Synchronized Word-Clock Lyrics (driven by transport.subscribe — zero setInterval)
  let currentLyricIdx = -1;
  let currentWordIdx = -1;
  let lastLyricMode = '';

  const jumpFromLyric = time => {
    const loop = transport.state().loop;
    if (loop && (time < loop.start || time > loop.end)) {
      transport.setLoop(null);
      for (const item of passageItems) item.btn.classList?.remove?.('active');
    }
    transport.seek(time + 0.015);
  };

  if (lyrics.length && $('lyric-bar')) {
    $('lyric-bar').hidden = false;
    $('lyric-prev')?.addEventListener('click', () => {
      if (currentLyricIdx > 0) jumpFromLyric(lyrics[currentLyricIdx - 1].a);
    });
    $('lyric-next')?.addEventListener('click', () => {
      const nextIdx = lastLyricMode === 'UP NEXT' ? currentLyricIdx : currentLyricIdx + 1;
      if (nextIdx >= 0 && nextIdx < lyrics.length) jumpFromLyric(lyrics[nextIdx].a);
    });
  }

  const syncLyrics = t => {
    if (!lyrics.length || !$('lyric-bar')) return;
    let j = lyrics.findIndex(x => x.z > t);
    if (j === -1) j = lyrics.length - 1;
    const line = lyrics[j];
    const active = t >= line.a - 0.026 && t < line.z;
    const mode = active ? (line.echo ? 'ECHO' : 'LEAD') : t >= line.z ? 'LAST' : 'UP NEXT';
    if (j !== currentLyricIdx) {
      currentLyricIdx = j;
      currentWordIdx = -1;
      lastLyricMode = '';
      if ($('lyric-prev')) $('lyric-prev').disabled = j === 0;
      const buttons = (line.words || []).map(([start, word]) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.textContent = word;
        b.title = `Jump to ${fmt(start)}`;
        b.addEventListener('click', () => jumpFromLyric(start));
        return b;
      });
      $('lyric-words')?.replaceChildren(...buttons);
    }
    if (mode !== lastLyricMode) {
      lastLyricMode = mode;
      if ($('lyric-next')) $('lyric-next').disabled = j === lyrics.length - 1 && mode !== 'UP NEXT';
      if ($('lyric-meta')) $('lyric-meta').textContent = `${mode} · ${fmt(line.a)} · ${j + 1}/${lyrics.length}`;
      $('lyric-words')?.classList?.toggle?.('waiting', !active);
    }
    let k = -1;
    if (active && Array.isArray(line.words)) {
      for (let wi = line.words.length - 1; wi >= 0; wi--) {
        if (t >= line.words[wi][0] - 0.026) { k = wi; break; }
      }
    }
    if (k !== currentWordIdx) {
      const kids = $('lyric-words')?.children || [];
      if (currentWordIdx >= 0 && kids[currentWordIdx]) kids[currentWordIdx].classList?.remove?.('now');
      if (k >= 0 && kids[k]) kids[k].classList?.add?.('now');
      currentWordIdx = k;
    }
  };

  // Timestamped Feedback Pin drawer (persisted offline in localStorage)
  const pinStorageKey = `setloom-pins:${titleKey}`;
  let pins = [];
  try {
    const rawPins = globalThis.localStorage?.getItem(pinStorageKey);
    if (rawPins) {
      const parsed = JSON.parse(rawPins);
      if (Array.isArray(parsed)) pins = parsed;
    }
  } catch { /* ignore */ }

  const savePins = () => {
    try { globalThis.localStorage?.setItem(pinStorageKey, JSON.stringify(pins)); } catch { /* noop */ }
  };

  const activeLyricText = t => {
    if (!lyrics.length) return '';
    const hit = lyrics.find(x => t >= x.a - 0.15 && t <= x.z + 0.15);
    return hit ? (hit.words || []).map(w => w[1]).join(' ') : '';
  };

  const renderPins = () => {
    if ($('pin-count')) {
      $('pin-count').textContent = String(pins.length);
      $('pin-count').hidden = pins.length === 0;
    }
    if ($('pin-copy-btn')) $('pin-copy-btn').hidden = pins.length === 0;
    if ($('pin-clear-btn')) $('pin-clear-btn').hidden = pins.length === 0;
    const list = $('pin-list');
    if (!list) return;
    const items = pins.map((pin, idx) => {
      const li = document.createElement('li');
      li.className = 'pin-item';
      const jump = document.createElement('button');
      jump.type = 'button';
      jump.className = 'pin-jump';
      jump.textContent = fmt(pin.time, {tenths: true});
      jump.addEventListener('click', () => transport.seek(pin.time));
      const tag = document.createElement('span');
      tag.className = 'pin-tag';
      const pinEdLabel = (blindMode && pin.editionId && blindAlias.has(pin.editionId))
        ? blindAlias.get(pin.editionId) : pin.edition;
      tag.textContent = `${pinEdLabel}${pin.solo ? ' · ' + pin.solo : ''}`;
      const txt = document.createElement('span');
      txt.className = 'pin-text';
      txt.textContent = pin.note || (pin.lyric ? `"${pin.lyric}"` : 'Marked moment');
      const del = document.createElement('button');
      del.type = 'button';
      del.className = 'pin-del';
      del.textContent = '×';
      del.title = 'Remove note';
      del.addEventListener('click', () => {
        pins.splice(idx, 1);
        savePins();
        renderPins();
      });
      li.append(jump, tag, txt, del);
      return li;
    });
    list.replaceChildren(...items);
  };

  let pinnedAtTime = 0;
  const openPinDrawer = (forceOpen = null) => {
    const drawer = $('pin-drawer');
    if (!drawer) return;
    const nextOpen = forceOpen === null ? drawer.hidden : Boolean(forceOpen);
    drawer.hidden = !nextOpen;
    $('pin-btn')?.setAttribute('aria-expanded', String(nextOpen));
    if (nextOpen) {
      pinnedAtTime = transport.now();
      const edLabel = matrix ? editionDisplayName(editions.find(e => e.id === matrix.edition)) : transport.state().label;
      const soloName = matrix?.solo ? (parts.find(p => p.id === matrix.solo)?.name || matrix.solo) : 'Full mix';
      if ($('pin-stamp')) $('pin-stamp').textContent = `${fmt(pinnedAtTime, {tenths: true})} · ${edLabel} · ${soloName}`;
      renderPins();
      $('pin-input')?.focus?.();
    }
  };

  $('pin-btn')?.addEventListener('click', () => openPinDrawer());
  $('m-pin-btn')?.addEventListener('click', () => openPinDrawer());
  $('pin-form')?.addEventListener('submit', e => {
    e.preventDefault();
    const note = ($('pin-input')?.value || '').trim();
    const curEd = matrix ? editions.find(ed => ed.id === matrix.edition) : null;
    const edLabel = curEd ? curEd.label : transport.state().label;
    const soloName = matrix?.solo ? (parts.find(p => p.id === matrix.solo)?.name || matrix.solo) : '';
    const lyric = activeLyricText(pinnedAtTime);
    pins.push({time: Number(pinnedAtTime.toFixed(2)), editionId: curEd?.id || '', edition: edLabel, solo: soloName, lyric, note});
    pins.sort((a, b) => a.time - b.time);
    savePins();
    if ($('pin-input')) $('pin-input').value = '';
    renderPins();
  });
  $('pin-copy-btn')?.addEventListener('click', () => {
    const md = pins.map(p => {
      const edLbl = (blindMode && p.editionId && blindAlias.has(p.editionId))
        ? blindAlias.get(p.editionId) : p.edition;
      const ctx = p.solo ? `${edLbl} · ${p.solo}` : edLbl;
      const lyr = p.lyric ? ` "${p.lyric}"` : '';
      const txt = p.note ? ` — ${p.note}` : '';
      return `- [${fmt(p.time, {tenths: true})}] (${ctx})${lyr}${txt}`;
    }).join('\n');
    const done = () => {
      if ($('pin-copy-btn')) {
        $('pin-copy-btn').textContent = 'Copied!';
        setTimeout(() => { if ($('pin-copy-btn')) $('pin-copy-btn').textContent = 'Copy MD'; }, 1400);
      }
    };
    if (globalThis.navigator?.clipboard?.writeText) {
      globalThis.navigator.clipboard.writeText(md).then(done).catch(() => {
        $('status').textContent = md;
      });
    } else {
      $('status').textContent = md;
    }
  });
  $('pin-clear-btn')?.addEventListener('click', () => {
    pins = [];
    savePins();
    renderPins();
  });
  renderPins();

  // Master RGB spectral or scalar waveform timeline
  const fallbackSpecWaveform = view.spectralWaveform
    || (view.spectralWaveforms ? Object.values(view.spectralWaveforms)[0] : null);
  const hasWaveforms = Boolean(fallbackSpecWaveform)
    || (Array.isArray(view.waveform) && view.waveform.length > 0)
    || (view.waveforms && Object.keys(view.waveforms).length > 0);
  const activeBinsForState = state => {
    if (blindMode) {
      return fallbackSpecWaveform || view.waveform || [];
    }
    const soloPart = matrix?.solo ? parts.find(p => p.id === matrix.solo) : null;
    const soloSpec = soloPart
      ? (soloPart.spectralByEdition?.[matrix.edition] || soloPart.spectral || null)
      : null;
    const mixOpt = matrix ? matrix.optionFor(matrix.edition, null) : null;
    return view.spectralWaveforms?.[state.option]
      || soloSpec
      || (mixOpt ? view.spectralWaveforms?.[mixOpt] : null)
      || fallbackSpecWaveform
      || view.waveforms?.[state.option]
      || (mixOpt ? view.waveforms?.[mixOpt] : null)
      || view.waveform
      || [];
  };

  if (hasWaveforms) {
    $('waveform-wrap').hidden = false;
    $('seek').classList?.add?.('has-waveform');
    waveformMount = SetloomAudition.mountWaveform(
      $('waveform'),
      transport,
      activeBinsForState,
      {
        getDuration: totalDuration,
        getViewRange: currentViewRange,
        getSections: () => passages,
        isMonochrome: () => monochromeWaveforms,
        onHoverTime: showHoverTime,
      }
    );
    let activeStageRenderer = null;
    const mountStage = rendererFn => {
      if (!$('visual-stage') || !$('webgl-stage') || typeof rendererFn !== 'function') return null;
      stageMount?.destroy?.();
      activeStageRenderer = rendererFn;
      $('visual-stage').hidden = !visualEnabled;
      stageMount = rendererFn(
        $('webgl-stage'),
        transport,
        activeBinsForState,
        {
          getDuration: totalDuration,
          getBpm: () => bpm,
          getGridOrigin: () => gridOrigin,
          fps: Number(view.visualFps) || 24,
          fragmentShader: view.visualShader || null,
          isHidden: () => !visualEnabled || Boolean($('visual-stage')?.hidden),
        }
      );
      return stageMount;
    };

    const initialStageFn = typeof globalThis.SetloomStageRenderer === 'function'
      ? globalThis.SetloomStageRenderer
      : SetloomAudition.mountWebGLStage;
    mountStage(initialStageFn);

    // Allow song-specific extra_script appended after default.js to register a custom stage renderer.
    globalThis.SetloomRoom = {
      transport,
      matrix,
      setStageRenderer: mountStage,
      redraw: () => {
        waveformMount?.redraw();
        stemConsoleMount?.redraw();
        rollMount?.redraw();
        stageMount?.redraw();
      },
    };
    if (typeof queueMicrotask === 'function') {
      queueMicrotask(() => {
        if (typeof globalThis.SetloomStageRenderer === 'function'
          && globalThis.SetloomStageRenderer !== activeStageRenderer) {
          mountStage(globalThis.SetloomStageRenderer);
        }
      });
    }
  }

  // Lightweight score downloads (never lossless audio) & keyboard shortcut bar
  const losslessRe = /\.(flac|wav|aiff?|alac|caf)$/i;
  const downloads = (view.downloads || []).filter(item => !losslessRe.test(String(item.href || item.path || '')));
  const shortcutHints = ['Space Play/Pause', '←/→ 5s'];
  if (editions.length > 1) shortcutHints.push(`1–${Math.min(9, editions.length)} Version`, 'A Flip A/B', 'B Blind');
  if (passages.length || view.allowLoop) shortcutHints.push('L Loop', 'Z Zoom');
  if (parts.some(p => Object.values(p.options || {}).some(Boolean))) shortcutHints.push('M Full mix');
  shortcutHints.push('R 0.75×', 'N Pin note', 'T Theme');
  const shortcutText = shortcutHints.join('  ·  ');

  if ($('shortcuts-popover')) $('shortcuts-popover').textContent = shortcutText;
  $('shortcuts-btn')?.addEventListener('click', () => {
    const pop = $('shortcuts-popover');
    if (!pop) return;
    const open = pop.hidden;
    pop.hidden = !open;
    $('shortcuts-btn').setAttribute('aria-expanded', String(open));
  });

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
    $('shortcuts').textContent = shortcutText;
    if (view.footnote) {
      $('footnote').textContent = view.footnote;
      $('footnote').hidden = false;
    }
  }

  SetloomAudition.bindKeyboard(transport, globalThis, {
    onToggleLoop: (passages.length || view.allowLoop) ? toggleLoop : null,
    onFullMix: matrix ? () => { if (matrix.solo) guarded(() => matrix.toggleSolo(null)); } : null,
    onFlipAB: (matrix && editions.length > 1) ? flipAB : null,
    onZoom: passages.length ? () => setZoom(!zoomActive) : null,
    onPin: () => openPinDrawer(true),
    onBlind: (matrix && editions.length > 1) ? () => $('blind-btn')?.click() : null,
    onRate: toggleRate,
    onTheme: () => applyTheme(currentTheme === 'dark' ? 'light' : 'dark', true),
    onEscape: () => {
      if ($('pin-drawer') && !$('pin-drawer').hidden) openPinDrawer(false);
      else if (zoomActive) setZoom(false);
      else if (matrix?.solo) guarded(() => matrix.toggleSolo(null));
    },
    onDigit: (matrix && editions.length > 1) ? idx => {
      const ed = blindMode
        ? editions.find(e => e.id === blindOrder[idx])
        : editions[idx];
      if (ed && matrix.available(ed.id, matrix.solo)) switchEdition(ed.id);
    } : null,
  });

  // Primary & mobile dock transport bindings
  $('play-btn').addEventListener('click', () => guarded(() => transport.toggle()));
  $('m-play-btn')?.addEventListener('click', () => guarded(() => transport.toggle()));
  $('seek').addEventListener('input', e => transport.seek(Number(e.target.value)));
  $('volume').addEventListener('input', e => transport.setVolume(Number(e.target.value)));

  let displayedOption = null;
  transport.subscribe(state => {
    if (matrix && state.option !== displayedOption) {
      displayedOption = state.option;
      matrix.syncFromOption(state.option);
      syncConsoleState();
      stageMount?.redraw();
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
    if (bpm > 0 && $('bar-beat')) {
      $('bar-beat').textContent = SetloomAudition.formatBarBeat(state.position, bpm, gridOrigin);
    }
    for (const [pId, paId, lblId, btnId] of [
      ['icon-play', 'icon-pause', 'play-label', 'play-btn'],
      ['m-icon-play', 'm-icon-pause', 'm-play-label', 'm-play-btn'],
    ]) {
      $(pId)?.toggleAttribute?.('hidden', state.wanted);
      $(paId)?.toggleAttribute?.('hidden', !state.wanted);
      if ($(lblId)) $(lblId).textContent = state.wanted ? 'Pause' : 'Play';
      $(btnId)?.setAttribute?.('aria-label', state.wanted ? 'Pause' : 'Play');
    }
    for (const lid of ['loop-btn', 'm-loop-btn']) {
      if (!$(lid)) continue;
      $(lid).setAttribute('aria-pressed', String(Boolean(state.loop)));
      $(lid).textContent = state.loop ? 'Looping' : 'Loop';
    }
    if (!state.loop) {
      for (const item of passageItems) item.btn.classList?.remove?.('active');
    }
    if ($('rate-btn')) {
      const slow = (state.playbackRate || 1) < 0.95;
      $('rate-btn').setAttribute('aria-pressed', String(slow));
      $('rate-btn').textContent = slow ? '0.75×' : '1.0×';
    }
    syncToolsIndicator();

    let curPassage = null;
    if (passages.length) {
      curPassage = passages.find(s => state.position >= s.start && state.position < s.end) || null;
      $('chapter').textContent = curPassage?.name || curPassage?.label || '';
      $('chapter').hidden = !curPassage || Boolean(matrix?.solo);
      $('passage-focus').textContent = curPassage?.focus || '';
      for (const item of passageItems) {
        item.btn.classList.toggle('is-current', item.sec === curPassage);
        const span = Math.max(0.01, item.sec.end - item.sec.start);
        const pct = state.position <= item.sec.start ? 0
          : state.position >= item.sec.end ? 100
          : ((state.position - item.sec.start) / span) * 100;
        item.fill.style.setProperty('--pct', `${pct.toFixed(1)}%`);
      }
      for (const tab of sectionTabRefs) {
        tab.btn.classList.toggle('is-live', Boolean(curPassage && curPassage.section === tab.name));
      }
    }

    syncLyrics(state.position);
    if ($('stage-caption')) {
      const lyr = activeLyricText(state.position);
      const edLbl = matrix ? editionDisplayName(editions.find(e => e.id === matrix.edition)) : '';
      const soloLbl = matrix?.solo ? (parts.find(p => p.id === matrix.solo)?.name || '') : '';
      $('stage-caption').textContent = lyr || (soloLbl ? `${edLbl} · ${soloLbl}` : (curPassage?.name || edLbl));
    }
    renderStatus(state);
  });

  // Apply declarative initial seek strictly while paused (zero autoplay)
  if (Number.isFinite(view.initialSeekSeconds) && view.initialSeekSeconds > 0) {
    transport.seek(view.initialSeekSeconds);
  }
})();
