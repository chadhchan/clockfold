import { readFileSync } from 'node:fs';
import { resolveLocal } from './resolve.mjs';

export const cases = JSON.parse(readFileSync(new URL('../data/cases.json', import.meta.url), 'utf8'));

export function key(row) {
  return 'clockfold' + row.id.replaceAll('-', '') + 'case';
}

export function brief(row, result) {
  switch (result.status) {
    case 'fold': return 'Ask which occurrence the user intended. Offer both UTC instants and wait for an explicit offset.';
    case 'gap': return 'Ask for a replacement local time. Never silently normalize forward.';
    case 'conflict': return 'The supplied offset is inconsistent. Confirm the zone, date and offset together.';
    case 'outside': return 'This evidence window is incomplete. Load more rules before deciding.';
    case 'unique': return 'One instant matches. Echo ' + result.selected + ' with the local time and zone for confirmation.';
    default: throw new Error('Unknown classification for ' + row.id);
  }
}

// A marker identifies the exact case, even when the same region occurs twice.
export function card(row) {
  const result = resolveLocal(row);
  const change = row.transitions[0];
  return [
    key(row) + ' | ' + row.zone + ' | ' + row.local + ' | ' + result.status,
    brief(row, result),
    'UTC matches: ' + (result.candidates.join(', ') || 'none') + '.',
    'UTC window [' + row.from + ', ' + row.until + '). Minutes east of UTC: ' +
      row.offsets[0] + ' before ' + change.at + ', ' + change.offset + ' from that instant onward.',
    'Rule: subtract each offset from the local reading. Keep only those instants at which that offset applies.',
    'Source: IANA tzdb 2026f. Synthetic input. This receipt alone cannot determine intent.',
  ].join('\n') + '\n';
}
