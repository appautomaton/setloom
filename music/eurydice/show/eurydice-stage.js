/* SPDX-License-Identifier: AGPL-3.0-only */
/* EURYDICE — Live 60fps choreography engine, dynamic marquee glass tinting,
 * @appautomaton/setloom@0.1.0 Transport/MultiSolo bridge, and 46-track timeline. */
(function () {
  'use strict';

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function smoothstep(e0, e1, x) {
    if (e1 <= e0) return x >= e1 ? 1 : 0;
    const t = clamp((x - e0) / (e1 - e0), 0, 1);
    return t * t * (3 - 2 * t);
  }

  function decodeB64Bytes(b64) {
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  function sampleTrack(arr, frameFloat, maxIdx) {
    if (!arr || !arr.length) return 0;
    const f = clamp(frameFloat, 0, maxIdx);
    const i0 = Math.floor(f);
    const i1 = i0 < maxIdx ? i0 + 1 : maxIdx;
    return (arr[i0] + (arr[i1] - arr[i0]) * (f - i0)) / 255;
  }

  function hexToRgb(hex) {
    const m = hex.match(/[0-9a-f]{2}/gi);
    return m ? [parseInt(m[0], 16), parseInt(m[1], 16), parseInt(m[2], 16)] : [240, 235, 228];
  }

  function parsePayload() {
    const node = document.getElementById('setloom-audition-data');
    if (!node) throw new Error('Missing #setloom-audition-data payload.');
    return JSON.parse(node.textContent || '{}');
  }

  function boot() {
    const payload = parsePayload();
    const SL = window.SetloomAudition;
    const SHOW = window.EURYDICE_SHOW;
    if (!SL || typeof SL.Transport !== 'function') {
      throw new Error('SetloomAudition runtime failed to load.');
    }
    if (!SHOW) {
      throw new Error('EURYDICE_SHOW scene library failed to load.');
    }

    const $ = s => document.querySelector(s);
    const $$ = s => Array.from(document.querySelectorAll(s));

    const root = document.documentElement;
    const stageEl = $('#vj-stage');
    const canvasEl = $('#gl-veil');
    const svgEl = $('#svg-sculpture');
    const audioEl = $('#audition-audio');
    const playBtn = $('#play');
    const lowerPlayBtn = $('#lower-play');
    const seekInput = $('#seek');
    const lowerSeek = $('#lower-seek');
    const timeEl = $('#time');
    const durEl = $('.duration');
    const speakerBtn = $('#speaker');
    const volumeInput = $('#volume');
    const fsBtn = $('#fullscreen');
    const errEl = $('#error');
    const hoverOut = $('#seek-preview');
    const actEl = $('#stage-act');
    const noteEl = $('#stage-note');
    const stageSoloBtn = $('#stage-solo');
    const cueTicksEl = $('#cue-ticks');
    const headerEl = $('header');
    const timelineEl = $('.timeline');

    const duration = Number(payload.duration) || 330.24;
    const fps = Number(payload.fps) || 20;
    const nFrames = Number(payload.frames) || Math.round(duration * fps);
    const maxFrameIdx = Math.max(0, nFrames - 1);
    const bpm = Number(payload.bpm) || 125;
    const beatDur = 60 / bpm; // 0.48 s
    const barDur = beatDur * 4; // 1.92 s
    const milestones = payload.milestones || {};
    const parts = Array.isArray(payload.parts) ? payload.parts : [];
    const passages = Array.isArray(payload.passages) ? payload.passages : [];
    const fmt = t => SL.formatTime(t >= duration - 0.05 ? Math.round(duration) : Math.max(0, t));

    // Decode all 46 stem envelopes + mix + onset + conduct.py cutoff curves once.
    const envBytes = new Array(47);
    const rawEnvs = payload.envelopes || {};
    const mixBytes = rawEnvs.mix ? decodeB64Bytes(rawEnvs.mix) : new Uint8Array(nFrames);
    const onsetBytes = rawEnvs.onset ? decodeB64Bytes(rawEnvs.onset) : new Uint8Array(nFrames);
    for (let i = 1; i <= 46; i++) {
      envBytes[i] = rawEnvs[String(i)] ? decodeB64Bytes(rawEnvs[String(i)]) : null;
    }
    const curveIds = [15, 20, 21, 24, 26, 27, 28, 34, 35];
    const curveBytes = {};
    const rawCurves = payload.curves || {};
    for (const id of curveIds) {
      const entry = rawCurves[String(id)];
      curveBytes[id] = entry && entry.b64 ? decodeB64Bytes(entry.b64) : null;
    }

    const partById = new Map();
    const partByNum = new Map();
    for (const p of parts) {
      partById.set(p.id, p);
      partByNum.set(p.num, p);
    }

    // Build @appautomaton/setloom@0.1.0 Transport + MultiSolo.
    const baseTransport =
      typeof SL.makePlayer === 'function' && payload.indices
        ? SL.makePlayer(audioEl, payload.session, payload.indices)
        : new SL.Transport(payload.session, audioEl);

    const isFileProtocol = window.location.protocol === 'file:';
    const hasEmbeddedStemFile = id => Boolean(document.getElementById('file-' + id));

    const multiSoloCfg = {
      stems: parts.map(p => ({
        id: p.id,
        label: p.name,
        group: p.group,
        role: p.role,
      })),
      mixId: payload.session.default || 'play:full',
      maxActive: 4,
      ownTransport: true,
    };
    if (isFileProtocol) {
      multiSoloCfg.loadBuffer = async id => {
        const block = document.getElementById('file-' + id);
        if (!block) {
          throw new Error('Multi-stem layering requires HTTP; single-stem solo works directly from file://.');
        }
        return decodeB64Bytes((block.textContent || '').trim()).buffer;
      };
    }

    const transport = new SL.MultiSolo(baseTransport, multiSoloCfg);
    if (isFileProtocol) {
      const origToggle = transport.toggleStem.bind(transport);
      transport.toggleStem = function (id) {
        if (!hasEmbeddedStemFile(id)) {
          const cur = transport.activeStems();
          return transport.setStems(cur.includes(id) ? [] : [id]);
        }
        return origToggle(id);
      };
    }

    // Bind standard Setloom keyboard shortcuts (Space, Left/Right, M, 0/Escape).
    if (typeof SL.bindKeyboard === 'function') {
      SL.bindKeyboard(transport, window, {
        onFullMix: () => void transport.returnToMix(),
      });
    }

    // Initialize fixed root theme variables from SHOW.palette.
    const P = SHOW.palette;
    root.style.setProperty('--bg', P.paper || '#090B0D');
    root.style.setProperty('--ink', P.type || '#f2efe9');
    root.style.setProperty('--light', (P.pearl && P.pearl[2]) || '#fffaf0');
    const fixedPlayWarm = P.amber || ['#f59b4c', '#ffd099', '#fff7d6'];
    const fixedPlayCool = P.ice || ['#38ccf0', '#94e6f5', '#e6ffff'];
    for (let i = 0; i < 3; i++) {
      root.style.setProperty('--warm-' + i, fixedPlayWarm[i]);
      root.style.setProperty('--cool-' + i, fixedPlayCool[i]);
    }

    // Precompute marquee RGB cue rows for smooth color interpolation across all 172 bars.
    const marqueeRows = (SHOW.marquee || [[1, 'ice', 'pearl', 'iris']]).map(([bar, wKey, mKey, cKey]) => [
      bar,
      ...(P[wKey] || P.ice).flatMap(hexToRgb),
      ...(P[mKey] || P.pearl).flatMap(hexToRgb),
      ...(P[cKey] || P.iris).flatMap(hexToRgb),
    ]);
    const marqueeRoles = ['warm', 'middle', 'cool'];
    const marqueeRgb = {
      warm: [0.22, 0.80, 0.94],
      middle: [0.97, 0.88, 0.77],
      cool: [0.40, 0.50, 1.0],
    };

    function sampleMarquee(bar) {
      const n = marqueeRows.findIndex(r => r[0] >= bar);
      let vals;
      if (n <= 0) {
        vals = marqueeRows[n === 0 ? 0 : marqueeRows.length - 1].slice(1);
      } else {
        const l = marqueeRows[n - 1];
        const r = marqueeRows[n];
        const k = smoothstep(l[0], r[0], bar);
        vals = new Array(27);
        for (let i = 0; i < 27; i++) vals[i] = l[i + 1] + (r[i + 1] - l[i + 1]) * k;
      }
      return vals;
    }

    let lastMarqueeKey = '';
    function updateMarqueeColors(bar) {
      const vals = sampleMarquee(bar);
      // Extract body colors [3..5], [12..14], [21..23] as 0..1 RGB for WebGL atmosphere.
      marqueeRgb.warm[0] = vals[3] / 255;
      marqueeRgb.warm[1] = vals[4] / 255;
      marqueeRgb.warm[2] = vals[5] / 255;
      marqueeRgb.middle[0] = vals[12] / 255;
      marqueeRgb.middle[1] = vals[13] / 255;
      marqueeRgb.middle[2] = vals[14] / 255;
      marqueeRgb.cool[0] = vals[21] / 255;
      marqueeRgb.cool[1] = vals[22] / 255;
      marqueeRgb.cool[2] = vals[23] / 255;

      const key = Math.round(bar * 4);
      if (key === lastMarqueeKey) return;
      lastMarqueeKey = key;
      for (let i = 0; i < 9; i++) {
        const name = '--' + marqueeRoles[Math.floor(i / 3)] + '-' + (i % 3);
        const rgbStr =
          'rgb(' +
          Math.round(vals[i * 3]) +
          ' ' +
          Math.round(vals[i * 3 + 1]) +
          ' ' +
          Math.round(vals[i * 3 + 2]) +
          ')';
        if (headerEl) headerEl.style.setProperty(name, rgbStr);
        if (timelineEl) timelineEl.style.setProperty(name, rgbStr);
      }
    }

    // Populate subtle act tick notches along the 2px glowing timeline rail.
    if (cueTicksEl && passages.length) {
      const frag = document.createDocumentFragment();
      for (let i = 1; i < passages.length; i++) {
        const p = passages[i];
        const dot = document.createElement('span');
        dot.className = 'cue-tick';
        dot.style.left = (p.start / duration) * 100 + '%';
        dot.title = p.name + ' · ' + fmt(p.start);
        frag.appendChild(dot);
      }
      cueTicksEl.appendChild(frag);
    }

    function passageAt(t) {
      let cur = passages[0] || null;
      for (let i = 0; i < passages.length; i++) {
        if (t >= passages[i].start && t < passages[i].end) {
          cur = passages[i];
          break;
        }
      }
      if (!cur && passages.length && t >= passages[passages.length - 1].start) {
        cur = passages[passages.length - 1];
      }
      return cur;
    }

    // Instantiate subtle WebGL optical atmosphere + blown-glass SVG light table.
    const glStage =
      window.EurydiceGLStage && typeof window.EurydiceGLStage.create === 'function'
        ? window.EurydiceGLStage.create(canvasEl)
        : null;

    const svgStage =
      window.EurydiceSVGStage && typeof window.EurydiceSVGStage.create === 'function'
        ? window.EurydiceSVGStage.create(svgEl, {
            onSoloToggle(trackNum) {
              const p = partByNum.get(trackNum);
              if (!p) return;
              void transport.toggleStem(p.id).catch(() => {});
            },
          })
        : null;

    const reducedQuery = matchMedia('(prefers-reduced-motion: reduce)');
    let reducedMotion = reducedQuery.matches;
    reducedQuery.addEventListener?.('change', e => {
      reducedMotion = e.matches;
      renderFrame(true);
    });

    // Resize handling.
    function resizeStage() {
      if (!stageEl || !glStage) return;
      const rect = stageEl.getBoundingClientRect();
      const w = Math.max(1, Math.round(rect.width));
      const h = Math.max(1, Math.round(rect.height));
      glStage.resize(w, h, Math.min(window.devicePixelRatio || 1, 2));
    }
    if (typeof ResizeObserver === 'function' && stageEl) {
      new ResizeObserver(() => {
        resizeStage();
        renderFrame(true);
      }).observe(stageEl);
    } else {
      window.addEventListener('resize', () => {
        resizeStage();
        renderFrame(true);
      });
    }

    // Build ALTUM-lineage 46-track timeline below the fold (#tracks).
    const tracksPanel = $('#tracks');
    const lanesEl = $('#lanes');
    const familiesEl = $('.families');
    const scaleEl = $('.scale');
    const nowBar = $('.now-bar');
    const trackNameEl = $('#track-name');
    const lowerPosEl = $('#position');
    const nextSoundBtn = $('#next-sound');
    const returnMixBtns = $$('.return-mix');
    const statusEl = $('#status');
    const lanes = [];

    function drawLaneWaveform(lane) {
      if (lane.el.hidden) return;
      const canvas = lane.plot;
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      if (!w || !h) return;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      const ctx = canvas.getContext('2d');
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const envArr = envBytes[lane.num];
      if (!envArr) return;
      const samples = Math.max(24, Math.floor(w / (w < 420 ? 2.0 : 2.75)));
      const dx = w / samples;
      ctx.lineCap = 'round';
      ctx.lineWidth = Math.max(1, dx * 0.62);
      ctx.strokeStyle = lane.tint;
      ctx.beginPath();
      for (let i = 0; i < samples; i++) {
        const a = Math.floor((i * envArr.length) / samples);
        const b = Math.max(a + 1, Math.floor(((i + 1) * envArr.length) / samples));
        let max = 0;
        let sq = 0;
        for (let j = a; j < b; j++) {
          const val = envArr[j];
          if (val > max) max = val;
          sq += val * val;
        }
        if (max < 6) continue;
        const v = (0.55 * max + 0.45 * Math.sqrt(sq / (b - a))) / 255;
        const y = Math.max(0.8, Math.pow(v, 0.8) * (h * 0.47 - 1));
        const x = (i + 0.5) * dx;
        ctx.moveTo(x, h * 0.5 - y);
        ctx.lineTo(x, h * 0.5 + y);
      }
      ctx.stroke();
    }

    function redrawAllLanes() {
      for (const l of lanes) drawLaneWaveform(l);
    }

    if (lanesEl && parts.length) {
      const frag = document.createDocumentFragment();
      for (const p of parts) {
        const cKey = (SHOW.trackColors && SHOW.trackColors[p.num]) || 'ice';
        const tint = (P[cKey] && P[cKey][1]) || '#94e6f5';
        const signD =
          (SHOW.signs && SHOW.signs[p.num]) || 'M12 32Q40 12 68 32Q40 52 12 32';
        const el = document.createElement('div');
        el.className = 'stem';
        el.dataset.id = p.id;
        el.dataset.num = String(p.num);
        el.style.setProperty('--tint', tint);
        el.innerHTML =
          '<button class="stem-label" type="button" aria-pressed="false">' +
          '<span class="ordinal">' +
          String(p.num).padStart(2, '0') +
          '</span>' +
          '<svg class="glyph" viewBox="0 0 80 64" aria-hidden="true"><path d="' +
          signD +
          '"/></svg>' +
          '<span class="stem-text"><strong></strong><small></small></span>' +
          '</button>' +
          '<div class="stem-sound"><canvas aria-hidden="true"></canvas>' +
          '<input type="range" min="0" max="' +
          duration +
          '" step="0.02" value="0">' +
          '<output hidden></output></div>' +
          '<button class="stem-solo" type="button" aria-pressed="false" data-sl-stem="' +
          p.id +
          '"><svg><use href="#phones"/></svg></button>';
        el.querySelector('strong').textContent = p.name;
        el.querySelector('small').textContent = p.role;
        const labelBtn = el.querySelector('.stem-label');
        const soloBtn = el.querySelector('.stem-solo');
        const range = el.querySelector('input');
        const out = el.querySelector('output');
        labelBtn.title = p.group + ' · ' + p.role;
        range.setAttribute('aria-label', 'Seek in ' + p.name);

        const toggleThis = () => void transport.toggleStem(p.id).catch(() => {});
        labelBtn.addEventListener('click', toggleThis);
        soloBtn.addEventListener('click', toggleThis);
        range.addEventListener('input', () => {
          const target = Number(range.value);
          if (!transport.activeStems().includes(p.id)) {
            void transport.setStems([p.id]).catch(() => {});
          }
          transport.seek(target);
        });
        range.addEventListener('pointermove', ev => {
          const rect = range.getBoundingClientRect();
          const frac = clamp((ev.clientX - rect.left) / Math.max(1, rect.width), 0, 1);
          out.style.left = clamp(frac * rect.width, 28, rect.width - 28) + 'px';
          out.textContent = fmt(frac * duration);
          out.hidden = false;
        });
        const hideOut = () => {
          out.hidden = true;
        };
        range.addEventListener('pointerleave', hideOut);
        range.addEventListener('pointerup', hideOut);
        range.addEventListener('pointercancel', hideOut);

        frag.appendChild(el);
        lanes.push({
          ...p,
          el,
          tint,
          plot: el.querySelector('canvas'),
          labelBtn,
          soloBtn,
          range,
        });
      }
      lanesEl.appendChild(frag);
    }

    // Family filter tabs.
    if (familiesEl && parts.length) {
      const groups = ['All', ...Array.from(new Set(parts.map(p => p.group)))];
      for (const name of groups) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.textContent = name;
        btn.setAttribute('aria-pressed', String(name === 'All'));
        btn.addEventListener('click', () => {
          for (const b of $$('.families button')) b.setAttribute('aria-pressed', String(b === btn));
          for (const lane of lanes) lane.el.hidden = name !== 'All' && lane.group !== name;
          redrawAllLanes();
        });
        familiesEl.appendChild(btn);
      }
    }

    // Time ruler across stem waveforms.
    if (scaleEl) {
      for (let sec = 0; sec < duration; sec += 60) {
        const s = document.createElement('span');
        s.textContent = fmt(sec);
        s.style.left = (sec / duration) * 100 + '%';
        scaleEl.appendChild(s);
      }
      const endS = document.createElement('span');
      endS.textContent = fmt(duration);
      endS.style.right = '0';
      scaleEl.appendChild(endS);
    }

    // Smooth scrolling between stage & 46 tracks.
    const smoothScroll = el =>
      el && el.scrollIntoView({ behavior: reducedMotion ? 'instant' : 'smooth', block: 'start' });
    $('#jump-tracks')?.addEventListener('click', () => smoothScroll(tracksPanel));
    for (const btn of $$('.to-stage')) btn.addEventListener('click', () => smoothScroll($('#stage')));
    for (const btn of returnMixBtns) btn.addEventListener('click', () => void transport.returnToMix());
    stageSoloBtn?.addEventListener('click', () => void transport.returnToMix());

    // Transport bindings.
    const setIcon = (btn, id, label) => {
      if (!btn) return;
      const u = btn.querySelector('use');
      if (u) u.setAttribute('href', '#' + id);
      btn.setAttribute('aria-label', label);
    };

    playBtn?.addEventListener('click', () => void transport.toggle());
    lowerPlayBtn?.addEventListener('click', () => void transport.toggle());
    if (seekInput) {
      seekInput.max = String(duration);
      seekInput.addEventListener('input', () => transport.seek(Number(seekInput.value)));
    }
    if (lowerSeek) {
      lowerSeek.max = String(duration);
      lowerSeek.addEventListener('input', () => transport.seek(Number(lowerSeek.value)));
    }
    if (durEl) durEl.textContent = fmt(duration);

    // Hover/scrub tooltip on glowing timeline rail showing time + act name!
    function showRailPreview(frac) {
      if (!hoverOut) return;
      const tSec = clamp(frac, 0, 1) * duration;
      const p = passageAt(tSec);
      hoverOut.hidden = false;
      hoverOut.style.left = 'clamp(42px, ' + frac * 100 + '%, calc(100% - 42px))';
      hoverOut.textContent = fmt(tSec) + (p ? ' · ' + p.name : '');
    }
    if (timelineEl && seekInput) {
      seekInput.addEventListener('input', () => showRailPreview(Number(seekInput.value) / duration));
      timelineEl.addEventListener('pointermove', ev => {
        const rect = seekInput.getBoundingClientRect();
        showRailPreview(clamp((ev.clientX - rect.left) / Math.max(1, rect.width), 0, 1));
      });
      const hidePreview = () => {
        if (hoverOut) hoverOut.hidden = true;
      };
      timelineEl.addEventListener('pointerleave', hidePreview);
      timelineEl.addEventListener('pointerup', hidePreview);
      seekInput.addEventListener('blur', hidePreview);
    }

    speakerBtn?.addEventListener('click', () => {
      const st = transport.state();
      if (st.muted || st.volume === 0) {
        transport.setMuted(false);
        if (st.volume === 0) transport.setVolume(0.8);
      } else {
        transport.setMuted(true);
      }
    });
    volumeInput?.addEventListener('input', () => {
      const v = Number(volumeInput.value);
      if (transport.state().muted) transport.setMuted(false);
      transport.setVolume(v);
    });

    // Fullscreen toggle.
    if (fsBtn && stageEl) {
      const syncFs = () => {
        const active = document.fullscreenElement === stageEl;
        setIcon(fsBtn, active ? 'shrink' : 'expand', active ? 'Exit fullscreen' : 'Enter fullscreen');
      };
      fsBtn.addEventListener('click', () => {
        if (document.fullscreenElement === stageEl) void document.exitFullscreen?.();
        else void stageEl.requestFullscreen?.();
      });
      document.addEventListener('fullscreenchange', () => {
        syncFs();
        resizeStage();
        renderFrame(true);
      });
      syncFs();
    }

    // Click stage background (outside interactive glass pads) to toggle Play/Pause.
    stageEl?.addEventListener('click', ev => {
      if (ev.target && ev.target.closest && ev.target.closest('.pad-hit, button, a, input')) return;
      void transport.toggle();
    });
    stageEl?.addEventListener('keydown', ev => {
      if (ev.key === 'Enter' || ev.key === ' ') {
        ev.preventDefault();
        void transport.toggle();
      }
    });

    // Next sound jump button in tracks now-bar.
    nextSoundBtn?.addEventListener('click', () => {
      const t = Number(nextSoundBtn.dataset.time);
      if (Number.isFinite(t)) transport.seek(t);
    });

    function updateNextSound(t, activeIds) {
      if (!nextSoundBtn) return;
      nextSoundBtn.hidden = true;
      if (!activeIds || activeIds.length !== 1) return;
      const p = partById.get(activeIds[0]);
      if (!p) return;
      const arr = envBytes[p.num];
      if (!arr) return;
      const startIdx = Math.floor(t * fps);
      let idx = startIdx;
      while (idx < arr.length && arr[idx] < 12) idx++;
      if (idx - startIdx < 1.2 * fps && idx < arr.length) return;
      const wrap = idx >= arr.length;
      if (wrap) idx = arr.findIndex(v => v >= 12);
      if (idx < 0) return;
      const target = Math.max(0, idx / fps - 0.12);
      nextSoundBtn.hidden = false;
      nextSoundBtn.dataset.time = String(target);
      nextSoundBtn.textContent = (wrap ? 'First sound · ' : 'Next sound · ') + fmt(target);
    }

    // Quiet mode dims chrome subtly while watching playback.
    let quietTimer = null;
    function wakeChrome() {
      clearTimeout(quietTimer);
      document.body.classList.remove('quiet');
      if (tState.wanted) {
        quietTimer = setTimeout(() => document.body.classList.add('quiet'), 2400);
      }
    }
    window.addEventListener('pointermove', wakeChrome, { passive: true });
    window.addEventListener('keydown', wakeChrome, { passive: true });

    // Visibility observers (stage runs 60fps when visible, sleeps at 0fps when scrolled away/hidden).
    let stageVisible = true;
    let tracksVisible = false;
    if (typeof IntersectionObserver === 'function') {
      if (stageEl) {
        new IntersectionObserver(
          entries => {
            stageVisible = Boolean(entries[entries.length - 1]?.isIntersecting);
            ensureLoop();
          },
          { threshold: 0.02 }
        ).observe(stageEl);
      }
      if (tracksPanel) {
        new IntersectionObserver(
          entries => {
            tracksVisible = Boolean(entries[entries.length - 1]?.isIntersecting);
            if (nowBar) nowBar.hidden = !tracksVisible;
            if (tracksVisible) redrawAllLanes();
          },
          { threshold: 0.04 }
        ).observe(tracksPanel);
      }
    }
    document.addEventListener('visibilitychange', ensureLoop);

    // Pre-allocated state buffers.
    const env = new Float32Array(47);
    const glow = new Float32Array(47);
    const harmonyPlanes = [0, 0, 0];
    const curveState = { c15: 0, c20: 0, c21: 0, c24: 0, c26: 0, c27: 0, c28: 0, c34: 0, c35: 0 };
    const knockPairs = Array.isArray(milestones.knocks) ? milestones.knocks : [[0.24, 0.6]];

    function computeKnocks(t) {
      let a = 0;
      let b = 0;
      for (let i = 0; i < knockPairs.length; i++) {
        const tA = knockPairs[i][0];
        const tB = knockPairs[i][1];
        if (t >= tA - 0.03 && t <= tA + 1.45) {
          const d = t - tA;
          const v = d < 0 ? smoothstep(-0.03, 0, d) : Math.exp(-d * 3.1);
          if (v > a) a = v;
        }
        if (t >= tB - 0.03 && t <= tB + 1.85) {
          const d = t - tB;
          const v = d < 0 ? smoothstep(-0.03, 0, d) : Math.exp(-d * 2.3);
          if (v > b) b = v;
        }
      }
      return [a, b];
    }

    let tState = transport.state();
    let activeNums = new Set();
    let soloMode = false;
    let started = false;
    let debugTimeOverride = null;
    let debugPlayingOverride = null;
    let debugWallOverride = null;

    const frameState = {
      t: 0,
      wallT: 0,
      dt: 0.016,
      duration,
      bar: 1,
      beatPhase: 0,
      playing: false,
      idle: true,
      reducedMotion: false,
      soloMode: false,
      activeNums,
      env,
      glow,
      curve: curveState,
      marqueeRgb,
      mix: 0,
      onset: 0,
      kick: 0,
      bass: 0,
      slipstream: 0,
      highSweep: 0,
      brass: 0,
      voice: 0,
      piano: 0,
      upperAir: 0,
      rearMist: 0,
      knockA: 0,
      knockB: 0,
      harmonyPlanes,
      profileReveal: 0,
      profileNoteStep: 0,
      turnSever: 0,
      afterimageA: 0,
      afterimageB: 0,
      missingGSlack: 0,
      daylightMirror: 0,
      daylightNoteStep: 0,
      bleach: 0,
      codaLoneThread: 0,
    };

    const allow = num => !soloMode || activeNums.has(num);

    let lastSampleT = -1;
    function computeState(t, wallT, dt, playing, isSnap) {
      const idle = !playing && !started && t < 0.04;
      const frameFloat = clamp(t * fps, 0, maxFrameIdx);
      const jumped = isSnap || lastSampleT < 0 || Math.abs(t - lastSampleT) > 0.35;
      lastSampleT = t;
      const decay = Math.exp(-dt * 1.6);

      for (let i = 1; i <= 46; i++) {
        const ok = allow(i);
        const val = idle
          ? 0.28 + 0.24 * Math.sin(wallT * 0.9 + i * 0.7) * Math.sin(wallT * 0.4 + i * 0.3)
          : ok
            ? sampleTrack(envBytes[i], frameFloat, maxFrameIdx)
            : 0;
        env[i] = clamp(val, 0, 1);
        if (jumped) {
          const backF = clamp((t - 0.35) * fps, 0, maxFrameIdx);
          const pv = idle ? val * 0.7 : ok ? sampleTrack(envBytes[i], backF, maxFrameIdx) : 0;
          glow[i] = Math.max(env[i], pv * 0.72);
        } else {
          glow[i] = Math.max(env[i], glow[i] * decay);
        }
      }

      for (const id of curveIds) {
        curveState['c' + id] = idle
          ? 0.42 + 0.26 * Math.sin(wallT * 0.38 + id * 0.6)
          : sampleTrack(curveBytes[id], frameFloat, maxFrameIdx);
      }

      const bar = 1 + t / barDur;
      // Permanent bleach kicks in smoothly by B129 Daylight (245.76s -> 248.2s) so ZERO violet ever returns!
      const bleach = smoothstep(245.5, 248.2, t);
      updateMarqueeColors(idle ? 1 + (Math.sin(wallT * 0.16) * 0.5 + 0.5) * 14 : bar);

      const mix = idle
        ? 0.42 + 0.14 * Math.sin(wallT * 0.85)
        : soloMode
          ? Math.max(...Array.from(activeNums).map(n => env[n]), 0)
          : sampleTrack(mixBytes, frameFloat, maxFrameIdx);
      const onset = idle ? 0.18 : soloMode ? mix * 0.65 : sampleTrack(onsetBytes, frameFloat, maxFrameIdx);

      const [rawKA, rawKB] = computeKnocks(t);
      const kAllow = allow(31) || allow(13) || allow(39);
      const knockA = idle ? 0 : kAllow ? rawKA : 0;
      const knockB = idle ? 0 : kAllow ? rawKB : 0;

      const mgStart = (milestones.missingG && milestones.missingG[0]) || 211.1185;
      const mgEnd = (milestones.missingG && milestones.missingG[1]) || 212.0785;
      const missingGSlack =
        !idle && t >= mgStart - 0.15 && t <= mgEnd + 0.55
          ? smoothstep(mgStart - 0.12, mgStart + 0.15, t) * (1 - smoothstep(mgEnd + 0.06, mgEnd + 0.52, t))
          : 0;

      const br = Array.isArray(milestones.brassRelease)
        ? milestones.brassRelease
        : [276.231, 278.226, 280.259];
      const brassBase = Math.max(env[20], glow[20] * 0.72, env[18] * 0.5, env[19] * 0.5);
      const inRel = smoothstep(273.5, 275.5, t) * (1 - smoothstep(283.0, 286.0, t));
      const baseGate = 1 - inRel;
      harmonyPlanes[0] = brassBase * (baseGate + inRel * (1 - smoothstep(br[0] - 0.15, br[0] + 1.0, t)));
      harmonyPlanes[1] = brassBase * (baseGate + inRel * (1 - smoothstep(br[1] - 0.15, br[1] + 1.0, t)));
      harmonyPlanes[2] = brassBase * (baseGate + inRel * (1 - smoothstep(br[2] - 0.15, br[2] + 1.3, t)));

      const profileReveal =
        !idle && (!soloMode || allow(22) || allow(43) || allow(45))
          ? smoothstep(170.8, 171.4, t) * (1 - smoothstep(177.2, 179.8, t)) * (0.65 + 0.35 * Math.max(env[22], glow[22]))
          : 0;
      const profileNoteStep =
        smoothstep(171.1, 171.5, t) + smoothstep(173.0, 173.45, t) + smoothstep(174.45, 174.95, t);
      const turnSever = !idle ? smoothstep(199.4, 200.1, t) * (1 - smoothstep(212.2, 215.0, t)) : 0;
      const afterimageA = !idle && (!soloMode || allow(28)) ? smoothstep(207.5, 207.9, t) * (1 - smoothstep(212.15, 212.8, t)) : 0;
      const afterimageB = !idle && (!soloMode || allow(28)) ? smoothstep(209.4, 209.8, t) * (1 - smoothstep(212.15, 212.8, t)) : 0;
      const daylightMirror =
        !idle && (!soloMode || allow(24) || allow(28) || allow(20))
          ? smoothstep(247.5, 248.4, t) * (1 - smoothstep(261.5, 265.0, t))
          : 0;
      const daylightNoteStep =
        smoothstep(247.9, 248.35, t) +
        smoothstep(249.8, 250.25, t) +
        smoothstep(251.25, 251.75, t) +
        smoothstep(258.5, 259.6, t) * 0.5;
      const codaLoneThread = !idle ? smoothstep(322.65, 323.35, t) : 0;

      frameState.t = t;
      frameState.wallT = wallT;
      frameState.dt = dt;
      frameState.bar = bar;
      frameState.beatPhase = (t / beatDur) % 1;
      frameState.playing = playing;
      frameState.idle = idle;
      frameState.reducedMotion = reducedMotion;
      frameState.soloMode = soloMode;
      frameState.activeNums = activeNums;
      frameState.mix = mix;
      frameState.onset = onset;
      frameState.kick = Math.max(env[1], env[2] * 0.8);
      frameState.bass = Math.max(env[14], env[15], env[16] * 0.75);
      frameState.slipstream = env[26];
      frameState.highSweep = Math.max(env[27], glow[27] * 0.75);
      frameState.brass = brassBase;
      frameState.voice = Math.max(env[22], env[24] * 0.9, glow[22] * 0.8);
      frameState.piano = Math.max(env[25], glow[25] * 0.8);
      frameState.upperAir = Math.max(env[46], glow[46] * 0.85, env[45] * 0.78, env[43] * 0.75);
      frameState.rearMist = Math.max(env[29], glow[29] * 0.85);
      frameState.knockA = knockA;
      frameState.knockB = knockB;
      frameState.profileReveal = profileReveal;
      frameState.profileNoteStep = profileNoteStep;
      frameState.turnSever = turnSever;
      frameState.afterimageA = afterimageA;
      frameState.afterimageB = afterimageB;
      frameState.missingGSlack = missingGSlack;
      frameState.daylightMirror = daylightMirror;
      frameState.daylightNoteStep = daylightNoteStep;
      frameState.bleach = bleach;
      frameState.codaLoneThread = codaLoneThread;
      return frameState;
    }

    // Sync HUD whisper + tracks list live glow.
    let lastHudKey = '';
    function updateHud(t) {
      const p = passageAt(t);
      const key = (p ? p.id : '') + '|' + (soloMode ? Array.from(activeNums).join(',') : 'mix');
      if (key === lastHudKey) return;
      lastHudKey = key;
      if (actEl && p) actEl.textContent = p.name;
      if (noteEl && p) {
        if (soloMode && activeNums.size === 1) {
          const part = partByNum.get(Array.from(activeNums)[0]);
          noteEl.textContent = part ? part.name + ' · ' + part.role : p.focus;
        } else {
          noteEl.textContent = p.focus;
        }
      }
    }

    let lastLaneGlowMs = 0;
    function updateLaneGlow(nowMs) {
      if (!tracksVisible || nowMs - lastLaneGlowMs < 75) return;
      lastLaneGlowMs = nowMs;
      for (let i = 0; i < lanes.length; i++) {
        const l = lanes[i];
        if (!l.el.hidden) l.el.style.setProperty('--on', env[l.num].toFixed(2));
      }
    }

    // Continuous 60fps loop (breathes gracefully even in idle at 0:00; sleeps at 0fps when hidden/offscreen!).
    let rafId = null;
    let lastClockMs = performance.now();
    const startWallMs = performance.now();

    function currentTime() {
      if (debugTimeOverride !== null) return debugTimeOverride;
      return typeof transport.now === 'function' ? transport.now() : tState.position || 0;
    }
    function isPlayingNow() {
      if (debugPlayingOverride !== null) return debugPlayingOverride;
      return Boolean(tState.playing);
    }

    function renderFrame(isSnap) {
      const nowMs = performance.now();
      const dt = isSnap ? 0.016 : clamp((nowMs - lastClockMs) / 1000, 0.001, 0.05);
      lastClockMs = nowMs;
      const wallT = debugWallOverride !== null ? debugWallOverride : (nowMs - startWallMs) / 1000;
      const t = clamp(currentTime(), 0, duration);
      const playing = isPlayingNow();
      const st = computeState(t, wallT, dt, playing, Boolean(isSnap));
      updateHud(t);
      if (glStage) glStage.render(st);
      if (svgStage) svgStage.render(st);
      updateLaneGlow(nowMs);
    }

    function loop() {
      rafId = null;
      if (document.hidden || (!stageVisible && !tracksVisible)) return;
      if (reducedMotion && !isPlayingNow()) return;
      renderFrame(false);
      rafId = requestAnimationFrame(loop);
    }

    function ensureLoop() {
      const shouldRun = !document.hidden && (stageVisible || tracksVisible) && (!reducedMotion || isPlayingNow());
      if (shouldRun) {
        if (rafId === null) {
          lastClockMs = performance.now();
          rafId = requestAnimationFrame(loop);
        }
      } else {
        if (rafId !== null) {
          cancelAnimationFrame(rafId);
          rafId = null;
        }
        if (!document.hidden && stageVisible) renderFrame(true);
      }
    }

    // Subscribe to @appautomaton/setloom transport state updates.
    let prevVol = -1;
    let prevTimeStr = '';
    let prevWanted = null;
    let prevActiveKey = '';

    function syncTransportUi(s) {
      tState = s;
      if (s.wanted || s.position > 0.04) started = true;

      const ids = Array.isArray(s.activeStems) ? s.activeStems : [];
      const activeKey = ids.join(',');
      if (activeKey !== prevActiveKey) {
        prevActiveKey = activeKey;
        activeNums = new Set();
        for (const id of ids) {
          const p = partById.get(id);
          if (p) activeNums.add(p.num);
        }
        soloMode = activeNums.size > 0;
        const firstPart = ids.length ? partById.get(ids[0]) : null;
        const label =
          ids.length === 0
            ? 'Full mix'
            : ids.length === 1 && firstPart
              ? firstPart.name
              : ids.length + ' stems layered';

        if (trackNameEl) trackNameEl.textContent = label;
        if (statusEl) statusEl.textContent = soloMode ? 'Soloing ' + label : 'Full mix';
        for (const btn of returnMixBtns) btn.hidden = !soloMode;
        if (stageSoloBtn) {
          stageSoloBtn.hidden = !soloMode;
          stageSoloBtn.textContent = soloMode ? 'Solo · ' + label + '   ×' : '';
        }
        if (tracksPanel) {
          tracksPanel.classList.toggle('soloing', soloMode);
          if (firstPart) {
            const cKey = (SHOW.trackColors && SHOW.trackColors[firstPart.num]) || 'ice';
            tracksPanel.style.setProperty('--selected', (P[cKey] && P[cKey][1]) || '#94e6f5');
          }
        }
        for (const l of lanes) {
          const isSolo = ids.includes(l.id);
          l.el.classList.toggle('solo', isSolo);
          l.labelBtn.setAttribute('aria-pressed', String(isSolo));
          l.soloBtn.setAttribute('aria-pressed', String(isSolo));
          l.soloBtn.querySelector('use')?.setAttribute('href', isSolo ? '#wave' : '#phones');
        }
      }

      if (prevWanted !== s.wanted) {
        prevWanted = s.wanted;
        document.body.classList.toggle('playing', Boolean(s.wanted));
        const icon = s.wanted ? 'pause' : 'go';
        const lbl = s.wanted ? 'Pause' : 'Play';
        setIcon(playBtn, icon, lbl);
        setIcon(lowerPlayBtn, icon, lbl);
        wakeChrome();
      }

      const vol = s.muted ? 0 : s.volume;
      if (vol !== prevVol) {
        prevVol = vol;
        setIcon(speakerBtn, vol > 0 ? 'sound' : 'mute', vol > 0 ? 'Mute' : 'Unmute');
        if (volumeInput) {
          volumeInput.value = String(vol);
          volumeInput.style.setProperty('--v', vol * 100 + '%');
        }
      }

      if (errEl) {
        errEl.textContent = s.error || '';
        errEl.hidden = !s.error;
      }

      const pos = clamp(s.position || 0, 0, duration);
      const tStr = fmt(pos);
      if (tStr !== prevTimeStr) {
        prevTimeStr = tStr;
        if (timeEl) timeEl.textContent = tStr;
        if (lowerPosEl) lowerPosEl.textContent = tStr + ' / ' + fmt(duration);
        seekInput?.setAttribute('aria-valuetext', tStr + ' of ' + fmt(duration));
      }
      if (seekInput) seekInput.value = String(pos);
      if (lowerSeek) lowerSeek.value = String(pos);
      const pct = (pos / duration) * 100 + '%';
      timelineEl?.style.setProperty('--progress', pct);
      tracksPanel?.style.setProperty('--at', pct);
      updateNextSound(pos, ids);
      if (!s.playing) renderFrame(true);
    }

    transport.subscribe(syncTransportUi);
    syncTransportUi(transport.state());

    // Deterministic verification hook for headless Chrome keyframe, morph, & solo captures.
    window.__eurydiceDebug = {
      glMode: glStage ? glStage.mode : 'none',
      transport,
      setFrame(sec, opts = {}) {
        debugTimeOverride = sec === null ? null : clamp(Number(sec) || 0, 0, duration);
        debugPlayingOverride = opts.playing !== undefined ? Boolean(opts.playing) : sec !== null && sec > 0.04;
        debugWallOverride = opts.wallT !== undefined ? Number(opts.wallT) : (sec === 0 ? 1.8 : Number(sec) || 0);
        if (sec !== null && sec > 0.04) started = true;
        else if (sec === 0 && !opts.playing) started = false;
        if (debugTimeOverride !== null) {
          try {
            transport.seek(debugTimeOverride);
          } catch (_) {}
          const pct = (debugTimeOverride / duration) * 100 + '%';
          timelineEl?.style.setProperty('--progress', pct);
          tracksPanel?.style.setProperty('--at', pct);
          if (timeEl) timeEl.textContent = fmt(debugTimeOverride);
          if (lowerPosEl) lowerPosEl.textContent = fmt(debugTimeOverride) + ' / ' + fmt(duration);
        }
        if (Array.isArray(opts.soloNums)) {
          activeNums = new Set(opts.soloNums.map(Number));
          soloMode = activeNums.size > 0;
          if (stageSoloBtn) {
            stageSoloBtn.hidden = !soloMode;
            stageSoloBtn.textContent = soloMode
              ? 'Solo · ' +
                Array.from(activeNums)
                  .map(n => partByNum.get(n)?.name || String(n))
                  .join(' + ') +
                '   ×'
              : '';
          }
        } else if (opts.soloNums === null) {
          prevActiveKey = '__reset__';
          syncTransportUi(transport.state());
        }
        renderFrame(true);
        return {
          t: frameState.t,
          bar: Number(frameState.bar.toFixed(2)),
          glMode: glStage ? glStage.mode : 'none',
          idle: frameState.idle,
          soloMode: frameState.soloMode,
          bleach: Number(frameState.bleach.toFixed(3)),
          profileReveal: Number(frameState.profileReveal.toFixed(3)),
          missingGSlack: Number(frameState.missingGSlack.toFixed(3)),
          daylightMirror: Number(frameState.daylightMirror.toFixed(3)),
          codaLoneThread: Number(frameState.codaLoneThread.toFixed(3)),
          harmonyPlanes: frameState.harmonyPlanes.map(v => Number(v.toFixed(3))),
        };
      },
      getState() {
        return frameState;
      },
    };

    resizeStage();
    renderFrame(true);
    ensureLoop();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot, { once: true });
  } else {
    boot();
  }
})();
