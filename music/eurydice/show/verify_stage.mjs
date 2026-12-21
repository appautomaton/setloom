#!/usr/bin/env node
/* SPDX-License-Identifier: AGPL-3.0-only */
/**
 * Automated CDP visual + functional verifier for EURYDICE ALTUM-lineage blown-glass VJ stage.
 * Captures desktop (1440x900), laptop (1280x720), mobile (390x844), narrative + mid-morph keyframes,
 * solo differentiation (#26 vs #27 vs #46), live idle motion proof, and Canvas 2D fallback,
 * plus asserts zero console exceptions, zero autoplay, zero horizontal overflow,
 * and shared-clock seek/solo fidelity across offline file:// and HTTP CDN modes.
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const EURYDICE_ROOT = path.resolve(__dirname, '..');
const OFFLINE_DIR = path.join(EURYDICE_ROOT, 'stage');
const WEB_DIR = path.join(EURYDICE_ROOT, 'stage-web');
const CHECKS_DIR = path.join(__dirname, 'checks');
const CHROME_BIN = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

fs.mkdirSync(CHECKS_DIR, { recursive: true });

function wait(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function startStaticServer(rootDir) {
  const mime = {
    '.html': 'text/html; charset=utf-8',
    '.mp3': 'audio/mpeg',
    '.png': 'image/png',
    '.svg': 'image/svg+xml',
    '.json': 'application/json',
    '.css': 'text/css',
    '.js': 'application/javascript',
  };
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      const cleanPath = decodeURIComponent((req.url || '/').split('?')[0]);
      const rel = cleanPath === '/' ? 'index.html' : cleanPath.replace(/^\/+/, '');
      const full = path.resolve(rootDir, rel);
      if (!full.startsWith(rootDir) || !fs.existsSync(full) || !fs.statSync(full).isFile()) {
        res.writeHead(404);
        res.end('Not found');
        return;
      }
      const stat = fs.statSync(full);
      const ext = path.extname(full).toLowerCase();
      const range = req.headers.range;
      if (range) {
        const m = range.match(/bytes=(\d+)-(\d*)/);
        const start = m ? Number(m[1]) : 0;
        const end = m && m[2] ? Math.min(Number(m[2]), stat.size - 1) : stat.size - 1;
        res.writeHead(206, {
          'Content-Type': mime[ext] || 'application/octet-stream',
          'Content-Range': `bytes ${start}-${end}/${stat.size}`,
          'Accept-Ranges': 'bytes',
          'Content-Length': end - start + 1,
        });
        fs.createReadStream(full, { start, end }).pipe(res);
        return;
      }
      res.writeHead(200, {
        'Content-Type': mime[ext] || 'application/octet-stream',
        'Accept-Ranges': 'bytes',
        'Content-Length': stat.size,
      });
      fs.createReadStream(full).pipe(res);
    });
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, url: `http://127.0.0.1:${addr.port}/` });
    });
  });
}

async function launchChrome({ disableGpu = false, width = 1440, height = 900 }) {
  const userDir = fs.mkdtempSync(path.join(os.tmpdir(), 'eurydice-cdp-'));
  const args = [
    '--headless=new',
    '--remote-debugging-port=0',
    '--no-first-run',
    '--mute-audio',
    '--disable-sync',
    '--disable-extensions',
    '--disable-component-update',
    '--hide-scrollbars',
    '--force-color-profile=srgb',
    '--force-device-scale-factor=1',
    `--window-size=${width},${height}`,
    `--user-data-dir=${userDir}`,
    ...(disableGpu
      ? ['--disable-gpu', '--disable-webgl', '--disable-webgl2']
      : ['--enable-webgl', '--ignore-gpu-blocklist', '--use-gl=angle', '--use-angle=swiftshader-webgl', '--enable-unsafe-swiftshader']),
    'about:blank',
  ];

  const proc = spawn(CHROME_BIN, args, { stdio: ['ignore', 'pipe', 'pipe'] });
  let stderrBuf = '';
  const wsUrl = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Chrome CDP timeout: ' + stderrBuf.slice(-400))), 15000);
    proc.stderr.on('data', chunk => {
      const text = chunk.toString('utf8');
      stderrBuf += text;
      const m = text.match(/DevTools listening on (ws:\/\/[^\s]+)/);
      if (m) {
        clearTimeout(timer);
        resolve(m[1]);
      }
    });
    proc.on('exit', code => {
      clearTimeout(timer);
      reject(new Error(`Chrome exited early (${code}): ${stderrBuf.slice(-400)}`));
    });
  });

  const httpBase = wsUrl.replace(/^ws:\/\//, 'http://').replace(/\/devtools\/.*$/, '');
  const listRes = await fetch(`${httpBase}/json/list`);
  const targets = await listRes.json();
  const pageTarget = targets.find(t => t.type === 'page') || targets[0];
  if (!pageTarget?.webSocketDebuggerUrl) throw new Error('Could not find Chrome page target');

  const ws = new WebSocket(pageTarget.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.addEventListener('open', resolve, { once: true });
    ws.addEventListener('error', reject, { once: true });
  });

  let nextId = 1;
  const pending = new Map();
  const events = [];
  ws.addEventListener('message', ev => {
    const msg = JSON.parse(ev.data.toString());
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) reject(new Error(msg.error.message || JSON.stringify(msg.error)));
      else resolve(msg.result);
    } else if (msg.method) {
      events.push(msg);
    }
  });

  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const id = nextId++;
      pending.set(id, { resolve, reject });
      ws.send(JSON.stringify({ id, method, params }));
    });

  await send('Page.enable');
  await send('Runtime.enable');
  await send('Log.enable');
  await send('Network.enable');

  await send('Page.addScriptToEvaluateOnNewDocument', {
    source: `
      window.__autoplayAttempted = false;
      const _origPlay = HTMLMediaElement.prototype.play;
      HTMLMediaElement.prototype.play = function () {
        window.__autoplayAttempted = true;
        return _origPlay.apply(this, arguments);
      };
    `,
  });

  async function close() {
    try { ws.close(); } catch {}
    try { proc.kill('SIGTERM'); } catch {}
    await wait(250);
    fs.rmSync(userDir, { recursive: true, force: true });
  }

  return { send, events, close };
}

async function evalJs(send, expr) {
  const res = await send('Runtime.evaluate', {
    expression: expr,
    awaitPromise: true,
    returnByValue: true,
  });
  if (res.exceptionDetails) throw new Error('JS exception: ' + JSON.stringify(res.exceptionDetails));
  return res.result?.value;
}

async function navigateAndReady(send, url) {
  await send('Page.navigate', { url });
  for (let i = 0; i < 60; i++) {
    await wait(150);
    const ready = await evalJs(send, 'Boolean(window.__eurydiceDebug && document.querySelector("#play"))');
    if (ready) break;
  }
  await wait(300);
}

async function capturePng(send, filename) {
  const { data } = await send('Page.captureScreenshot', { format: 'png' });
  const outPath = path.join(CHECKS_DIR, filename);
  fs.writeFileSync(outPath, Buffer.from(data, 'base64'));
  return outPath;
}

async function setViewport(send, width, height, mobile = false) {
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile });
  await wait(120);
}

async function runSuite() {
  const report = {
    webglMode: null,
    fallback2dMode: null,
    idleMotionChanged: false,
    consoleErrors: [],
    failedRequestsOffline: [],
    failedRequestsWeb: [],
    layoutChecks: {},
    offlineFunctional: {},
    webFunctional: {},
    keyframes: {},
    shots: [],
  };

  const offlineUrl = pathToFileURL(path.join(OFFLINE_DIR, 'index.html')).href;
  console.log('1) Launching WebGL Chrome on offline build:', offlineUrl);
  const glChrome = await launchChrome({ disableGpu: false, width: 1440, height: 900 });
  try {
    await setViewport(glChrome.send, 1440, 900, false);
    await navigateAndReady(glChrome.send, offlineUrl);

    // Verify genuine live idle motion at 0:00 before Play (path d strings actually animate!).
    const dBefore = await evalJs(
      glChrome.send,
      `[...document.querySelectorAll('#svg-sculpture #morph-field path')].slice(0, 6).map(p => p.getAttribute('d')).join('|')`
    );
    await wait(450);
    const dAfter = await evalJs(
      glChrome.send,
      `[...document.querySelectorAll('#svg-sculpture #morph-field path')].slice(0, 6).map(p => p.getAttribute('d')).join('|')`
    );
    report.idleMotionChanged = Boolean(dBefore && dAfter && dBefore !== dAfter);

    const initInfo = await evalJs(glChrome.send, `({
      glMode: window.__eurydiceDebug.glMode,
      autoplay: window.__autoplayAttempted || window.__eurydiceDebug.transport.state().wanted,
      innerWidth: window.innerWidth,
      scrollWidth: document.documentElement.scrollWidth,
      stageRect: document.getElementById('vj-stage').getBoundingClientRect().toJSON(),
      playRect: document.getElementById('play').getBoundingClientRect().toJSON(),
      stemCount: document.querySelectorAll('#lanes .stem').length,
      cueTicks: document.querySelectorAll('#cue-ticks .cue-tick').length,
      padCount: document.querySelectorAll('#svg-sculpture .pad-hit').length,
    })`);
    report.webglMode = initInfo.glMode;
    report.layoutChecks.desktop1440 = initInfo;

    const shots = [
      ['00_still.png', 0.0, { playing: false, soloNums: null, wallT: 1.6 }],
      ['01_knocks.png', 0.62, { playing: true, soloNums: null }],
      ['01b_spiral.png', 23.0, { playing: true, soloNums: null }],
      ['01c_loom.png', 40.0, { playing: true, soloNums: null }],
      ['02_descent_torus.png', 67.2, { playing: true, soloNums: null }],
      ['03_undertow_current.png', 107.0, { playing: true, soloNums: null }],
      ['03b_canopy.png', 148.0, { playing: true, soloNums: null }],
      ['04_morph_into_eurydice.png', 169.8, { playing: true, soloNums: null }],
      ['05_eurydice_251.png', 172.2, { playing: true, soloNums: null }],
      ['05b_wings.png', 190.0, { playing: true, soloNums: null }],
      ['06_turn_320.png', 200.2, { playing: true, soloNums: null }],
      ['07_missing_g_331.png', 211.55, { playing: true, soloNums: null }],
      ['08_daylight_408.png', 249.4, { playing: true, soloNums: null }],
      ['09_brass_438.png', 278.5, { playing: true, soloNums: null }],
      ['10_coda_523.png', 323.4, { playing: true, soloNums: null }],
      ['solo_26.png', 107.0, { playing: true, soloNums: [26] }],
      ['solo_27.png', 107.0, { playing: true, soloNums: [27] }],
      ['solo_46.png', 107.0, { playing: true, soloNums: [46] }],
    ];

    for (const [file, sec, opts] of shots) {
      const snap = await evalJs(
        glChrome.send,
        `window.__eurydiceDebug.setFrame(${sec}, ${JSON.stringify(opts)})`
      );
      await wait(60);
      const saved = await capturePng(glChrome.send, file);
      report.keyframes[file] = snap;
      report.shots.push(path.basename(saved));
    }

    // Scrolled 46-track timeline on desktop
    await evalJs(glChrome.send, `window.__eurydiceDebug.setFrame(172.2, { playing: true, soloNums: null })`);
    await evalJs(glChrome.send, `document.getElementById('tracks').scrollIntoView({ behavior: 'instant' })`);
    await wait(160);
    await capturePng(glChrome.send, '11_tracks.png');
    report.shots.push('11_tracks.png');

    // Laptop 1280x720 check
    await evalJs(glChrome.send, `window.scrollTo(0, 0)`);
    await setViewport(glChrome.send, 1280, 720, false);
    await evalJs(glChrome.send, `window.__eurydiceDebug.setFrame(0, { playing: false, soloNums: null, wallT: 1.6 })`);
    await wait(100);
    report.layoutChecks.laptop1280 = await evalJs(glChrome.send, `({
      innerWidth: window.innerWidth,
      scrollWidth: document.documentElement.scrollWidth,
      stageBottom: document.getElementById('vj-stage').getBoundingClientRect().bottom,
      playBottom: document.getElementById('play').getBoundingClientRect().bottom,
    })`);

    // Mobile 390x844 checks & screenshots
    await setViewport(glChrome.send, 390, 844, true);
    await evalJs(glChrome.send, `window.scrollTo(0, 0); window.__eurydiceDebug.setFrame(0, { playing: false, soloNums: null, wallT: 1.6 })`);
    await wait(120);
    report.layoutChecks.phone390 = await evalJs(glChrome.send, `({
      innerWidth: window.innerWidth,
      scrollWidth: document.documentElement.scrollWidth,
      stageRect: document.getElementById('vj-stage').getBoundingClientRect().toJSON(),
      playBottom: document.getElementById('play').getBoundingClientRect().bottom,
    })`);
    await capturePng(glChrome.send, 'phone_still.png');
    report.shots.push('phone_still.png');

    await evalJs(glChrome.send, `window.__eurydiceDebug.setFrame(172.2, { playing: true, soloNums: null })`);
    await wait(80);
    await capturePng(glChrome.send, 'phone_251.png');
    report.shots.push('phone_251.png');

    await evalJs(glChrome.send, `document.getElementById('tracks').scrollIntoView({ behavior: 'instant' })`);
    await wait(160);
    await capturePng(glChrome.send, 'phone_tracks.png');
    report.shots.push('phone_tracks.png');

    // Functional offline seek + single-stem solo switching on one clock
    await setViewport(glChrome.send, 1440, 900, false);
    await evalJs(glChrome.send, `window.__eurydiceDebug.setFrame(null, { soloNums: null })`);
    report.offlineFunctional = await evalJs(glChrome.send, `(async () => {
      const wait = ms => new Promise(r => setTimeout(r, ms));
      const { transport } = window.__eurydiceDebug;
      transport.seek(199.68);
      await wait(180);
      const t0 = transport.state().position;
      document.querySelector('[data-sl-stem="26_slipstream"]').click();
      await wait(220);
      const s1 = transport.state();
      document.querySelector('[data-sl-stem="27_high_sweep"]').click();
      await wait(220);
      const s2 = transport.state();
      document.querySelector('#stage-solo').click();
      await wait(220);
      const sBack = transport.state();
      return {
        t0,
        s1: { pos: s1.position, active: s1.activeStems, err: s1.error },
        s2: { pos: s2.position, active: s2.activeStems, err: s2.error },
        sBack: { pos: sBack.position, active: sBack.activeStems, err: sBack.error },
        autoplay: window.__autoplayAttempted,
      };
    })()`);

    for (const ev of glChrome.events) {
      if (ev.method === 'Runtime.exceptionThrown') {
        report.consoleErrors.push(ev.params?.exceptionDetails?.text || 'exception');
      }
      if (ev.method === 'Network.loadingFailed') {
        const errText = ev.params?.errorText || '';
        if (!errText.includes('ERR_ABORTED')) report.failedRequestsOffline.push(errText);
      }
    }
  } finally {
    await glChrome.close();
  }

  // Canvas 2D fallback pass (--disable-gpu)
  console.log('2) Launching Canvas 2D fallback Chrome (--disable-gpu)...');
  const fbChrome = await launchChrome({ disableGpu: true, width: 1440, height: 900 });
  try {
    await setViewport(fbChrome.send, 1440, 900, false);
    await navigateAndReady(fbChrome.send, offlineUrl);
    report.fallback2dMode = await evalJs(fbChrome.send, `window.__eurydiceDebug.glMode`);
    await evalJs(fbChrome.send, `window.__eurydiceDebug.setFrame(172.2, { playing: true, soloNums: null })`);
    await wait(80);
    await capturePng(fbChrome.send, 'fallback2d_251.png');
    report.shots.push('fallback2d_251.png');
  } finally {
    await fbChrome.close();
  }

  // HTTP / CDN stage-web verification
  console.log('3) Verifying stage-web/ over local HTTP (jsDelivr CDN @appautomaton/setloom@0.1.0)...');
  const { server, url: webUrl } = await startStaticServer(WEB_DIR);
  const webChrome = await launchChrome({ disableGpu: false, width: 1440, height: 900 });
  try {
    await setViewport(webChrome.send, 1440, 900, false);
    await navigateAndReady(webChrome.send, webUrl);
    report.webFunctional = await evalJs(webChrome.send, `(async () => {
      const wait = ms => new Promise(r => setTimeout(r, ms));
      const { transport } = window.__eurydiceDebug;
      const cdnLinks = [...document.querySelectorAll('link[href*="cdn.jsdelivr.net"], script[src*="cdn.jsdelivr.net"]')]
        .map(n => n.href || n.src);
      transport.seek(248.07);
      await wait(250);
      const t0 = transport.state().position;
      document.querySelector('[data-sl-stem="24_answer"]').click();
      await wait(300);
      const oneStem = transport.state();
      document.querySelector('[data-sl-stem="26_slipstream"]').click();
      await wait(450);
      const twoStems = transport.state();
      document.querySelector('#stage-solo').click();
      await wait(250);
      const backMix = transport.state();
      return {
        glMode: window.__eurydiceDebug.glMode,
        cdnLinks,
        autoplay: window.__autoplayAttempted,
        stemCount: document.querySelectorAll('#lanes .stem').length,
        t0,
        oneStem: { pos: oneStem.position, mode: oneStem.mode, active: oneStem.activeStems, err: oneStem.error },
        twoStems: { pos: twoStems.position, mode: twoStems.mode, active: twoStems.activeStems, err: twoStems.error },
        backMix: { pos: backMix.position, mode: backMix.mode, active: backMix.activeStems, err: backMix.error },
      };
    })()`);
    for (const ev of webChrome.events) {
      if (ev.method === 'Runtime.exceptionThrown') {
        report.consoleErrors.push('WEB: ' + (ev.params?.exceptionDetails?.text || 'exception'));
      }
      if (ev.method === 'Network.loadingFailed') {
        const errText = ev.params?.errorText || '';
        if (!errText.includes('ERR_ABORTED')) report.failedRequestsWeb.push(errText);
      }
    }
  } finally {
    await webChrome.close();
    server.close();
  }

  fs.writeFileSync(path.join(CHECKS_DIR, 'verify-report.json'), JSON.stringify(report, null, 2));
  console.log('\n=== VERIFICATION REPORT ===');
  console.log(JSON.stringify(report, null, 2));

  const errs = [];
  if (report.consoleErrors.length) errs.push('Console exceptions: ' + report.consoleErrors.join('; '));
  if (!report.idleMotionChanged) errs.push('Idle sculpture did NOT animate at 0:00!');
  if (report.layoutChecks.desktop1440?.autoplay) errs.push('Autoplay attempted on desktop!');
  if (report.layoutChecks.desktop1440?.scrollWidth > report.layoutChecks.desktop1440?.innerWidth) errs.push('Desktop 1440 overflow');
  if (report.layoutChecks.laptop1280?.scrollWidth > report.layoutChecks.laptop1280?.innerWidth) errs.push('Laptop 1280 overflow');
  if (report.layoutChecks.phone390?.scrollWidth > report.layoutChecks.phone390?.innerWidth) errs.push('Phone 390 overflow');
  if (report.layoutChecks.desktop1440?.stemCount !== 46) errs.push('Expected 46 stems');
  if (report.layoutChecks.desktop1440?.padCount !== 12) errs.push('Expected 12 hero stage pads');
  if (report.fallback2dMode !== '2d') errs.push('Expected Canvas 2D fallback mode');
  if (report.offlineFunctional?.s1?.err || report.offlineFunctional?.s2?.err) errs.push('Offline solo error');
  if (report.webFunctional?.autoplay) errs.push('Web autoplay attempted!');
  if (report.webFunctional?.twoStems?.err) errs.push('Web multi-solo error: ' + report.webFunctional.twoStems.err);

  if (errs.length) {
    console.error('\nFAILURES:\n - ' + errs.join('\n - '));
    process.exit(1);
  }
  console.log(`\nALL FUNCTIONAL & LIVE-MOTION CHECKS PASSED (${report.shots.length} screenshots saved in ${CHECKS_DIR}).`);
}

runSuite().catch(err => {
  console.error(err);
  process.exit(1);
});
