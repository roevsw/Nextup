'use strict';
// Loaded before the app in the screen saver test: the time without use comes from a file,
// so the test need not wait for minutes or for a person to leave the computer alone.
const { powerMonitor } = require('electron');
const fs = require('fs');
powerMonitor.getSystemIdleTime = () => Number(fs.readFileSync(process.env.IDLE_FILE, 'utf8')) || 0;
