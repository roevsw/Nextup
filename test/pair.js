'use strict';
// Two white stand-in windows side by side, for the dimming test. "swap" brings the one
// behind to the front; "photo" measures how bright each one looks on the screen. These
// orders come in a file, because on Windows a window program cannot read its input.
const { app, BrowserWindow, desktopCapturer, screen } = require('electron');
const fs = require('fs');
app.setPath('userData', process.env.PAIR_DATA);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
app.whenReady().then(async () => {
  const display = screen.getPrimaryDisplay();
  const a = display.workArea;
  const make = async (x) => {
    const w = new BrowserWindow({ x: a.x + x, y: a.y + a.height - 320, width: 300, height: 300, frame: false, show: false, backgroundColor: '#ffffff' });
    await w.loadURL('data:text/html,<body style="background:white">');
    w.showInactive();
    return w;
  };
  let back = await make(40);
  let front = await make(380);
  const raise = (w) => {
    // Windows lets only the program in use bring a window forward, except this way.
    if (process.platform === 'win32') { w.setAlwaysOnTop(true); w.setAlwaysOnTop(false); }
    w.moveTop();
    if (process.platform !== 'darwin') w.focus();
  };
  raise(back);
  await sleep(300);
  raise(front);
  const order = process.env.OUT + '.order';
  for (;;) {
    await sleep(100);
    if (!fs.existsSync(order)) continue;
    const photo = fs.readFileSync(order, 'utf8') === 'photo';
    fs.rmSync(order);
    if (!photo) { [front, back] = [back, front]; raise(front); continue; }
    let result;
    try {
      const k = display.scaleFactor;
      const size = { width: Math.round(display.bounds.width * k), height: Math.round(display.bounds.height * k) };
      const sources = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: size });
      const img = (sources.find((s) => s.display_id === String(display.id)) || sources[0]).thumbnail;
      fs.writeFileSync(process.env.OUT + '.png', img.toPNG());
      const z = img.getSize().width / display.bounds.width;
      const bmp = img.toBitmap();
      const level = (w) => {
        const b = w.getBounds();
        const x = Math.round((b.x + 150 - display.bounds.x) * z), y = Math.round((b.y + 150 - display.bounds.y) * z);
        return bmp[(y * img.getSize().width + x) * 4 + 1];
      };
      result = { front: level(front), back: level(back) };
    } catch (e) { result = { error: String(e) }; }
    fs.writeFileSync(process.env.OUT + '.json', JSON.stringify(result));
    return app.exit(0);
  }
});
