'use strict';
const $ = (id) => document.getElementById(id);
const host = window.timerHost;

let state = 'setup';
let total = 0;       // seconds asked for
let endAt = 0;       // clock time, in ms, when the countdown reaches zero
let leftMs = 0;      // time left while paused
let byDate = false;  // counting to a date instead of for a number of minutes
let canDim = false;
let typing = 'time'; // the field in use while setting up: 'time' or 'until'

function show() {
  document.body.dataset.state = state;
  document.body.dataset.by = byDate ? 'date' : 'time';
  $('pause').textContent = state === 'paused' ? 'Resume' : 'Pause';
  draw();
}

function setState(next, typed) {
  state = next;
  show();
  host.state({ state, total, endAt, leftMs, byDate }, typed);
}

function start(typed) {
  const seconds = parseDuration(typed);
  const date = parseDate(typed);
  if (seconds === null && (date === null || date <= Date.now())) {
    $('message').textContent = date !== null ? 'That time has passed' : typing === 'until' ? 'Choose a date and a time' : 'Type a time like 20, 5:30 or 1h 15m';
    return;
  }
  $('message').textContent = '';
  byDate = seconds === null;
  endAt = byDate ? date : Date.now() + seconds * 1000;
  total = byDate ? Math.ceil((endAt - Date.now()) / 1000) : seconds;
  setState('running', typed);
}

function toggle() {
  if (state === 'setup') start($(typing).value);
  else if (byDate) return;
  else if (state === 'running') { leftMs = endAt - Date.now(); setState('paused'); }
  else { endAt = Date.now() + leftMs; setState('running'); }
}

function reset() {
  setState('setup');
  use(typing);
}

// Switches between typing minutes and choosing a date.
function use(field) {
  typing = field;
  $('time').hidden = field !== 'time';
  $('until').hidden = field !== 'until';
  $('dimming').hidden = field !== 'time' || !canDim;
  $('saving').hidden = field !== 'until';
  $('label').textContent = field === 'time' ? 'Minutes, or 5:30' : 'Count down to';
  $('label').htmlFor = field;
  $('mode').textContent = field === 'time' ? 'Use a date' : 'Use minutes';
  $(field).focus();
  if (field === 'time') $('time').select();
}

// Back to the full time without leaving the slides.
function restart() {
  if (state === 'setup' || byDate) return;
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

$('setup').addEventListener('submit', (e) => { e.preventDefault(); start($(typing).value); });
$('mode').addEventListener('click', () => { $('message').textContent = ''; use(typing === 'time' ? 'until' : 'time'); });
$('full').addEventListener('click', () => host.full());
for (const id of ['dim', 'strength']) $(id).addEventListener('input', () => host.dim($('dim').checked, +$('strength').value));
$('pause').addEventListener('click', toggle);
$('reset').addEventListener('click', reset);
$('close').addEventListener('click', () => host.close());
addEventListener('resize', fit);
host.onShortcut((action) => ({ toggle, restart, reset })[action]());
$('saver').addEventListener('change', () => host.saver(+$('saver').value));
host.onChoices(showChoices);

function showChoices({ dim, saverMinutes }) {
  if (dim) {
    $('dim').checked = dim.on;
    // Not while it is being dragged: an older value would pull it back.
    if (document.activeElement !== $('strength')) $('strength').value = dim.strength;
  }
  $('saver').value = saverMinutes;
}

host.init().then(({ lastTime, lastDate, lastByDate, dim, saverChoices, saverMinutes, autoStart, timer, mac, failedShortcuts }) => {
  const prefix = mac ? '⌘⌥' : 'Ctrl+Alt+';
  $('start').title = $('pause').title = `${prefix}P works from inside the slide show`;
  $('reset').title = `Enter a new time. ${prefix}R restarts this one from inside the slide show`;
  $('full').title = `Show the countdown on the whole screen. ${prefix}F does this too`;
  if (failedShortcuts.length) $('message').textContent = `Another program is using ${failedShortcuts.map((a) => prefix + { toggle: 'P', restart: 'R', full: 'F' }[a]).join(' and ')}`;
  $('time').value = lastTime;
  // Offer the last date again while it is still ahead, otherwise an hour from now.
  const ahead = parseDate(lastDate) > Date.now();
  const soon = new Date(Date.now() + 3600000);
  soon.setMinutes(soon.getMinutes() - soon.getTimezoneOffset());
  $('until').value = ahead ? lastDate : soon.toISOString().slice(0, 16);
  canDim = dim !== null;
  for (const m of saverChoices) $('saver').add(new Option(m ? `after ${m} min` : 'off', m));
  showChoices({ dim, saverMinutes });
  use(lastByDate && ahead ? 'until' : 'time');
  if (timer) { ({ state, total, endAt, leftMs, byDate } = timer); show(); }
  if (autoStart) start(autoStart);
  setInterval(draw, 100);
});
