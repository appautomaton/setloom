// SPDX-License-Identifier: AGPL-3.0-only
// `node vj.mjs record <creation> --mix FILE --out FILE.mp4 [--from SECOND] [--to SECOND] [light=…]`: writes a creation as a video, frame by frame, slower than it plays and finer.
// This is only the receiver. It serves the library on this machine and hands every frame that scenes/tokyo/record.js sends to ffmpeg. The page that draws is opened by hand or by an agent; its address is printed.
// Each frame is the mean of several moments while a shutter is open, so what moves is blurred as a camera would blur it. Nothing leaves this machine.
import {spawn} from 'node:child_process';
import {createReadStream, existsSync, statSync} from 'node:fs';
import http from 'node:http';
import {extname, join, normalize, resolve, sep} from 'node:path';
import {parseArgs} from 'node:util';
import {LIBRARY, own, ROOM} from './room.mjs';

const TYPES = {'.html': 'text/html', '.js': 'text/javascript', '.webp': 'image/webp'};

export function record(args, planOf, wrong) {
  let given; try { given = parseArgs({args, allowPositionals: true, options: {
    mix: {type: 'string'}, out: {type: 'string'}, from: {type: 'string', default: '0'}, to: {type: 'string'}, port: {type: 'string', default: '47811'},
    width: {type: 'string', default: '1920'}, height: {type: 'string', default: '1080'}, fps: {type: 'string', default: '60'}, moments: {type: 'string', default: '6'}, over: {type: 'string', default: '2'}, crf: {type: 'string', default: '14'}, bar: {type: 'string', default: '100'},
  }}); } catch (e) { wrong(e.message); }
  const {values: o, positionals: [id, ...wishes]} = given, plan = id && planOf(id);
  if (!plan || !o.mix || !o.out) wrong('Say which creation, which song and where to:\n  node vj.mjs record altum-tokyo --mix song.mp3 --out film.mp4 [--from SECOND] [--to SECOND] [--width 1080 --height 1920] [light=…]');
  if (!existsSync(join(LIBRARY, 'scenes', plan.scene, 'record.js'))) wrong(`${plan.scene} has no record.js yet, which draws the frames. Tokyo has one.`);
  if (!existsSync(o.mix)) wrong(`There is no recording at ${resolve(o.mix)}.`);
  const W = +o.width, H = +o.height, fps = +o.fps, from = +o.from, to = o.to === undefined ? plan.duration : +o.to, out = resolve(o.out);
  for (const name of ['width', 'height']) if (!(Number.isInteger(+o[name]) && +o[name] > 0 && +o[name] % 2 === 0)) wrong(`--${name} is an even number of pixels, not "${o[name]}".`);
  for (const name of ['fps', 'moments', 'over', 'crf', 'bar', 'port']) if (!(+o[name] > 0)) wrong(`--${name} is a number, not "${o[name]}".`);
  if (!(from >= 0 && to > from && to <= plan.duration + .01)) wrong(`--from and --to are seconds from 0 to ${plan.duration.toFixed(2)}, the earlier one first.`);
  for (const wish of wishes) { const [name, value] = wish.split('='); if (!plan.options?.[name]?.values[value]) wrong(`${plan.title} has no "${wish}". There is: ${Object.entries(plan.options ?? {}).flatMap(([key, {values}]) => Object.keys(values).map(v => `${key}=${v}`)).join(', ') || 'no choice'}.`); }

  // H.264 High in 4:2:0 and BT.709, with a key frame on every bar, so that it can be cut there without encoding it again.
  // It starts when the port is ours, so that a second receiver by mistake leaves the film of the first alone.
  let ffmpeg; const start = () => {
    ffmpeg = spawn('ffmpeg', ['-hide_banner', '-loglevel', 'warning', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${W}x${H}`, '-r', String(fps), '-i', 'pipe:0', '-ss', String(from), '-i', resolve(o.mix),
      '-map', '0:v', '-map', '1:a', '-vf', 'vflip,scale=out_color_matrix=bt709:out_range=tv:flags=accurate_rnd+full_chroma_int+lanczos,format=yuv420p', '-c:v', 'libx264', '-profile:v', 'high', '-preset', 'slow', '-crf', o.crf, '-maxrate', '60M', '-bufsize', '120M',
      '-g', o.bar, '-keyint_min', o.bar, '-sc_threshold', '0', '-x264-params', 'open-gop=0:aq-mode=3', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709', '-c:a', 'aac', '-b:a', '320k', '-ar', '48000', '-shortest', '-movflags', '+faststart', out], {stdio: ['pipe', 'inherit', 'inherit']});
    ffmpeg.on('exit', code => { console.log(code ? `ffmpeg stopped with ${code}` : `done ${out}`); process.exit(code ?? 1); });
    ffmpeg.on('error', e => { console.error(e.code === 'ENOENT' ? 'FFmpeg is not on your path.' : e.message); process.exit(1); });
  };

  // Frames may arrive out of order. Each waits for its turn, and the page waits until its frame is written.
  let next = 0, began = 0; const waiting = new Map();
  const write = async () => {
    while (waiting.has(next)) {
      const {data, reply} = waiting.get(next); waiting.delete(next++); began ||= Date.now();
      if (!ffmpeg.stdin.write(data)) await new Promise(done => ffmpeg.stdin.once('drain', done));
      reply.end(); if (next % 600 === 0) console.log(`${next} frames, ${(next / (Date.now() - began) * 1000).toFixed(1)} a second`);
    }
  };
  let busy = Promise.resolve();
  const server = http.createServer((ask, reply) => {
    const url = new URL(ask.url, 'http://localhost');
    if (ask.method === 'POST' && url.pathname === '/frame') {
      const parts = []; ask.on('data', part => parts.push(part)).on('end', () => { const data = Buffer.concat(parts); if (data.length !== W * H * 4) { reply.statusCode = 400; return reply.end(`a frame has ${W * H * 4} bytes, not ${data.length}`); } waiting.set(+url.searchParams.get('n'), {data, reply}); busy = busy.then(write); }); return;
    }
    if (ask.method === 'POST' && url.pathname === '/end') { reply.end(); busy.then(() => ffmpeg.stdin.end()); return; }
    // What begins with /room/ comes from the room and everything else from the library.
    const path = decodeURIComponent(url.pathname), [home, inside] = path.startsWith('/room/') ? [ROOM, path.slice(6)] : [LIBRARY, path], file = normalize(join(home, inside));
    if (!file.startsWith(home + sep) || !existsSync(file) || !statSync(file).isFile()) { reply.statusCode = 404; return reply.end(); }
    reply.setHeader('content-type', TYPES[extname(file)] ?? 'application/octet-stream'); createReadStream(file).pipe(reply);
  });
  server.on('error', e => { console.error(e.code === 'EADDRINUSE' ? `Port ${o.port} is taken, perhaps by another recording. Name another one with --port.` : e.message); process.exit(1); });
  server.listen(+o.port, '127.0.0.1', () => {
    start();
    const more = wishes.map(w => `&${w}`).join('') + (o.to ? `&to=${o.to}` : '');
    console.log(`http://127.0.0.1:${o.port}/scenes/${plan.scene}/scene.html?creation=${id}${own(id) ? '&room=room/' : ''}${more}&from=${from}&w=${W}&h=${H}&over=${o.over}&fps=${fps}&moments=${o.moments}`);
  });
}
