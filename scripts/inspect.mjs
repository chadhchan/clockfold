import { cases, brief } from '../lib/cases.mjs';
import { resolveLocal } from '../lib/resolve.mjs';

const [id, choice, ...extra] = process.argv.slice(2);
const rows = id ? cases.filter(row => row.id === id) : cases;
if (!rows.length || extra.length || (choice !== undefined && !/^[+-]?\d+$/.test(choice))) {
  console.error('Usage: node scripts/inspect.mjs [case-id [offset-in-minutes]]');
  process.exitCode = 2;
} else {
  for (const row of rows) {
    const offset = choice === undefined ? undefined : Number(choice);
    const result = resolveLocal({ ...row, offset });
    console.log(row.id, row.zone, row.local, '=>', result.status, result.candidates.join(' / '));
    console.log(' ', brief(row, result));
  }
}
