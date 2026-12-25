# Nextup

Countdown timer that stays on top of your slides, on Windows, Mac and Ubuntu.

## Download

Get the newest version from the [releases page](https://github.com/roevsw/Nextup/releases):

- **Windows:** `nextup-…-windows-setup.exe`, or `nextup-…-windows-portable.exe` to run it without installing.
- **Mac:** `nextup-…-mac-universal.dmg`, for Apple and Intel processors.
- **Ubuntu:** `nextup-…-linux-amd64.deb`, or `nextup-…-linux-arm64.deb` for ARM processors.

## Use

1. Open the timer, type a time (`20`, `5:30` or `1h 15m`) and press Enter.
2. Drag it where you want it and resize it; the digits grow with the window. It remembers the place.
3. Present. It turns amber for the last tenth of the time, then red and counts up once time is over. It makes no sound.

**Count to a date:** press "Use a date" and choose the day and time. Such a countdown has no Pause. Nextup keeps the deadline when it closes or the computer is switched off, and shows the right remaining time when it opens again.

**Full screen:** shows the countdown in large digits over the whole screen the timer is on, for a break or before the start. Esc or a click goes back to the small timer.

**Screen saver:** with a date chosen, pick "Show as screen saver" and a number of minutes. When nobody has used the computer for that long, the deadline fills every screen; any key or mouse movement ends it. It stays away while a slide show or film keeps the screen on. Nextup has to be running, so "Open at login" in the logo's menu is useful here, and the Close button then only hides the timer. Choose fewer minutes than your system waits before it turns the screen off or locks it.

**The logo** in the top bar (beside the clock on Windows) has a menu with all of this, and Quit.

**Dim other windows:** darkens everything behind the front window; the slider sets how much. Each screen is handled on its own, so the notes on your laptop stay bright while the slides are on the projector. On Ubuntu this needs the "Ubuntu on Xorg" choice at login, because the standard Wayland session does not let programs see each other's windows.

| Shortcut (works inside the slide show) | Windows, Ubuntu | Mac |
|---|---|---|
| Start, pause, resume | Ctrl+Alt+P | Cmd+Option+P |
| Restart the same time | Ctrl+Alt+R | Cmd+Option+R |
| Full screen, and back | Ctrl+Alt+F | Cmd+Option+F |

Move the mouse over the timer for Pause, Reset, Full screen and Close.

## First start

The packages are not signed with a paid certificate, so the system asks once.

- **Windows:** "Windows protected your PC" > More info > Run anyway.
- **Mac:** try to open it, then System Settings > Privacy & Security > Open Anyway.
- **Ubuntu:** `sudo apt install ./nextup-*.deb`

## Build and test

`npm ci`, then `npm test` and `npm run dist`. Each system builds its own package.

Dimming needs to know the order of the windows, which Electron cannot tell. A small program in `helper/` reports it (Swift on a Mac, C# on Windows, Python on Ubuntu). It reads positions only, never titles or contents.

## Licence

[MIT](LICENSE). To report a security problem, see [SECURITY.md](SECURITY.md).
