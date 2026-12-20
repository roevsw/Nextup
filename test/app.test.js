'use strict';
// Runs the real app and operates it the way a presenter does.
// NEXTUP_APP can point to an installed or packaged copy instead of the source folder.
const assert = require('assert');
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const electron = require('electron');

const root = path.join(__dirname, '..');
const outDir = path.join(__dirname, 'out');
fs.mkdirSync(outDir, { recursive: true });
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pt-test-'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const linux = process.platform === 'linux' ? ['--ozone-platform=x11'] : [];
// Whatever happens, leave no timer or stand-in window open on the presenter's screen.
const started = [];
const track = (child) => { started.push(child); return child; };
process.on('exit', () => { for (const c of started) if (c.exitCode === null && c.signalCode === null) c.kill(); });
for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP', 'SIGALRM']) process.on(s, () => process.exit(1));
let port = 9300 + Math.floor(Math.random() * 500);

async function open(data, ...args) {
  port++;
  const flags = [...linux, `--remote-debugging-port=${port}`, `--user-data-dir=${path.join(tmp, data)}`];
  // A packaged app cannot load a helper script first, so that always runs from the source.
  const [exe, all] = args[0] === '-r' ? [electron, [...flags, ...args, root]]
    : process.env.NEXTUP_APP ? [process.env.NEXTUP_APP, [...flags, ...args]] : [electron, [...flags, root, ...args]];
  const child = track(spawn(exe, all, { stdio: ['ignore', 'ignore', 'pipe'] }));
  let err = '';
  child.stderr.on('data', (d) => { err += d; });
  const exited = new Promise((r) => child.on('exit', r));
  // The app may swap its window when counting begins, so find the page anew each time.
  const pages = async () => (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).filter((x) => x.type === 'page');
  const page = async (file = 'index.html') => {
    for (let i = 0; i < 100; i++) {
      try {
        const t = (await pages()).filter((x) => x.url.includes(file));
        if (t.length === 1) return t[0].webSocketDebuggerUrl;
      } catch { /* not up yet */ }
      await sleep(100);
    }
    child.kill();
    throw new Error('The app window was not found:\n' + err);
  };
  const js = async (expression, file) => {
    const ws = new WebSocket(await page(file));
    await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
    const reply = new Promise((r, j) => { ws.onmessage = (m) => r(JSON.parse(m.data)); ws.onclose = () => j(new Error('window closed')); });
    ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression, returnByValue: true } }));
    const r = await reply;
    ws.close();
    if (r.result.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails));
    return r.result.result.value;
  };
  await page();
  await sleep(1000);
  return { js, page, pages, pid: child.pid, exited, close: async () => { await js('document.getElementById("close").click()').catch(() => {}); await Promise.race([exited, sleep(5000).then(() => { child.kill(); throw new Error('The app did not close'); })]); } };
}

const clock = 'document.getElementById("clock").textContent';
const click = (id) => `document.getElementById("${id}").click()`;
const type = (t) => `document.getElementById("time").value=${JSON.stringify(t)};${click('start')}`;
// The visible part only: on Ubuntu the outer size can include an invisible shadow border.
const rect = '[screenX+(outerWidth-innerWidth)/2,screenY+(outerHeight-innerHeight)/2,innerWidth,innerHeight].join()';

async function slides(name, where, rival) {
  const out = path.join(outDir, `${process.platform}-${name}`);
  fs.rmSync(out + '.json', { force: true });
  const p = track(spawn(electron, [...linux, path.join(__dirname, 'slides.js')], {
    stdio: 'inherit', env: { ...process.env, TIMER_RECT: where, OUT: out, RIVAL: rival ? '1' : '0', SLIDES_DATA: path.join(tmp, 'slides-' + name) }
  }));
  const code = await new Promise((r) => p.on('exit', r));
  assert.strictEqual(code, 0, 'stand-in slide show failed');
  return JSON.parse(fs.readFileSync(out + '.json', 'utf8'));
}

async function controls() {
  const a = await open('controls');
  assert.strictEqual(await a.js('document.getElementById("time").value'), '20');
  await a.js(type('rubbish'));
  assert.match(await a.js('document.getElementById("message").textContent'), /Type a time/);
  await a.js(type('1:00'));
  await sleep(2300);
  assert.match(await a.js(clock), /^0:5[78]$/, 'counts down');
  await a.js(click('pause'));
  const held = await a.js(clock);
  await sleep(1500);
  assert.strictEqual(await a.js(clock), held, 'pause holds the time');
  await a.js(click('pause'));
  await sleep(1300);
  assert.notStrictEqual(await a.js(clock), held, 'resume continues');
  await a.js(click('reset'));
  await sleep(1000);
  assert.strictEqual(await a.js('document.body.dataset.state'), 'setup');
  await a.js(type('0:02'));
  await sleep(3400);
  assert.match(await a.js(clock), /^\+0:0[12]$/, 'counts up after the end');
  assert.ok(await a.js('document.body.classList.contains("over")'));
  await a.js(click('reset'));
  await sleep(1000);
  await a.js(type('7:00'));
  await sleep(1000);
  await a.close();
  const b = await open('controls');
  assert.strictEqual(await b.js('document.getElementById("time").value'), '7:00', 'remembers the last time');
  await b.close();
  console.log('ok   start, pause, resume, reset, overtime, remembering');
}

// The countdown over the whole screen, and counting to a date.
async function fullScreen() {
  const a = await open('full');
  const shown = `[...document.querySelectorAll("#columns div:not([hidden]) b")].map((b) => b.textContent).join(":")`;
  await a.js(type('20'));
  await sleep(1000);
  await a.js(click('full'));
  await a.page('full.html');
  await sleep(1500);
  assert.match(await a.js(shown, 'full.html'), /^(20:00|19:5\d)$/, 'minutes and seconds only');
  const size = JSON.parse(await a.js('JSON.stringify([innerWidth,innerHeight,screen.width,screen.height])', 'full.html'));
  assert.deepStrictEqual(size.slice(0, 2), size.slice(2), 'covers the whole screen');
  assert.strictEqual(await a.js('document.getElementById("columns").scrollWidth <= innerWidth', 'full.html'), true);
  // The window can be gone before it answers.
  await a.js('dispatchEvent(new KeyboardEvent("keydown",{key:"Escape"}))', 'full.html').catch(() => {});
  await sleep(1000);
  assert.match(await a.js(clock), /^19:5\d$/, 'Esc goes back to the small timer, still counting');
  await a.js(click('reset'));
  await sleep(1000);
  await a.js(click('mode'));
  const until = (ms) => { const d = new Date(Date.now() + ms); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 16); };
  const pick = (v) => `document.getElementById("until").value=${JSON.stringify(v)};${click('start')}`;
  await a.js(pick(until(-86400000)));
  assert.match(await a.js('document.getElementById("message").textContent'), /passed/);
  await a.js(pick(until(3 * 86400000)));
  await sleep(1000);
  assert.match(await a.js(clock), /^(2d 23:5\d|3d 00:00):\d\d$/, 'counts to a date');
  await a.js(click('full'));
  await a.page('full.html');
  await sleep(1500);
  assert.match(await a.js(shown, 'full.html'), /^(02:23:5\d|03:00:00):\d\d$/, 'days, hours, minutes, seconds');
  assert.strictEqual(await a.js('document.getElementById("columns").scrollWidth <= innerWidth', 'full.html'), true);
  await a.js('document.body.click()', 'full.html').catch(() => {});
  await sleep(1000);
  await a.close();
  console.log('ok   full-screen countdown, counting to a date');
}

// A deadline survives switching off, and is shown as the screen saver.
async function deadline() {
  const data = path.join(tmp, 'deadline');
  const file = path.join(data, 'settings.json');
  fs.mkdirSync(data, { recursive: true });
  // As if it was set ten days ago and the computer has been off since.
  const endAt = Date.now() + 2 * 86400000 + 3 * 3600000 + 4 * 60000 + 30000;
  fs.writeFileSync(file, JSON.stringify({ deadline: { endAt, total: 12 * 86400 }, showDeadline: true, saverMinutes: 0 }));
  const a = await open('deadline');
  assert.match(await a.js(clock), /^2d 03:04:\d\d$/, 'right again after ten days');
  await a.js(click('reset'));
  await sleep(700);
  await a.js(type('20'));
  await sleep(700);
  const kept = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.deepStrictEqual([kept.deadline.endAt, kept.showDeadline], [endAt, false], 'a talk leaves the deadline alone');
  await a.js(click('reset'));
  await sleep(700);
  await a.js('document.getElementById("saver").value="5";document.getElementById("saver").dispatchEvent(new Event("change"))');
  await sleep(500);
  assert.strictEqual(JSON.parse(fs.readFileSync(file, 'utf8')).saverMinutes, 5);
  // Now closing only hides the timer, because the screen saver needs Nextup running.
  await a.js(click('close'));
  await sleep(1000);
  assert.strictEqual(await a.js('document.getElementById("saver").value'), '5', 'still running');
  await a.js('timerHost.saver(0)');
  await sleep(500);
  await a.close();
  console.log('ok   the deadline survives, the screen saver choice is kept');
}

// The screen saver itself, with a pretended time without use.
async function screenSaver() {
  const data = path.join(tmp, 'saver');
  fs.mkdirSync(data, { recursive: true });
  process.env.IDLE_FILE = path.join(tmp, 'idle');
  const idle = (s) => fs.writeFileSync(process.env.IDLE_FILE, String(s));
  idle(0);
  fs.writeFileSync(path.join(data, 'settings.json'), JSON.stringify({ deadline: { endAt: Date.now() + 3 * 86400000 + 30000, total: 5 * 86400 }, showDeadline: true, saverMinutes: 1 }));
  const a = await open('saver', '-r', path.join(__dirname, 'idle.js'));
  const savers = async () => (await a.pages()).filter((x) => x.url.includes('full.html?saver')).length;
  await sleep(1500);
  assert.strictEqual(await savers(), 0, 'not while the computer is used');
  idle(100);
  await sleep(4000);
  const n = await savers();
  assert.ok(n >= 1, 'appears after a while without use');
  console.log(`     shown on ${n} screen(s)`);
  idle(0);
  await sleep(2500);
  assert.strictEqual(await savers(), 0, 'goes away when the computer is used');
  assert.match(await a.js(clock), /^3d 00:00:\d\d$/, 'the small timer is back');
  fs.writeFileSync(process.env.IDLE_FILE + '-film', '');
  idle(100);
  await sleep(4000);
  assert.strictEqual(await savers(), 0, 'stays away during a film');
  idle(0);
  console.log('ok   the screen saver comes and goes');
  await a.js('timerHost.saver(0)');
  await sleep(300);
  await a.close();
}

// Dimming: the dark layer must sit right behind the front window, and follow it.
async function dimming() {
  const data = path.join(tmp, 'dim');
  fs.mkdirSync(data, { recursive: true });
  fs.writeFileSync(path.join(data, 'settings.json'), JSON.stringify({ dim: { on: true, strength: 50 } }));
  const out = path.join(outDir, `${process.platform}-dim`);
  for (const end of ['.json', '.order']) fs.rmSync(out + end, { force: true });
  const tell = (order) => { fs.writeFileSync(out + '.new', order); fs.renameSync(out + '.new', out + '.order'); };
  const pair = track(spawn(electron, [...linux, path.join(__dirname, 'pair.js')], {
    stdio: 'inherit', env: { ...process.env, OUT: out, PAIR_DATA: path.join(tmp, 'pair') }
  }));
  const pairDone = new Promise((r) => pair.on('exit', r));
  await sleep(4000);
  const a = await open('dim');
  await sleep(3000);
  const helper = path.join(__dirname, '..', 'helper', 'bin', { darwin: 'stack-mac', win32: 'stack-win.exe', linux: 'stack-linux.py' }[process.platform]);
  const order = async () => {
    const h = spawn(helper, [], { stdio: ['pipe', 'pipe', 'inherit'] });
    const line = await new Promise((r) => { let t = ''; h.stdout.on('data', (d) => { t += d; if (t.includes('\n')) r(t.split('\n')[0]); }); });
    h.stdin.end();
    const all = JSON.parse(line).windows;
    const mine = all.filter((w) => w[1] === pair.pid);
    const layers = all.filter((w) => w[1] === a.pid);
    const s = mine.map((w) => [all.indexOf(w), 'window', w[2]]).concat(layers.map((w) => [all.indexOf(w), 'dark', w[2]])).sort((x, y) => x[0] - y[0]);
    console.log('     front to back: ' + s.map(([i, k, x]) => `${i}:${k}@${x}`).join(' ') + '; dark layers ' + JSON.stringify(layers.map((w) => w.slice(2))));
    assert.strictEqual(mine.length, 2, 'both stand-in windows are there');
    const [f, b] = mine.map((w) => all.indexOf(w));
    assert.ok(layers.some((w) => all.indexOf(w) > f && all.indexOf(w) < b), 'a dark layer sits between the front window and the one behind');
    return mine[0][0];
  };
  const before = await order();
  tell('swap');
  await sleep(2500);
  assert.notStrictEqual(await order(), before, 'the other window came to the front');
  console.log('ok   the dark layer follows the front window');
  tell('photo');
  assert.strictEqual(await pairDone, 0, 'stand-in windows failed');
  const r = JSON.parse(fs.readFileSync(out + '.json', 'utf8'));
  if (r.error && !process.env.CI) console.log('skip brightness: this terminal may not photograph the screen');
  else {
    console.log(`     brightness: ${JSON.stringify(r)}`);
    assert.ok(r.front > 240, 'the front window stays bright');
    assert.ok(r.back > 100 && r.back < 155, 'the window behind is half dark');
    console.log('ok   only the window behind is darker');
  }
  await a.js('document.getElementById("dim").click()');
  await sleep(1000);
  await a.close();
}

async function onTop() {
  const a = await open('ontop', '10');
  assert.match(await a.js(clock), /^(10:00|9:5\d)$/, 'a time on the command line starts at once');
  const where = await a.js(rect);
  console.log(`     timer at ${where}; outer ${await a.js('[screenX,screenY,outerWidth,outerHeight].join()')}`);
  const failures = [];
  for (const [name, rival] of [['slideshow', false], ['rival-on-top-window', true]]) {
    const r = await slides(name, where, rival);
    const ok = r.timerVisible > 0.95 && r.slideVisible > 0.95 && r.fullScreen;
    console.log(`${ok ? 'ok  ' : 'FAIL'} timer in front of ${name}: ${JSON.stringify(r)}`);
    if (!ok) failures.push(name);
  }
  await a.close();
  assert.deepStrictEqual(failures, []);
}

(async () => {
  // Run them all even when one fails, so one run shows everything that is wrong.
  let failed = 0;
  for (const test of [controls, fullScreen, deadline, screenSaver, dimming, onTop]) {
    try { await test(); } catch (e) { failed++; console.error(`FAIL ${test.name}:`, e); }
    for (const c of started.splice(0)) if (c.exitCode === null && c.signalCode === null) c.kill();
    await sleep(500);
  }
  if (failed) process.exit(1);
  fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
})().catch((e) => { console.error(e); process.exit(1); });
