# Security

## Reporting a problem

If you find a security problem in Nextup, please report it privately and not in a public issue: open the
repository's **Security** tab and choose **Report a vulnerability**.

Please describe what you found and how to reproduce it. Fixes go into the latest version; older versions
are not maintained.

## What Nextup does and does not do

- **It sends nothing about you.** Nextup's own code makes no internet connection and does not look for updates.
- **Its settings stay in one file** on your computer: the last time and date you typed, the deadline, the place of
  the window, and your screen saver and dimming choices. "Open at login" also adds Nextup to your system's list
  of programs that start at login.
- **Dimming reads where windows are, never what is in them.** The small program in `helper/` reads the order,
  position, size and kind of the open windows and the number of the program each belongs to. It does not read
  titles or contents.
- **The packages are not signed with a paid certificate**, so your system warns you the first time. Download them
  only from this repository's releases page.
