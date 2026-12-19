'use strict';
const { app, BrowserWindow, globalShortcut, ipcMain, powerSaveBlocker, screen } = require('electron');
const fs = require('fs');
const path = require('path');
const { parseDuration } = require('./parse');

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

const SHORTCUTS = { toggle: 'CommandOrControl+Alt+P', restart: 'CommandOrControl+Alt+R' };
const DEFAULT_SIZE = { width: 300, height: 130 };
const settingsFile = () => path.join(app.getPath('userData'), 'settings.json');

let win = null;
let awakeId = null;
let settings = {};
let timer = null; // what the window was showing: { state, total, endAt, leftMs }

function loadSettings() {
  try {
    settings = JSON.parse(fs.readFileSync(settingsFile(), 'utf8')) || {};
  } catch (e) {
    if (e.code !== 'ENOENT') console.error('Settings could not be read, starting fresh:', e.message);
    settings = {};
  }
}

function saveSettings() {
  try {
    fs.writeFileSync(settingsFile(), JSON.stringify(settings));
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
  if (!win || win.isDestroyed() || !win.isVisible()) return;
  win.setAlwaysOnTop(true, 'screen-saver');
  win.moveTop();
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

  w.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  w.webContents.on('will-navigate', (e) => e.preventDefault());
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
  return args.find((a) => parseDuration(a) !== null) || null;
}

function registerShortcuts() {
  const failed = [];
  for (const [action, keys] of Object.entries(SHORTCUTS)) {
    const ok = globalShortcut.register(keys, () => { if (win) win.webContents.send('shortcut', action); });
    if (!ok) failed.push(action);
  }
  return failed;
}

if (!needsX11) {
  if (!app.requestSingleInstanceLock()) {
    app.quit();
  } else {
    app.on('second-instance', () => { if (win) { win.show(); stayOnTop(); } });

    app.whenReady().then(() => {
      loadSettings();
      const failedShortcuts = registerShortcuts();

      let autoStart = timeFromCommandLine();
      ipcMain.handle('init', () => {
        const info = {
          lastTime: typeof settings.lastTime === 'string' ? settings.lastTime : '20',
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
        if (typeof typed === 'string' && typed) { settings.lastTime = typed.slice(0, 40); saveSettings(); }
        const running = timer.state === 'running';
        if (running && awakeId === null) awakeId = powerSaveBlocker.start('prevent-display-sleep');
        if (!running && awakeId !== null) { powerSaveBlocker.stop(awakeId); awakeId = null; }
        if (isWin && isCounting() !== wasCounting) createWindow();
        else stayOnTop();
      });

      ipcMain.on('close', () => { if (win) win.close(); });

      createWindow();
      // Other programs can also ask to be on top; go back above them every second.
      setInterval(stayOnTop, 1000);
    });

    app.on('will-quit', () => globalShortcut.unregisterAll());
    app.on('window-all-closed', () => app.quit());
  }
}
