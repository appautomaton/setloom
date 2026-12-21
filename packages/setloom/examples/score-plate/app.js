/* SPDX-License-Identifier: AGPL-3.0-only */
'use strict';
(() => {
  const {session} = SetloomAudition.read();

  // Author-defined eligible stems and semantic groups (never includes mix or offset excerpts).
  const eligibleStems = [
    {id: 'bass-pulse', group: 'Foundation', role: 'D2–G2'},
    {id: 'pad-stem', group: 'Foundation', role: 'Sustained chords'},
    {id: 'reed-solo', group: 'Melodic', role: 'D4–C5'},
  ];

  const passages = [
    {id: 'open', name: 'Opening', start: 0.0, end: 3.0},
    {id: 'bridge', name: 'Bridge', start: 3.0, end: 6.0},
    {id: 'close', name: 'Coda', start: 6.0, end: 8.0},
  ];

  // RMS waveform bins computed directly from the same PCM score that synthesizes the WAVs.
  const waveforms = {
    'master-take': ScorePlate.rmsBins('master-take', 128),
    'bass-pulse': ScorePlate.rmsBins('bass-pulse', 128),
    'pad-stem': ScorePlate.rmsBins('pad-stem', 128),
    'reed-solo': ScorePlate.rmsBins('reed-solo', 128),
  };

  // Lazy sample-accurate PCM loader for Multi-Solo (works on file:// and HTTP without fetch/CORS).
  function loadScoreStemBuffer(id) {
    return ScorePlate.renderPcm(id, 22050, ScorePlate.DURATION);
  }

  const page = document.querySelector('.sl-listening');
  const layout = document.getElementById('layout');
  const fromURL = new URLSearchParams(location.search).get('layout');
  if (fromURL === 'folio' || fromURL === 'aperture') layout.value = fromURL;

  // The study ends on a sustained D. Let its release draw the last fold closed.
  function studyLight(ctx, frame) {
    const t = frame.state.position;
    const release = t < ScorePlate.CHORD_SPANS.at(-1)[0] ? 0 : 1 - ScorePlate.padEnvelope(t);
    if (release > 0) {
      const fade = release * release * (3 - 2 * release);
      ctx.globalAlpha = 1 - fade * .58;
      if (!frame.reducedMotion) {
        const thickness = 1 - .983 * fade;
        ctx.translate(0, .5 * frame.height * (1 - thickness));
        ctx.scale(1, thickness);
      }
    }
    SetloomAudition.aperture(ctx, frame);
  }

  function setScene() {
    unmountVisual?.();
    page.dataset.slLayout = layout.value;
    active.element.dataset.slTheme = layout.value === 'folio' ? 'light' : 'dark';
    active.redraw();
    const custom = globalThis.ScorePlateVisual;
    unmountVisual = typeof custom === 'function'
      ? custom(vjHost, active.transport, {stems: eligibleStems, score: ScorePlate})
      : SetloomAudition.mountScene(vjHost, active.transport, {
        scene: layout.value === 'aperture' ? studyLight : layout.value,
        cues: state => ScorePlate.cuesAt(state.position, state.activeStems),
      });
  }

  const host = document.getElementById('player-mount');
  const vjHost = document.getElementById('vj-stage');
  const telemetry = document.getElementById('telemetry');
  let active = null;
  let unsub = null;
  let unmountVisual = null;
  let mountCount = 0;

  function mount() {
    unmountVisual?.();
    unmountVisual = null;
    unsub?.();
    active?.destroy();
    mountCount += 1;
    active = SetloomAudition.mountPlayer(host, session, {
      showTitle: false,
      keyboardTarget: window,
      passages,
      waveforms,
      multiSolo: {
        stems: eligibleStems,
        maxActive: 3,
        loadBuffer: loadScoreStemBuffer,
      },
    });

    setScene();

    const inspector = document.querySelector('.plate-dev');
    const showState = state => {
      if (!inspector.open) return;
      const stemsText = state.activeStems?.length ? state.activeStems.join('+') : 'mix';
      telemetry.textContent = `mount #${mountCount} · mode=${state.mode} · option=${state.option} · stems=${stemsText} · pos=${state.position.toFixed(2)}s · bounds=${state.bounds[0]}–${state.bounds[1]}s · loop=${state.loop ? `${state.loop.start}–${state.loop.end}s` : 'off'}`;
    };
    inspector.ontoggle = () => showState(active.transport.state());
    unsub = active.transport.subscribe(showState);
    globalThis.__scorePlatePlayer = active;
  }

  document.getElementById('remount-btn')?.addEventListener('click', mount);
  document.getElementById('return-master-btn')?.addEventListener('click', () => {
    void active?.multiSolo?.returnToMix();
  });

  layout.addEventListener('change', setScene);
  mount();
})();
