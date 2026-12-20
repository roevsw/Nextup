'use strict';
// The logo in the top bar (Mac, Ubuntu) or beside the clock (Windows), and its menu.
const { app, Menu, Tray } = require('electron');
const fs = require('fs');
const os = require('os');
const path = require('path');

// On a Mac the "Template" in the name lets the system colour the logo like the others.
const icon = path.join(__dirname, 'icons', process.platform === 'darwin' ? 'trayTemplate.png' : 'tray.png');
const autostart = path.join(process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config'), 'autostart', 'nextup.desktop');
let tray = null;

// Electron can open a program at login on Windows and Mac; Ubuntu reads a small file.
const login = process.platform === 'linux' ? {
  get: () => fs.existsSync(autostart),
  set: (on) => {
    if (!on) return fs.rmSync(autostart, { force: true });
    fs.mkdirSync(path.dirname(autostart), { recursive: true });
    fs.writeFileSync(autostart, `[Desktop Entry]\nType=Application\nName=Nextup\nExec="${process.execPath}" --ozone-platform=x11\n`);
  }
} : {
  get: () => app.getLoginItemSettings().openAtLogin,
  set: (openAtLogin) => app.setLoginItemSettings({ openAtLogin })
};

function update(m) {
  if (!tray) {
    try {
      tray = new Tray(icon);
    } catch (e) {
      console.error('The logo could not be shown:', e.message);
      return;
    }
    tray.setToolTip('Nextup');
  }
  const date = m.deadline && new Date(m.deadline.endAt).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Show timer', click: m.show },
    { label: 'Full screen', enabled: m.counting, click: m.full },
    { type: 'separator' },
    { label: date ? `Deadline: ${date}` : 'No deadline set', enabled: false },
    { label: 'Remove deadline', visible: Boolean(date), click: m.forget },
    {
      label: 'Show deadline as screen saver',
      submenu: m.saverChoices.map((n) => ({ label: n ? `After ${n} min` : 'Off', type: 'radio', checked: n === m.saverMinutes, click: () => m.setSaver(n) }))
    },
    { type: 'separator' },
    { label: 'Dim other windows', type: 'checkbox', visible: m.dim !== null, checked: m.dim === true, click: (item) => m.setDim(item.checked) },
    { label: 'Open at login', type: 'checkbox', visible: app.isPackaged, checked: app.isPackaged && login.get(), click: (item) => { login.set(item.checked); update(m); } },
    { type: 'separator' },
    { label: 'Quit Nextup', click: m.quit }
  ]));
}

module.exports = { update, shown: () => tray !== null };
