/* SPDX-License-Identifier: AGPL-3.0-only */
// Optional sample-accurate Multi-Solo stem layering built on top of Setloom's
// single-source Transport. Uses ONE Web Audio AudioContext clock so selected
// stems (e.g. kick + bass, vocal + piano) start and loop on the exact same
// sample frame. Unused stems are never fetched or decoded.
'use strict';

var MultiSolo = class MultiSolo {
  constructor(transport, config = {}) {
    if (!transport || typeof transport.select !== 'function' || typeof transport.options?.get !== 'function') {
      throw new TypeError('MultiSolo requires a Setloom Transport instance.');
    }
    if (!config || !Array.isArray(config.stems) || config.stems.length === 0) {
      throw new TypeError('MultiSolo requires an explicit non-empty stems allowlist.');
    }

    const mixId = config.mixId !== undefined ? config.mixId : transport.option?.id;
    if (!mixId || !transport.options.has(mixId)) {
      throw new Error('MultiSolo mixId must match an option in the session.');
    }

    const maxActive = config.maxActive === undefined ? 4 : config.maxActive;
    if (!Number.isInteger(maxActive) || maxActive < 2) {
      throw new RangeError('MultiSolo maxActive must be an integer of at least 2.');
    }

    const scheduleLeadSec = config.scheduleLeadSec === undefined ? 0.012 : config.scheduleLeadSec;
    if (!Number.isFinite(scheduleLeadSec) || scheduleLeadSec < 0 || scheduleLeadSec > 0.25) {
      throw new RangeError('MultiSolo scheduleLeadSec must be in [0, 0.25].');
    }

    const timeoutMs = config.timeoutMs !== undefined
      ? config.timeoutMs
      : (Number.isFinite(transport.timeoutMs) ? transport.timeoutMs : 15000);
    if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) {
      throw new RangeError('MultiSolo timeoutMs must be a positive finite number.');
    }

    const eligibleList = [];
    const eligibleMap = new Map();
    for (const rawEntry of config.stems) {
      const isObj = typeof rawEntry === 'object' && rawEntry !== null;
      const id = typeof rawEntry === 'string' ? rawEntry : rawEntry?.id;
      if (typeof id !== 'string' || !id) {
        throw new TypeError('Each multi-solo stem must be a non-empty option ID or {id} object.');
      }
      if (eligibleMap.has(id)) {
        throw new Error(`Duplicate multi-solo stem "${id}".`);
      }
      const opt = transport.options.get(id);
      if (!opt) {
        throw new Error(`Multi-solo stem "${id}" is not declared in the session.`);
      }
      if (id === mixId) {
        throw new Error(`Multi-solo stem "${id}" cannot include the prepared mix option.`);
      }
      if ((opt.offset || 0) > 0) {
        throw new Error(`Multi-solo stem "${id}" has offset ${opt.offset}s; offset excerpts cannot be layered.`);
      }
      const rawGroup = isObj && rawEntry.group !== undefined ? rawEntry.group : opt.group;
      const group = typeof rawGroup === 'string' ? rawGroup.trim() : '';
      const rawLabel = isObj && typeof rawEntry.label === 'string' ? rawEntry.label.trim() : '';
      const rawRole = isObj && typeof rawEntry.role === 'string' ? rawEntry.role.trim() : '';
      const meta = {
        id,
        label: rawLabel || opt.label,
        group,
        role: rawRole,
        duration: opt.duration,
        gain: opt.gain,
        path: opt.path,
        option: opt,
      };
      eligibleList.push(meta);
      eligibleMap.set(id, meta);
    }

    this.transport = transport;
    this.options = transport.options;
    this.mixId = mixId;
    this.maxActive = maxActive;
    this.scheduleLeadSec = scheduleLeadSec;
    this.timeoutMs = timeoutMs;
    this.ownTransport = Boolean(config.ownTransport);
    this._loadBuffer = typeof config.loadBuffer === 'function' ? config.loadBuffer : null;
    this._createContext = typeof config.createContext === 'function' ? config.createContext : null;
    this._fetch = typeof config.fetch === 'function' ? config.fetch : null;

    this._eligibleList = eligibleList;
    this._eligibleMap = eligibleMap;
    this.mode = 'single';
    this.activeIds = [];
    this.buffers = new Map(); // id -> AudioBuffer (strictly bounded to activeIds)
    this.nodes = new Map();   // id -> { source, gain }
    this.listeners = new Set();
    this.generation = 0;
    this._runId = 0;
    this._frame = null;
    this._abort = null;
    this._ctx = null;
    this._ownsCtx = false;
    this._masterGain = null;
    this._transitioning = false;
    this._destroyed = false;

    const initial = transport.state();
    this._position = initial.position;
    this._wanted = initial.wanted;
    this._playing = false;
    this._loading = initial.loading;
    this._error = initial.error;
    this._volume = initial.volume;
    this._muted = initial.muted;
    this._playbackRate = initial.playbackRate;
    this._loop = initial.loop ? {...initial.loop} : null;

    this._clockAnchorCtx = 0;
    this._clockAnchorPos = 0;
    this._clockAnchorRate = 1;
    this._nativeLooping = false;
    this._endLeaderId = null;

    this._unsubscribeBase = transport.subscribe(baseState => {
      if (this._destroyed || this.mode !== 'single' || this._transitioning) return;
      this._position = baseState.position;
      this._wanted = baseState.wanted;
      this._loading = baseState.loading;
      if (baseState.error) this._error = '';
      this._volume = baseState.volume;
      this._muted = baseState.muted;
      this._playbackRate = baseState.playbackRate;
      this._loop = baseState.loop ? {...baseState.loop} : null;
      this.emit();
    });

    this._onPageHide = event => {
      if (event?.persisted) this.pause();
      else this.destroy();
    };
    globalThis.addEventListener?.('pagehide', this._onPageHide);
  }

  get option() {
    if (this.mode === 'single') return this.transport.option;
    const first = this._eligibleMap.get(this.activeIds[0]);
    return first ? first.option : this.transport.option;
  }

  get media() {
    return this.transport.media;
  }

  get position() {
    return this.now();
  }

  get wanted() {
    return this.mode === 'single' ? this.transport.wanted : this._wanted;
  }

  get loading() {
    return this.mode === 'single' ? this.transport.loading : this._loading;
  }

  get error() {
    return this.mode === 'single' ? (this._error || this.transport.error) : this._error;
  }

  get volume() {
    return this.mode === 'single' ? this.transport.volume : this._volume;
  }

  get muted() {
    return this.mode === 'single' ? this.transport.muted : this._muted;
  }

  set muted(value) {
    const next = Boolean(value);
    this._muted = next;
    if (this.mode === 'single') {
      this.transport.muted = next;
      if (this.transport.media) this.transport.media.muted = next;
    } else {
      this._applyMasterGain();
    }
  }

  get playbackRate() {
    return this.mode === 'single' ? this.transport.playbackRate : this._playbackRate;
  }

  get loop() {
    return this.mode === 'single' ? this.transport.loop : this._loop;
  }

  eligibleStems() {
    return this._eligibleList.map(({id, label, group, role, duration, gain, path}) => ({
      id, label, group, role, duration, gain, path,
    }));
  }

  activeStems() {
    if (this.mode === 'multi') return [...this.activeIds];
    const current = this.transport.option?.id;
    return current && this._eligibleMap.has(current) ? [current] : [];
  }

  isMultiSolo() {
    return this.mode === 'multi';
  }

  _stemDuration(id) {
    const buf = this.buffers.get(id);
    const meta = this._eligibleMap.get(id);
    const declared = meta ? meta.duration : 0;
    if (buf && Number.isFinite(buf.duration) && buf.duration > 0) {
      return declared > 0 ? Math.min(declared, buf.duration) : buf.duration;
    }
    return declared;
  }

  bounds() {
    if (this.mode === 'single') return this.transport.bounds();
    if (!this.activeIds.length) return this.transport.bounds();
    let maxDur = 0;
    for (const id of this.activeIds) {
      const d = this._stemDuration(id);
      if (d > maxDur) maxDur = d;
    }
    return [0, maxDur];
  }

  clamp(time) {
    const [start, end] = this.bounds();
    return Math.max(start, Math.min(end, time));
  }

  now() {
    if (this.mode === 'single') return this.transport.now();
    if (!this._playing || this._loading || !this._ctx) return this._position;
    const elapsed = Math.max(0, this._ctx.currentTime - this._clockAnchorCtx) * this._clockAnchorRate;
    const raw = this._clockAnchorPos + elapsed;
    if (this._loop && this._nativeLooping && raw >= this._loop.end) {
      const span = this._loop.end - this._loop.start;
      if (span > 0) return this._loop.start + ((raw - this._loop.start) % span);
    }
    return this.clamp(raw);
  }

  state() {
    const eligibleStems = this._eligibleList.map(s => s.id);
    if (this.mode === 'single') {
      const base = this.transport.state();
      return {
        ...base,
        error: this._error || base.error,
        mode: 'single',
        activeStems: this.activeStems(),
        eligibleStems,
        maxActive: this.maxActive,
      };
    }
    const label = this.activeIds.map(id => this._eligibleMap.get(id)?.label || id).join(' + ');
    const first = this._eligibleMap.get(this.activeIds[0]);
    return {
      option: 'multi-solo',
      label,
      position: this.now(),
      playing: this._wanted && this._playing && !this._loading,
      wanted: this._wanted,
      loading: this._loading,
      error: this._error,
      volume: this._volume,
      muted: this._muted,
      playbackRate: this._playbackRate,
      loop: this._loop ? {...this._loop} : null,
      bounds: this.bounds(),
      source: first?.path || '',
      mode: 'multi',
      activeStems: [...this.activeIds],
      eligibleStems,
      maxActive: this.maxActive,
    };
  }

  subscribe(listener) {
    this.listeners.add(listener);
    listener(this.state());
    return () => this.listeners.delete(listener);
  }

  emit() {
    if (this._destroyed) return;
    const snapshot = this.state();
    for (const listener of this.listeners) listener(snapshot);
  }

  _ensureContext() {
    if (this._ctx) return this._ctx;
    let ctx = null;
    let owns = false;
    if (this._createContext) {
      ctx = this._createContext();
    } else {
      const Ctor = globalThis.AudioContext || globalThis.webkitAudioContext;
      if (typeof Ctor !== 'function') {
        throw new Error('Synchronized multi-solo requires Web Audio support in this browser.');
      }
      ctx = new Ctor();
      owns = true;
    }
    if (!ctx || typeof ctx.createGain !== 'function' || typeof ctx.createBufferSource !== 'function') {
      if (owns && typeof ctx?.close === 'function') {
        try { void Promise.resolve(ctx.close()).catch(() => {}); } catch { /* ignore */ }
      }
      throw new Error('Synchronized multi-solo requires Web Audio support in this browser.');
    }
    let masterGain;
    try {
      masterGain = ctx.createGain();
      masterGain.connect(ctx.destination);
    } catch (err) {
      if (owns && typeof ctx.close === 'function') {
        try { void Promise.resolve(ctx.close()).catch(() => {}); } catch { /* ignore */ }
      }
      throw err;
    }
    this._ctx = ctx;
    this._ownsCtx = owns;
    this._masterGain = masterGain;
    this._applyMasterGain();
    return this._ctx;
  }

  _applyMasterGain() {
    if (!this._masterGain) return;
    const gain = this._muted ? 0 : this._volume;
    if (this._ctx && typeof this._masterGain.gain?.setValueAtTime === 'function') {
      this._masterGain.gain.setValueAtTime(gain, this._ctx.currentTime);
    } else if (this._masterGain.gain) {
      this._masterGain.gain.value = gain;
    }
  }

  _isAudioBuffer(value) {
    return Boolean(
      value
      && typeof value === 'object'
      && typeof value.getChannelData === 'function'
      && Number.isFinite(value.duration)
      && Number.isFinite(value.sampleRate)
    );
  }

  _buildBufferFromSamples(ctx, spec) {
    const channels = Array.isArray(spec.samples) ? spec.samples : [spec.samples];
    const rate = Number(spec.sampleRate);
    if (!channels.length || !Number.isFinite(rate) || rate <= 0) {
      throw new Error('Invalid PCM stem sample buffer.');
    }
    const length = channels[0]?.length || 0;
    if (length <= 0) throw new Error('PCM stem buffer must be non-empty.');
    const buf = ctx.createBuffer(channels.length, length, rate);
    for (let ch = 0; ch < channels.length; ch++) {
      const src = channels[ch];
      const dst = buf.getChannelData(ch);
      if (typeof dst.set === 'function') dst.set(src);
      else for (let i = 0; i < length; i++) dst[i] = src[i];
    }
    return buf;
  }

  _toArrayBufferCopy(data) {
    if (Object.prototype.toString.call(data) === '[object ArrayBuffer]') return data.slice(0);
    if (ArrayBuffer.isView(data)) {
      return data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength);
    }
    return null;
  }

  _decodeBase64Element(id) {
    const el = globalThis.document?.getElementById?.(`file-${id}`);
    if (!el || typeof el.textContent !== 'string') return null;
    const raw = el.textContent.replace(/\s+/g, '');
    if (!raw || typeof globalThis.atob !== 'function') return null;
    const bin = globalThis.atob(raw);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes.buffer;
  }

  async _decodeStem(id, ctx, signal) {
    const meta = this._eligibleMap.get(id);
    if (!meta) throw new Error(`Option "${id}" is not eligible for multi-solo.`);

    let payload = null;
    if (this._loadBuffer) {
      payload = await this._loadBuffer(id, {...meta.option, path: meta.path}, ctx, signal);
    }
    if (payload == null) {
      payload = this._decodeBase64Element(id);
    }
    if (payload == null) {
      const protocol = globalThis.location?.protocol || '';
      const fetchImpl = this._fetch || globalThis.fetch;
      if ((protocol === 'file:' && !this._fetch) || typeof fetchImpl !== 'function') {
        throw new Error(
          `Synchronized multi-solo for "${meta.label}" is unavailable over file:// without a buffer loader or #file-${id} data block.`
        );
      }
      const res = await fetchImpl(meta.path, signal ? {signal} : undefined);
      if (!res || !res.ok) {
        throw new Error(`Stem "${meta.label}" could not load (${res?.status || 'network error'}).`);
      }
      payload = await res.arrayBuffer();
    }

    if (signal?.aborted) throw new Error('Stem preparation cancelled.');

    if (this._isAudioBuffer(payload)) return payload;
    if (payload && typeof payload === 'object' && 'samples' in payload && 'sampleRate' in payload) {
      return this._buildBufferFromSamples(ctx, payload);
    }
    const bytes = this._toArrayBufferCopy(payload);
    if (!bytes) {
      throw new Error(`Unsupported stem buffer format for "${meta.label}".`);
    }
    if (typeof ctx.decodeAudioData !== 'function') {
      throw new Error('Web Audio decodeAudioData is unavailable in this browser.');
    }
    return await ctx.decodeAudioData(bytes);
  }

  _withTimeout(promise, label, signal) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(
        () => reject(new Error(`Stem "${label}" preparation timed out. Choose Play to retry.`)),
        this.timeoutMs
      );
      const onAbort = () => {
        clearTimeout(timer);
        reject(new Error('Stem preparation cancelled.'));
      };
      if (signal) {
        if (signal.aborted) {
          onAbort();
          return;
        }
        signal.addEventListener('abort', onAbort, {once: true});
      }
      Promise.resolve(promise).then(
        value => {
          clearTimeout(timer);
          signal?.removeEventListener?.('abort', onAbort);
          resolve(value);
        },
        err => {
          clearTimeout(timer);
          signal?.removeEventListener?.('abort', onAbort);
          reject(err);
        }
      );
    });
  }

  _cancelInFlight() {
    if (this._abort) {
      try { this._abort.abort(); } catch { /* ignore */ }
      this._abort = null;
    }
  }

  _stopNode(id) {
    const entry = this.nodes.get(id);
    if (!entry) return;
    this.nodes.delete(id);
    entry.source.onended = null;
    try { entry.source.stop(); } catch { /* ignore already stopped */ }
    try { entry.source.disconnect(); } catch { /* ignore */ }
    try { entry.gain.disconnect(); } catch { /* ignore */ }
  }

  _stopSources() {
    ++this._runId;
    for (const id of [...this.nodes.keys()]) this._stopNode(id);
    this._playing = false;
    this._nativeLooping = false;
    this._endLeaderId = null;
  }

  _releaseUnusedBuffers(keepSet) {
    for (const id of [...this.buffers.keys()]) {
      if (!keepSet.has(id)) this.buffers.delete(id);
    }
  }

  _stopTick() {
    if (this._frame !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(this._frame);
    }
    this._frame = null;
  }

  _advance() {
    if (this.mode !== 'multi' || this._loading || !this._playing) return;
    const pos = this.now();
    this._position = pos;
    if (this._wanted && this._loop && !this._nativeLooping && pos >= this._loop.end - 0.004) {
      this._position = this._loop.start;
      this._schedulePlayingNodes(this.generation);
      this.emit();
      return;
    }
    if (!this._loop && pos >= this.bounds()[1] - 0.004) {
      this._stopSources();
      this._stopTick();
      this._wanted = false;
      this._position = this.bounds()[1];
      this.emit();
      return;
    }
    this.emit();
  }

  _tick() {
    if (this._frame !== null || typeof requestAnimationFrame !== 'function') {
      this.emit();
      return;
    }
    const step = () => {
      this._frame = null;
      if (this._destroyed || this.mode !== 'multi' || this._loading || !this._playing) return;
      this._advance();
      if (!this._destroyed && this.mode === 'multi' && !this._loading && this._playing) {
        this._frame = requestAnimationFrame(step);
      }
    };
    this._frame = requestAnimationFrame(step);
    this.emit();
  }

  _schedulePlayingNodes(request) {
    if (this.mode !== 'multi' || request !== this.generation || !this._wanted || this._destroyed) {
      return false;
    }
    const ctx = this._ctx;
    if (!ctx || !this._masterGain) return false;

    this._stopSources();
    const runId = ++this._runId;
    const pos = this.clamp(this._position);
    const loop = this._loop && this._loop.end > this._loop.start ? this._loop : null;
    const allCoverLoop = Boolean(
      loop && this.activeIds.every(id => this._stemDuration(id) >= loop.end - 0.001)
    );
    const effectivePos = loop && pos >= loop.end ? loop.start : pos;
    const startAt = ctx.currentTime + this.scheduleLeadSec;

    let longestId = null;
    let longestDur = -1;
    let startedCount = 0;

    for (const id of this.activeIds) {
      const buffer = this.buffers.get(id);
      const meta = this._eligibleMap.get(id);
      if (!buffer || !meta) continue;
      const dur = this._stemDuration(id);
      if (!allCoverLoop && effectivePos >= dur - 0.005) continue;

      const source = ctx.createBufferSource();
      source.buffer = buffer;
      if (source.playbackRate) {
        if (typeof source.playbackRate.setValueAtTime === 'function') {
          source.playbackRate.setValueAtTime(this._playbackRate, startAt);
        } else {
          source.playbackRate.value = this._playbackRate;
        }
      }
      if (allCoverLoop && loop) {
        source.loop = true;
        source.loopStart = loop.start;
        source.loopEnd = loop.end;
      }

      const stemGain = ctx.createGain();
      if (stemGain.gain) stemGain.gain.value = meta.option.gain;
      source.connect(stemGain);
      stemGain.connect(this._masterGain);

      const offset = Math.max(0, Math.min(effectivePos, Math.max(0, dur - 0.001)));

      if (allCoverLoop) {
        source.start(startAt, offset);
      } else {
        const remaining = Math.max(0, dur - offset);
        source.start(startAt, offset, remaining);
        source.onended = () => {
          if (runId !== this._runId || this._destroyed || this.mode !== 'multi' || !this._playing) return;
          const entry = this.nodes.get(id);
          if (entry && entry.source === source) {
            this.nodes.delete(id);
            try { entry.source.disconnect(); } catch { /* ignore */ }
            try { entry.gain.disconnect(); } catch { /* ignore */ }
          }
          if (this.nodes.size > 0) return;
          if (this._wanted && this._loop) {
            this._position = this._loop.start;
            this._schedulePlayingNodes(this.generation);
            this.emit();
          } else {
            this._stopSources();
            this._stopTick();
            this._wanted = false;
            this._position = this.bounds()[1];
            this.emit();
          }
        };
      }

      this.nodes.set(id, {source, gain: stemGain});
      startedCount += 1;
      if (dur >= longestDur) {
        longestDur = dur;
        longestId = id;
      }
    }

    if (!startedCount) {
      this._playing = false;
      this._wanted = false;
      this._position = this.bounds()[1];
      this.emit();
      return false;
    }

    this._position = effectivePos;
    this._clockAnchorCtx = startAt;
    this._clockAnchorPos = effectivePos;
    this._clockAnchorRate = this._playbackRate;
    this._nativeLooping = allCoverLoop;
    this._endLeaderId = allCoverLoop ? null : longestId;
    this._playing = true;
    this._error = '';
    this._applyMasterGain();
    this._tick();
    return true;
  }

  async _startMulti(request) {
    if (this.mode !== 'multi' || request !== this.generation || !this._wanted || this._destroyed) {
      return false;
    }
    try {
      const ctx = this._ensureContext();
      if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
        await ctx.resume();
      }
      if (this.mode !== 'multi' || request !== this.generation || !this._wanted || this._destroyed) {
        return false;
      }
      return this._schedulePlayingNodes(request);
    } catch (err) {
      if (request !== this.generation || this._destroyed) return false;
      this._stopSources();
      this._stopTick();
      this._wanted = false;
      this._error = err?.message || 'Multi-solo playback could not start. Choose Play to retry.';
      this.emit();
      return false;
    }
  }

  async _enterSingle(targetId, {pos, wanted, loop, volume, muted, rate, request}) {
    this._cancelInFlight();
    this._stopSources();
    this._stopTick();
    this.buffers.clear();
    this.activeIds = [];
    this.mode = 'single';
    this._loading = false;
    this._error = '';
    if (this._ctx && this._ownsCtx && this._ctx.state === 'running' && typeof this._ctx.suspend === 'function') {
      try { void Promise.resolve(this._ctx.suspend()).catch(() => {}); } catch { /* ignore */ }
    }

    this._transitioning = true;
    const base = this.transport;
    try {
      base.setVolume(volume);
      base.muted = muted;
      if (base.media) base.media.muted = muted;
      base.setPlaybackRate(rate);
      base.setLoop(loop);

      if (base.option.id !== targetId || base.error) {
        const [baseStart, baseEnd] = base.bounds();
        const fitsCurrent = pos >= baseStart && pos <= baseEnd;
        if (fitsCurrent) {
          base.position = pos;
          if (!base.loading && base.media && base.media.readyState >= 1) {
            base.media.currentTime = pos - base.option.offset;
          }
          base.wanted = wanted;
          this._transitioning = false;
          const ok = await base.select(targetId);
          if (request !== this.generation || this._destroyed) return false;
          if (ok && loop) base.setLoop(loop);
          this.emit();
          return ok;
        }
        base.wanted = false;
        this._transitioning = false;
        const ok = await base.select(targetId);
        if (request !== this.generation || this._destroyed) return false;
        if (ok) {
          base.setLoop(loop);
          base.seek(pos, {keepLoop: true});
          if (wanted) await base.play();
          if (request !== this.generation || this._destroyed) return false;
        }
        this.emit();
        return ok && !base.error;
      }

      base.seek(pos, {keepLoop: true});
      this._transitioning = false;
      if (wanted) await base.play();
      else base.pause();
      if (request !== this.generation || this._destroyed) return false;
      this.emit();
      return !base.error;
    } catch (err) {
      this._transitioning = false;
      this._error = err?.message || String(err);
      this.emit();
      return false;
    }
  }

  async setStems(ids) {
    if (this._destroyed) return false;
    if (!Array.isArray(ids)) {
      throw new TypeError('setStems requires an array of eligible stem IDs.');
    }
    const requested = new Set();
    for (const id of ids) {
      if (typeof id !== 'string' || !this._eligibleMap.has(id)) {
        throw new Error(`Option "${String(id)}" is not eligible for multi-solo.`);
      }
      requested.add(id);
    }
    const nextIds = this._eligibleList.map(s => s.id).filter(id => requested.has(id));
    if (nextIds.length > this.maxActive) {
      throw new RangeError(`Multi-solo allows at most ${this.maxActive} simultaneous stems.`);
    }

    if (this.mode === 'multi' && !this._error
      && nextIds.length === this.activeIds.length
      && nextIds.every((id, idx) => id === this.activeIds[idx])) {
      return true;
    }
    if (this.mode === 'single' && !this.error) {
      if (nextIds.length === 0 && this.transport.option.id === this.mixId) return true;
      if (nextIds.length === 1 && this.transport.option.id === nextIds[0]) return true;
    }

    const pos = this.now();
    const wanted = this.wanted;
    const loop = this.loop ? {...this.loop} : null;
    const volume = this.volume;
    const muted = this.muted;
    const rate = this.playbackRate;
    const request = ++this.generation;

    if (nextIds.length <= 1) {
      const targetId = nextIds.length === 1 ? nextIds[0] : this.mixId;
      return this._enterSingle(targetId, {pos, wanted, loop, volume, muted, rate, request});
    }

    this._cancelInFlight();

    let ctx;
    try {
      ctx = this._ensureContext();
    } catch (err) {
      this._error = err?.message || 'Synchronized multi-solo requires Web Audio support.';
      if (this.mode === 'multi') this._wanted = false;
      this.emit();
      return false;
    }

    // Fast path: already in multi-solo and every target stem is already decoded
    // (e.g. removing 1 stem from a 3-stem layer keeps the surviving 2 locked with zero reload).
    const nextSet = new Set(nextIds);
    const missing = nextIds.filter(id => !this.buffers.has(id));
    if (this.mode === 'multi' && missing.length === 0) {
      const wasLoading = this._loading;
      const prevLoop = this._loop;
      this._loading = false;
      this._error = '';
      const removed = this.activeIds.filter(id => !nextSet.has(id));
      for (const id of removed) this._stopNode(id);
      this._releaseUnusedBuffers(nextSet);
      this.activeIds = nextIds;
      this._position = this.clamp(pos);
      if (this._loop) {
        const s = this.clamp(this._loop.start);
        const e = this.clamp(this._loop.end);
        this._loop = e > s ? {start: s, end: e} : null;
      }
      const loopChanged = Boolean(
        prevLoop && (!this._loop || this._loop.start !== prevLoop.start || this._loop.end !== prevLoop.end)
      );
      if (this._wanted) {
        const stillRunning = this._playing && this.activeIds.some(id => this.nodes.has(id));
        if (wasLoading || !stillRunning || loopChanged) {
          return await this._startMulti(request);
        }
      }
      this.emit();
      return true;
    }

    if (this.mode === 'single') {
      this._transitioning = true;
      try {
        this.transport.pause();
      } finally {
        this._transitioning = false;
      }
      this._position = pos;
      this._wanted = wanted;
      this._loop = loop;
      this._volume = volume;
      this._muted = muted;
      this._playbackRate = rate;
    } else {
      this._position = pos;
      this._stopSources();
      this._stopTick();
    }

    this.mode = 'multi';
    this.activeIds = nextIds;
    this._releaseUnusedBuffers(nextSet);
    this._loading = true;
    this._error = '';
    this.emit();

    const abort = typeof AbortController === 'function' ? new AbortController() : null;
    this._abort = abort;

    try {
      // Prime resume within the user gesture if playback is wanted.
      if (this._wanted && ctx.state === 'suspended' && typeof ctx.resume === 'function') {
        try { void Promise.resolve(ctx.resume()).catch(() => {}); } catch { /* ignore */ }
      }
      const decoded = await Promise.all(
        missing.map(id => {
          const label = this._eligibleMap.get(id)?.label || id;
          return this._withTimeout(
            this._decodeStem(id, ctx, abort?.signal),
            label,
            abort?.signal
          ).then(buffer => [id, buffer]);
        })
      );
      if (request !== this.generation || this._destroyed) return false;
      if (this._abort === abort) this._abort = null;

      for (const [id, buffer] of decoded) this.buffers.set(id, buffer);
      this._releaseUnusedBuffers(nextSet);
      this._position = this.clamp(this._position);
      if (this._loop) {
        const s = this.clamp(this._loop.start);
        const e = this.clamp(this._loop.end);
        this._loop = e > s ? {start: s, end: e} : null;
      }
      this._loading = false;
      this.emit();
      if (this._wanted) return await this._startMulti(request);
      return true;
    } catch (err) {
      if (request !== this.generation || this._destroyed) return false;
      if (this._abort === abort) this._abort = null;
      this._cancelInFlight();
      this._stopSources();
      this._stopTick();
      this._loading = false;
      this._wanted = false;
      this._error = err?.message || 'Selected stems could not be prepared for synchronized playback.';
      this.emit();
      return false;
    }
  }

  toggleStem(id) {
    if (typeof id !== 'string' || !this._eligibleMap.has(id)) {
      throw new Error(`Option "${String(id)}" is not eligible for multi-solo.`);
    }
    const current = this.activeStems();
    const next = current.includes(id)
      ? current.filter(item => item !== id)
      : [...current, id];
    return this.setStems(next);
  }

  returnToMix() {
    return this.select(this.mixId);
  }

  ready(media) {
    return this.transport.ready(media);
  }

  async select(id) {
    if (this._destroyed) return false;
    if (!this.transport.options.has(id)) {
      throw new Error('This listening view is unavailable.');
    }
    const hadError = Boolean(this._error);
    this._error = '';
    if (this.mode === 'multi') {
      const request = ++this.generation;
      return this._enterSingle(id, {
        pos: this.now(),
        wanted: this._wanted,
        loop: this._loop ? {...this._loop} : null,
        volume: this._volume,
        muted: this._muted,
        rate: this._playbackRate,
        request,
      });
    }
    const sameNoop = id === this.transport.option?.id && !this.transport.error;
    const ok = await this.transport.select(id);
    if (hadError && sameNoop) this.emit();
    return ok;
  }

  async play() {
    if (this._destroyed) return;
    if (this.mode === 'single') {
      const hadError = Boolean(this._error);
      this._error = '';
      const res = await this.transport.play();
      if (hadError) this.emit();
      return res;
    }
    if (this._playing && !this._loading) return;
    this._wanted = true;
    this._error = '';
    if (this._loading) {
      this.emit();
      return;
    }
    const request = this.generation;
    if (this.now() >= this.bounds()[1] - 0.01) {
      this._position = this.bounds()[0];
    }

    const missing = this.activeIds.filter(id => !this.buffers.has(id));
    if (missing.length) {
      // Retry loading stems that failed earlier.
      let ctx;
      try {
        ctx = this._ensureContext();
      } catch (err) {
        this._wanted = false;
        this._error = err?.message || 'Synchronized multi-solo requires Web Audio support.';
        this.emit();
        return;
      }
      this._cancelInFlight();
      const abort = typeof AbortController === 'function' ? new AbortController() : null;
      this._abort = abort;
      this._loading = true;
      this.emit();
      try {
        if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
          try { void Promise.resolve(ctx.resume()).catch(() => {}); } catch { /* ignore */ }
        }
        const decoded = await Promise.all(
          missing.map(id => {
            const label = this._eligibleMap.get(id)?.label || id;
            return this._withTimeout(
              this._decodeStem(id, ctx, abort?.signal),
              label,
              abort?.signal
            ).then(buffer => [id, buffer]);
          })
        );
        if (request !== this.generation || this._destroyed) return;
        if (this._abort === abort) this._abort = null;
        for (const [id, buffer] of decoded) this.buffers.set(id, buffer);
        this._position = this.clamp(this._position);
        if (this._loop) {
          const s = this.clamp(this._loop.start);
          const e = this.clamp(this._loop.end);
          this._loop = e > s ? {start: s, end: e} : null;
        }
        this._loading = false;
        this.emit();
        if (!this._wanted) return;
      } catch (err) {
        if (request !== this.generation || this._destroyed) return;
        if (this._abort === abort) this._abort = null;
        this._loading = false;
        this._wanted = false;
        this._error = err?.message || 'Multi-solo playback could not start. Choose Play to retry.';
        this.emit();
        return;
      }
    }

    await this._startMulti(request);
  }

  pause() {
    if (this._destroyed) return;
    if (this.mode === 'single') {
      this._error = '';
      this.transport.pause();
      return;
    }
    this._position = this.now();
    this._wanted = false;
    this._stopSources();
    this._stopTick();
    this.emit();
  }

  toggle() {
    return this.wanted ? this.pause() : this.play();
  }

  seek(time, {keepLoop = false} = {}) {
    if (this._destroyed) return;
    if (!Number.isFinite(time)) throw new Error('Seek time must be finite.');
    if (this.mode === 'single') {
      this.transport.seek(time, {keepLoop});
      return;
    }
    this._position = this.clamp(time);
    if (!keepLoop && this._loop && (this._position < this._loop.start - 0.001 || this._position >= this._loop.end)) {
      this._loop = null;
    }
    if (this._playing && !this._loading) {
      this._schedulePlayingNodes(this.generation);
    } else {
      this.emit();
    }
  }

  setVolume(volume) {
    if (this._destroyed) return;
    if (!Number.isFinite(volume) || volume < 0 || volume > 1) {
      throw new Error('Volume must be between zero and one.');
    }
    this._volume = volume;
    if (this.mode === 'single') {
      this.transport.setVolume(volume);
      return;
    }
    this._applyMasterGain();
    this.emit();
  }

  setMuted(muted) {
    if (this._destroyed) return;
    const next = Boolean(muted);
    this._muted = next;
    if (this.mode === 'single') {
      this.transport.muted = next;
      if (this.transport.media) this.transport.media.muted = next;
      this.transport.emit();
      return;
    }
    this._applyMasterGain();
    this.emit();
  }

  setPlaybackRate(rate) {
    if (this._destroyed) return;
    if (!Number.isFinite(rate) || rate < 0.5 || rate > 2.0) {
      throw new Error('Playback rate must be between 0.5 and 2.0.');
    }
    if (this.mode === 'single') {
      this._playbackRate = rate;
      this.transport.setPlaybackRate(rate);
      return;
    }
    const pos = this.now();
    this._position = pos;
    this._playbackRate = rate;
    if (this._playing && this._ctx) {
      const t = Math.max(this._ctx.currentTime, this._clockAnchorCtx);
      this._clockAnchorPos = pos;
      this._clockAnchorCtx = t;
      this._clockAnchorRate = rate;
      for (const {source} of this.nodes.values()) {
        if (source.playbackRate) {
          if (typeof source.playbackRate.setValueAtTime === 'function') {
            source.playbackRate.setValueAtTime(rate, t);
          } else {
            source.playbackRate.value = rate;
          }
        }
      }
    }
    this.emit();
  }

  setLoop(range) {
    if (this._destroyed) return;
    if (range && (!Number.isFinite(range.start) || !Number.isFinite(range.end))) {
      throw new Error('Loop boundaries must be finite.');
    }
    if (range && range.end <= range.start) {
      throw new Error('Loop end must follow its start.');
    }
    if (this.mode === 'single') {
      this.transport.setLoop(range);
      return;
    }
    const pos = this.now();
    this._position = pos;
    const start = range ? this.clamp(range.start) : 0;
    const end = range ? this.clamp(range.end) : 0;
    this._loop = range && end > start ? {start, end} : null;
    if (this._playing && !this._loading) {
      this._schedulePlayingNodes(this.generation);
    } else {
      this.emit();
    }
  }

  destroy() {
    if (this._destroyed) return;
    this._destroyed = true;
    ++this.generation;
    this._cancelInFlight();
    this._stopSources();
    this._stopTick();
    this.buffers.clear();
    this.activeIds = [];
    this._unsubscribeBase?.();
    this._unsubscribeBase = null;
    globalThis.removeEventListener?.('pagehide', this._onPageHide);
    if (this._masterGain) {
      try { this._masterGain.disconnect(); } catch { /* ignore */ }
      this._masterGain = null;
    }
    if (this._ctx && this._ownsCtx && typeof this._ctx.close === 'function') {
      try { void Promise.resolve(this._ctx.close()).catch(() => {}); } catch { /* ignore */ }
    }
    this._ctx = null;
    if (this.ownTransport) this.transport.destroy();
    this.listeners.clear();
  }
}
