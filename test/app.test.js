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
let port = 9300 + Math.floor(Math.random() * 500);

async function open(data, ...args) {
  port++;
  const flags = [...linux, `--remote-debugging-port=${port}`, `--user-data-dir=${path.join(tmp, data)}`];
  const exe = process.env.NEXTUP_APP || electron;
  const child = spawn(exe, process.env.NEXTUP_APP ? [...flags, ...args] : [...flags, root, ...args], { stdio: ['ignore', 'ignore', 'pipe'] });
  let err = '';
  child.stderr.on('data', (d) => { err += d; });
  const exited = new Promise((r) => child.on('exit', r));
  // The app may swap its window when counting begins, so find the page anew each time.
  const page = async () => {
    for (let i = 0; i < 100; i++) {
      try {
        const t = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).filter((x) => x.type === 'page' && x.url.includes('index.html'));
        if (t.length === 1) return t[0].webSocketDebuggerUrl;
      } catch { /* not up yet */ }
      await sleep(100);
    }
    child.kill();
    throw new Error('The app window was not found:\n' + err);
  };
  const js = async (expression) => {
    const ws = new WebSocket(await page());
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
  return { js, exited, close: async () => { await js('document.getElementById("close").click()').catch(() => {}); await Promise.race([exited, sleep(5000).then(() => { child.kill(); throw new Error('The app did not close'); })]); } };
}

const clock = 'document.getElementById("clock").textContent';
const click = (id) => `document.getElementById("${id}").click()`;
const type = (t) => `document.getElementById("time").value=${JSON.stringify(t)};${click('start')}`;
// The visible part only: on Ubuntu the outer size can include an invisible shadow border.
const rect = '[screenX+(outerWidth-innerWidth)/2,screenY+(outerHeight-innerHeight)/2,innerWidth,innerHeight].join()';

async function slides(name, where, rival) {
  const out = path.join(outDir, `${process.platform}-${name}`);
  fs.rmSync(out + '.json', { force: true });
  const p = spawn(electron, [...linux, path.join(__dirname, 'slides.js')], {
    stdio: 'inherit', env: { ...process.env, TIMER_RECT: where, OUT: out, RIVAL: rival ? '1' : '0', SLIDES_DATA: path.join(tmp, 'slides-' + name) }
  });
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
  await controls();
  await onTop();
  fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
})().catch((e) => { console.error(e); process.exit(1); });
