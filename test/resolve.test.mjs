import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveLocal } from '../lib/resolve.mjs';

const eastern = {
  from: '2026-01-01T00:00Z',
  until: '2027-01-01T00:00Z',
  offsets: [-300, -240],
  transitions: [
    { at: '2026-03-08T07:00Z', offset: -240 },
    { at: '2026-11-01T06:00Z', offset: -300 },
  ],
};

const resolve = (local, changes = {}) => resolveLocal({ ...eastern, local, ...changes });
const unique = instant => ({ status: 'unique', candidates: [instant], selected: instant });
const gap = { status: 'gap', candidates: [], selected: null };
const outside = { status: 'outside', candidates: [], selected: null };

test('a forward jump omits exactly the skipped local minutes', () => {
  assert.deepEqual(resolve('2026-03-08T01:59'), unique('2026-03-08T06:59Z'));
  assert.deepEqual(resolve('2026-03-08T02:00'), gap);
  assert.deepEqual(resolve('2026-03-08T02:59', { offset: -300 }), gap);
  assert.deepEqual(resolve('2026-03-08T03:00'), unique('2026-03-08T07:00Z'));
});

test('a fold is ordered by UTC and either valid offset selects one instant', () => {
  const local = '2026-11-01T01:30';
  const candidates = ['2026-11-01T05:30Z', '2026-11-01T06:30Z'];
  assert.deepEqual(resolve(local), { status: 'fold', candidates, selected: null });
  for (const [i, offset] of [-240, -300].entries()) {
    assert.deepEqual(resolve(local, { offset }), {
      status: 'unique', candidates, selected: candidates[i],
    });
  }
  assert.deepEqual(resolve(local, { offset: 0 }), { status: 'conflict', candidates, selected: null });
  assert.equal(resolve('2026-11-01T01:00').status, 'fold');
  assert.equal(resolve('2026-11-01T01:59').status, 'fold');
  assert.deepEqual(resolve('2026-11-01T02:00'), unique('2026-11-01T07:00Z'));
});

test('an offset that is real but inactive conflicts and keeps the true instant', () => {
  assert.deepEqual(resolve('2026-07-02T12:00', { offset: -300 }), {
    status: 'conflict', candidates: ['2026-07-02T16:00Z'], selected: null,
  });
});

test('a half-hour change can produce a fold and a gap', () => {
  const rules = {
    offsets: [660, 630],
    transitions: [
      { at: '2026-04-04T15:00Z', offset: 630 },
      { at: '2026-10-03T15:30Z', offset: 660 },
    ],
  };
  assert.deepEqual(resolve('2026-04-05T01:45', rules), {
    status: 'fold', candidates: ['2026-04-04T14:45Z', '2026-04-04T15:15Z'], selected: null,
  });
  assert.deepEqual(resolve('2026-10-04T02:29', rules), gap);
  assert.deepEqual(resolve('2026-10-04T02:30', rules), unique('2026-10-03T15:30Z'));
});

test('a date-line jump can skip an entire calendar date', () => {
  const rules = {
    from: '2011-12-28T00:00Z', until: '2012-01-02T00:00Z',
    offsets: [-600, 840], transitions: [{ at: '2011-12-30T10:00Z', offset: 840 }],
  };
  assert.deepEqual(resolve('2011-12-29T23:59', rules), unique('2011-12-30T09:59Z'));
  assert.deepEqual(resolve('2011-12-30T00:00', rules), gap);
  assert.deepEqual(resolve('2011-12-30T23:59', rules), gap);
  assert.deepEqual(resolve('2011-12-31T00:00', rules), unique('2011-12-30T10:00Z'));
});

test('finite coverage includes from and excludes until, even at offset zero', () => {
  const fixed = { offsets: [0], transitions: [], offset: 0 };
  assert.deepEqual(resolve('2026-01-01T00:00', fixed), unique(eastern.from));
  assert.deepEqual(resolve('2026-12-31T23:59', fixed), unique('2026-12-31T23:59Z'));
  assert.deepEqual(resolve('2027-01-01T00:00', fixed), outside);
  assert.deepEqual(resolve('2025-12-31T23:59', fixed), outside);
});

test('unknown instants at either edge prevent a false gap or false uniqueness', () => {
  assert.deepEqual(resolve('2025-12-31T19:00', { offset: -300 }), {
    ...outside, candidates: [eastern.from],
  });
  assert.deepEqual(resolve('2026-12-31T19:00'), outside);
  assert.deepEqual(resolve('2026-11-01T01:30', { until: '2026-11-01T06:30Z' }), {
    ...outside, candidates: ['2026-11-01T05:30Z'],
  });
});

test('the Gregorian leap-year rule and supported local year endpoints are exact', () => {
  const rules = {
    from: '1899-12-30T00:00Z', until: '2101-01-02T00:00Z', offsets: [345], transitions: [],
  };
  assert.deepEqual(resolve('1900-01-01T00:00', rules), unique('1899-12-31T18:15Z'));
  assert.deepEqual(resolve('2000-02-29T00:00', rules), unique('2000-02-28T18:15Z'));
  assert.deepEqual(resolve('2100-12-31T23:59', { ...rules, offsets: [-60] }), unique('2101-01-01T00:59Z'));
  for (const value of ['1900-02-29T12:00', '2100-02-29T12:00', '1899-12-31T23:59', '2101-01-01T00:00']) {
    assert.throws(() => resolve(value, rules), RangeError);
  }
});

test('rejects malformed civil minutes, UTC windows and offset arrays', () => {
  for (const invalid of [null, 0, '', '2026-1-01T08:30', '2026-01-01 08:30',
    '2026-11-01T01:30Z', '2026-12-31T24:00', '2026-02-29T00:00', '2026-02-01T12:60',
    '2026-04-31T12:00', '2026-01-01T00:00:00', '2026-01-01T00:00+02:00']) {
    assert.throws(() => resolve(invalid));
  }
  for (const changes of [
    { from: eastern.until }, { until: '2025-12-31T23:59Z' }, { from: '2026-01-01T00:00' },
    { until: '2026-11-31T00:00Z' }, { until: '2026-11-30T12:00:00Z' },
    ...[null, [], [0, 1, 2], [0, 0], ['0'], [NaN], [1.5], [841], [-841], new Array(1)]
      .map(offsets => ({ offsets, transitions: [] })),
    ...[null, '-300', 0.5, 900, Infinity].map(offset => ({ offset })),
  ]) assert.throws(() => resolve('2026-10-01T00:00', changes));
});

test('checks every transition even for a query outside the window', () => {
  const [spring, fall] = eastern.transitions;
  for (const transitions of [
    undefined, null, {}, [null], [1], new Array(1), [{}], [{ ...spring, offset: 30 }],
    [{ ...spring, offset: -300 }], [{ ...spring, at: eastern.from }],
    [{ ...spring, at: eastern.until }], [{ ...spring, at: '2026-02-29T07:00Z' }],
    [{ ...spring, at: '2026-03-08T07:00' }], [spring, { ...fall, at: spring.at }],
    [spring, { ...fall, at: '2026-01-31T00:00Z' }],
  ]) assert.throws(() => resolve('2024-08-01T00:00', { transitions }));
});
