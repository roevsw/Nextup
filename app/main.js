'use strict';
const { app, BrowserWindow, globalShortcut, ipcMain, powerMonitor, powerSaveBlocker, screen } = require('electron');
const fs = require('fs');
const path = require('path');
const { parseDuration, parseDate } = require('./parse');
const dimmer = require('./dim');
const tray = require('./tray');
const { screenInUse } = require('./busy');

const isMac = process.platform === 'darwin';
const isWin = process.platform === 'win32';
const isLinux = process.platform === 'linux';

// On Wayland a program may not place itself above other windows. Running through
// X11 (XWayland) gives that ability back, so restart once with that switch.
const needsX11 = isLinux && app.commandLine.getSwitchValue('ozone-platform') !== 'x11';
if (needsX11) {
  app.relaunch({ args: ['--ozone-platform=x11', ...process.argv.slice(1)] });
  app.exit(0);
}

const SHORTCUTS = { toggle: 'CommandOrControl+Alt+P', restart: 'CommandOrControl+Alt+R', full: 'CommandOrControl+Alt+F' };
const SAVER_CHOICES = [0, 1, 2, 5, 10, 20, 30]; // minutes without use; 0 is off
const DEFAULT_SIZE = { width: 300, height: 130 };
const settingsFile = () => path.join(app.getPath('userData'), 'settings.json');

let win = null;
let covers = [];            // windows showing the countdown over whole screens
let saving = null;          // the deadline, while the covers are a screen saver
let coveredAt = 0;
let timerWasVisible = true;
let locked = false;
let nextCheck = 0;
let awakeId = null;
let settings = {};
let timer = null; // what the window was showing: { state, total, endAt, leftMs, byDate }

function loadSettings() {
  try {
    settings = JSON.parse(fs.readFileSync(settingsFile(), 'utf8')) || {};
  } catch (e) {
    if (e.code !== 'ENOENT') console.error('Settings could not be read, starting fresh:', e.message);
    settings = {};
  }
  const d = settings.deadline;
  if (!d || !Number.isFinite(d.endAt) || !Number.isFinite(d.total)) settings.deadline = null;
  if (!SAVER_CHOICES.includes(settings.saverMinutes)) settings.saverMinutes = 0;
}

function saveSettings() {
  try {
    // Written aside first: losing power halfway must not lose the deadline.
    const aside = settingsFile() + '.new';
    fs.writeFileSync(aside, JSON.stringify(settings));
    fs.renameSync(aside, settingsFile());
  } catch (e) {
    console.error('Settings could not be saved:', e.message);
  }
}

// Use the remembered place only if it is still on a connected screen
// (the projector may have been unplugged since).
function startBounds() {
  const b = settings.bounds;
  if (b && [b.x, b.y, b.width, b.height].every(Number.isFinite)) {
    const visible = screen.getAllDisplays().some(({ workArea: a }) =>
      b.x >= a.x - 20 && b.y >= a.y - 20 && b.x + b.width <= a.x + a.width + 20 && b.y + b.height <= a.y + a.height + 20);
    if (visible) return b;
  }
  const a = screen.getPrimaryDisplay().workArea;
  return { x: a.x + a.width - DEFAULT_SIZE.width - 24, y: a.y + 24, ...DEFAULT_SIZE };
}

function stayOnTop() {
  for (const w of covers.length ? covers : [win]) {
    if (!w || w.isDestroyed() || !w.isVisible()) continue;
    w.setAlwaysOnTop(true, 'screen-saver');
    w.moveTop();
  }
}

// Shows the countdown over the whole screen the timer is on, or goes back to the timer.
function toggleFull() {
  if (covers.length) uncover();
  else if (win && isCounting()) cover([screen.getDisplayMatching(win.getBounds())], null);
}

// `deadline` is null to show the timer itself, or the deadline to show as a screen saver.
function cover(displays, deadline) {
  saving = deadline;
  coveredAt = Date.now();
  timerWasVisible = win !== null && win.isVisible();
  covers = displays.map(({ bounds }, i) => {
    const w = new BrowserWindow({
      ...bounds,
      frame: false,
      hasShadow: false,
      alwaysOnTop: true,
      skipTaskbar: true,
      show: false,
      backgroundColor: '#000000',
      title: 'Nextup countdown',
      // A Mac would move a real full-screen window to a Space of its own, away from the slides.
      ...(isMac ? { type: 'panel', enableLargerThanScreen: true, resizable: false, fullscreenable: false, roundedCorners: false } : {}),
      webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, backgroundThrottling: false }
    });
    if (isMac) w.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
    lockDown(w);
    w.once('ready-to-show', () => {
      if (!covers.includes(w)) return;
      if (isMac) w.setBounds(bounds);
      // It takes the keyboard so that Esc closes it and does not end the slide show.
      if (i === 0) w.show(); else w.showInactive();
      // Windows and Linux only go full screen reliably once the window is visible.
      if (!isMac) w.setFullScreen(true);
      stayOnTop();
      if (win) win.hide();
    });
    w.on('closed', () => { if (covers.includes(w)) uncover(); });
    w.loadFile(path.join(__dirname, 'full.html'), { query: deadline ? { saver: '1' } : {} });
    return w;
  });
  keepAwake();
}

function uncover() {
  const old = covers;
  covers = [];
  saving = null;
  for (const w of old) if (!w.isDestroyed()) w.destroy();
  if (timerWasVisible && win && !win.isDestroyed()) { win.showInactive(); stayOnTop(); }
  keepAwake();
}

// A talk keeps the screen on. A deadline weeks away does not, except while it is shown
// as the screen saver, and then only when the computer is not running on its battery.
function keepAwake() {
  const talk = timer !== null && timer.state === 'running' && !timer.byDate;
  const want = talk || (covers.length > 0 && (!saving || !powerMonitor.isOnBatteryPower()));
  if (want && awakeId === null) awakeId = powerSaveBlocker.start('prevent-display-sleep');
  if (!want && awakeId !== null) { powerSaveBlocker.stop(awakeId); awakeId = null; }
}

// Shows the deadline on every screen once nobody has used the computer for a while.
async function checkSaver() {
  const now = Date.now();
  const idle = powerMonitor.getSystemIdleTime();
  if (saving) {
    if (now - idle * 1000 > coveredAt + 1500) uncover(); // a key or the mouse, anywhere
    return;
  }
  if (!settings.deadline || !settings.saverMinutes || locked || covers.length || now < nextCheck || idle < settings.saverMinutes * 60) return;
  nextCheck = now + 60000;
  if (await screenInUse()) return; // a slide show or a film
  if (covers.length || locked || !settings.deadline || powerMonitor.getSystemIdleTime() < settings.saverMinutes * 60) return;
  nextCheck = 0;
  cover(screen.getAllDisplays(), asTimer(settings.deadline));
}

const asTimer = ({ endAt, total }) => ({ state: 'running', total, endAt, leftMs: 0, byDate: true });

function showTimer() {
  if (covers.length || !win) return;
  win.show();
  stayOnTop();
}

function lockDown(w) {
  w.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  w.webContents.on('will-navigate', (e) => e.preventDefault());
}

// On Windows a click on the timer would take the keyboard away from the slides, so
// while counting it is a window that can never take it. Windows only does this
// reliably for a window created that way, hence a fresh window when counting begins
// or ends. (The Mac panel window already leaves the keyboard alone.)
const isCounting = () => timer !== null && timer.state !== 'setup';

function createWindow() {
  const old = win;
  const passive = isWin && isCounting();
  const w = new BrowserWindow({
    focusable: !passive,
    ...(old ? old.getBounds() : startBounds()),
    minWidth: 170,
    minHeight: 80,
    frame: false,
    resizable: true,
    maximizable: false,
    fullscreenable: false,
    alwaysOnTop: true,
    show: false,
    backgroundColor: '#16181d',
    title: 'Nextup',
    ...(isMac ? { type: 'panel' } : {}),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      sandbox: true,
      backgroundThrottling: false
    }
  });
  win = w;
  // On a Mac a full-screen slide show lives in its own Space; follow it there.
  if (isMac) w.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  else if (isLinux) w.setVisibleOnAllWorkspaces(true);

  lockDown(w);
  w.once('ready-to-show', () => {
    if (passive) w.showInactive(); else w.show();
    stayOnTop();
    if (old && !old.isDestroyed()) old.destroy();
  });

  const remember = () => { if (w === win) settings.bounds = w.getBounds(); };
  w.on('move', remember);
  w.on('resize', remember);
  w.on('close', () => { remember(); saveSettings(); });
  w.on('closed', () => { if (w === win) { win = null; app.quit(); } });
  w.loadFile(path.join(__dirname, 'index.html'));
}

// A time given on the command line starts the countdown at once.
function timeFromCommandLine() {
  const args = process.argv.slice(app.isPackaged ? 1 : 2).filter((a) => !a.startsWith('-'));
  return args.find((a) => parseDuration(a) !== null || parseDate(a) !== null) || null;
}

function registerShortcuts() {
  const failed = [];
  for (const [action, keys] of Object.entries(SHORTCUTS)) {
    const ok = globalShortcut.register(keys, () => {
      if (action === 'full') toggleFull();
      else if (win) win.webContents.send('shortcut', action);
    });
    if (!ok) failed.push(action);
  }
  return failed;
}

if (!needsX11) {
  if (!app.requestSingleInstanceLock()) {
    app.quit();
  } else {
    app.on('second-instance', showTimer);
    app.on('activate', showTimer);

    app.whenReady().then(() => {
      loadSettings();
      const dim = { on: settings.dim?.on === true, strength: Number.isFinite(settings.dim?.strength) ? settings.dim.strength : 20 };
      const failedShortcuts = registerShortcuts();

      let autoStart = timeFromCommandLine();
      // The deadline is kept as a moment in time, so it is right again after days switched off.
      if (!autoStart && settings.showDeadline === true && settings.deadline) timer = asTimer(settings.deadline);

      // The same choices are in the timer window and in the menu of the logo.
      const changed = () => {
        saveSettings();
        if (win) win.webContents.send('choices', { dim, saverMinutes: settings.saverMinutes });
        refreshMenu();
      };
      const setDim = (on, strength) => {
        dim.on = on;
        dim.strength = strength;
        settings.dim = dim;
        dimmer.set(dim.on, dim.strength / 100);
        changed();
      };
      const setSaver = (minutes) => {
        if (!SAVER_CHOICES.includes(minutes)) return;
        settings.saverMinutes = minutes;
        changed();
      };
      const refreshMenu = () => tray.update({
        counting: isCounting(),
        deadline: settings.deadline,
        saverChoices: SAVER_CHOICES,
        saverMinutes: settings.saverMinutes,
        dim: dimmer.available() ? dim.on : null,
        show: showTimer,
        full: toggleFull,
        forget: () => {
          settings.deadline = null;
          if (covers.length && (saving || timer?.byDate)) uncover();
          if (timer?.byDate && win) win.webContents.send('shortcut', 'reset');
          changed();
        },
        setSaver,
        setDim: (on) => setDim(on, dim.strength),
        quit: () => app.quit()
      });
      ipcMain.handle('init', () => {
        const info = {
          lastTime: typeof settings.lastTime === 'string' ? settings.lastTime : '20',
          lastDate: typeof settings.lastDate === 'string' ? settings.lastDate : '',
          lastByDate: settings.lastByDate === true,
          dim: dimmer.available() ? dim : null,
          saverChoices: SAVER_CHOICES,
          saverMinutes: settings.saverMinutes,
          autoStart,
          timer,
          mac: isMac,
          failedShortcuts
        };
        autoStart = null;
        return info;
      });

      ipcMain.on('state', (e, next, typed) => {
        if (!win || e.sender !== win.webContents) return;
        const wasCounting = isCounting();
        timer = next;
        if (typeof typed === 'string' && typed) {
          settings.lastByDate = parseDate(typed) !== null;
          settings[settings.lastByDate ? 'lastDate' : 'lastTime'] = typed.slice(0, 40);
        }
        settings.showDeadline = timer.byDate && timer.state === 'running';
        if (settings.showDeadline) settings.deadline = { endAt: timer.endAt, total: timer.total };
        saveSettings();
        refreshMenu();
        if (!saving) for (const w of covers) w.webContents.send('timer', timer);
        keepAwake();
        if (isWin && isCounting() !== wasCounting) createWindow();
        else stayOnTop();
      });

      ipcMain.handle('timer', () => saving || timer);
      ipcMain.on('full', toggleFull);
      ipcMain.on('uncover', () => { if (covers.length) uncover(); });
      ipcMain.on('dim', (_e, on, strength) => {
        if (!Number.isFinite(strength)) return;
        setDim(on === true, Math.min(80, Math.max(5, strength)));
      });
      ipcMain.on('saver', (_e, minutes) => setSaver(minutes));

      // The screen saver needs Nextup running, so then the timer only leaves the screen;
      // the logo brings it back and has Quit.
      ipcMain.on('close', () => {
        if (!win) return;
        if (settings.deadline && settings.saverMinutes && tray.shown()) win.hide();
        else win.close();
      });
      powerMonitor.on('lock-screen', () => { locked = true; if (saving) uncover(); });
      powerMonitor.on('unlock-screen', () => { locked = false; });

      createWindow();
      refreshMenu();
      if (dimmer.available()) dimmer.set(dim.on, dim.strength / 100);
      // Other programs can also ask to be on top; go back above them every second.
      setInterval(() => { stayOnTop(); keepAwake(); checkSaver(); }, 1000);
    });

    app.on('will-quit', () => { globalShortcut.unregisterAll(); dimmer.stop(); });
    app.on('window-all-closed', () => app.quit());
  }
}
