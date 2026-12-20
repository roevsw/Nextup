'use strict';
// Darkens everything behind the front window, separately on each screen, so the notes
// on one screen stay bright while the slides are in front on the other.
// A dark layer is a see-through window that ignores the mouse and the keyboard. Each
// screen has two, so one can fade in at the new place while the other fades out.
const { app, BrowserWindow, screen } = require('electron');
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const { split, isPlaced, outgoing } = require('./stack');

const isMac = process.platform === 'darwin';
const isLinux = process.platform === 'linux';
const isWin = process.platform === 'win32';
const FADE_MS = 200;
const DESKTOP = 'desktop';
const HELPERS = { darwin: 'stack-mac', win32: 'stack-win.exe', linux: 'stack-linux.py' };
const helperPath = app.isPackaged ? path.join(process.resourcesPath, 'helper', HELPERS[process.platform] || '')
  : path.join(__dirname, '..', 'helper', 'bin', HELPERS[process.platform] || '');

let on = false;
let strength = 0.2;
let helper = null;
let screens = []; // { bounds, layers: [layer, layer], active, key, tries, timer }
let last = null;  // the latest report of the helper

// On Wayland no program may see or order the windows of others, so dimming could darken
// the very window in use. There it is left out; Ubuntu's "Ubuntu on Xorg" login has it.
const wayland = isLinux && (process.env.XDG_SESSION_TYPE === 'wayland' || Boolean(process.env.WAYLAND_DISPLAY));
const available = () => !wayland && process.platform in HELPERS && fs.existsSync(helperPath);

function shade(layer, value) {
  layer.value = value;
  if (layer.w.isDestroyed()) return;
  // Linux has no window opacity, so there the page itself changes.
  if (isLinux) layer.w.webContents.executeJavaScript(`document.body.style.background='rgba(0,0,0,${value})'`).catch(() => {});
  else layer.w.setOpacity(value);
}

function createLayer(bounds) {
  const w = new BrowserWindow({
    ...bounds,
    frame: false,
    show: false,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    hasShadow: false,
    title: 'Nextup dimming',
    // On Linux a window that cannot take focus is outside the window manager's order.
    focusable: isLinux,
    ...(isLinux ? { transparent: true } : { backgroundColor: '#000000', opacity: 0 }),
    ...(isMac ? { enableLargerThanScreen: true, hiddenInMissionControl: true, roundedCorners: false } : {}),
    webPreferences: { sandbox: true, contextIsolation: true, backgroundThrottling: false }
  });
  w.setIgnoreMouseEvents(true);
  // skipTransformProcessType: the timer needs Nextup to stay the kind of app it already is.
  if (isMac) w.setVisibleOnAllWorkspaces(true, { skipTransformProcessType: true });
  const layer = { w, value: 0, id: Number(w.getMediaSourceId().split(':')[1]), ready: null };
  layer.ready = w.loadFile(path.join(__dirname, 'dim.html')).then(() => {
    if (w.isDestroyed()) return;
    w.setBounds(bounds);
    shade(layer, 0);
  }, () => {});
  return layer;
}

function build() {
  clear();
  screens = screen.getAllDisplays().map(({ bounds }) => ({ bounds, layers: [createLayer(bounds), createLayer(bounds)], active: 0, key: '', tries: 0, movedAt: 0, recheck: null, timer: null }));
  const mine = screens;
  Promise.all(mine.flatMap((s) => s.layers.map((l) => l.ready))).then(() => {
    if (mine !== screens) return;
    for (const s of mine) s.ready = true;
    update();
  });
}

function clear() {
  for (const s of screens) {
    clearInterval(s.timer);
    clearTimeout(s.recheck);
    for (const l of s.layers) if (!l.w.isDestroyed()) l.w.destroy();
  }
  screens = [];
}

function animate(s, step, done) {
  clearInterval(s.timer);
  const t0 = Date.now();
  s.timer = setInterval(() => {
    const t = Math.min(1, (Date.now() - t0) / FADE_MS);
    step(t * t * (3 - 2 * t));
    if (t === 1) { clearInterval(s.timer); s.timer = null; done?.(); }
  }, 16);
}

function fadeOut(s, done) {
  const from = s.layers.map((l) => l.value);
  animate(s, (t) => s.layers.forEach((l, i) => { if (from[i]) shade(l, from[i] * (1 - t)); }), () => {
    for (const l of s.layers) if (!l.w.isDestroyed()) l.w.hide();
    done?.();
  });
}

function update() {
  if (!on || !last) return;
  const ours = new Set(screens.flatMap((s) => s.layers.map((l) => l.id)));
  // The helper counts real pixels on Windows and Linux; Electron counts scaled ones.
  const toScaled = isMac ? (w) => w : (w) => {
    const a = screen.screenToDipPoint({ x: w[2], y: w[3] });
    const b = screen.screenToDipPoint({ x: w[2] + w[4], y: w[3] + w[5] });
    return [w[0], w[1], a.x, a.y, b.x - a.x, b.y - a.y];
  };
  const windows = last.windows.map(toScaled);
  for (const s of screens) {
    if (!s.ready) continue;
    const place = split(windows, ours, s.bounds);
    const behind = place && (place.dark ?? (isWin ? last.desktop?.[0] ?? null : DESKTOP));
    const key = behind === null ? '' : `${place.bright}>${behind}`;
    if (key === '') {
      if (s.key !== '') { s.key = ''; fadeOut(s); }
      continue;
    }
    const current = s.layers[s.active];
    if (s.key !== '' && isPlaced(windows, current.id, place)) { s.key = key; s.tries = 0; continue; }
    // A window system can refuse a move. Try a few times, then leave this arrangement undimmed.
    if (s.key === key) {
      // Give the last move time to show up in a report before judging it.
      const wait = s.movedAt + 300 - Date.now();
      if (wait > 0) { clearTimeout(s.recheck); s.recheck = setTimeout(update, wait); continue; }
      s.tries++;
      if (s.tries === 4) fadeOut(s);
      if (s.tries >= 4) continue;
    } else s.tries = 0;
    s.key = key;
    s.movedAt = Date.now();
    moveTo(s, behind, place.front);
  }
}

function moveTo(s, behind, front) {
  clearInterval(s.timer);
  const old = s.layers[s.active];
  s.active = 1 - s.active;
  const next = s.layers[s.active];
  shade(next, 0);
  if (!next.w.isVisible()) next.w.showInactive();
  // Ubuntu may choose a place of its own for a window that has just appeared.
  if (isLinux) setTimeout(() => { if (!next.w.isDestroyed()) next.w.setBounds(s.bounds); }, 100);
  try {
    // A Mac keeps the desktop on a level of its own; one level below the ordinary
    // windows is right in front of it.
    if (isMac) next.w.setAlwaysOnTop(behind === DESKTOP, 'normal', behind === DESKTOP ? -1 : 0);
    // Ubuntu's desktop only knows "to the front", so there the helper brings the dark
    // layer to the front and then the bright windows over it, the frontmost one last.
    if (isLinux) helper?.stdin.write([next.id, ...front.toReversed()].join(' ') + '\n');
    else if (behind !== DESKTOP) next.w.moveAbove(`window:${behind}:0`);
  } catch { return; } // that window has just closed; the next report says what is there now
  const start = old.value;
  animate(s, (t) => {
    const v = strength * t;
    shade(next, v);
    if (start) shade(old, t === 1 ? 0 : outgoing(start + (strength - start) * t, v));
  }, () => { if (!old.w.isDestroyed()) old.w.hide(); });
}

function startHelper() {
  if (helper) return;
  const h = spawn(helperPath, [], { stdio: ['pipe', 'pipe', 'inherit'], windowsHide: true });
  helper = h;
  let text = '';
  h.stdout.setEncoding('utf8');
  h.stdout.on('data', (d) => {
    text += d;
    const lines = text.split('\n');
    text = lines.pop();
    const line = lines.pop(); // only the newest matters
    if (!line) return;
    try { last = JSON.parse(line); } catch { return; }
    update();
  });
  h.stdin.on('error', () => {});
  h.on('error', (e) => console.error('Dimming could not start:', e.message));
  h.on('exit', () => {
    if (helper !== h) return;
    helper = null;
    // Never leave the screen dark without something watching the windows.
    for (const s of screens) { s.key = ''; fadeOut(s); }
  });
}

function stop() {
  on = false;
  const h = helper;
  helper = null;
  last = null;
  h?.stdin.end();
  clear();
}

function set(nextOn, nextStrength) {
  strength = nextStrength;
  if (nextOn && !on) {
    on = true;
    build();
    startHelper();
  } else if (nextOn) {
    for (const s of screens) if (s.key !== '' && s.tries < 4 && !s.timer) shade(s.layers[s.active], strength);
  } else if (on) {
    on = false;
    const mine = screens;
    let left = mine.length;
    for (const s of mine) fadeOut(s, () => { if (--left === 0 && !on && screens === mine) stop(); });
  }
}

app.whenReady().then(() => {
  for (const e of ['display-added', 'display-removed', 'display-metrics-changed']) screen.on(e, () => { if (on) build(); });
});

module.exports = { available, set, stop, helperPath };
