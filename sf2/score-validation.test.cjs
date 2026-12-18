const assert = require('node:assert/strict');
const test = require('node:test');
function validScore(s) { return Array.isArray(s) && s.length === 2 && s.every(x => Number.isFinite(x) && x >= 0); }
function validWeight(w) { return Number.isFinite(w) && w >= 0; }
test('valid scores', () => { assert.equal(validScore([0,0]),true); assert.equal(validScore([100,200]),true); });
test('invalid scores', () => { for(const s of [null,[],[NaN,0],[Infinity,0],[-1,0],['1',0]]) assert.equal(validScore(s),false); });
test('objective weight validation', () => { for(const w of [0,1,2]) assert.equal(validWeight(w),true); for(const w of [NaN,Infinity,-1,undefined,'2']) assert.equal(validWeight(w),false); });
