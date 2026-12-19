'use strict';
const $ = (id) => document.getElementById(id);
const host = window.timerHost;

let state = 'setup';
let total = 0;       // seconds asked for
let endAt = 0;       // clock time, in ms, when the countdown reaches zero
let leftMs = 0;      // time left while paused

function show() {
  document.body.dataset.state = state;
  $('pause').textContent = state === 'paused' ? 'Resume' : 'Pause';
  draw();
}

function setState(next, typed) {
  state = next;
  show();
  host.state({ state, total, endAt, leftMs }, typed);
}

function start(typed) {
  const seconds = parseDuration(typed);
  if (seconds === null) {
    $('message').textContent = 'Type a time like 20, 5:30 or 1h 15m';
    return;
  }
  $('message').textContent = '';
  total = seconds;
  endAt = Date.now() + seconds * 1000;
  setState('running', typed);
}

function toggle() {
  if (state === 'setup') start($('time').value);
  else if (state === 'running') { leftMs = endAt - Date.now(); setState('paused'); }
  else { endAt = Date.now() + leftMs; setState('running'); }
}

function reset() {
  setState('setup');
  $('time').focus();
  $('time').select();
}

// Back to the full time without leaving the slides.
function restart() {
  if (state === 'setup') return;
  endAt = Date.now() + total * 1000;
  setState('running');
}

function draw() {
  const setup = state === 'setup';
  const left = setup ? 0 : state === 'paused' ? leftMs : endAt - Date.now();
  const over = !setup && left <= 0;
  // Last tenth of the talk, at most five minutes, turns amber; overtime turns red and counts up.
  document.body.classList.toggle('soon', !setup && !over && left <= Math.min(total * 100, 300000));
  document.body.classList.toggle('over', over);
  if (setup) return;
  const text = over ? '+' + formatSeconds(Math.floor(-left / 1000)) : formatSeconds(Math.ceil(left / 1000));
  if ($('clock').textContent !== text) { $('clock').textContent = text; fit(); }
}

// Digits grow and shrink with the window.
function fit() {
  const chars = $('clock').textContent.length || 1;
  $('clock').style.fontSize = Math.floor(Math.min(innerHeight * 0.55, (innerWidth * 0.86) / (chars * 0.6))) + 'px';
}

$('setup').addEventListener('submit', (e) => { e.preventDefault(); start($('time').value); });
$('pause').addEventListener('click', toggle);
$('reset').addEventListener('click', reset);
$('close').addEventListener('click', () => host.close());
addEventListener('resize', fit);
host.onShortcut((action) => (action === 'toggle' ? toggle() : restart()));

host.init().then(({ lastTime, autoStart, timer, mac, failedShortcuts }) => {
  const prefix = mac ? '⌘⌥' : 'Ctrl+Alt+';
  $('start').title = $('pause').title = `${prefix}P works from inside the slide show`;
  $('reset').title = `Enter a new time. ${prefix}R restarts this one from inside the slide show`;
  if (failedShortcuts.length) $('message').textContent = `Another program is using ${failedShortcuts.map((a) => prefix + (a === 'toggle' ? 'P' : 'R')).join(' and ')}`;
  $('time').value = lastTime;
  $('time').focus();
  $('time').select();
  if (timer) { ({ state, total, endAt, leftMs } = timer); show(); }
  if (autoStart) start(autoStart);
  setInterval(draw, 100);
});
