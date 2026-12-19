'use strict';
// Turns what the presenter types into seconds. Returns null when it is not a time.
// "20" is minutes, "5:30" is minutes:seconds, "1:30:00" is hours:minutes:seconds,
// and "1h 15m", "90 sec" also work.
function parseDuration(text) {
  const t = String(text).trim().toLowerCase();
  let seconds = null;
  let m;
  if (/^\d+([.,]\d+)?$/.test(t)) {
    seconds = Math.round(parseFloat(t.replace(',', '.')) * 60);
  } else if ((m = t.match(/^(?:(\d+):)?(\d{1,3}):([0-5]\d)$/))) {
    if (m[1] !== undefined && +m[2] > 59) return null;
    seconds = (+(m[1] || 0)) * 3600 + (+m[2]) * 60 + (+m[3]);
  } else if ((m = t.match(/^(?:(\d+)\s*h(?:ours?|rs?)?)?\s*(?:(\d+)\s*m(?:in(?:ute)?s?)?)?\s*(?:(\d+)\s*s(?:ec(?:ond)?s?)?)?$/)) && (m[1] || m[2] || m[3])) {
    seconds = (+(m[1] || 0)) * 3600 + (+(m[2] || 0)) * 60 + (+(m[3] || 0));
  }
  return seconds !== null && seconds > 0 && seconds < 100 * 3600 ? seconds : null;
}

function formatSeconds(total) {
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = String(total % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
}

if (typeof module !== 'undefined') module.exports = { parseDuration, formatSeconds };
