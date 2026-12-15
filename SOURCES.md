# Where the clock readings come from

The eight inputs in [cases.json](data/cases.json) are synthetic local times chosen to exercise six civil time changes. The rules come from the [IANA Time Zone Database, release 2026f](https://data.iana.org/time-zones/tzdb-2026f/). The database records the best available history and predictions for each region. Each example covers four days at minute resolution. Check a current database before using these rules outside the examples.

## Evidence by region

| IANA zone and source | Transition in UTC | Last local minute before | First local minute after | Offset change |
| --- | --- | --- | --- | --- |
| [America/New_York, US rules](https://data.iana.org/time-zones/tzdb-2026f/northamerica) | 2026-03-08 07:00 | Mar 8 01:59 | Mar 8 03:00 | −05:00 → −04:00 |
| [America/New_York, US rules](https://data.iana.org/time-zones/tzdb-2026f/northamerica) | 2026-11-01 06:00 | Nov 1 01:59 | Nov 1 01:00 | −04:00 → −05:00 |
| [Australia/Lord_Howe, LH rules](https://data.iana.org/time-zones/tzdb-2026f/australasia) | 2026-04-04 15:00 | Apr 5 01:59 | Apr 5 01:30 | +11:00 → +10:30 |
| [Australia/Lord_Howe, LH rules](https://data.iana.org/time-zones/tzdb-2026f/australasia) | 2026-10-03 15:30 | Oct 4 01:59 | Oct 4 02:30 | +10:30 → +11:00 |
| [Pacific/Apia, WS rules and zone boundary](https://data.iana.org/time-zones/tzdb-2026f/australasia) | 2011-12-30 10:00 | Dec 29 23:59 | Dec 31 00:00 | −10:00 → +14:00 |
| [Asia/Kathmandu, zone boundary](https://data.iana.org/time-zones/tzdb-2026f/asia) | 1985-12-31 18:30 | Dec 31 23:59 | Jan 1 00:15 | +05:30 → +05:45 |

Apia's base offset changed from −11 to +13 hours while the one-hour daylight adjustment was active. Friday, December 30, 2011 disappeared from its local calendar. At 00:30 on December 31 in Apia, the UTC date was still December 30. That reading has exactly one match. New York's 03:00 in March tests the first valid minute after the jump.

## Independent check

On 2026-12-15, Python 3.9.6 with `zoneinfo` and system tzdb 2026f produced the fixtures. A separate sweep using Node.js 24.17.0 `Intl.DateTimeFormat` with tzdb 2026b agreed on every offset sequence, transition instant and candidate list across the eight windows. Both readers use IANA data. The different engines check the conversion and indexing logic.

To reproduce the Python check, run this from the repository root on Python 3.9 or newer with IANA zone data available. It visits UTC minutes in order and records every matching local reading, so it needs no policy for choosing between duplicate wall times.

```sh
python3 - <<'PY'
import json
from datetime import datetime, timedelta
from pathlib import Path
from zoneinfo import ZoneInfo

for case in json.loads(Path("data/cases.json").read_text()):
    zone = ZoneInfo(case["zone"])
    t = datetime.fromisoformat(case["from"].replace("Z", "+00:00"))
    stop = datetime.fromisoformat(case["until"].replace("Z", "+00:00"))
    offsets, changes, hits = [], [], []
    while t < stop:
        wall = t.astimezone(zone)
        stamp = t.strftime("%Y-%m-%dT%H:%MZ")
        offset = int(wall.utcoffset().total_seconds() // 60)
        if not offsets or offsets[-1] != offset:
            if offsets:
                changes.append({"at": stamp, "offset": offset})
            offsets.append(offset)
        if wall.strftime("%Y-%m-%dT%H:%M") == case["local"]:
            hits.append(stamp)
        t += timedelta(minutes=1)
    expected = {
        "status": ["gap", "unique", "fold"][len(hits)],
        "candidates": hits,
        "selected": hits[0] if len(hits) == 1 else None,
    }
    assert offsets == case["offsets"], case["id"]
    assert changes == case["transitions"], case["id"]
    assert expected == case["expected"], case["id"]
    print(case["id"], expected["status"], hits)
PY
```

The window includes `from` and excludes `until`. Signed offsets are minutes east of UTC, with the first entry active at `from`. A new offset applies at the exact transition minute. The selected instant stays empty when the local time has zero or multiple matches.
