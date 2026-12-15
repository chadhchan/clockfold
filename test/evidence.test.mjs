import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cases, card, key } from '../lib/cases.mjs';
import { resolveLocal } from '../lib/resolve.mjs';

test('each query key names a single knowledge card', () => {
  assert.equal(cases.length, 8);
  for (const c of cases) {
    assert.deepEqual(cases.filter(x => card(x).includes(key(c))), [c]);
  }
});

for (const c of cases) {
  test(c.id + ': the inverse agrees with a forward sweep of every UTC minute', () => {
    const hits = [];
    let active = c.offsets[0];
    for (let t = Date.parse(c.from); t < Date.parse(c.until); t += 60_000) {
      if (t === Date.parse(c.transitions[0].at)) active = c.transitions[0].offset;
      const local = new Date(t + active * 60_000).toISOString().slice(0, 16);
      if (local === c.local) {
        const hit = new Date(t).toISOString().slice(0, 16) + 'Z';
        hits.push(hit);
        assert.equal(resolveLocal({ ...c, offset: active }).selected, hit);
      }
    }
    assert.deepEqual(hits, c.expected.candidates);
    assert.deepEqual(resolveLocal(c), c.expected);
  });
}
