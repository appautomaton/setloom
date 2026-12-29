/* SPDX-License-Identifier: AGPL-3.0-only */
/* File-local media transport and composable token-driven studio primitives. */
'use strict';
globalThis.SetloomAudition = (() => {
  const NOTE_NAMES = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
  const FORM_TAGS = new Set(['INPUT', 'SELECT', 'TEXTAREA', 'AUDIO']);
  const SPACE_INTERACTIVE_TAGS = new Set(['BUTTON', 'SUMMARY', 'A']);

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
      // A local MP3 can have the right currentTime but decode the wrong VBR
      // frame. Its companion uses the same packets with a sample table.
      const local = globalThis.location?.protocol === 'file:' &&
        media.canPlayType?.('audio/mp4; codecs="mp4a.6B"');
      this.options = new Map(session.options.map(option => {
        const offset = option.offset ?? 0;
        const gain = option.gain ?? 1;
        if (!Number.isFinite(offset) || offset < 0) {
          throw new Error('Option offset must be finite and non-negative.');
        }
        if (!Number.isFinite(gain) || gain <= 0 || gain > 1) {
          throw new Error('Option gain must be in (0, 1].');
        }
        const copy = {...option, offset, gain};
        if (local && option.seekPath) {
          copy.originalPath = option.path;
          copy.path = option.seekPath;
        }
        return [option.id, copy];
      }));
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
      this.playbackRate = Number.isFinite(media.playbackRate) && media.playbackRate > 0 ? media.playbackRate : 1;
      this.generation = 0;
      this.pendingPlay = null;
      this.listeners = new Set();
      this.cancelReady = null;
      this.frame = null;
      this.bindMedia();
      if (this.option.originalPath) media.src = this.option.path;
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
        volume: this.volume, muted: this.muted, playbackRate: this.playbackRate,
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
          if (!this.loading) this.muted = media.muted;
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
            this.seek(this.loop.start, {keepLoop: true});
            void this.play();
          } else {
            this.wanted = false;
            this.position = this.bounds()[1];
            this.emit();
          }
        },
        error: event => {
          // A moved or partially copied room may lack its local index. Retry
          // the original once, retaining the seek queued by ready().
          if (this.option.originalPath && media.readyState === 0) {
            event?.stopImmediatePropagation?.();
            this.option.path = this.option.originalPath;
            delete this.option.originalPath;
            media.src = this.option.path;
            media.load();
            return;
          }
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
      this.media.playbackRate = this.playbackRate;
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
      // Preserve mobile WebKit gesture activation synchronously before awaiting metadata,
      // muting silently until the target seek position is applied.
      if (wanted && media.readyState < 1 && typeof media.play === 'function') {
        media.muted = true;
        try {
          Promise.resolve(media.play()).catch(() => {});
        } catch {
          // Ignore synchronous gesture errors; start() handles playback after metadata.
        }
      }
      this.emit();
      try {
        if (!await this.ready(media) || request !== this.generation) {
          media.pause();
          media.muted = this.muted;
          return false;
        }
        this.position = this.clamp(this.position);
        media.currentTime = this.position - option.offset;
        media.playbackRate = this.playbackRate;
        media.muted = this.muted;
        this.loading = false;
        this.emit();
        if (this.wanted) await this.start(media, request);
        return !this.error;
      } catch (error) {
        media.muted = this.muted;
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

    seek(time, {keepLoop = false} = {}) {
      if (!Number.isFinite(time)) throw new Error('Seek time must be finite.');
      this.position = this.clamp(time);
      if (!keepLoop && this.loop && (this.position < this.loop.start - 0.001 || this.position >= this.loop.end)) {
        this.loop = null;
      }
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

    setPlaybackRate(rate) {
      if (!Number.isFinite(rate) || rate < 0.5 || rate > 2.0) {
        throw new Error('Playback rate must be between 0.5 and 2.0.');
      }
      this.playbackRate = rate;
      this.media.playbackRate = rate;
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
        this.seek(this.loop.start, {keepLoop: true});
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
    // Gentle register separation that preserves low-saturation pastel harmony.
    const pl = Math.pow(Math.max(0, wl), 1.12);
    const pm = Math.pow(Math.max(0, wm), 1.12);
    const ph = Math.pow(Math.max(0, wh), 1.12);
    const norm = pl + pm + ph || 1;
    const r = Math.round((lowRgb[0] * pl + midRgb[0] * pm + highRgb[0] * ph) / norm);
    const g = Math.round((lowRgb[1] * pl + midRgb[1] * pm + highRgb[1] * ph) / norm);
    const b = Math.round((lowRgb[2] * pl + midRgb[2] * pm + highRgb[2] * ph) / norm);
    return alpha < 1 ? `rgba(${r},${g},${b},${alpha})` : `rgb(${r},${g},${b})`;
  }

  function sliceBinsForRange(bins, duration, viewStart, viewEnd) {
    if (!bins.length || duration <= 0) return bins;
    if (viewStart <= 0.001 && viewEnd >= duration - 0.001) return bins;
    const i0 = Math.max(0, Math.floor((viewStart / duration) * bins.length));
    const i1 = Math.min(bins.length, Math.max(i0 + 2, Math.ceil((viewEnd / duration) * bins.length)));
    return bins.slice(i0, i1);
  }

  function sizeCanvas(element, cachedSize = null) {
    let width = cachedSize?.width || 0;
    let height = cachedSize?.height || 0;
    if (!width || !height) {
      const rect = element.getBoundingClientRect();
      width = rect.width;
      height = rect.height;
    }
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
    const targetCols = Math.max(1, Math.floor(width / 2.1));
    const count = targetCols;
    const cell = width / count;
    const barW = Math.max(1.05, cell - 0.85);

    const cols = [];
    if (bins.length >= count) {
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
    } else {
      // Smooth interpolation when zoomed in so filaments stay fine instead of blocky bars.
      const last = Math.max(0, bins.length - 1);
      for (let i = 0; i < count; i++) {
        const pos = count > 1 ? (i / (count - 1)) * last : 0;
        const j0 = Math.floor(pos);
        const j1 = Math.min(last, j0 + 1);
        const f = pos - j0;
        const s = f * f * (3 - 2 * f);
        if (isSpectral) {
          const a = bins[j0] || [0, 34, 33];
          const b = bins[j1] || a;
          cols.push({
            amp: (a[0] + (b[0] - a[0]) * s) / 100,
            wl: Math.max(0, Math.min(1, (a[1] + (b[1] - a[1]) * s) / 100)),
            wh: Math.max(0, Math.min(1, (a[2] + (b[2] - a[2]) * s) / 100)),
          });
        } else {
          const a = Number(bins[j0]) || 0;
          const b = Number(bins[j1]) || a;
          cols.push({amp: Math.min(1, a + (b - a) * s), wl: 0.25, wh: 0.25});
        }
      }
    }

    // 1. Soft continuous harmonic silk silhouette connecting adjacent bins
    octx.fillStyle = blendRgb(lowRgb, midRgb, highRgb, 0.34, 0.24, 0.24);
    octx.beginPath();
    octx.moveTo(0, midY);
    for (let i = 0; i < count; i++) {
      const x = i * cell + barW * 0.5;
      const bodyH = cols[i].amp * usableH * 0.44;
      octx.lineTo(x, midY - bodyH);
    }
    octx.lineTo(width, midY);
    for (let i = count - 1; i >= 0; i--) {
      const x = i * cell + barW * 0.5;
      const bodyH = cols[i].amp * usableH * 0.44;
      octx.lineTo(x, midY + bodyH);
    }
    octx.closePath();
    octx.fill();

    // 2. Crisp vivid spectral filaments + inner warm harmonic core
    for (let i = 0; i < count; i++) {
      const {amp, wl, wh} = cols[i];
      if (amp <= 0.008) continue;
      const x = i * cell;
      const lifted = Math.pow(amp, 0.88);
      const fullH = Math.max(2.0, lifted * usableH);
      // Outer filament preserves gentle pastel spectral register
      octx.fillStyle = blendRgb(lowRgb, midRgb, highRgb, wl * 0.85, Math.min(1, wh * 1.10));
      octx.fillRect(x, midY - fullH / 2, barW, fullH);

      // Inner core softly anchors low & vocal midrange weight
      const coreRatio = 0.36 + wl * 0.40;
      const coreH = Math.max(1.4, fullH * coreRatio);
      if (fullH > 4) {
        octx.fillStyle = blendRgb(lowRgb, midRgb, highRgb, Math.min(1, wl * 1.14 + 0.04), wh * 0.35);
        octx.fillRect(x, midY - coreH / 2, barW, coreH);
      }
    }

    return off;
  }

  // Render a crisp, architectural monochrome fine-bar waveform (default serene studio view)
  function renderMonochromeOffscreen(bins, width, height, dpr, rgb, topPad = 3) {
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
    const count = Math.max(1, Math.floor(width / 2.6));
    const cell = width / count;
    const barW = Math.max(1.1, cell - 1.15);

    const amps = new Float32Array(count);
    if (bins.length >= count) {
      for (let i = 0; i < count; i++) {
        const a = Math.floor((i / count) * bins.length);
        const b = Math.max(a + 1, Math.floor(((i + 1) / count) * bins.length));
        let peak = 0;
        for (let j = a; j < b; j++) {
          const v = isSpectral ? ((bins[j]?.[0] || 0) / 100) : (Number(bins[j]) || 0);
          if (v > peak) peak = v;
        }
        amps[i] = Math.min(1, peak);
      }
    } else {
      const last = Math.max(0, bins.length - 1);
      for (let i = 0; i < count; i++) {
        const pos = count > 1 ? (i / (count - 1)) * last : 0;
        const j0 = Math.floor(pos);
        const j1 = Math.min(last, j0 + 1);
        const f = pos - j0;
        const s = f * f * (3 - 2 * f);
        const a = isSpectral ? ((bins[j0]?.[0] || 0) / 100) : (Number(bins[j0]) || 0);
        const b = isSpectral ? ((bins[j1]?.[0] || 0) / 100) : (Number(bins[j1]) || 0);
        amps[i] = Math.min(1, a + (b - a) * s);
      }
    }

    octx.fillStyle = `rgb(${rgb[0]},${rgb[1]},${rgb[2]})`;
    for (let i = 0; i < count; i++) {
      const amp = amps[i];
      if (amp <= 0.008) continue;
      const x = i * cell;
      const fullH = Math.max(1.6, Math.pow(amp, 0.86) * usableH);
      octx.fillRect(x, midY - fullH / 2, barW, fullH);
    }
    return off;
  }

  function mountWaveform(canvas, transport, getValues, options = {}) {
    let frame = 0;
    let dragging = false;
    let hoverRatio = null;
    let cache = null;
    let cachedSize = null;
    const getDuration = options.getDuration || (() => transport.state().bounds[1]);
    const getViewRange = options.getViewRange || (() => [0, Math.max(0.001, getDuration())]);
    const getSections = options.getSections || (() => []);
    const getHighlight = options.getHighlight || (() => transport.state().loop);
    const isMonochrome = options.isMonochrome || (() => true);
    const onHoverTime = options.onHoverTime || null;

    const currentRange = () => {
      const dur = Math.max(0.001, getDuration());
      const raw = getViewRange();
      const v0 = Math.max(0, Math.min(dur - 0.001, Number(raw?.[0]) || 0));
      const v1 = Math.max(v0 + 0.001, Math.min(dur, Number(raw?.[1]) || dur));
      return [v0, v1, dur];
    };

    const draw = () => {
      frame = 0;
      const box = sizeCanvas(canvas, cachedSize);
      if (!box) return;
      cachedSize = {width: box.width, height: box.height};
      const {ctx, width, height, dpr} = box;
      const raw = getValues(transport.state());
      const allBins = Array.isArray(raw) ? raw : (raw?.bins || []);
      ctx.clearRect(0, 0, width, height);
      if (!allBins.length) return;

      const styles = globalThis.getComputedStyle?.(canvas);
      const monoMode = Boolean(isMonochrome());
      const waveRgb = parseRgb(token(styles, '--audition-wave-played', '#eef0f6'));
      const lowRgb = parseRgb(token(styles, '--audition-spec-low', '#d4a8ff'));
      const midRgb = parseRgb(token(styles, '--audition-spec-mid', '#9fb8ff'));
      const highRgb = parseRgb(token(styles, '--audition-spec-high', '#a2dff5'));
      const accentColor = token(styles, '--audition-active-accent', '') || token(styles, '--audition-accent', '#9fb8ff');
      const loopFill = token(styles, '--audition-loop-fill', 'rgba(159, 184, 255, 0.13)');
      const lineColor = token(styles, '--audition-line', 'rgba(255, 255, 255, 0.08)');
      const mutedColor = token(styles, '--audition-muted', '#8b909e');
      const monoFont = token(styles, '--audition-font-mono', 'ui-monospace, monospace');

      const [v0, v1, duration] = currentRange();
      const span = Math.max(0.001, v1 - v0);
      const bins = sliceBinsForRange(allBins, duration, v0, v1);
      const state = transport.state();
      const progress = (state.position - v0) / span;
      const clampedProg = Math.max(0, Math.min(1, progress));
      const highlight = getHighlight();
      if (highlight && highlight.end > highlight.start && highlight.end > v0 && highlight.start < v1) {
        const x0 = Math.max(0, ((highlight.start - v0) / span) * width);
        const x1 = Math.min(width, ((highlight.end - v0) / span) * width);
        ctx.fillStyle = loopFill;
        ctx.fillRect(x0, 0, Math.max(1, x1 - x0), height);
      }

      const sections = getSections();
      const topPad = sections.length ? 14 : 3;
      const colorKey = monoMode ? `m:${waveRgb.join(',')}` : `s:${lowRgb.join(',')}:${midRgb.join(',')}:${highRgb.join(',')}`;
      const key = `${Math.round(width * dpr)}x${Math.round(height * dpr)}:${topPad}:${v0.toFixed(2)}:${v1.toFixed(2)}:${colorKey}`;
      if (!cache || cache.allBins !== allBins || cache.key !== key) {
        cache = {
          allBins,
          key,
          buffer: monoMode
            ? renderMonochromeOffscreen(bins, width, height, dpr, waveRgb, topPad)
            : renderChromatogramOffscreen(bins, width, height, dpr, lowRgb, midRgb, highRgb, topPad),
        };
      }

      // Keep labels anchored to their section. The playhead runs below the text rail.
      if (sections.length) {
        ctx.font = `500 9.5px ${monoFont}`;
        let lastTextEnd = -20;
        sections.forEach((sec, idx) => {
          if (sec.end <= v0 || sec.start >= v1) return;
          const sx = ((sec.start - v0) / span) * width;
          if (sx > 1 && sx < width - 1) {
            ctx.strokeStyle = lineColor;
            ctx.lineWidth = 0.75;
            ctx.beginPath();
            ctx.moveTo(sx, 0);
            ctx.lineTo(sx, height);
            ctx.stroke();
          }
          const label = `${String(idx + 1).padStart(2, '0')} ${sec.name || sec.label}`;
          const tw = ctx.measureText(label).width;
          const drawX = Math.max(4, sx + 4);
          if (drawX > lastTextEnd && drawX + tw < width - 8) {
            ctx.fillStyle = state.position >= sec.start && state.position < sec.end ? accentColor : mutedColor;
            ctx.fillText(label, drawX, 10);
            lastTextEnd = drawX + tw + 14;
          }
        });
      }

      const off = cache.buffer;
      const splitPx = Math.round(clampedProg * width * dpr);
      const splitCss = splitPx / dpr;
      if (splitPx > 0 && state.position > v0) {
        ctx.globalAlpha = monoMode ? 0.92 : 1;
        ctx.drawImage(off, 0, 0, splitPx, off.height, 0, 0, splitCss, height);
      }
      if (splitPx < off.width) {
        ctx.globalAlpha = monoMode
          ? (state.position > v0 ? 0.24 : 0.42)
          : (state.position > v0 ? 0.54 : 0.84);
        ctx.drawImage(off, splitPx, 0, off.width - splitPx, off.height, splitCss, 0, width - splitCss, height);
      }
      ctx.globalAlpha = 1;

      const cursorTop = sections.length ? topPad : 0;
      if (hoverRatio !== null) {
        const hx = Math.max(0.5, Math.min(width - 0.5, hoverRatio * width));
        ctx.fillStyle = accentColor;
        ctx.globalAlpha = 0.36;
        ctx.fillRect(hx - 0.5, cursorTop, 1, height - cursorTop);
        ctx.globalAlpha = 1;
      }

      if (progress >= 0 && progress <= 1) {
        const cursorX = Math.max(1, Math.min(width - 1, progress * width));
        ctx.fillStyle = accentColor;
        ctx.globalAlpha = 0.24;
        ctx.fillRect(cursorX - 3, cursorTop, 6, height - cursorTop);
        ctx.globalAlpha = 1;
        ctx.fillRect(cursorX - 1, cursorTop, 2, height - cursorTop);
      }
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
      if (r !== null) {
        const [v0, v1] = currentRange();
        transport.seek(v0 + r * (v1 - v0));
      }
    };

    const onPointerDown = event => {
      dragging = true;
      canvas.setPointerCapture?.(event.pointerId);
      seekAtClientX(event.clientX);
    };
    const onPointerMove = event => {
      hoverRatio = ratioAt(event.clientX);
      if (hoverRatio !== null && onHoverTime) {
        const [v0, v1] = currentRange();
        onHoverTime(v0 + hoverRatio * (v1 - v0));
      }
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
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(entries => {
      const rect = entries[0]?.contentRect;
      cachedSize = rect && rect.width && rect.height ? {width: rect.width, height: rect.height} : null;
      schedule();
    }) : null;
    observer?.observe(canvas);
    const onResize = () => { cachedSize = null; schedule(); };
    globalThis.addEventListener?.('resize', onResize);
    schedule();

    return {
      redraw: schedule,
      destroy() {
        if (frame) cancelAnimationFrame(frame);
        unsubscribe();
        observer?.disconnect();
        globalThis.removeEventListener?.('resize', onResize);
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
    let scrolling = false;
    let scrollTimer = 0;
    let drawAllPending = true;
    const caches = new WeakMap();
    const sizeCache = new WeakMap();
    const visibleLanes = new Set();
    const dirtyLanes = new Set();
    const hasIO = typeof IntersectionObserver !== 'undefined';
    const getDuration = options.getDuration || (() => transport.state().bounds[1] || 1);
    const getViewRange = options.getViewRange || (() => [0, Math.max(0.001, getDuration())]);
    const getSections = options.getSections || (() => []);
    const getHighlight = options.getHighlight || (() => transport.state().loop);
    const isMonochrome = options.isMonochrome || (() => true);
    const onHoverTime = options.onHoverTime || null;

    const currentRange = () => {
      const dur = Math.max(0.001, getDuration());
      const raw = getViewRange();
      const v0 = Math.max(0, Math.min(dur - 0.001, Number(raw?.[0]) || 0));
      const v1 = Math.max(v0 + 0.001, Math.min(dur, Number(raw?.[1]) || dur));
      return [v0, v1, dur];
    };

    const getOffscreen = (canvas, allBins, v0, v1, duration, width, height, dpr, monoMode, monoRgb, lowRgb, midRgb, highRgb) => {
      const pw = Math.max(1, Math.round(width * dpr));
      const ph = Math.max(1, Math.round(height * dpr));
      const entry = caches.get(canvas);
      const colorKey = monoMode ? `m:${monoRgb.join(',')}` : `s:${lowRgb.join(',')}:${midRgb.join(',')}:${highRgb.join(',')}`;
      const key = `${pw}x${ph}:${v0.toFixed(2)}:${v1.toFixed(2)}:${colorKey}`;
      if (entry && entry.allBins === allBins && entry.key === key) return entry.buffer;
      const sliced = sliceBinsForRange(allBins, duration, v0, v1);
      const off = monoMode
        ? renderMonochromeOffscreen(sliced, width, height, dpr, monoRgb, 2)
        : renderChromatogramOffscreen(sliced, width, height, dpr, lowRgb, midRgb, highRgb, 2);
      caches.set(canvas, {allBins, key, buffer: off});
      return off;
    };

    const drawBatch = () => {
      frame = 0;
      if (!lanes.length) return;
      const targets = drawAllPending
        ? (hasIO ? [...visibleLanes] : lanes)
        : [...dirtyLanes].filter(l => !hasIO || visibleLanes.has(l));
      drawAllPending = false;
      dirtyLanes.clear();
      if (!targets.length) return;

      const sampleEl = targets[0].canvas;
      const styles = globalThis.getComputedStyle?.(sampleEl);
      const monoMode = Boolean(isMonochrome());
      const waveRgb = parseRgb(token(styles, '--audition-wave-played', '#eef0f6'));
      const lowRgb = parseRgb(token(styles, '--audition-spec-low', '#d4a8ff'));
      const midRgb = parseRgb(token(styles, '--audition-spec-mid', '#9fb8ff'));
      const highRgb = parseRgb(token(styles, '--audition-spec-high', '#a2dff5'));
      const accentColor = token(styles, '--audition-active-accent', '') || token(styles, '--audition-accent', '#9fb8ff');
      const accentRgb = parseRgb(accentColor, waveRgb);
      const lineColor = token(styles, '--audition-line', 'rgba(255,255,255,0.08)');
      const loopFill = token(styles, '--audition-loop-fill', 'rgba(159,184,255,0.13)');

      const state = transport.state();
      const [v0, v1, duration] = currentRange();
      const span = Math.max(0.001, v1 - v0);
      const progress = (state.position - v0) / span;
      const clampedProg = Math.max(0, Math.min(1, progress));
      const highlight = getHighlight();
      const sections = getSections();

      for (const lane of targets) {
        const box = sizeCanvas(lane.canvas, sizeCache.get(lane.canvas));
        if (!box) continue;
        sizeCache.set(lane.canvas, {width: box.width, height: box.height});
        const {ctx, width, height, dpr} = box;
        ctx.clearRect(0, 0, width, height);

        const available = lane.isAvailable ? lane.isAvailable() : true;
        const audible = lane.isAudible ? lane.isAudible() : true;
        const soloed = lane.isSolo ? lane.isSolo() : false;
        const bins = lane.getBins() || [];

        if (highlight && highlight.end > highlight.start && highlight.end > v0 && highlight.start < v1) {
          const x0 = Math.max(0, ((highlight.start - v0) / span) * width);
          const x1 = Math.min(width, ((highlight.end - v0) / span) * width);
          ctx.fillStyle = loopFill;
          ctx.fillRect(x0, 0, Math.max(1, x1 - x0), height);
        }

        ctx.strokeStyle = lineColor;
        ctx.lineWidth = 0.5;
        ctx.globalAlpha = 0.55;
        ctx.beginPath();
        ctx.moveTo(0, height / 2);
        ctx.lineTo(width, height / 2);
        for (const sec of sections) {
          if (sec.start > v0 && sec.start < v1) {
            const sx = ((sec.start - v0) / span) * width;
            ctx.moveTo(sx, 0);
            ctx.lineTo(sx, height);
          }
        }
        ctx.stroke();
        ctx.globalAlpha = 1;

        if (bins.length && available) {
          const laneRgb = soloed ? accentRgb : waveRgb;
          const off = getOffscreen(lane.canvas, bins, v0, v1, duration, width, height, dpr, monoMode, laneRgb, lowRgb, midRgb, highRgb);
          const splitPx = Math.round(clampedProg * width * dpr);
          const splitCss = splitPx / dpr;
          const playedAlpha = monoMode ? (audible ? 0.88 : 0.16) : (audible ? 1.0 : 0.26);
          const restAlpha = monoMode ? (audible ? 0.22 : 0.06) : (audible ? 0.52 : 0.13);

          if (splitPx > 0 && state.position > v0) {
            ctx.globalAlpha = playedAlpha;
            ctx.drawImage(off, 0, 0, splitPx, off.height, 0, 0, splitCss, height);
          }
          if (splitPx < off.width) {
            ctx.globalAlpha = state.position > v0 ? restAlpha : (monoMode ? (audible ? 0.36 : 0.10) : (audible ? 0.78 : 0.18));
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
          ctx.globalAlpha = 0.28;
          ctx.fillRect(hx - 0.5, 0, 1, height);
        }
        if (progress >= 0 && progress <= 1) {
          const cursorX = Math.max(0.75, Math.min(width - 0.75, progress * width));
          ctx.fillStyle = accentColor;
          ctx.globalAlpha = audible ? 0.96 : 0.34;
          ctx.fillRect(cursorX - 0.75, 0, 1.5, height);
        }
        ctx.globalAlpha = 1;
      }
    };

    const scheduleFrame = () => {
      if (!frame && typeof requestAnimationFrame === 'function') {
        frame = requestAnimationFrame(drawBatch);
      }
    };

    const schedule = () => {
      drawAllPending = true;
      scheduleFrame();
    };

    const cleanups = [];
    const canvasToLane = new Map();
    const resizeObs = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(entries => {
      let anyVisible = false;
      for (const entry of entries) {
        const rect = entry.contentRect;
        if (rect.width > 0 && rect.height > 0) {
          sizeCache.set(entry.target, {width: rect.width, height: rect.height});
        } else {
          sizeCache.delete(entry.target);
        }
        const lane = canvasToLane.get(entry.target);
        if (lane && (!hasIO || visibleLanes.has(lane))) {
          dirtyLanes.add(lane);
          anyVisible = true;
        }
      }
      if (anyVisible) scheduleFrame();
    }) : null;

    // Pre-warm stem canvases 220px ahead of the viewport so scrolling stays 60/120fps with zero blank flash.
    const intersectObs = hasIO ? new IntersectionObserver(entries => {
      let added = false;
      for (const entry of entries) {
        const lane = canvasToLane.get(entry.target);
        if (!lane) continue;
        if (entry.isIntersecting) {
          if (!visibleLanes.has(lane)) {
            visibleLanes.add(lane);
            dirtyLanes.add(lane);
            added = true;
          }
        } else {
          visibleLanes.delete(lane);
        }
      }
      if (added) scheduleFrame();
    }, {rootMargin: '220px 0px'}) : null;

    const onScroll = () => {
      scrolling = true;
      clearTimeout(scrollTimer);
      scrollTimer = setTimeout(() => { scrolling = false; }, 140);
    };
    const onResize = () => {
      for (const lane of lanes) sizeCache.delete(lane.canvas);
      schedule();
    };
    globalThis.addEventListener?.('scroll', onScroll, {passive: true});
    globalThis.addEventListener?.('resize', onResize);

    for (const lane of lanes) {
      const c = lane.canvas;
      canvasToLane.set(c, lane);
      let touchStart = null;
      const ratioAt = clientX => {
        const rect = c.getBoundingClientRect();
        return rect.width ? Math.max(0, Math.min(1, (clientX - rect.left) / rect.width)) : null;
      };
      const seekAt = clientX => {
        const r = ratioAt(clientX);
        if (r !== null) {
          const [v0, v1] = currentRange();
          transport.seek(v0 + r * (v1 - v0));
        }
      };
      const down = e => {
        if (e.pointerType === 'touch') {
          // Never hijack vertical scroll on touch devices; allow clean tap-to-seek on pointerup.
          touchStart = {x: e.clientX, y: e.clientY};
          return;
        }
        dragging = true;
        c.setPointerCapture?.(e.pointerId);
        seekAt(e.clientX);
      };
      const move = e => {
        if (e.pointerType === 'touch') return;
        if (scrolling && !dragging) return;
        hoverRatio = ratioAt(e.clientX);
        if (hoverRatio !== null && onHoverTime) {
          const [v0, v1] = currentRange();
          onHoverTime(v0 + hoverRatio * (v1 - v0));
        }
        if (dragging) seekAt(e.clientX);
        else schedule();
      };
      const up = e => {
        if (e.pointerType === 'touch' && touchStart) {
          const dx = Math.abs(e.clientX - touchStart.x);
          const dy = Math.abs(e.clientY - touchStart.y);
          touchStart = null;
          if (dx < 14 && dy < 10) seekAt(e.clientX);
          return;
        }
        dragging = false;
      };
      const cancel = () => { touchStart = null; dragging = false; };
      const leave = () => {
        if (scrolling && !dragging) return;
        hoverRatio = null;
        if (onHoverTime) onHoverTime(null);
        schedule();
      };
      c.addEventListener('pointerdown', down);
      c.addEventListener('pointermove', move);
      c.addEventListener('pointerup', up);
      c.addEventListener('pointercancel', cancel);
      c.addEventListener('pointerleave', leave);
      resizeObs?.observe(c);
      intersectObs?.observe(c);
      cleanups.push(() => {
        c.removeEventListener('pointerdown', down);
        c.removeEventListener('pointermove', move);
        c.removeEventListener('pointerup', up);
        c.removeEventListener('pointercancel', cancel);
        c.removeEventListener('pointerleave', leave);
      });
    }

    const unsubscribe = transport.subscribe(schedule);
    schedule();

    return {
      redraw: schedule,
      destroy() {
        if (frame) cancelAnimationFrame(frame);
        clearTimeout(scrollTimer);
        unsubscribe();
        resizeObs?.disconnect();
        intersectObs?.disconnect();
        globalThis.removeEventListener?.('scroll', onScroll);
        globalThis.removeEventListener?.('resize', onResize);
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
    let cachedSize = null;
    const getWindow = options.getWindowSeconds || (() => 16);
    const getLyrics = options.getLyrics || null;
    const onSelectNote = options.onSelectNote || null;

    const draw = () => {
      frame = 0;
      if (options.isOpen && !options.isOpen()) return;
      const track = getTrack();
      const box = sizeCanvas(canvas, cachedSize);
      if (!box || !track) return;
      cachedSize = {width: box.width, height: box.height};
      const {ctx, width, height} = box;
      ctx.clearRect(0, 0, width, height);

      const styles = globalThis.getComputedStyle?.(canvas);
      const bgColor = token(styles, '--audition-roll-bg', 'transparent');
      const blackKeyColor = token(styles, '--audition-roll-black-key', 'rgba(0, 0, 0, 0.04)');
      const gridColor = token(styles, '--audition-roll-grid', 'rgba(128, 128, 128, 0.22)');
      const barColor = token(styles, '--audition-roll-bar', 'rgba(128, 128, 128, 0.48)');
      const mutedColor = token(styles, '--audition-muted', '#66756f');
      const inkColor = token(styles, '--audition-ink', '#e7ecee');
      const accentColor = token(styles, '--audition-active-accent', '') || token(styles, '--audition-accent', '#d6a49a');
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
      const totalDur = Number(track.duration) || Math.max(winLen, now + winLen);
      const maxStart = Math.max(0, totalDur - winLen);
      const start = Math.max(0, Math.min(maxStart, now - winLen * 0.30));
      const end = start + winLen;

      const left = 48;
      const right = width - 14;
      const top = 24;
      const velLaneH = 34;
      const rollBottom = height - velLaneH - 18;
      const velBottom = height - 16;
      const span = Math.max(10, right - left);

      let lo = 58;
      let hi = 72;
      if (notes.length) {
        let minP = notes[0].pitch;
        let maxP = notes[0].pitch;
        for (let i = 1; i < notes.length; i++) {
          const p = notes[i].pitch;
          if (p < minP) minP = p;
          if (p > maxP) maxP = p;
        }
        lo = minP - 1;
        hi = maxP + 1;
      }
      const rows = Math.max(5, hi - lo + 1);
      const rowH = (rollBottom - top) / rows;
      const xOf = t => left + ((t - start) / winLen) * span;
      const yOf = p => rollBottom - (p - lo + 1) * rowH;

      ctx.font = `10px ${monoFont}`;
      let lastLabelY = Infinity;
      const hiLabelY = yOf(hi) + rowH * 0.72;
      for (let p = lo; p <= hi; p++) {
        const mod12 = ((p % 12) + 12) % 12;
        if ([1, 3, 6, 8, 10].includes(mod12)) {
          ctx.fillStyle = blackKeyColor;
          ctx.fillRect(left, yOf(p), span, rowH);
        }
        ctx.strokeStyle = gridColor;
        ctx.lineWidth = 0.5;
        ctx.beginPath();
        ctx.moveTo(left, yOf(p));
        ctx.lineTo(right, yOf(p));
        ctx.stroke();
        const wantLabel = p === lo || p === hi || mod12 === 0 || (rows <= 18 && (mod12 === 5 || mod12 === 7)) || rows <= 10;
        const labelY = yOf(p) + rowH * 0.72;
        const clearsPrev = lastLabelY - labelY >= 12;
        const clearsTop = p === hi || labelY - hiLabelY >= 12;
        if (wantLabel && clearsPrev && clearsTop) {
          ctx.fillStyle = mutedColor;
          const label = track.kind === 'noise' ? 'Cue' : track.kind === 'drum' ? `GM ${p}` : pitchName(p);
          ctx.fillText(label, 6, labelY);
          lastLabelY = labelY;
        }
      }

      // Separator between pitch matrix and velocity lane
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
        if (isBar && xx - lastLabelX > 52 && xx + 36 < right) {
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
        ctx.globalAlpha = 0.40 + velNorm * 0.60;
        ctx.beginPath();
        ctx.roundRect ? ctx.roundRect(xx, yy, w, h, 2) : ctx.rect(xx, yy, w, h);
        ctx.fill();
        ctx.globalAlpha = 0.95;
        ctx.fillRect(xx, yy, Math.min(2, w), h);

        const vh = velNorm * (velLaneH - 8);
        ctx.globalAlpha = 0.70;
        ctx.fillRect(xx, velBottom - vh, 1.3, vh);
        ctx.beginPath();
        ctx.arc(xx + 0.65, velBottom - vh, 2, 0, Math.PI * 2);
        ctx.fill();

        visible.push({x: xx, y: yy, w, h, note: n});
      }
      ctx.globalAlpha = 1;

      // Overlay synchronized lyric words on vocal/melody tracks using 2 staggered rows so tight phrases never drop words.
      if (getLyrics && track.kind !== 'drum' && track.kind !== 'noise' && /voice|vocal|melody|lead|sing/i.test(`${track.id} ${track.name}`)) {
        const lyricRows = getLyrics() || [];
        ctx.font = `500 9.5px ${monoFont}`;
        const laneEnd = [-100, -100];
        const laneY = [top + 10, top + 21];
        for (const row of lyricRows) {
          if (row.z < start || row.a > end) continue;
          for (const [wt, word] of (row.words || [])) {
            if (wt < start || wt > end) continue;
            const wx = xOf(wt);
            const tw = ctx.measureText(word).width;
            if (wx < left + 2 || wx + tw > right - 6) continue;
            let lane = -1;
            let drawX = wx;
            if (wx >= laneEnd[0]) {
              lane = 0;
            } else if (wx >= laneEnd[1]) {
              lane = 1;
            } else {
              const best = laneEnd[0] <= laneEnd[1] ? 0 : 1;
              if (laneEnd[best] - wx <= 10 && laneEnd[best] + tw <= right - 6) {
                lane = best;
                drawX = laneEnd[best];
              }
            }
            if (lane < 0) continue;
            ctx.fillStyle = inkColor;
            ctx.globalAlpha = 0.88;
            ctx.fillText(word, drawX, laneY[lane]);
            laneEnd[lane] = drawX + tw + 4;
          }
        }
        ctx.globalAlpha = 1;
      }

      if (!inWindow.length) {
        ctx.fillStyle = mutedColor;
        ctx.textAlign = 'center';
        ctx.fillText('Part rests in this window', left + span / 2, (top + rollBottom) / 2);
        ctx.textAlign = 'left';
      }

      if (now >= start && now <= end) {
        const cx = xOf(now);
        ctx.strokeStyle = accentColor;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(cx, top - 2);
        ctx.lineTo(cx, velBottom);
        ctx.stroke();
      }
      ctx.fillStyle = mutedColor;
      const cap = track.duration ? Math.min(end, track.duration) : end;
      ctx.fillText(`${formatTime(start)} – ${formatTime(cap)}`, left, height - 4);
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
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(entries => {
      const rect = entries[0]?.contentRect;
      cachedSize = rect && rect.width && rect.height ? {width: rect.width, height: rect.height} : null;
      schedule();
    }) : null;
    observer?.observe(canvas);
    const onResize = () => { cachedSize = null; schedule(); };
    globalThis.addEventListener?.('resize', onResize);
    schedule();

    return {
      redraw: schedule,
      destroy() {
        if (frame) cancelAnimationFrame(frame);
        unsubscribe();
        observer?.disconnect();
        globalThis.removeEventListener?.('resize', onResize);
        canvas.removeEventListener('click', onClick);
      },
    };
  }

  // Audio-reactive WebGL GLSL silk-aurora stage driven by precomputed 3-band spectral bins & BPM.
  // Works offline on file:// with zero CORS/AudioContext issues, caps playback at 24fps by default,
  // and sleeps at 0% GPU when paused or scrolled out of view.
  function mountWebGLStage(canvas, transport, getBins, options = {}) {
    const getDuration = options.getDuration || (() => transport.state().bounds[1] || 1);
    const getBpm = options.getBpm || (() => 0);
    const getGridOrigin = options.getGridOrigin || (() => 0);
    const isHidden = options.isHidden || (() => false);
    const targetFps = Math.max(1, Math.min(60, Number(options.fps) || 24));
    const frameIntervalMs = 1000 / targetFps;
    const customFragmentShader = typeof options.fragmentShader === 'string' && options.fragmentShader.trim()
      ? options.fragmentShader
      : null;

    let frame = 0;
    let paceTimer = 0;
    let forceImmediate = true;
    let inView = true;
    let cachedSize = null;
    let lastRenderTs = 0;
    let shaderTime = 1.4;
    let playBlend = 0;
    let smEnergy = 0.22;
    let smLow = 0.18;
    let smMid = 0.24;
    let smHigh = 0.14;
    let gl = null;
    let program = null;
    let locs = null;
    let fallback2d = null;

    const VS_SRC = `
      attribute vec2 aPos;
      void main() { gl_Position = vec4(aPos, 0.0, 1.0); }
    `;
    const FS_SRC = `
      #ifdef GL_FRAGMENT_PRECISION_HIGH
      precision highp float;
      #else
      precision mediump float;
      #endif
      uniform vec2 uRes;
      uniform float uTime;
      uniform float uEnergy;
      uniform float uLow;
      uniform float uMid;
      uniform float uHigh;
      uniform float uBeat;
      uniform float uPlaying;
      uniform float uLight;
      uniform vec3 uBg;
      uniform vec3 uAccent;
      uniform vec3 uTint2;
      uniform vec3 uTint3;

      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }

      float vnoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        float a = hash21(i);
        float b = hash21(i + vec2(1.0, 0.0));
        float c = hash21(i + vec2(0.0, 1.0));
        float d = hash21(i + vec2(1.0, 1.0));
        return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
      }

      float fbm(vec2 p) {
        float v = 0.0;
        float a = 0.5;
        mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
        for (int i = 0; i < 3; i++) {
          v += a * vnoise(p);
          p = rot * p * 2.05 + vec2(1.7, 9.2);
          a *= 0.5;
        }
        return v;
      }

      void main() {
        vec2 uv = gl_FragCoord.xy / max(uRes, vec2(1.0));
        float aspect = uRes.x / max(uRes.y, 1.0);
        vec2 p = vec2((uv.x - 0.5) * min(aspect, 5.2), (uv.y - 0.5) * 2.0);

        float t = uTime * 0.42;
        float flow = fbm(vec2(p.x * 0.62 - t * 0.45, p.y * 0.85 + t * 0.16));
        float flow2 = fbm(vec2(p.x * 1.15 + t * 0.30, p.y * 1.1 - flow * 1.4));

        float amp = 0.18 + uEnergy * 0.46 + uBeat * 0.16;
        float wave1 = sin(p.x * 1.35 + t * 0.9 + flow * 2.4) * (0.26 + uLow * 0.42) - 0.18;
        float wave2 = sin(p.x * 1.95 - t * 1.15 + flow2 * 2.6) * (0.22 + uMid * 0.48);
        float wave3 = cos(p.x * 2.65 + t * 1.45 + flow * 3.1) * (0.14 + uHigh * 0.44) + 0.16;

        float d1 = abs(p.y - wave1);
        float d2 = abs(p.y - wave2);
        float d3 = abs(p.y - wave3);

        float r1 = exp(-d1 * (2.6 - uLow * 0.7)) * (0.42 + uLow * 0.52 + uBeat * 0.25);
        float r2 = exp(-d2 * (3.6 - uMid * 0.9)) * (0.48 + uMid * 0.55 + uEnergy * 0.20);
        float r3 = exp(-d3 * (5.2 - uHigh * 1.2)) * (0.28 + uHigh * 0.62);
        float filament = exp(-d2 * 36.0) * (0.22 + uHigh * 0.65 + uPlaying * 0.32);

        // Soft volumetric feathering so the stage melts seamlessly into page background
        float ex = smoothstep(0.0, 0.16, uv.x) * smoothstep(1.0, 0.84, uv.x);
        float ey = smoothstep(0.0, 0.22, uv.y) * smoothstep(1.0, 0.78, uv.y);
        float mask = ex * ey;

        float vitality = mix(0.68, 1.06, uPlaying);
        vec3 col;
        if (uLight < 0.5) {
          vec3 aurora = uTint2 * (r1 * 0.56) + uAccent * (r2 * 0.78) + uTint3 * (r3 * 0.52);
          aurora += mix(uAccent, vec3(1.0), 0.62) * (filament * 0.68);
          col = uBg + aurora * mask * vitality * (0.65 + amp * 0.55);
        } else {
          float w1 = clamp(r1 * 0.30 * mask * vitality, 0.0, 0.42);
          float w2 = clamp(r2 * 0.36 * mask * vitality, 0.0, 0.48);
          float w3 = clamp(r3 * 0.26 * mask * vitality, 0.0, 0.36);
          col = uBg;
          col = mix(col, uTint2, w1);
          col = mix(col, uAccent, w2);
          col = mix(col, uTint3, w3);
          col = mix(col, uAccent * 0.78, clamp(filament * 0.42 * mask, 0.0, 0.45));
        }

        // Subtle 1/255 dithering eliminates 8-bit dark gradient banding
        col += (hash21(gl_FragCoord.xy + fract(uTime)) - 0.5) / 255.0;
        gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
      }
    `;

    const initGL = () => {
      try {
        const ctx = canvas.getContext?.('webgl', {alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'low-power'});
        if (!ctx) return false;
        const compile = (type, src) => {
          const sh = ctx.createShader(type);
          ctx.shaderSource(sh, src);
          ctx.compileShader(sh);
          if (!ctx.getShaderParameter(sh, ctx.COMPILE_STATUS)) {
            ctx.deleteShader(sh);
            return null;
          }
          return sh;
        };
        const buildProg = fsSource => {
          const vs = compile(ctx.VERTEX_SHADER, VS_SRC);
          const fs = compile(ctx.FRAGMENT_SHADER, fsSource);
          if (!vs || !fs) return null;
          const prog = ctx.createProgram();
          ctx.attachShader(prog, vs);
          ctx.attachShader(prog, fs);
          ctx.linkProgram(prog);
          if (!ctx.getProgramParameter(prog, ctx.LINK_STATUS)) {
            ctx.deleteProgram(prog);
            return null;
          }
          return prog;
        };
        const prog = (customFragmentShader && buildProg(customFragmentShader)) || buildProg(FS_SRC);
        if (!prog) return false;
        const buf = ctx.createBuffer();
        ctx.bindBuffer(ctx.ARRAY_BUFFER, buf);
        ctx.bufferData(ctx.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), ctx.STATIC_DRAW);
        const aPos = ctx.getAttribLocation(prog, 'aPos');
        if (aPos >= 0) {
          ctx.enableVertexAttribArray(aPos);
          ctx.vertexAttribPointer(aPos, 2, ctx.FLOAT, false, 0, 0);
        }
        gl = ctx;
        program = prog;
        locs = {
          uRes: ctx.getUniformLocation(prog, 'uRes'),
          uTime: ctx.getUniformLocation(prog, 'uTime'),
          uEnergy: ctx.getUniformLocation(prog, 'uEnergy'),
          uLow: ctx.getUniformLocation(prog, 'uLow'),
          uMid: ctx.getUniformLocation(prog, 'uMid'),
          uHigh: ctx.getUniformLocation(prog, 'uHigh'),
          uBeat: ctx.getUniformLocation(prog, 'uBeat'),
          uPlaying: ctx.getUniformLocation(prog, 'uPlaying'),
          uLight: ctx.getUniformLocation(prog, 'uLight'),
          uBg: ctx.getUniformLocation(prog, 'uBg'),
          uAccent: ctx.getUniformLocation(prog, 'uAccent'),
          uTint2: ctx.getUniformLocation(prog, 'uTint2'),
          uTint3: ctx.getUniformLocation(prog, 'uTint3'),
        };
        return true;
      } catch {
        return false;
      }
    };

    if (!initGL()) {
      fallback2d = canvas.getContext?.('2d') || null;
    }

    const nowClock = () => (typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now());

    const sampleSpectrum = (state) => {
      const raw = getBins(state);
      const bins = Array.isArray(raw) ? raw : (raw?.bins || []);
      if (!bins.length) return {energy: 0.2, low: 0.16, mid: 0.22, high: 0.14};
      const dur = Math.max(0.001, getDuration());
      const frac = Math.max(0, Math.min(1, state.position / dur));
      const pos = frac * Math.max(0, bins.length - 1);
      const i0 = Math.floor(pos);
      const i1 = Math.min(bins.length - 1, i0 + 1);
      const f = pos - i0;
      if (Array.isArray(bins[i0])) {
        const a = bins[i0];
        const b = bins[i1] || a;
        const amp = (a[0] + (b[0] - a[0]) * f) / 100;
        const wl = (a[1] + (b[1] - a[1]) * f) / 100;
        const wh = (a[2] + (b[2] - a[2]) * f) / 100;
        const wm = Math.max(0, 1 - wl - wh);
        return {energy: amp, low: amp * wl * 1.45, mid: amp * wm * 1.55, high: amp * wh * 1.65};
      }
      const amp = (Number(bins[i0]) || 0) + ((Number(bins[i1]) || 0) - (Number(bins[i0]) || 0)) * f;
      return {energy: amp, low: amp * 0.45, mid: amp * 0.65, high: amp * 0.35};
    };

    const schedule = (immediate = false) => {
      if (isHidden() || !inView || typeof requestAnimationFrame !== 'function') return;
      if (immediate) {
        forceImmediate = true;
        if (paceTimer) { clearTimeout(paceTimer); paceTimer = 0; }
        if (!frame) frame = requestAnimationFrame(draw);
        return;
      }
      if (frame || paceTimer) return;
      const elapsed = lastRenderTs ? (nowClock() - lastRenderTs) : frameIntervalMs;
      const remaining = frameIntervalMs - elapsed;
      if (remaining <= 1.5) {
        frame = requestAnimationFrame(draw);
      } else {
        paceTimer = setTimeout(() => {
          paceTimer = 0;
          if (!frame && inView && !isHidden()) frame = requestAnimationFrame(draw);
        }, Math.max(1, Math.floor(remaining)));
      }
    };

    const draw = (ts = 0) => {
      frame = 0;
      if (isHidden() || !inView) return;
      const nowTs = ts || nowClock();
      if (!forceImmediate && lastRenderTs && (nowTs - lastRenderTs) < frameIntervalMs - 2) {
        schedule(false);
        return;
      }
      const wasImmediate = forceImmediate;
      forceImmediate = false;

      let width = cachedSize?.width || 0;
      let height = cachedSize?.height || 0;
      if (!width || !height) {
        const rect = canvas.getBoundingClientRect?.();
        width = rect?.width || 0;
        height = rect?.height || 0;
      }
      if (!width || !height) return;
      cachedSize = {width, height};

      const dpr = Math.min(1.5, globalThis.devicePixelRatio || 1);
      const pw = Math.max(1, Math.round(width * dpr));
      const ph = Math.max(1, Math.round(height * dpr));
      if (canvas.width !== pw || canvas.height !== ph) {
        canvas.width = pw;
        canvas.height = ph;
      }

      const state = transport.state();
      const dt = lastRenderTs
        ? Math.min(0.12, Math.max(0.001, (nowTs - lastRenderTs) / 1000))
        : (1 / targetFps);
      lastRenderTs = nowTs;

      const targetPlay = state.playing ? 1 : 0;
      playBlend += (targetPlay - playBlend) * (1 - Math.exp(-dt * 7.0));
      if (state.playing) {
        shaderTime += dt * (0.95 + smEnergy * 0.75);
      } else if (wasImmediate || playBlend <= 0.015) {
        shaderTime = 1.4 + (state.position % 60) * 0.08;
      }

      const sample = sampleSpectrum(state);
      const attackAlpha = 1 - Math.exp(-dt * 18.0);
      const releaseAlpha = 1 - Math.exp(-dt * 7.0);
      const smooth = (cur, target) => cur + (target - cur) * (target > cur ? attackAlpha : releaseAlpha);
      smEnergy = smooth(smEnergy, sample.energy);
      smLow = smooth(smLow, sample.low);
      smMid = smooth(smMid, sample.mid);
      smHigh = smooth(smHigh, sample.high);

      let beat = 0;
      const bpm = Number(getBpm()) || 0;
      if (bpm > 0 && state.playing) {
        const rel = Math.max(0, state.position - (Number(getGridOrigin()) || 0));
        const bFrac = (rel * (bpm / 60)) % 1;
        beat = Math.exp(-bFrac * 4.4) * (0.35 + 0.65 * smLow);
      }

      const styles = globalThis.getComputedStyle?.(canvas);
      const bg = parseRgb(token(styles, '--audition-paper', '#0b0c10'));
      const acc = parseRgb(token(styles, '--audition-active-accent', '') || token(styles, '--audition-accent', '#9fb8ff'));
      const t2 = parseRgb(token(styles, '--audition-spec-low', '#d4a8ff'));
      const t3 = parseRgb(token(styles, '--audition-spec-high', '#a2dff5'));
      const lum = (bg[0] * 0.299 + bg[1] * 0.587 + bg[2] * 0.114) / 255;

      if (gl && program && locs) {
        gl.viewport(0, 0, pw, ph);
        gl.useProgram(program);
        if (locs.uRes) gl.uniform2f(locs.uRes, pw, ph);
        if (locs.uTime) gl.uniform1f(locs.uTime, shaderTime);
        if (locs.uEnergy) gl.uniform1f(locs.uEnergy, smEnergy);
        if (locs.uLow) gl.uniform1f(locs.uLow, smLow);
        if (locs.uMid) gl.uniform1f(locs.uMid, smMid);
        if (locs.uHigh) gl.uniform1f(locs.uHigh, smHigh);
        if (locs.uBeat) gl.uniform1f(locs.uBeat, beat);
        if (locs.uPlaying) gl.uniform1f(locs.uPlaying, playBlend);
        if (locs.uLight) gl.uniform1f(locs.uLight, lum > 0.5 ? 1.0 : 0.0);
        if (locs.uBg) gl.uniform3f(locs.uBg, bg[0] / 255, bg[1] / 255, bg[2] / 255);
        if (locs.uAccent) gl.uniform3f(locs.uAccent, acc[0] / 255, acc[1] / 255, acc[2] / 255);
        if (locs.uTint2) gl.uniform3f(locs.uTint2, t2[0] / 255, t2[1] / 255, t2[2] / 255);
        if (locs.uTint3) gl.uniform3f(locs.uTint3, t3[0] / 255, t3[1] / 255, t3[2] / 255);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      } else if (fallback2d) {
        fallback2d.setTransform(dpr, 0, 0, dpr, 0, 0);
        fallback2d.fillStyle = `rgb(${bg[0]},${bg[1]},${bg[2]})`;
        fallback2d.fillRect(0, 0, width, height);
        const grad = fallback2d.createLinearGradient(0, 0, width, height);
        grad.addColorStop(0, `rgba(${t2[0]},${t2[1]},${t2[2]},0.16)`);
        grad.addColorStop(0.5, `rgba(${acc[0]},${acc[1]},${acc[2]},${0.22 + smEnergy * 0.25})`);
        grad.addColorStop(1, `rgba(${t3[0]},${t3[1]},${t3[2]},0.16)`);
        fallback2d.fillStyle = grad;
        fallback2d.fillRect(0, 0, width, height);
      }

      if ((state.playing || playBlend > 0.015) && inView && !isHidden()) {
        schedule(false);
      } else {
        lastRenderTs = 0;
      }
    };

    const resizeObs = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(entries => {
      const rect = entries[0]?.contentRect;
      cachedSize = rect && rect.width && rect.height ? {width: rect.width, height: rect.height} : null;
      schedule(true);
    }) : null;
    resizeObs?.observe(canvas);

    const intersectObs = typeof IntersectionObserver !== 'undefined' ? new IntersectionObserver(entries => {
      const entry = entries[0];
      if (!entry) return;
      inView = entry.isIntersecting;
      if (inView) {
        schedule(true);
      } else if (paceTimer) {
        clearTimeout(paceTimer);
        paceTimer = 0;
      }
    }, {threshold: 0}) : null;
    intersectObs?.observe(canvas);

    const unsubscribe = transport.subscribe(state => {
      if (!inView || isHidden()) return;
      // Throttle continuous playback emits to targetFps; redraw immediately on discrete paused seeks.
      schedule(!state.playing);
    });
    schedule(true);

    return {
      redraw: () => schedule(true),
      fps: targetFps,
      destroy() {
        if (frame) cancelAnimationFrame(frame);
        if (paceTimer) clearTimeout(paceTimer);
        unsubscribe();
        resizeObs?.disconnect();
        intersectObs?.disconnect();
      },
    };
  }

  function bindKeyboard(transport, root = globalThis, hooks = {}) {
    const onKeyDown = event => {
      if (event.defaultPrevented || event.isComposing || event.metaKey || event.ctrlKey || event.altKey) return;
      const active = globalThis.document?.activeElement;
      if (active?.isContentEditable) return;
      const tag = active?.tagName;
      const slider = tag === 'INPUT' && active.type === 'range';
      const arrow = event.code === 'ArrowRight' || event.code === 'ArrowLeft';
      if (tag && FORM_TAGS.has(tag) && (!slider || arrow)) return;
      if (event.repeat && !arrow) {
        if (event.code === 'Space' && !SPACE_INTERACTIVE_TAGS.has(tag)) event.preventDefault();
        return;
      }
      if (event.code === 'Space') {
        if (tag && SPACE_INTERACTIVE_TAGS.has(tag)) return;
        event.preventDefault();
        void Promise.resolve(transport.toggle()).catch(() => {});
      } else if (event.code === 'ArrowRight') {
        event.preventDefault();
        transport.seek(transport.now() + 5);
      } else if (event.code === 'ArrowLeft') {
        event.preventDefault();
        transport.seek(transport.now() - 5);
      } else if (/^[a-z]$/i.test(event.key) && hooks.onEdition?.(event.key.toUpperCase().charCodeAt(0) - 65)) {
        event.preventDefault();
      } else if (event.key === 'a' || event.key === 'A') {
        if (hooks.onFlipAB) { event.preventDefault(); hooks.onFlipAB(); }
      } else if (event.key === 'l' || event.key === 'L') {
        if (hooks.onToggleLoop) { event.preventDefault(); hooks.onToggleLoop(); }
      } else if (event.key === 'm' || event.key === 'M') {
        if (hooks.onFullMix) { event.preventDefault(); hooks.onFullMix(); }
      } else if (event.key === 's' || event.key === 'S') {
        if (hooks.onToggleStem?.()) event.preventDefault();
      } else if (event.key === 'n' || event.key === 'N') {
        if (hooks.onPin) { event.preventDefault(); hooks.onPin(); }
      } else if (event.key === 'z' || event.key === 'Z') {
        if (hooks.onZoom) { event.preventDefault(); hooks.onZoom(); }
      } else if (event.key === 'b' || event.key === 'B') {
        if (hooks.onBlind) { event.preventDefault(); hooks.onBlind(); }
      } else if (event.key === 'r' || event.key === 'R') {
        if (hooks.onRate) { event.preventDefault(); hooks.onRate(); }
      } else if (event.key === 't' || event.key === 'T') {
        if (hooks.onTheme) { event.preventDefault(); hooks.onTheme(); }
      } else if (event.key === 'Escape') {
        if (hooks.onEscape) { event.preventDefault(); hooks.onEscape(); }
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
    mountWebGLStage,
  };
})();
