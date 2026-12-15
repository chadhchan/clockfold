import { readFileSync } from 'node:fs';
import { cases } from '../lib/cases.mjs';
import { decide } from '../lib/decision.mjs';

const [id,minutes,...rest] = process.argv.slice(2);
const expected = cases.find(x => x.id === id);
if (!expected || rest.length || (minutes !== undefined && !/^[+-]?\d+$/.test(minutes))) {
  console.error('Usage: node scripts/decide.mjs case-id [explicit-offset-in-minutes]');
  process.exitCode = 2;
} else {
  const read = name => readFileSync(new URL('../pack/'+name,import.meta.url));
  const answer = decide({expected, image:read('skills.v5'),pin:JSON.parse(read('pin.json')),
    bundle:JSON.parse(read('receipts/'+expected.id+'.json')),
    offset:minutes === undefined ? undefined : Number(minutes)});
  console.log(JSON.stringify(answer,null,2));
}
