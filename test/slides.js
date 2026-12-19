'use strict';
// Stand-in for a slide show: a full-screen, focused, solid magenta window in its own
// process. Photographs the screen and reports what is visible where the timer is.
const { app, BrowserWindow, desktopCapturer, screen } = require('electron');
const fs = require('fs');
const [x, y, w, h] = process.env.TIMER_RECT.split(',').map(Number);
const out = process.env.OUT;
app.setPath('userData', process.env.SLIDES_DATA);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
app.whenReady().then(async () => {
  const display = screen.getDisplayMatching({ x, y, width: w, height: h });
  const win = new BrowserWindow({ ...display.bounds, backgroundColor: '#ff00ff', alwaysOnTop: process.env.RIVAL === '1' });
  win.removeMenu?.();
  await win.loadURL('data:text/html,<body style="background:%23ff00ff">');
  // A Mac sometimes ignores the first request, so ask again until it is really full screen.
  for (let i = 0; i < 4 && !win.isFullScreen(); i++) {
    win.focus();
    win.setFullScreen(true);
    for (let t = 0; t < 25 && !win.isFullScreen(); t++) await sleep(200);
  }
  win.focus();
  await sleep(3000); // let the switch animation finish
  const size = { width: Math.round(display.bounds.width * display.scaleFactor), height: Math.round(display.bounds.height * display.scaleFactor) };
  const sources = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: size });
  const src = sources.find((s) => s.display_id === String(display.id)) || (sources.length === 1 ? sources[0] : null);
  if (!src) throw new Error('could not photograph the screen');
  const img = src.thumbnail;
  const s = img.getSize();
  const k = s.width / display.bounds.width;
  const bmp = img.toBitmap();
  const magenta = (px, py) => {
    const i = (Math.round(py * k) * s.width + Math.round(px * k)) * 4;
    return bmp[i] > 180 && bmp[i + 1] < 90 && bmp[i + 2] > 180;
  };
  const rx = x - display.bounds.x, ry = y - display.bounds.y;
  let covered = 0, n = 0, slide = 0, m = 0;
  for (let i = 1; i < 10; i++) for (let j = 1; j < 10; j++) {
    n++; if (magenta(rx + (w * i) / 10, ry + (h * j) / 10)) covered++;
    m++; if (magenta((display.bounds.width * i) / 10, display.bounds.height * (0.5 + j / 25))) slide++;
  }
  fs.writeFileSync(out + '.png', img.toPNG());
  fs.writeFileSync(out + '.json', JSON.stringify({ timerVisible: 1 - covered / n, slideVisible: slide / m, focused: win.isFocused(), fullScreen: win.isFullScreen() }));
  app.exit(0);
}).catch((e) => { console.error(e); app.exit(1); });
