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

// A date and time like "2026-12-31 18:00" (or with a T, as the date field gives it),
// in this computer's time zone. Returns milliseconds, or null when it is not a date.
function parseDate(text) {
  const m = String(text).trim().match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})$/i);
  if (!m) return null;
  const [year, month, day, hour, minute] = m.slice(1).map(Number);
  const d = new Date(year, month - 1, day, hour, minute);
  // 31 February would silently become March.
  return d.getMonth() === month - 1 && d.getDate() === day && hour < 24 && minute < 60 ? d.getTime() : null;
}

function splitSeconds(total) {
  return { days: Math.floor(total / 86400), hours: Math.floor(total / 3600) % 24, minutes: Math.floor(total / 60) % 60, seconds: total % 60 };
}

function formatSeconds(total) {
  if (total >= 86400) return `${Math.floor(total / 86400)}d ${new Date((total % 86400) * 1000).toISOString().slice(11, 19)}`;
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = String(total % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
}

if (typeof module !== 'undefined') module.exports = { parseDuration, parseDate, splitSeconds, formatSeconds };
