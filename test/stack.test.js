'use strict';
const assert = require('assert');
const { split: splitAll, isPlaced, outgoing } = require('../app/stack');
const split = (...args) => { const r = splitAll(...args); return r && { bright: r.bright, dark: r.dark }; };
const left = { x: 0, y: 0, width: 1000, height: 800 };
const right = { x: 1000, y: 0, width: 1000, height: 800 };
const a = [1, 10, 0, 0, 500, 500], b = [2, 20, 100, 100, 500, 500], c = [3, 30, 1100, 0, 800, 800], d = [4, 40, 1200, 100, 300, 300];
const dark = [9, 99, 0, 0, 1000, 800];
const ours = new Set([9]);

assert.deepStrictEqual(split([a, c, dark, b, d], ours, left), { bright: 1, dark: 2 });
assert.deepStrictEqual(split([a, c, dark, b, d], ours, right), { bright: 3, dark: 4 }, 'each screen on its own');
assert.deepStrictEqual(split([a], ours, left), { bright: 1, dark: null }, 'only the desktop behind');
assert.strictEqual(split([dark], ours, left), null, 'nothing open');
const sheet = [5, 10, 100, 100, 200, 100];
assert.deepStrictEqual(split([sheet, a, b], ours, left), { bright: 1, dark: 2 }, 'a dialog keeps its window bright');
assert.deepStrictEqual(splitAll([sheet, a, b], ours, left).front, [5, 1], 'both are in front');
assert.deepStrictEqual(split([[5, 20, 100, 100, 200, 100], a, b], ours, left), { bright: 5, dark: 1 }, "another program's window does not");

assert.ok(isPlaced([a, dark, b], 9, { bright: 1, dark: 2 }));
assert.ok(!isPlaced([a, b, dark], 9, { bright: 1, dark: 2 }));
assert.ok(!isPlaced([dark, a, b], 9, { bright: 1, dark: 2 }));
assert.ok(!isPlaced([a, b], 9, { bright: 1, dark: 2 }));
assert.ok(isPlaced([a, dark], 9, { bright: 1, dark: null }));

for (const t of [0, 0.1, 0.25, 0.5]) assert.ok(Math.abs(1 - (1 - t) * (1 - outgoing(0.5, t)) - 0.5) < 1e-9, 'a fade keeps the same darkness');
console.log('ok   placing the dark layer');
