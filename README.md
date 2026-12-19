# Nextup

Countdown timer that stays on top of your slides, on Windows, Mac and Ubuntu.

## Use

1. Open the timer, type a time (`20`, `5:30` or `1h 15m`) and press Enter.
2. Drag it where you want it and resize it; the digits grow with the window. It remembers the place.
3. Present. It turns amber for the last tenth of the time, then red and counts up once time is over. It makes no sound.

| Shortcut (works inside the slide show) | Windows, Ubuntu | Mac |
|---|---|---|
| Start, pause, resume | Ctrl+Alt+P | Cmd+Option+P |
| Restart the same time | Ctrl+Alt+R | Cmd+Option+R |

Move the mouse over the timer for Pause, Reset and Close.

## First start

The packages are not signed with a paid certificate, so the system asks once.

- **Windows:** "Windows protected your PC" > More info > Run anyway.
- **Mac:** try to open it, then System Settings > Privacy & Security > Open Anyway.
- **Ubuntu:** `sudo apt install ./nextup-*.deb`

## Build and test

`npm ci`, then `npm test` and `npm run dist`. Each system builds its own package.
