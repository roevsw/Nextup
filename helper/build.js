'use strict';
// Prepares the small program that reports the order of the windows, for this system.
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const at = (...p) => path.join(__dirname, ...p);
const run = (cmd, args) => execFileSync(cmd, args, { stdio: 'inherit' });
fs.mkdirSync(at('bin'), { recursive: true });

if (process.platform === 'darwin') {
  const parts = ['arm64', 'x86_64'].map((arch) => {
    const out = at('bin', `stack-mac-${arch}`);
    run('xcrun', ['swiftc', '-O', '-target', `${arch}-apple-macos12.0`, at('stack-mac.swift'), '-o', out]);
    return out;
  });
  run('lipo', ['-create', ...parts, '-output', at('bin', 'stack-mac')]);
  for (const p of parts) fs.rmSync(p);
  run('codesign', ['--force', '--sign', '-', at('bin', 'stack-mac')]);
} else if (process.platform === 'win32') {
  // This C# compiler is part of every Windows.
  run(path.join(process.env.WINDIR, 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe'),
    ['/nologo', '/optimize', '/target:winexe', `/out:${at('bin', 'stack-win.exe')}`, at('stack-win.cs')]);
} else {
  fs.copyFileSync(at('stack-linux.py'), at('bin', 'stack-linux.py'));
  fs.chmodSync(at('bin', 'stack-linux.py'), 0o755);
}
