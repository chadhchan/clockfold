import assert from 'node:assert/strict';
import { verifyKnoloReceiptBundleV1, openKnowledgeImageV5 } from '@knolo/core';
import { resolveLocal } from './resolve.mjs';
import { card, key } from './cases.mjs';

// 'expected' comes from the host's request, never from the supplied bundle.
export function decide({ expected, image, pin, bundle, offset }) {
  const proof = verifyKnoloReceiptBundleV1(bundle, image);
  assert.equal(proof.byteSha256, pin.sha256, 'Unexpected image bytes');
  assert.equal(proof.stateRoot, pin.stateRoot, 'Unexpected rules edition');
  assert.equal(proof.integrity, 'record-and-replay');
  assert.equal(proof.decision, 'allow');
  assert.equal(proof.principal, 'box:reader');
  const {queryResult, authorization} = bundle.receipt;
  assert.deepEqual(queryResult.plan.textQuery.terms, [{ text:key(expected), phrase:false }],
    'This receipt answers a different request');
  assert.equal(bundle.receipt.query, key(expected), 'Unexpected raw query');
  const allowed = authorization.allowedHits;
  assert.equal(allowed.length, 1, 'Expected a single authorized match');
  assert.deepEqual(queryResult.hits, allowed);
  const entry = openKnowledgeImageV5(image).getObject(allowed[0].objectId);
  assert.equal(entry?.kind, 'chunk');
  assert.deepEqual(bundle.receipt.returned, [{objectId:entry.id, start:0, end:entry.bytes.length}],
    'The whole matching card must have been returned');
  const text = new TextDecoder().decode(entry.bytes);
  assert.equal(text.slice(text.indexOf('\n\n') + 2).trim(), card(expected).trim(),
    'The retrieved rule or local reading differs from the request');
  // An explicit offset is a separate user input, never inferred from rank or hit order.
  const answer = resolveLocal({ ...expected, offset });
  return { caseId:expected.id, zone:expected.zone, local:expected.local, offset:offset ?? null,
    ...answer, action:answer.selected ? 'confirm' : 'ask',
    evidence: {receiptId:proof.receiptId, objectId:entry.id, stateRoot:proof.stateRoot} };
}
