'use strict';
// Tells whether another program is keeping the screen on, as slide shows and films do.
// The screen saver must never cover those. When the system gives no answer, it is "no".
const { execFile } = require('child_process');
const { helperPath } = require('./dim');

const QUESTIONS = {
  darwin: ['/usr/bin/pmset', ['-g', 'assertions'], /PreventUserIdleDisplaySleep\s+[1-9]/],
  win32: [helperPath, ['busy'], /busy/],
  // 8 asks about programs that keep the session from becoming idle.
  linux: ['gdbus', ['call', '--session', '--dest', 'org.gnome.SessionManager', '--object-path', '/org/gnome/SessionManager',
    '--method', 'org.gnome.SessionManager.IsInhibited', '8'], /true/]
};

function screenInUse() {
  const [program, args, yes] = QUESTIONS[process.platform];
  return new Promise((resolve) => {
    execFile(program, args, { timeout: 5000, windowsHide: true }, (error, out) => resolve(!error && yes.test(out)));
  });
}

module.exports = { screenInUse };
