# Clockfold

**“Book the 1:30 a.m. pickup in New York on November 1, 2026.”** A calendar agent retrieves the right policy, verifies its receipt and still has to ask a question. Both 05:30 and 06:30 UTC match. An explicit UTC−04:00 picks the first. UTC−05:00 picks the second.

This [Knolo challenge, lane 3](https://github.com/HiveForensics-AI/knolo-core/issues/294) example gives an agent eight small, reproducible cases for resolving civil time. Each has a portable receipt and an independently checked set of UTC candidates. No calendar is read or changed.

## Try the ambiguous request

Node 22 or newer. The first command works without dependencies. Install once from the lockfile for the receipt checks. All subsequent steps run locally.

```sh
node scripts/inspect.mjs ny-fold
npm ci --ignore-scripts --no-audit --no-fund
node scripts/decide.mjs ny-fold
node scripts/decide.mjs ny-fold -240
node scripts/decide.mjs ny-fold -300
npm test
npm run replay
```

| Request | Outcome | Next assistant action |
| --- | --- | --- |
| ny-fold | 05:30Z or 06:30Z | Ask which occurrence |
| ny-fold −240 | 05:30Z | Confirm the first instant |
| ny-fold −300 | 06:30Z | Confirm the second instant |
| ny-fold 0 | Offset conflicts with both | Ask for a correction |
| ny-gap | 02:30 never occurred | Request a different reading |
| ny-gap-end | 03:00 is valid | Confirm 07:00Z |

Run `npm run check` to see every case, including a half-hour fold on Lord Howe Island, a 15-minute gap in Kathmandu and a skipped date in Apia. The [zone sources and independent check](SOURCES.md) include a Python reproduction.

## What gets checked

1. **Receipt integrity.** The [checked-in image](pack/skills.v5), [pin](pack/pin.json), [redacted receipts](pack/receipts) and [raw verify/cite output](pack/outputs.json) travel together. The publisher builds eight generated Markdown cards in a temporary home. The receiver mounts the image over stdio, verifies it, searches for one card per record, fetches the text, checks it against the source, then exports the receipts.
2. **Relevance.** The host chooses a case independently. It checks the expected image pin, replay decision, unique allowed object, exact query term and full card body. Try the [counterexample](test/decision.test.mjs) where a perfectly valid receipt for 03:00 is presented for the skipped 02:30. The receipt verifies. The application refuses that answer.
3. **Intent.** The [resolver](lib/resolve.mjs) subtracts each possible offset from the local reading and keeps an instant only when that offset actually applies. It leaves the choice empty when the reading is missing, ambiguous, inconsistent or outside the rules window. A matching explicit offset may select one instant. The evidence itself cannot supply that preference.

The image is pinned by SHA-256 `e6488d19324f2254b0d021a4e9ec1610ddb878dfbe2dd67cfd6473e4899c335d` and state root `sha256-eefadb784369ac585a5bcab83a7dd0e4dccb7d0fcc07fd89f18c0bc411eebe6c`. Use an independently trusted copy of the pin in a real deployment.

## Inspect a single receipt

```sh
node node_modules/@knolo/cli/bin/knolo.mjs receipt verify pack/receipts/ny-fold.json --pack pack/skills.v5
node node_modules/@knolo/cli/bin/knolo.mjs receipt cite pack/receipts/ny-fold.json --pack pack/skills.v5
```

`npm run verify` compares all eight current CLI outputs with the stored JSON. `npm run replay` also rebuilds the image, checks both pins, then performs eight live MCP searches against the fresh local copy and exports, verifies and cites fresh bundles. The timestamps, receipt IDs and bundle hashes can change. The image bytes and state root must stay fixed. `npm run build` is the authoring command that replaces the local pack. Keep the checked-in version for comparisons.

## Limits and provenance

These are finite teaching fixtures from IANA 2026f. They have minute precision, one or two possible offsets and half-open UTC validity windows. Use a current zone database for real appointments. A receipt checks record integrity and replay. Its presence alone guarantees neither the truth of a rule nor the user's intended time.

The pack uses synthetic examples and original explanatory text. Only the generated skills directory is populated. There is no need for a model key, account, private archive or online publication. Developed and tested with OpenAI Codex. [Apache-2.0](LICENSE).
