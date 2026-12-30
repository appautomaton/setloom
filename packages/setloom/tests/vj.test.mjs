// SPDX-License-Identifier: AGPL-3.0-only
// The VJ library from the outside: it is in order, and somebody with a song and an empty folder gets a creation and a page out of it. The pictures themselves are compared by vj/prints.html in a browser.
import assert from 'node:assert/strict';
import {execFileSync, spawnSync} from 'node:child_process';
import {once} from 'node:events';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {fileURLToPath} from 'node:url';
import vm from 'node:vm';

const VJ = fileURLToPath(new URL('../vj/', import.meta.url));
// What a page makes of `?room=`, as the browser reads it.
const roomOf = query => { const box = vm.createContext({URLSearchParams, location: {search: `?room=${query}`}}); vm.runInContext(fs.readFileSync(path.join(VJ, 'room.js'), 'utf8'), box); return box.VJ.room; };
const run = (...args) => spawnSync(process.execPath, [path.join(VJ, 'vj.mjs'), ...args], {encoding: 'utf8', env: {...process.env, SETLOOM_VJ_ROOM: ''}});

// Two parts of eight bars at 120 beats a minute: a kick on every beat, and a voice with a note in every bar.
const midi = (parts = 2) => {
  const text = s => [...Buffer.from(s)], long = n => n < 128 ? [n] : [n >> 7 | 128, n & 127], track = (name, events) => { const body = [0, 255, 3, name.length, ...text(name), ...events, 0, 255, 47, 0]; return [...text('MTrk'), 0, 0, body.length >> 8, body.length & 255, ...body]; };
  const notes = (many, gap, pitch) => Array.from({length: many}, (_, i) => [...long(i ? gap - 48 : 0), 144, pitch, 100, 48, 128, pitch, 0]).flat();
  return Buffer.from([...text('MThd'), 0, 0, 0, 6, 0, 1, 0, parts, 0, 96, ...track('Kick', notes(32, 96, 36)), ...parts > 1 ? track('Voice', notes(8, 384, 60)) : []]);
};

test('every piece and every creation of the library is in order', () => {
  const {status, stdout, stderr} = run('check');
  assert.equal(status, 0, stdout + stderr);
});

test('a song and an empty folder become a creation and a page', () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'setloom-vj-')), at = (...p) => path.join(home, ...p), before = fs.readdirSync(path.join(VJ, 'creations'));
  const ok = (...args) => { const result = run(...args, '--room', at('room')); assert.equal(result.status, 0, result.stdout + result.stderr); return result.stdout; };
  try {
    fs.mkdirSync(at('room')); fs.writeFileSync(at('night.mid'), midi());
    execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'sine=frequency=110:duration=16', at('night.wav')]);
    assert.match(ok('song', 'night', '--mix', at('night.wav'), '--midi', at('night.mid')), /Kick +32 +bar 0 to 7/);
    assert.match(ok('create', 'night-tokyo', '--scene', 'tokyo', '--song', 'night'), /film\.html\?creation=night-tokyo&room=/);
    ok('check');
    assert.deepEqual(fs.readdirSync(at('room')).sort(), ['catalog.js', 'creations', 'songs']);
    assert.deepEqual(fs.readdirSync(path.join(VJ, 'creations')), before, 'what is made for a room stays in it');

    ok('show', 'night-tokyo', '--mix', at('night.wav'), '--midi', at('night.mid'), '--out', at('page'));
    for (const file of ['index.html', 'mix.mp3', 'song.js', 'picture/stage.html', 'picture/room.js', 'picture/creations/night-tokyo/plan.js', 'picture/lib/three.LICENSE']) assert.ok(fs.existsSync(at('page', file)), file);
    assert.match(fs.readFileSync(at('page/song.js'), 'utf8'), /picture\/stage\.html\?creation=night-tokyo/);

    // What somebody did wrong is one sentence, and it names what there is.
    for (const [args, message] of [[['make', 'day']], [['create', 'day', '--scene', 'wall', '--song', 'night'], /wall has no cues/], [['song', 'day'], /no song "day"/], [['verdict', '1', 'keep', 'good'], /verdicts\.json/], [['record', 'day', '--mix', 'x', '--out', 'y'], /which creation/], [['show', 'tokyo', '--mix', at('night.wav'), '--out', at('other')], /Tokyo needs a creation/], [['song', 'Night', '--mix', at('night.wav')], /small letters/]]) {
      const {status, stderr} = run(...args, '--room', at('room'));
      assert.ok(status === 1 && (message ?? /There is no creations\/day/).test(stderr) && !/\n\s+at /.test(stderr), stderr);
    }
  } finally { fs.rmSync(home, {recursive: true, force: true}); }
});

// What is in the npm package is what Git has: no typeface, no recording and nothing else that only lies on this machine.
test('from npm the library works in an empty folder and stays as it was published', () => {
  const home = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'setloom-npm-'))), at = (...p) => path.join(home, ...p), pack = path.join(VJ, '..'), installed = at('node_modules/@appautomaton/setloom');
  const files = (folder, inside = '') => fs.readdirSync(path.join(folder, inside), {withFileTypes: true}).flatMap(f => f.isDirectory() ? files(folder, `${inside}${f.name}/`) : [`${inside}${f.name}`]).sort();
  const prints = () => files(installed).map(file => { const {size, mtimeMs} = fs.statSync(path.join(installed, file)); return [file, size, mtimeMs]; });
  const env = {...process.env, SETLOOM_VJ_ROOM: ''}, vj = (...args) => spawnSync(process.execPath, [path.join(installed, 'bin/setloom.mjs'), 'vj', ...args], {encoding: 'utf8', cwd: home, env});
  const ok = (...args) => { const {status, stdout, stderr} = vj(...args); assert.equal(status, 0, stdout + stderr); assert.equal(stderr, '', 'no warning of Node'); assert.doesNotMatch(stdout, /node (packages\/setloom\/vj\/)?vj\.mjs/, 'the commands are called as they are here'); return stdout; };
  try {
    execFileSync(process.execPath, [path.join(pack, 'scripts/build.mjs')], {stdio: 'pipe'});
    execFileSync('npm', ['pack', '--ignore-scripts', '--silent', '--pack-destination', home], {cwd: pack, stdio: 'pipe'});
    fs.mkdirSync(installed, {recursive: true}); execFileSync('tar', ['-xzf', at(fs.readdirSync(home).find(f => f.endsWith('.tgz'))), '-C', installed, '--strip-components=1']);
    const git = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', '-z', 'vj'], {cwd: pack, encoding: 'utf8'}).split('\0').filter(file => file && fs.existsSync(path.join(pack, file))).map(file => file.slice(3)).sort();
    assert.deepEqual(files(path.join(installed, 'vj')), [...new Set(git)]);

    // Somebody's project: CommonJS, and with a file that is called like one of ours.
    const before = prints(); fs.writeFileSync(at('package.json'), '{"type": "commonjs"}'); fs.writeFileSync(at('night.mid'), midi()); fs.writeFileSync(at('stage.js'), 'throw new Error("not the stage of the library")');
    execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'sine=frequency=110:duration=16', at('night.wav')]);
    assert.match(ok('list'), /review\/index\.html/); assert.match(ok('cues', 'tokyo'), /hours/); assert.ok(ok('show', 'gem').includes(path.join(installed, 'vj/scenes/worlds/stones.js'))); assert.ok(!fs.existsSync(at('setloom-vj')), 'looking leaves nothing behind');
    ok('song', 'night', '--mix', 'night.wav', '--midi', 'night.mid'); const made = ok('create', 'night-tokyo', '--scene', 'tokyo', '--song', 'night'); ok('check');
    const [, page, room] = /file:\/\/(\S+)\?creation=night-tokyo&room=(\S+)/.exec(made); assert.ok(fs.existsSync(new URL(`${roomOf(room)}creations/night-tokyo/plan.js`, `file://${page}`)));
    ok('show', 'night-tokyo', '--mix', 'night.wav', '--midi', 'night.mid', '--out', 'page'); assert.equal(fs.readFileSync(at('page/picture/stage.js'), 'utf8'), fs.readFileSync(path.join(VJ, 'stage.js'), 'utf8'));
    for (const args of [['new', 'night-train'], ['take', 'night.mid']]) assert.match(vj(...args).stderr, /Do it in a clone/);
    const creation = at('setloom-vj/creations/night-tokyo/creation.ts'), text = fs.readFileSync(creation, 'utf8'), line = text.split('\n').findIndex(l => l.includes("hear('night')")) + 1;
    fs.writeFileSync(creation, text.replace("hear('night')", 'hear(')); assert.match(vj('make', 'night-tokyo').stderr, new RegExp(`^creations/night-tokyo: line ${line}: [^\\n]+\\n$`)); fs.writeFileSync(creation, text);
    assert.deepEqual(fs.readdirSync(at('setloom-vj')).sort(), ['catalog.js', 'creations', 'songs']); assert.deepEqual(prints(), before);
  } finally { fs.rmSync(home, {recursive: true, force: true}); }
});

test('a recording that lies in the room is never lost, and one part is enough for a song', () => {
  // The name of the folder has everything in it that an address could stumble over.
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'setloom vj #1?-')), at = (...p) => path.join(home, ...p), kept = at('songs/night.mp3'), song = mix => run('song', 'night', '--mix', mix, '--midi', at('night.mid'), '--room', home);
  try {
    fs.mkdirSync(at('songs')); fs.writeFileSync(at('night.mid'), midi(1));
    for (const file of [kept, at('other.mp3')]) execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'sine=frequency=110:duration=16', file]);
    const before = fs.readFileSync(kept);
    assert.equal(song(kept).status, 0); assert.ok(fs.lstatSync(kept).isFile() && fs.readFileSync(kept).equals(before));
    const other = song(at('other.mp3')); assert.match(other.stderr, /is a recording and no link, so it stays/); assert.equal(other.status, 1); assert.ok(fs.readFileSync(kept).equals(before));
    fs.renameSync(kept, at('night.mp3')); assert.equal(song(at('night.mp3')).status, 0); assert.equal(song(kept).status, 0, 'its own link'); assert.equal(fs.realpathSync(kept), fs.realpathSync(at('night.mp3')));

    const made = run('create', 'night-tokyo', '--scene', 'tokyo', '--song', 'night', '--room', home); assert.equal(made.status, 0, made.stderr);
    const [, address] = /film\.html\?creation=night-tokyo&room=(\S+)/.exec(made.stdout), room = roomOf(address);
    assert.ok(fs.existsSync(new URL(`${room}creations/night-tokyo/plan.js`, `file://${VJ}`)), room);

    // The receiver of a film looks at everything before it touches the file.
    fs.writeFileSync(at('film.mp4'), 'an older film');
    for (const [more, message] of [[['--mix', at('no.mp3')], /no recording at/], [['--width', 'abc'], /--width is an even number/], [['--from', '9', '--to', '3'], /the earlier one first/], [['light=purple'], /has no "light=purple"\. There is: light=/]]) {
      const {status, stderr} = run('record', 'night-tokyo', '--mix', kept, '--out', at('film.mp4'), ...more, '--room', home); assert.ok(status === 1 && message.test(stderr), stderr);
    }
    assert.equal(fs.readFileSync(at('film.mp4'), 'utf8'), 'an older film');
  } finally { fs.rmSync(home, {recursive: true, force: true}); }
});

test('a second receiver leaves the film of the first alone', async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'setloom-vj-')), film = path.join(home, 'film.mp4'), mix = path.join(home, 'mix.wav'), server = net.createServer().listen(0, '127.0.0.1'); await once(server, 'listening');
  try {
    execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'sine=duration=1', mix]); fs.writeFileSync(film, 'the first');
    const {status, stderr} = run('record', 'altum-tokyo', '--mix', mix, '--out', film, '--port', String(server.address().port));
    assert.equal(status, 1); assert.match(stderr, /^Port \d+ is taken/); assert.equal(fs.readFileSync(film, 'utf8'), 'the first');
  } finally { server.close(); fs.rmSync(home, {recursive: true, force: true}); }
});

test('an address can only name a room of its own origin', () => {
  const page = 'https://show.example/night/picture/stage.html';
  for (const good of ['../../../local/vj/', 'room/', '../my%20room/', '..%2F..%2Froom%2F']) assert.equal(roomOf(good), decodeURIComponent(good));
  for (const bad of ['https://example.com/', '//example.com/', '/etc/', 'data:text/javascript,1/', '\\\\example.com\\', '../room', 'a//b/', '', '%09/%09/example.com/', '%0a/example.com/', '%0D/x/', '"><script>alert(1)<', 'x"onerror="alert(1)/', "x'/", 'x`/']) assert.equal(roomOf(bad), '', bad);
  for (const odd of ['%2509/%2509/example.com/', '%20/example.com/', '%20/%20/example.com/']) assert.equal(new URL(`${roomOf(odd)}creations/a/plan.js`, page).origin, 'https://show.example', odd);
});
