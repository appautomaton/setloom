/* SPDX-License-Identifier: AGPL-3.0-only */
// Setloom handles the musical playhead. Supply the active MP3 as indexed frames
// on browsers whose native VBR seek uses a byte-rate estimate.
function makePlayer(media, session, indices) {
  const MS = globalThis.window?.MediaSource || globalThis.MediaSource;
  if (!MS?.isTypeSupported?.('audio/mpeg')) {
    const nativePlayer = new SetloomAudition.Transport(session, media);
    media.preload = 'metadata';
    if (!media.src) media.src = nativePlayer.option.path;
    return nativePlayer;
  }
  const files = new Map(session.options.map(option => [option.id, option.path]));
  const defaultId = session.default;
  const cache = new Map();
  const isFileProtocol = () => globalThis.location?.protocol === 'file:';
  const fileBlock = id => globalThis.document?.getElementById?.('file-' + id) || null;

  function indexFor(id) {
    const entry = indices && Object.prototype.hasOwnProperty.call(indices, id) ? indices[id] : null;
    if (!Array.isArray(entry) || entry.length < 2) return null;
    const [byteOffset, delay] = entry;
    if (!Number.isFinite(byteOffset) || byteOffset < 0 || !Number.isFinite(delay)) return null;
    return [byteOffset, delay];
  }

  async function load(id, signal) {
    if (cache.has(id)) {
      const hit = cache.get(id);
      cache.delete(id);
      cache.set(id, hit);
      return hit;
    }
    let bytes;
    if (isFileProtocol()) {
      const payload = fileBlock(id);
      if (!payload) throw Error('No file index');
      const binary = atob(payload.textContent.trim());
      bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    } else {
      const response = await fetch(files.get(id), {signal});
      if (!response.ok) throw Error('Track unavailable');
      bytes = new Uint8Array(await response.arrayBuffer());
    }
    if (signal.aborted) throw Error('Cancelled');
    cache.set(id, bytes);
    for (const key of cache.keys()) {
      if (key !== defaultId && key !== id && cache.size > 3) cache.delete(key);
    }
    return bytes;
  }

  class Player extends SetloomAudition.Transport {
    attach(option) {
      this.unlink?.();
      this.indexReady = null;
      const entry = indexFor(option.id);
      if (!entry) return false;
      if (isFileProtocol() && !fileBlock(option.id)) {
        return false;
      }
      const ms = new MS();
      const url = URL.createObjectURL(ms);
      const abort = new AbortController();
      const id = option.id;
      const original = files.get(id);
      let completed;
      let done = false;
      const resolveReady = value => {
        if (done) return;
        done = true;
        completed(value);
      };
      this.indexReady = new Promise(resolve => { completed = resolve; });
      const unlink = () => {
        if (this.unlink !== unlink) return;
        this.unlink = null;
        this.indexReady = null;
        resolveReady(false);
        abort.abort();
        URL.revokeObjectURL(url);
        option.path = original;
      };
      this.unlink = unlink;
      option.path = url;

      const fallback = () => {
        if (abort.signal.aborted || this.unlink !== unlink || this.option.id !== id) return;
        const resume = this.wanted;
        const loading = this.loading;
        const rawPos = loading ? this.position : this.now();
        const el = this.media;
        resolveReady(true);
        unlink();
        el.preload = 'metadata';
        el.src = original;
        if (!loading) {
          const t = this.clamp(rawPos);
          this.position = t;
          if (el.readyState >= 1) el.currentTime = t - (option.offset || 0);
          if (resume) void this.play();
          else this.emit();
        }
      };

      ms.addEventListener('sourceopen', async () => {
        if (ms.sourceBuffers.length || abort.signal.aborted) return;
        try {
          const buffer = ms.addSourceBuffer('audio/mpeg');
          const bytes = await load(id, abort.signal);
          if (abort.signal.aborted || this.unlink !== unlink) return;
          if (ms.readyState !== 'open') return fallback();
          const [byteOffset, delay] = entry;
          if (byteOffset >= bytes.length) return fallback();
          buffer.addEventListener('error', fallback, {once: true});
          buffer.addEventListener('updateend', () => {
            if (abort.signal.aborted || this.unlink !== unlink || ms.readyState !== 'open') return;
            try {
              ms.duration = option.duration;
              ms.endOfStream();
              resolveReady(true);
            } catch {
              fallback();
            }
          }, {once: true});
          // Metadata may arrive after only the first VBR frames. Declare the
          // known timeline before appending so any pending seek remains valid.
          ms.duration = option.duration;
          buffer.timestampOffset = -delay;
          buffer.appendBuffer(bytes.subarray(byteOffset));
        } catch {
          fallback();
        }
      });
      return true;
    }

    async ready(el) {
      const indexed = this.indexReady;
      el.preload = indexed ? 'auto' : 'metadata';
      const ok = await super.ready(el);
      if (!ok) return false;
      if (indexed && !await indexed) return false;
      return el === this.media && (el.readyState >= 1 || await super.ready(el));
    }

    select(id) {
      if (this.options.has(id) && (id !== this.option.id || this.error)) {
        this.attach(this.options.get(id));
      }
      return super.select(id);
    }

    destroy() {
      this.unlink?.();
      super.destroy();
    }
  }

  const player = new Player(session, media);
  const attached = player.attach(player.option);
  media.preload = attached ? 'auto' : 'metadata';
  media.src = player.option.path;
  return player;
}
