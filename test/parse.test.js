'use strict';
const assert = require('assert');
const { parseDuration: p, parseDate, splitSeconds, formatSeconds: f } = require('../app/parse');
for (const [text, want] of [
  ['20', 1200], ['1.5', 90], ['1,5', 90], ['5:30', 330], ['90:00', 5400], ['1:30:00', 5400], ['1h 15m', 4500],
  ['90 sec', 90], ['10 minutes', 600], ['2 hours', 7200], [' 5 ', 300], ['0:05', 5],
  ['', null], ['0', null], ['abc', null], ['-5', null], ['5:99', null], ['1:75:00', null], ['5:', null], ['999999', null]
]) assert.strictEqual(p(text), want, `parse "${text}"`);
for (const [s, want] of [[0, '0:00'], [5, '0:05'], [65, '1:05'], [3600, '1:00:00'], [5400, '1:30:00'], [86400, '1d 00:00:00'], [273906, '3d 04:05:06']]) assert.strictEqual(f(s), want);
assert.strictEqual(parseDate('2026-12-31T18:30'), new Date(2026, 11, 31, 18, 30).getTime());
assert.strictEqual(parseDate('2026-12-31 18:30'), new Date(2026, 11, 31, 18, 30).getTime());
for (const bad of ['', '20', '2026-02-31T10:00', '2026-13-01T10:00', '2026-12-31T25:00', undefined]) assert.strictEqual(parseDate(bad), null, `date "${bad}"`);
assert.deepStrictEqual(splitSeconds(273906), { days: 3, hours: 4, minutes: 5, seconds: 6 });
console.log('ok   reading and showing times');
