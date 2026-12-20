'use strict';
// Loaded before the app in the screen saver test: the time without use comes from a file,
// so the test need not wait for minutes or for a person to leave the computer alone.
// Whether a film is on is pretended too, as a build computer can keep its own screen on.
const { powerMonitor } = require('electron');
const childProcess = require('child_process');
const fs = require('fs');
powerMonitor.getSystemIdleTime = () => Number(fs.readFileSync(process.env.IDLE_FILE, 'utf8')) || 0;
childProcess.execFile = (_program, _args, _options, done) => done(null, fs.existsSync(process.env.IDLE_FILE + '-film') ? 'PreventUserIdleDisplaySleep 1, busy, true' : '');
