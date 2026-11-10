/* SPDX-License-Identifier: AGPL-3.0-only */
/* File-local media transport and composable token-driven studio primitives. */
'use strict';
globalThis.SetloomAudition = (() => {
  const NOTE_NAMES = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
  const INTERACTIVE_TAGS = new Set(['BUTTON', 'INPUT', 'SELECT', 'TEXTAREA', 'SUMMARY', 'A', 'AUDIO']);

  function formatTime(seconds, {tenths = false} = {}) {
    const safe = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
    if (tenths) {
      const totalTenths = Math.floor(safe * 10);
      const mins = Math.floor(totalTenths / 600);
      const secs = Math.floor((totalTenths % 600) / 10);
      const frac = totalTenths % 10;
      return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${frac}`;
    }
    const whole = Math.floor(safe);
    return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
  }

  function formatBarBeat(seconds, bpm, gridOrigin = 0) {
    if (!bpm || !Number.isFinite(bpm) || bpm <= 0) return '';
    const rel = seconds - (Number(gridOrigin) || 0);
    if (rel < -0.005) return 'PRE · 1';
    const totalBeats = Math.max(0, rel * (bpm / 60));
    const bar = Math.floor(totalBeats / 4) + 1;
    const beat = (Math.floor(totalBeats) % 4) + 1;
    return `BAR ${String(bar).padStart(3, '0')} · ${beat}`;
  }

  function pitchName(midi) {
    const n = Math.round(Number(midi));
    return `${NOTE_NAMES[((n % 12) + 12) % 12]}${Math.floor(n / 12) - 1}`;
  }

  class Transport {
    constructor(session, media, {timeoutMs = 15000} = {}) {
      this.options = new Map(session.options.map(option => [option.id, option]));
      this.option = this.options.get(session.default);
      if (!this.option) throw new Error('The default listening view is unavailable.');
      this.media = media;
      this.timeoutMs = timeoutMs;
      this.position = this.option.offset;
      this.wanted = false;
      this.loading = false;
      this.error = '';
      this.loop = null;
      this.volume = media.volume;
      this.muted = media.muted;
      this.generation = 0;
      this.pendingPlay = null;
      this.listeners = new Set();
      this.cancelReady = null;
      this.frame = null;
      this.bindMedia();
      this.setVolume(this.volume);
      // Cached pages retain their controller when the listener returns.
      this.onPageHide = event => event.persisted ? this.pause() : this.destroy();
      globalThis.addEventListener?.('pagehide', this.onPageHide);
    }

    bounds() {
      const duration = this.media.readyState >= 1 && Number.isFinite(this.media.duration)
        ? Math.min(this.option.duration, this.media.duration) : this.option.duration;
      return [this.option.offset, this.option.offset + duration];
    }

    clamp(time) {
      const [start, end] = this.bounds();
      return Math.max(start, Math.min(end, time));
    }

    now() {
      return this.loading || this.media.seeking || this.media.readyState < 1 ? this.position
        : this.clamp(this.option.offset + this.media.currentTime);
    }

    state() {
      return {
        option: this.option.id, label: this.option.label, position: this.now(),
        playing: this.wanted && !this.media.paused && !this.loading,
        wanted: this.wanted, loading: this.loading, error: this.error,
        volume: this.volume, muted: this.muted,
        loop: this.loop ? {...this.loop} : null, bounds: this.bounds(),
        source: this.media.currentSrc || this.option.path,
      };
    }

    subscribe(listener) {
      this.listeners.add(listener);
      listener(this.state());
      return () => this.listeners.delete(listener);
    }

    emit() {
      const state = this.state();
      for (const listener of this.listeners) listener(state);
    }

    bindMedia() {
      const media = this.media;
      const events = {
        play: () => {
          if (this.loading || (this.pendingPlay && !this.wanted)) {
            media.pause();
            return;
          }
          this.wanted = true;
          this.error = '';
          this.tick();
        },
        pause: () => {
          // At end-of-file, pause precedes ended; preserve the loop's intent.
          if (!this.loading && !media.ended) this.wanted = false;
          this.position = this.now();
          this.emit();
        },
        volumechange: () => {
          this.volume = Math.min(1, media.volume / this.option.gain);
          this.muted = media.muted;
          // Native controls must respect the prepared view's attenuation too.
          if (media.volume > this.option.gain) media.volume = this.option.gain;
          this.emit();
        },
        timeupdate: () => this.advance(),
        loadedmetadata: () => {
          if (!this.loading) {
            this.media.currentTime = this.clamp(this.position) - this.option.offset;
            this.emit();
          }
        },
        seeked: () => { this.position = this.now(); this.emit(); },
        ended: () => {
          if (this.wanted && this.loop) {
            this.seek(this.loop.start);
            void this.play();
          } else {
            this.wanted = false;
            this.position = this.bounds()[1];
            this.emit();
          }
        },
        error: () => {
          this.cancelReady?.(new Error('This audio could not open. Keep its folder together.'));
          this.loading = false;
          this.wanted = false;
          this.error = 'This audio could not open. Keep its folder together.';
          this.emit();
        },
      };
      for (const [name, listener] of Object.entries(events)) media.addEventListener(name, listener);
      this.unbindMedia = () => {
        for (const [name, listener] of Object.entries(events)) {
          media.removeEventListener(name, listener);
        }
      };
    }

    ready(media) {
      if (media.readyState >= 1) return Promise.resolve(true);
      return new Promise((resolve, reject) => {
        const finish = (error, ready = true) => {
          clearTimeout(timer);
          media.removeEventListener('loadedmetadata', loaded);
          media.removeEventListener('error', failed);
          if (this.cancelReady === cancel) this.cancelReady = null;
          if (error) reject(error); else resolve(ready);
        };
        const loaded = () => finish();
        const failed = () => finish(new Error('This audio could not open.'));
        const cancel = error => finish(error, false);
        const timer = setTimeout(
          () => finish(new Error('Audio preparation timed out. Choose Play to retry.')),
          this.timeoutMs
        );
        this.cancelReady = cancel;
        media.addEventListener('loadedmetadata', loaded);
        media.addEventListener('error', failed);
        media.load();
      });
    }

    async select(id) {
      const option = this.options.get(id);
      if (!option) throw new Error('This listening view is unavailable.');
      if (id === this.option.id && !this.error) return true;
      const position = this.now();
      const wanted = this.wanted;
      const request = ++this.generation;
      this.cancelReady?.();
      this.unbindMedia();
      const previous = this.media;
      previous.pause();
      // Separate elements isolate late play promises from the new selection.
      this.media = previous.cloneNode(false);
      this.media.src = option.path;
      this.media.muted = this.muted;
      previous.replaceWith(this.media);
      previous.removeAttribute('src');
      previous.load();
      this.option = option;
      this.position = this.clamp(position);
      this.wanted = wanted;
      this.loading = true;
      this.pendingPlay = null;
      this.error = '';
      this.bindMedia();
      this.setVolume(this.volume);
      if (this.loop) this.setLoop(this.loop);
      const media = this.media;
      this.emit();
      try {
        if (!await this.ready(media) || request !== this.generation) return false;
        this.position = this.clamp(this.position);
        media.currentTime = this.position - option.offset;
        this.loading = false;
        this.emit();
        if (this.wanted) await this.start(media, request);
        return !this.error;
      } catch (error) {
        this.fail(error, media, request);
        return false;
      }
    }

    async start(media, request) {
      if (media !== this.media || request !== this.generation || !this.wanted) return;
      const attempt = {};
      this.pendingPlay = attempt;
      try {
        await media.play();
        if (media !== this.media || request !== this.generation || !this.wanted) media.pause();
      } catch (error) {
        if (this.pendingPlay === attempt && this.wanted) this.fail(error, media, request);
      } finally {
        if (media === this.media && request === this.generation && this.pendingPlay === attempt) {
          this.pendingPlay = null;
          this.emit();
        }
      }
    }

    fail(error, media, request) {
      if (media !== this.media || request !== this.generation) return;
      this.loading = false;
      this.wanted = false;
      media.pause();
      this.error = error.message || 'Playback could not start. Choose Play to retry.';
      this.emit();
    }

    async play() {
      this.wanted = true;
      this.error = '';
      if (this.loading) { this.emit(); return; }
      const media = this.media;
      const request = this.generation;
      if (this.now() >= this.bounds()[1] - .01) this.seek(this.bounds()[0]);
      try {
        if (media.readyState < 1) {
          this.loading = true;
          this.emit();
          if (!await this.ready(media) || request !== this.generation) return;
          this.position = this.clamp(this.position);
          media.currentTime = this.position - this.option.offset;
          this.loading = false;
        }
        await this.start(media, request);
      } catch (error) { this.fail(error, media, request); }
    }

    pause() {
      this.position = this.now();
      this.wanted = false;
      this.media.pause();
      this.emit();
    }

    toggle() { return this.wanted ? this.pause() : this.play(); }

    seek(time) {
      if (!Number.isFinite(time)) throw new Error('Seek time must be finite.');
      this.position = this.clamp(time);
      if (!this.loading && this.media.readyState >= 1) {
        this.media.currentTime = this.position - this.option.offset;
      }
      this.emit();
    }

    setVolume(volume) {
      if (!Number.isFinite(volume) || volume < 0 || volume > 1) {
        throw new Error('Volume must be between zero and one.');
      }
      this.volume = volume;
      this.media.volume = volume * this.option.gain;
      this.emit();
    }

    setLoop(range) {
      if (range && (!Number.isFinite(range.start) || !Number.isFinite(range.end))) {
        throw new Error('Loop boundaries must be finite.');
      }
      if (range && range.end <= range.start) throw new Error('Loop end must follow its start.');
      const start = range ? this.clamp(range.start) : 0;
      const end = range ? this.clamp(range.end) : 0;
      this.loop = range && end > start ? {start, end} : null;
      this.emit();
    }

    advance() {
      this.position = this.now();
      if (this.wanted && this.loop && this.position >= this.loop.end) {
        this.seek(this.loop.start);
      } else this.emit();
    }

    tick() {
      if (this.frame !== null) return;
      const next = () => {
        this.frame = null;
        if (!this.media.paused && !this.loading) {
          this.advance();
          this.frame = requestAnimationFrame(next);
        }
      };
      this.frame = requestAnimationFrame(next);
      this.emit();
    }

    destroy() {
      ++this.generation;
      this.cancelReady?.();
      this.unbindMedia();
      this.pause();
      if (this.frame !== null) cancelAnimationFrame(this.frame);
      this.frame = null;
      globalThis.removeEventListener?.('pagehide', this.onPageHide);
      this.listeners.clear();
    }
  }

  class EditionMatrix {
    constructor(transport, {editions = [], parts = [], initialEdition = null} = {}) {
      this.transport = transport;
      this.editions = editions;
      this.parts = parts;
      this.partMap = new Map(parts.map(part => [part.id, part]));
      this.editionMap = new Map(editions.map(edition => [edition.id, edition]));
      this.reverse = new Map();
      for (const edition of editions) {
        if (edition.mixOption) this.reverse.set(edition.mixOption, {edition: edition.id, solo: null});
      }
      for (const part of parts) {
        const mapping = part.options || {};
        for (const [edId, optId] of Object.entries(mapping)) {
          if (optId) this.reverse.set(optId, {edition: edId, solo: part.id});
        }
      }
      const current = this.reverse.get(transport.state().option);
      this.edition = current?.edition || initialEdition || editions[0]?.id || null;
      this.solo = current?.solo || null;
    }

    optionFor(editionId = this.edition, partId = this.solo) {
      if (!partId) {
        const mix = this.editionMap.get(editionId)?.mixOption;
        return mix && this.transport.options.has(mix) ? mix : null;
      }
      const part = this.partMap.get(partId);
      const optId = part?.options?.[editionId] || null;
      return optId && this.transport.options.has(optId) ? optId : null;
    }

    available(editionId = this.edition, partId = this.solo) {
      return this.optionFor(editionId, partId) !== null;
    }

    syncFromOption(optionId) {
      const hit = this.reverse.get(optionId);
      if (hit) {
        this.edition = hit.edition;
        this.solo = hit.solo;
      }
      return hit || null;
    }

    async selectEdition(editionId) {
      const target = this.optionFor(editionId, this.solo);
      if (!target) {
        throw new Error(`No matching counterpart in ${this.editionMap.get(editionId)?.label || editionId}.`);
      }
      this.edition = editionId;
      return this.transport.select(target);
    }

    async toggleSolo(partId) {
      const nextSolo = partId && this.solo !== partId ? partId : null;
      const target = this.optionFor(this.edition, nextSolo);
      if (!target) {
        throw new Error(`Part is unavailable in ${this.editionMap.get(this.edition)?.label || this.edition}.`);
      }
      this.solo = nextSolo;
      return this.transport.select(target);
    }
  }

  function token(styles, name, fallback) {
    const value = styles?.getPropertyValue?.(name)?.trim();
    return value || fallback;
  }

  function parseRgb(color, fallback = [140, 160, 175]) {
    if (!color) return fallback;
    const hex = color.trim();
    if (hex.startsWith('#')) {
      if (hex.length === 4) {
        return [1, 2, 3].map(i => parseInt(hex[i] + hex[i], 16));
      }
      if (hex.length >= 7) {
        return [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
      }
    }
    const m = hex.match(/rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/i);
    if (m) return [Number(m[1]), Number(m[2]), Number(m[3])];
    return fallback;
  }

  function blendRgb(lowRgb, midRgb, highRgb, wl, wh, alpha = 1) {
    const wm = Math.max(0, 1 - wl - wh);
    const r = Math.round(lowRgb[0] * wl + midRgb[0] * wm + highRgb[0] * wh);
    const g = Math.round(lowRgb[1] * wl + midRgb[1] * wm + highRgb[1] * wh);
    const b = Math.round(lowRgb[2] * wl + midRgb[2] * wm + highRgb[2] * wh);
    return alpha < 1 ? `rgba(${r},${g},${b},${alpha})` : `rgb(${r},${g},${b})`;
  }

  function sizeCanvas(element) {
    const rect = element.getBoundingClientRect();
    const width = rect.width;
    const height = rect.height;
    if (!width || !height) return null;
    const dpr = globalThis.devicePixelRatio || 1;
    const pw = Math.round(width * dpr);
    const ph = Math.round(height * dpr);
    if (element.width !== pw || element.height !== ph) {
      element.width = pw;
      element.height = ph;
    }
    const ctx = element.getContext('2d');
    if (!ctx) return null;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return {ctx, width, height, dpr};
  }

  // Render a 3-layer harmonic chromatogram (silk aura + outer transient tips + warm core)
  function renderChromatogramOffscreen(bins, width, height, dpr, lowRgb, midRgb, highRgb, topPad = 3) {
    const pw = Math.max(1, Math.round(width * dpr));
    const ph = Math.max(1, Math.round(height * dpr));
    const off = globalThis.document.createElement('canvas');
    off.width = pw;
    off.height = ph;
    const octx = off.getContext('2d');
    octx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const usableH = Math.max(6, height - topPad * 2);
    const midY = topPad + usableH / 2;
    const isSpectral = Array.isArray(bins[0]);
    const count = Math.max(1, Math.min(bins.length, Math.floor(width / 2.1)));
    const cell = width / count;
    const barW = Math.max(1.05, cell - 0.85);

    const cols = [];
    for (let i = 0; i < count; i++) {
      const a = Math.floor((i / count) * bins.length);
      const b = Math.max(a + 1, Math.floor(((i + 1) / count) * bins.length));
      if (isSpectral) {
        let peak = 0, sumL = 0, sumH = 0, wSum = 0;
        for (let j = a; j < b; j++) {
          const item = bins[j];
          const amp = item ? item[0] : 0;
          if (amp > peak) peak = amp;
          const w = amp + 1;
          sumL += (item ? item[1] : 34) * w;
          sumH += (item ? item[2] : 33) * w;
          wSum += w;
        }
        cols.push({
          amp: peak / 100,
          wl: Math.max(0, Math.min(1, sumL / wSum / 100)),
          wh: Math.max(0, Math.min(1, sumH / wSum / 100)),
        });
      } else {
        let peak = 0;
        for (let j = a; j < b; j++) peak = Math.max(peak, Number(bins[j]) || 0);
        cols.push({amp: Math.min(1, peak), wl: 0.25, wh: 0.25});
      }
    }

    // 1. Soft continuous harmonic silk silhouette connecting adjacent bins
    octx.fillStyle = blendRgb(lowRgb, midRgb, highRgb, 0.3, 0.2, 0.20);
    octx.beginPath();
    octx.moveTo(0, midY);
    for (let i = 0; i < count; i++) {
      const x = i * cell + barW * 0.5;
      const bodyH = cols[i].amp * usableH * 0.42;
      octx.lineTo(x, midY - bodyH);
    }
    octx.lineTo(width, midY);
    for (let i = count - 1; i >= 0; i--) {
      const x = i * cell + barW * 0.5;
      const bodyH = cols[i].amp * usableH * 0.42;
      octx.lineTo(x, midY + bodyH);
    }
    octx.closePath();
    octx.fill();

    // 2. Crisp spectral filaments + inner warm harmonic core
    for (let i = 0; i < count; i++) {
      const {amp, wl, wh} = cols[i];
      if (amp <= 0.008) continue;
      const x = i * cell;
      const fullH = Math.max(1.6, amp * usableH);
      // Outer filament weighted toward mid/high air & transient precision
      octx.fillStyle = blendRgb(lowRgb, midRgb, highRgb, wl * 0.65, Math.min(1, wh * 1.2 + 0.08));
      octx.fillRect(x, midY - fullH / 2, barW, fullH);

      // Inner core weighted toward warm low & midrange foundation
      const coreRatio = 0.34 + wl * 0.44;
      const coreH = Math.max(1.2, fullH * coreRatio);
      if (fullH > 4) {
        octx.fillStyle = blendRgb(lowRgb, midRgb, highRgb, Math.min(1, wl * 1.25 + 0.12), wh * 0.35);
        octx.fillRect(x, midY - coreH / 2, barW, coreH);
      }
    }

    return off;
  }

  function mountWaveform(canvas, transport, getValues, options = {}) {
    let frame = 0;
    let dragging = false;
    let hoverRatio = null;
    let cache = null;
    const getDuration = options.getDuration || (() => transport.state().bounds[1]);
    const getSections = options.getSections || (() => []);
    const getHighlight = options.getHighlight || (() => transport.state().loop);
    const onHoverTime = options.onHoverTime || null;

    const draw = () => {
      frame = 0;
      const box = sizeCanvas(canvas);
      if (!box) return;
      const {ctx, width, height, dpr} = box;
      const raw = getValues(transport.state());
      const bins = Array.isArray(raw) ? raw : (raw?.bins || []);
      ctx.clearRect(0, 0, width, height);
      if (!bins.length) return;

      const styles = globalThis.getComputedStyle?.(canvas);
      const lowRgb = parseRgb(token(styles, '--audition-spec-low', '#c26438'));
      const midRgb = parseRgb(token(styles, '--audition-spec-mid', '#3a7a6e'));
      const highRgb = parseRgb(token(styles, '--audition-spec-high', '#4f86b8'));
      const accentColor = token(styles, '--audition-accent', '#9c5d38');
      const loopFill = token(styles, '--audition-loop-fill', 'rgba(156, 93, 56, 0.14)');
      const lineColor = token(styles, '--audition-line', '#cfd4cc');
      const mutedColor = token(styles, '--audition-muted', '#66756f');
      const monoFont = token(styles, '--audition-font-mono', 'ui-monospace, monospace');

      const duration = Math.max(0.001, getDuration());
      const state = transport.state();
      const progress = Math.max(0, Math.min(1, state.position / duration));
      const highlight = getHighlight();
      if (highlight && highlight.end > highlight.start) {
        const x0 = Math.max(0, (highlight.start / duration) * width);
        const x1 = Math.min(width, (highlight.end / duration) * width);
        ctx.fillStyle = loopFill;
        ctx.fillRect(x0, 0, Math.max(1, x1 - x0), height);
      }

      const sections = getSections();
      const topPad = sections.length ? 14 : 3;
      const firstVal = Array.isArray(bins[0]) ? bins[0][0] : bins[0];
      const midVal = Array.isArray(bins[bins.length >> 1]) ? bins[bins.length >> 1][0] : bins[bins.length >> 1];
      const key = `${ Math.round(width * dpr) }x${ Math.round(height * dpr) }:${bins.length}:${firstVal}:${midVal}:${topPad}:${lowRgb.join(',')}:${midRgb.join(',')}:${highRgb.join(',')}`;
      if (!cache || cache.key !== key) {
        cache = {
          key,
          buffer: renderChromatogramOffscreen(bins, width, height, dpr, lowRgb, midRgb, highRgb, topPad),
        };
      }

      // Section locator flags along top rail
      if (sections.length) {
        ctx.font = `500 9.5px ${monoFont}`;
        let lastTextEnd = -20;
        sections.forEach((sec, idx) => {
          const sx = (sec.start / duration) * width;
          if (sx > 1) {
            ctx.strokeStyle = lineColor;
            ctx.lineWidth = 0.75;
            ctx.beginPath();
            ctx.moveTo(sx, 0);
            ctx.lineTo(sx, height);
            ctx.stroke();
          }
          const label = `${String(idx + 1).padStart(2, '0')} ${sec.name || sec.label}`;
          if (sx + 4 > lastTextEnd && sx < width - 44) {
            ctx.fillStyle = state.position >= sec.start && state.position < sec.end ? accentColor : mutedColor;
            ctx.fillText(label, sx + 4, 9.5);
            lastTextEnd = sx + ctx.measureText(label).width + 14;
          }
        });
      }

      const off = cache.buffer;
      const splitPx = Math.round(progress * width * dpr);
      const splitCss = splitPx / dpr;
      if (splitPx > 0 && state.position > 0) {
        ctx.globalAlpha = 1;
        ctx.drawImage(off, 0, 0, splitPx, off.height, 0, 0, splitCss, height);
      }
      if (splitPx < off.width) {
        ctx.globalAlpha = state.position > 0 ? 0.40 : 0.72;
        ctx.drawImage(off, splitPx, 0, off.width - splitPx, off.height, splitCss, 0, width - splitCss, height);
      }
      ctx.globalAlpha = 1;

      if (hoverRatio !== null) {
        const hx = Math.max(0.5, Math.min(width - 0.5, hoverRatio * width));
        ctx.fillStyle = accentColor;
        ctx.globalAlpha = 0.32;
        ctx.fillRect(hx - 0.5, 0, 1, height);
        ctx.globalAlpha = 1;
      }

      const cursorX = Math.max(0.75, Math.min(width - 0.75, progress * width));
      ctx.fillStyle = accentColor;
      ctx.fillRect(cursorX - 0.75, 0, 1.5, height);
    };

    const schedule = () => {
      if (!frame && typeof requestAnimationFrame === 'function') {
        frame = requestAnimationFrame(draw);
      }
    };

    const ratioAt = clientX => {
      const rect = canvas.getBoundingClientRect();
      return rect.width ? Math.max(0, Math.min(1, (clientX - rect.left) / rect.width)) : null;
    };

    const seekAtClientX = clientX => {
      const r = ratioAt(clientX);
      if (r !== null) transport.seek(r * Math.max(0.001, getDuration()));
    };

    const onPointerDown = event => {
      dragging = true;
      canvas.setPointerCapture?.(event.pointerId);
      seekAtClientX(event.clientX);
    };
    const onPointerMove = event => {
      hoverRatio = ratioAt(event.clientX);
      if (hoverRatio !== null && onHoverTime) onHoverTime(hoverRatio * Math.max(0.001, getDuration()));
      if (dragging) seekAtClientX(event.clientX);
      else schedule();
    };
    const onPointerUp = () => { dragging = false; };
    const onPointerLeave = () => {
      hoverRatio = null;
      if (onHoverTime) onHoverTime(null);
      schedule();
    };

    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerup', onPointerUp);
    canvas.addEventListener('pointercancel', onPointerUp);
    canvas.addEventListener('pointerleave', onPointerLeave);
    const unsubscribe = transport.subscribe(schedule);
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(schedule) : null;
    observer?.observe(canvas);
    globalThis.addEventListener?.('resize', schedule);
    schedule();

    return {
      redraw: schedule,
      destroy() {
        if (frame) cancelAnimationFrame(frame);
        unsubscribe();
        observer?.disconnect();
        globalThis.removeEventListener?.('resize', schedule);
        canvas.removeEventListener('pointerdown', onPointerDown);
        canvas.removeEventListener('pointermove', onPointerMove);
        canvas.removeEventListener('pointerup', onPointerUp);
        canvas.removeEventListener('pointercancel', onPointerUp);
        canvas.removeEventListener('pointerleave', onPointerLeave);
      },
    };
  }

  function mountStemConsole(lanes, transport, options = {}) {
    let frame = 0;
    let dragging = false;
    let hoverRatio = null;
    const caches = new WeakMap();
    const getDuration = options.getDuration || (() => transport.state().bounds[1] || 1);
    const getSections = options.getSections || (() => []);
    const getHighlight = options.getHighlight || (() => transport.state().loop);
    const onHoverTime = options.onHoverTime || null;

    const getOffscreen = (canvas, bins, width, height, dpr, lowRgb, midRgb, highRgb) => {
      const pw = Math.max(1, Math.round(width * dpr));
      const ph = Math.max(1, Math.round(height * dpr));
      let entry = caches.get(canvas);
      const firstVal = bins[0]?.[0] ?? bins[0] ?? -1;
      const midVal = bins[bins.length >> 1]?.[0] ?? bins[bins.length >> 1] ?? -1;
      const key = `${pw}x${ph}:${bins.length}:${firstVal}:${midVal}:${lowRgb.join(',')}:${midRgb.join(',')}:${highRgb.join(',')}`;
      if (entry && entry.key === key) return entry.buffer;
      const off = renderChromatogramOffscreen(bins, width, height, dpr, lowRgb, midRgb, highRgb, 2);
      caches.set(canvas, {key, buffer: off});
      return off;
    };

    const drawAll = () => {
      frame = 0;
      if (!lanes.length) return;
      const sampleEl = lanes[0].canvas;
      const styles = globalThis.getComputedStyle?.(sampleEl);
      const lowRgb = parseRgb(token(styles, '--audition-spec-low', '#d47448'));
      const midRgb = parseRgb(token(styles, '--audition-spec-mid', '#5da3c9'));
      const highRgb = parseRgb(token(styles, '--audition-spec-high', '#bce8ff'));
      const accentColor = token(styles, '--audition-accent', '#9c5d38');
      const lineColor = token(styles, '--audition-line', 'rgba(128,128,128,0.25)');
      const loopFill = token(styles, '--audition-loop-fill', 'rgba(156,93,56,0.12)');

      const state = transport.state();
      const duration = Math.max(0.001, getDuration());
      const progress = Math.max(0, Math.min(1, state.position / duration));
      const highlight = getHighlight();
      const sections = getSections();

      for (const lane of lanes) {
        const box = sizeCanvas(lane.canvas);
        if (!box) continue;
        const {ctx, width, height, dpr} = box;
        ctx.clearRect(0, 0, width, height);

        const available = lane.isAvailable ? lane.isAvailable() : true;
        const audible = lane.isAudible ? lane.isAudible() : true;
        const bins = lane.getBins() || [];

        if (highlight && highlight.end > highlight.start) {
          const x0 = Math.max(0, (highlight.start / duration) * width);
          const x1 = Math.min(width, (highlight.end / duration) * width);
          ctx.fillStyle = loopFill;
          ctx.fillRect(x0, 0, Math.max(1, x1 - x0), height);
        }

        ctx.strokeStyle = lineColor;
        ctx.lineWidth = 0.5;
        ctx.globalAlpha = 0.5;
        ctx.beginPath();
        ctx.moveTo(0, height / 2);
        ctx.lineTo(width, height / 2);
        for (const sec of sections) {
          if (sec.start > 0 && sec.start < duration) {
            const sx = (sec.start / duration) * width;
            ctx.moveTo(sx, 0);
            ctx.lineTo(sx, height);
          }
        }
        ctx.stroke();
        ctx.globalAlpha = 1;

        if (bins.length && available) {
          const off = getOffscreen(lane.canvas, bins, width, height, dpr, lowRgb, midRgb, highRgb);
          const splitPx = Math.round(progress * width * dpr);
          const splitCss = splitPx / dpr;
          const playedAlpha = audible ? 1.0 : 0.26;
          const restAlpha = audible ? 0.40 : 0.12;

          if (splitPx > 0 && state.position > 0) {
            ctx.globalAlpha = playedAlpha;
            ctx.drawImage(off, 0, 0, splitPx, off.height, 0, 0, splitCss, height);
          }
          if (splitPx < off.width) {
            ctx.globalAlpha = state.position > 0 ? restAlpha : (audible ? 0.68 : 0.18);
            ctx.drawImage(
              off,
              splitPx,
              0,
              off.width - splitPx,
              off.height,
              splitCss,
              0,
              width - splitCss,
              height
            );
          }
          ctx.globalAlpha = 1;
        }

        if (hoverRatio !== null) {
          const hx = Math.max(0.5, Math.min(width - 0.5, hoverRatio * width));
          ctx.fillStyle = accentColor;
          ctx.globalAlpha = 0.24;
          ctx.fillRect(hx - 0.5, 0, 1, height);
        }
        const cursorX = Math.max(0.75, Math.min(width - 0.75, progress * width));
        ctx.fillStyle = accentColor;
        ctx.globalAlpha = audible ? 0.96 : 0.32;
        ctx.fillRect(cursorX - 0.65, 0, 1.3, height);
        ctx.globalAlpha = 1;
      }
    };

    const schedule = () => {
      if (!frame && typeof requestAnimationFrame === 'function') {
        frame = requestAnimationFrame(drawAll);
      }
    };

    const cleanups = [];
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(schedule) : null;

    for (const lane of lanes) {
      const c = lane.canvas;
      const ratioAt = clientX => {
        const rect = c.getBoundingClientRect();
        return rect.width ? Math.max(0, Math.min(1, (clientX - rect.left) / rect.width)) : null;
      };
      const seekAt = clientX => {
        const r = ratioAt(clientX);
        if (r !== null) transport.seek(r * Math.max(0.001, getDuration()));
      };
      const down = e => {
        dragging = true;
        c.setPointerCapture?.(e.pointerId);
        seekAt(e.clientX);
      };
      const move = e => {
        hoverRatio = ratioAt(e.clientX);
        if (hoverRatio !== null && onHoverTime) onHoverTime(hoverRatio * Math.max(0.001, getDuration()));
        if (dragging) seekAt(e.clientX);
        else schedule();
      };
      const up = () => { dragging = false; };
      const leave = () => {
        hoverRatio = null;
        if (onHoverTime) onHoverTime(null);
        schedule();
      };
      c.addEventListener('pointerdown', down);
      c.addEventListener('pointermove', move);
      c.addEventListener('pointerup', up);
      c.addEventListener('pointercancel', up);
      c.addEventListener('pointerleave', leave);
      observer?.observe(c);
      cleanups.push(() => {
        c.removeEventListener('pointerdown', down);
        c.removeEventListener('pointermove', move);
        c.removeEventListener('pointerup', up);
        c.removeEventListener('pointercancel', up);
        c.removeEventListener('pointerleave', leave);
      });
    }

    const unsubscribe = transport.subscribe(schedule);
    globalThis.addEventListener?.('resize', schedule);
    schedule();

    return {
      redraw: schedule,
      destroy() {
        if (frame) cancelAnimationFrame(frame);
        unsubscribe();
        observer?.disconnect();
        globalThis.removeEventListener?.('resize', schedule);
        for (const fn of cleanups) fn();
      },
    };
  }

  function normalizeNote(raw) {
    return Array.isArray(raw)
      ? {start: raw[0], end: raw[1], pitch: raw[2], velocity: raw[3] ?? 96}
      : raw;
  }

  function mountPianoRoll(canvas, transport, getTrack, options = {}) {
    let frame = 0;
    let visible = [];
    const getWindow = options.getWindowSeconds || (() => 16);
    const onSelectNote = options.onSelectNote || null;

    const draw = () => {
      frame = 0;
      if (options.isOpen && !options.isOpen()) return;
      const track = getTrack();
      const box = sizeCanvas(canvas);
      if (!box || !track) return;
      const {ctx, width, height} = box;
      ctx.clearRect(0, 0, width, height);

      const styles = globalThis.getComputedStyle?.(canvas);
      const bgColor = token(styles, '--audition-roll-bg', 'transparent');
      const blackKeyColor = token(styles, '--audition-roll-black-key', 'rgba(0, 0, 0, 0.04)');
      const gridColor = token(styles, '--audition-roll-grid', 'rgba(128, 128, 128, 0.22)');
      const barColor = token(styles, '--audition-roll-bar', 'rgba(128, 128, 128, 0.48)');
      const mutedColor = token(styles, '--audition-muted', '#66756f');
      const accentColor = token(styles, '--audition-accent', '#9c5d38');
      const monoFont = token(styles, '--audition-font-mono', 'ui-monospace, monospace');
      const noteColor = track.color || accentColor;

      if (bgColor !== 'transparent') {
        ctx.fillStyle = bgColor;
        ctx.fillRect(0, 0, width, height);
      }

      const notes = (track.notes || []).map(normalizeNote);
      const winLen = Math.max(2, Number(getWindow()) || 16);
      const now = transport.now();
      const origin = Number(track.gridOrigin) || 0;
      let start = Math.max(0, Math.floor((now - origin) / winLen) * winLen + origin);
      if (start > now) start = 0;
      const end = start + winLen;

      const left = 46;
      const right = width - 12;
      const top = 22;
      const velLaneH = 32;
      const rollBottom = height - velLaneH - 18;
      const velBottom = height - 16;
      const span = Math.max(10, right - left);

      const pitches = notes.map(n => n.pitch);
      const lo = pitches.length ? Math.min(...pitches) - 1 : 58;
      const hi = pitches.length ? Math.max(...pitches) + 1 : 72;
      const rows = Math.max(5, hi - lo + 1);
      const rowH = (rollBottom - top) / rows;
      const xOf = t => left + ((t - start) / winLen) * span;
      const yOf = p => rollBottom - (p - lo + 1) * rowH;

      ctx.font = `10px ${monoFont}`;
      for (let p = lo; p <= hi; p++) {
        if ([1, 3, 6, 8, 10].includes(((p % 12) + 12) % 12)) {
          ctx.fillStyle = blackKeyColor;
          ctx.fillRect(left, yOf(p), span, rowH);
        }
        ctx.strokeStyle = gridColor;
        ctx.lineWidth = 0.5;
        ctx.beginPath();
        ctx.moveTo(left, yOf(p));
        ctx.lineTo(right, yOf(p));
        ctx.stroke();
        if (p === lo || p % 12 === 0 || rows <= 10) {
          ctx.fillStyle = mutedColor;
          const label = track.kind === 'noise' ? 'Cue' : track.kind === 'drum' ? `GM ${p}` : pitchName(p);
          ctx.fillText(label, 6, yOf(p) + rowH * 0.72);
        }
      }

      // Separator between pitch matrix and Ableton-style velocity lane
      ctx.strokeStyle = barColor;
      ctx.lineWidth = 0.75;
      ctx.beginPath();
      ctx.moveTo(0, rollBottom + 3);
      ctx.lineTo(right, rollBottom + 3);
      ctx.stroke();
      ctx.fillStyle = mutedColor;
      ctx.fillText('VEL', 6, velBottom - 8);

      const bpm = Number(track.bpm) || 120;
      const beat = 60 / bpm;
      let lastLabelX = -100;
      for (let b = Math.ceil((start - origin) / beat); origin + b * beat <= end; b++) {
        const t = origin + b * beat;
        const xx = xOf(t);
        const isBar = ((b % 4) + 4) % 4 === 0;
        ctx.strokeStyle = isBar ? barColor : gridColor;
        ctx.lineWidth = isBar ? 0.85 : 0.45;
        ctx.beginPath();
        ctx.moveTo(xx, top);
        ctx.lineTo(xx, velBottom);
        ctx.stroke();
        if (isBar && xx - lastLabelX > 52) {
          ctx.fillStyle = mutedColor;
          ctx.fillText(formatTime(t), xx + 3, 14);
          lastLabelX = xx;
        }
      }

      visible = [];
      const inWindow = notes.filter(n => n.end > start && n.start < end);
      for (const n of inWindow) {
        const xx = xOf(Math.max(start, n.start));
        const yy = yOf(n.pitch) + 1;
        const w = Math.max(2.5, xOf(Math.min(end, n.end)) - xx - 0.8);
        const h = Math.max(2.5, rowH - 2);
        const velNorm = Math.min(1, Math.max(0.08, n.velocity / 127));
        ctx.fillStyle = noteColor;
        ctx.globalAlpha = 0.36 + velNorm * 0.64;
        ctx.beginPath();
        ctx.roundRect ? ctx.roundRect(xx, yy, w, h, 1.5) : ctx.rect(xx, yy, w, h);
        ctx.fill();
        // Crisp attack cap
        ctx.globalAlpha = 0.95;
        ctx.fillRect(xx, yy, Math.min(2, w), h);

        // Velocity stem pin in bottom lane
        const vh = velNorm * (velLaneH - 8);
        ctx.globalAlpha = 0.65;
        ctx.fillRect(xx, velBottom - vh, 1.3, vh);
        ctx.beginPath();
        ctx.arc(xx + 0.65, velBottom - vh, 2, 0, Math.PI * 2);
        ctx.fill();

        visible.push({x: xx, y: yy, w, h, note: n});
      }
      ctx.globalAlpha = 1;

      if (!inWindow.length) {
        ctx.fillStyle = mutedColor;
        ctx.textAlign = 'center';
        ctx.fillText('Part rests in this window', left + span / 2, (top + rollBottom) / 2);
        ctx.textAlign = 'left';
      }

      if (now >= start && now <= end) {
        const cx = xOf(now);
        ctx.strokeStyle = accentColor;
        ctx.lineWidth = 1.35;
        ctx.beginPath();
        ctx.moveTo(cx, top - 2);
        ctx.lineTo(cx, velBottom);
        ctx.stroke();
      }
      ctx.fillStyle = mutedColor;
      const cap = track.duration ? Math.min(end, track.duration) : end;
      ctx.fillText(`${formatTime(start)} — ${formatTime(cap)}`, left, height - 4);
    };

    const schedule = () => {
      if (!frame && typeof requestAnimationFrame === 'function') {
        frame = requestAnimationFrame(draw);
      }
    };

    const onClick = event => {
      if (!onSelectNote) return;
      const rect = canvas.getBoundingClientRect();
      const x = event.clientX - rect.left;
      const y = event.clientY - rect.top;
      const hit = visible.find(v => x >= v.x && x <= v.x + v.w && y >= v.y && y <= v.y + v.h);
      if (hit) {
        const n = hit.note;
        onSelectNote({
          pitch: n.pitch,
          name: pitchName(n.pitch),
          start: n.start,
          end: n.end,
          duration: Math.max(0, n.end - n.start),
          velocity: n.velocity,
        });
      }
    };

    canvas.addEventListener('click', onClick);
    const unsubscribe = transport.subscribe(schedule);
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(schedule) : null;
    observer?.observe(canvas);
    globalThis.addEventListener?.('resize', schedule);
    schedule();

    return {
      redraw: schedule,
      destroy() {
        if (frame) cancelAnimationFrame(frame);
        unsubscribe();
        observer?.disconnect();
        globalThis.removeEventListener?.('resize', schedule);
        canvas.removeEventListener('click', onClick);
      },
    };
  }

  function bindKeyboard(transport, root = globalThis, hooks = {}) {
    const onKeyDown = event => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const tag = globalThis.document?.activeElement?.tagName;
      if (tag && INTERACTIVE_TAGS.has(tag)) return;
      if (event.code === 'Space') {
        event.preventDefault();
        void Promise.resolve(transport.toggle()).catch(() => {});
      } else if (event.code === 'ArrowRight') {
        event.preventDefault();
        transport.seek(transport.now() + 5);
      } else if (event.code === 'ArrowLeft') {
        event.preventDefault();
        transport.seek(transport.now() - 5);
      } else if (event.key === 'a' || event.key === 'A') {
        if (hooks.onFlipAB) { event.preventDefault(); hooks.onFlipAB(); }
      } else if (event.key === 'l' || event.key === 'L') {
        if (hooks.onToggleLoop) { event.preventDefault(); hooks.onToggleLoop(); }
      } else if (event.key === 'm' || event.key === 'M') {
        if (hooks.onFullMix) { event.preventDefault(); hooks.onFullMix(); }
      } else if (/^[1-9]$/.test(event.key) && hooks.onDigit) {
        event.preventDefault();
        hooks.onDigit(Number(event.key) - 1);
      }
    };
    root.addEventListener?.('keydown', onKeyDown);
    return () => root.removeEventListener?.('keydown', onKeyDown);
  }

  function read() {
    return JSON.parse(document.getElementById('setloom-audition-data').textContent);
  }

  function bindDownloads(exports, root = document) {
    root.addEventListener('click', event => {
      const link = event.target.closest?.('a[download]');
      if (!link) return;
      const href = link.getAttribute('href') || '';
      let entry = exports[href];
      if (!entry) {
        try { entry = exports[decodeURIComponent(href)]; } catch { return; }
      }
      if (!entry) return;
      event.preventDefault();
      const bytes = Uint8Array.from(atob(entry.base64), character => character.charCodeAt(0));
      const url = URL.createObjectURL(new Blob([bytes], {type: entry.mime}));
      const download = document.createElement('a');
      download.href = url;
      download.download = link.download || decodeURIComponent(link.getAttribute('href')).split('/').at(-1);
      document.body.appendChild(download);
      download.click();
      download.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    });
  }

  return {
    Transport,
    EditionMatrix,
    read,
    bindDownloads,
    bindKeyboard,
    formatTime,
    formatBarBeat,
    pitchName,
    mountWaveform,
    mountStemConsole,
    mountPianoRoll,
  };
})();
