'use strict';
// Decides where a dark layer belongs on one screen. Windows come front to back as
// [id, pid, x, y, width, height]; `ours` holds the ids of the dark layers themselves.

const inside = (a, b) => a[2] >= b[2] && a[3] >= b[3] && a[2] + a[4] <= b[2] + b[4] && a[3] + a[5] <= b[3] + b[5];

function onScreen([, , x, y, w, h], s) {
  const cx = x + w / 2, cy = y + h / 2;
  return cx >= s.x && cx < s.x + s.width && cy >= s.y && cy < s.y + s.height;
}

// Returns null when there is nothing to dim, otherwise all windows to keep bright, the
// last of them, and the first one to darken (null when only the desktop is behind).
function split(windows, ours, screen) {
  const list = windows.filter((w) => !ours.has(w[0]) && onScreen(w, screen));
  if (!list.length) return null;
  // A dialog or sheet sits inside the window it belongs to; keep both bright.
  let i = 0;
  while (list[i + 1] && list[i + 1][1] === list[0][1] && inside(list[i], list[i + 1])) i++;
  return { front: list.slice(0, i + 1).map((w) => w[0]), bright: list[i][0], dark: list[i + 1] ? list[i + 1][0] : null };
}

// Is this layer really behind the bright window and in front of the dark one?
function isPlaced(windows, layer, { bright, dark }) {
  const at = (id) => windows.findIndex((w) => w[0] === id);
  const me = at(layer);
  return me > at(bright) && (dark === null || me < at(dark));
}

// How dark the outgoing layer must be so that both together stay at `strength`.
const outgoing = (strength, incoming) => (incoming >= 1 ? 0 : Math.max(0, (strength - incoming) / (1 - incoming)));

module.exports = { split, isPlaced, outgoing };
