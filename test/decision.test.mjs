import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { verifyKnoloReceiptBundleV1 } from '@knolo/core';
import { cases } from '../lib/cases.mjs';
import { decide } from '../lib/decision.mjs';

const read = name => readFileSync(new URL('../pack/'+name,import.meta.url));
const image = read('skills.v5'), pin = JSON.parse(read('pin.json'));
const args = id => ({
  expected: cases.find(row => row.id === id),
  bundle: JSON.parse(read('receipts/'+id+'.json')), image, pin
});

test('verified records can still require clarification', () => {
  for (const row of cases) {
    const d = decide(args(row.id));
    assert.equal(d.status,row.expected.status);
    assert.equal(d.action,row.expected.selected ? 'confirm' : 'ask');
    assert.equal(d.selected,row.expected.selected);
  }
});

test('same valid receipt, three different user inputs, two possible instants', () => {
  const input = args('ny-fold');
  assert.equal(decide(input).selected,null);
  assert.equal(decide({...input,offset:-240}).selected,'2026-11-01T05:30Z');
  assert.equal(decide({...input,offset:-300}).selected,'2026-11-01T06:30Z');
  assert.equal(decide({...input,offset:0}).action,'ask');
});

test('a valid receipt for the first real minute cannot justify a skipped minute', () => {
  const {bundle} = args('ny-gap-end');
  assert.equal(verifyKnoloReceiptBundleV1(bundle,image).ok,true);
  assert.throws(() => decide({...args('ny-gap'),bundle}),/different request/);
});

test('a matching key alone cannot justify a different civil minute', () => {
  const input = args('ny-fold');
  input.expected = {...input.expected,local:'2026-11-01T01:31'};
  assert.throws(() => decide(input),/differs from the request/);
});

test('reject a changed expected pin or changed image bytes', () => {
  const input = args('apia-skip');
  assert.throws(() => decide({...input,pin:{...pin,sha256:'0'.repeat(64)}}),/Unexpected image/);
  const copy = Uint8Array.from(image);
  copy[copy.length-1] ^= 1;
  assert.throws(() => decide({...input,image:copy}));
});

test('a record for a truncated card cannot justify the full recommendation', () => {
  const input = args('ny-fold');
  input.bundle.receipt.returned[0].end -= 1;
  assert.throws(() => decide(input));
});

test('a mislabeled query is rejected even if the underlying plan is unchanged', () => {
  const input = args('apia-skip');
  input.bundle.receipt.query = 'different';
  assert.throws(() => decide(input));
});
