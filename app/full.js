'use strict';
const $ = (id) => document.getElementById(id);
const host = window.timerHost;
const UNITS = { days: 86400, hours: 3600, minutes: 60, seconds: 0 };
const saver = new URLSearchParams(location.search).has('saver');
let timer = null;
let shape = '';

function draw() {
  if (!timer || timer.state === 'setup') return;
  const left = timer.state === 'paused' ? timer.leftMs : timer.endAt - Date.now();
  const over = left <= 0;
  document.body.classList.toggle('paused', timer.state === 'paused');
  document.body.classList.toggle('soon', !over && left <= Math.min(timer.total * 100, 300000));
  document.body.classList.toggle('over', over);
  $('plus').hidden = !over;
  $('deadline').hidden = !timer.byDate;
  if (timer.byDate) {
    const text = new Date(timer.endAt).toLocaleString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });
    if ($('deadline').textContent !== text) $('deadline').textContent = text;
  }

  const shown = over ? Math.floor(-left / 1000) : Math.ceil(left / 1000);
  const parts = splitSeconds(shown);
  let digits = over ? 1 : 0;
  for (const [unit, size] of Object.entries(UNITS)) {
    // A 20-minute talk needs no days or hours. Once shown, a column stays, so nothing jumps.
    const needed = unit === 'minutes' || Math.max(timer.total, shown) >= size;
    $(unit).hidden = !needed;
    if (!needed) continue;
    const text = String(parts[unit]).padStart(2, '0');
    $(unit).firstChild.textContent = text;
    digits += text.length;
  }
  fit(digits);
}

function fit(digits) {
  const next = [digits, innerWidth, innerHeight].join();
  if (next === shape) return;
  shape = next;
  const size = Math.floor(Math.min(innerWidth / digits, innerHeight * 0.45)) + 'px';
  for (const e of document.querySelectorAll('b, #plus')) e.style.fontSize = size;
}

if (saver) {
  // Like any screen saver: every key, click or real movement of the mouse ends it.
  let moved = 0;
  addEventListener('mousemove', (e) => { moved += Math.abs(e.movementX) + Math.abs(e.movementY); if (moved > 10) host.uncover(); });
  for (const e of ['keydown', 'mousedown', 'wheel']) addEventListener(e, () => host.uncover());
  // Move a little every minute, so the digits do not burn into the screen.
  setInterval(() => { $('middle').style.transform = `translate(${Math.random() * 6 - 3}vw, ${Math.random() * 16 - 8}vh)`; }, 60000);
} else {
  let still;
  addEventListener('mousemove', (e) => {
    if (!e.movementX && !e.movementY) return;
    document.body.classList.add('moved');
    clearTimeout(still);
    still = setTimeout(() => document.body.classList.remove('moved'), 2000);
  });
  addEventListener('keydown', (e) => { if (e.key === 'Escape') host.uncover(); });
  addEventListener('click', () => host.uncover());
}

host.onTimer((t) => { timer = t; draw(); });
host.timer().then((t) => { timer = t; draw(); setInterval(draw, 100); });
