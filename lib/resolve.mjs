const MINUTE = 60_000;
const WALL = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;
const UTC = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}Z$/;

function utcMinute(ms) {
  return new Date(ms).toISOString().slice(0, 16) + 'Z';
}

function parseMinute(value, field) {
  const local = field === 'local';
  if (typeof value !== 'string' || !(local ? WALL : UTC).test(value)) {
    throw new TypeError(`${field} must be ${local ? 'YYYY-MM-DDTHH:mm' : 'YYYY-MM-DDTHH:mmZ'}`);
  }
  const year = Number(value.slice(0, 4));
  if (year === 0 || (local && (year < 1900 || year > 2100))) {
    throw new RangeError(`${field} year is out of range`);
  }

  // Treat the wall fields as a coordinate. Never consult the host time zone.
  const iso = local ? value + 'Z' : value;
  const ms = Date.parse(iso);
  // Round-trip to reject normalization such as February 30 and 24:00.
  if (!Number.isFinite(ms) || utcMinute(ms) !== iso) {
    throw new RangeError(`${field} is not a valid calendar minute`);
  }
  return ms;
}

function checkOffset(value, field) {
  if (!Number.isInteger(value) || Math.abs(value) > 14 * 60) {
    throw new RangeError(`${field} must be an integer from -840 to 840 minutes`);
  }
}

/**
 * Resolve a civil minute against a finite UTC rule window [from, until).
 * Offsets are minutes east of UTC. The first is active at the window start.
 * A supplied offset selects a candidate without removing other valid instants.
 */
export function resolveLocal({ local, offsets, transitions, offset, from, until }) {
  const wall = parseMinute(local, 'local');
  const start = parseMinute(from, 'from');
  const end = parseMinute(until, 'until');
  if (start >= end) throw new RangeError('from must precede until');
  if (!Array.isArray(offsets) || offsets.length < 1 || offsets.length > 2) {
    throw new TypeError('offsets must contain one or two offsets');
  }
  for (const value of offsets) checkOffset(value, 'offsets entry');
  if (offsets.length === 2 && offsets[0] === offsets[1]) {
    throw new RangeError('offsets must be distinct');
  }
  if (offset !== undefined) checkOffset(offset, 'offset');
  if (!Array.isArray(transitions)) throw new TypeError('transitions must be an array');

  // Each hypothesis is valid only if the rules at its own UTC instant agree.
  // A missing rule at any hypothesized instant makes the answer incomplete.
  const hypotheses = offsets.map(minutes => ({
    minutes,
    instant: wall - minutes * MINUTE,
    active: offsets[0],
  }));
  let previous = start;
  let active = offsets[0];
  for (const change of transitions) {
    if (change === null || typeof change !== 'object' || Array.isArray(change)) {
      throw new TypeError('each transition must be an object');
    }
    const at = parseMinute(change.at, 'transition.at');
    if (at <= previous || at >= end) {
      throw new RangeError('transitions must be strictly increasing inside the window');
    }
    checkOffset(change.offset, 'transition.offset');
    if (!offsets.includes(change.offset) || change.offset === active) {
      throw new RangeError('a transition must switch to another declared offset');
    }
    previous = at;
    active = change.offset;
    for (const hypothesis of hypotheses) {
      if (hypothesis.instant >= at) hypothesis.active = active;
    }
  }

  const inWindow = h => h.instant >= start && h.instant < end;
  const valid = hypotheses
    .filter(h => inWindow(h) && h.active === h.minutes)
    .sort((a, b) => a.instant - b.instant);
  const candidates = valid.map(h => utcMinute(h.instant));
  if (!hypotheses.every(inWindow)) return { status: 'outside', candidates, selected: null };
  if (!valid.length) return { status: 'gap', candidates, selected: null };
  if (offset === undefined && valid.length > 1) {
    return { status: 'fold', candidates, selected: null };
  }
  const match = offset === undefined ? valid[0] : valid.find(h => h.minutes === offset);
  if (!match) return { status: 'conflict', candidates, selected: null };
  return { status: 'unique', candidates, selected: utcMinute(match.instant) };
}
