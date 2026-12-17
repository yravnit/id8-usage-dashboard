# Service usage — morning brief

A small operations dashboard: 30 days of usage across 8 services, reduced to what an ops lead needs in a 10-minute morning triage. The page answers "what is getting worse?", shows three headline numbers, and breaks usage down per service.

## Run

```bash
npm install   # once
npm run dev   # http://localhost:3000
```

Other scripts: `npm test`, `npm run build`, `npm start`, `npm run lint`, `npm run format`.

Stack: Next.js (App Router, TypeScript), plain CSS custom properties, `@ui-sdk/react` + `@ui-sdk/core`. The API (`GET /api/usage`) and the page read `data/service-usage.json` — no database, environment variables or build-data step. Deployable as-is on Vercel: import the repo, framework preset Next.js, no settings to change.

## What it does

- **Insight callout** — flags a service whose error rate and p95 latency both jump: latest 7 days vs the 7 before, error rate ≥1.5× and ≥0.5 pp higher and p95 ≥1.5×. On this data only `search` qualifies, onset 2026-10-21.
- **Headline numbers** — error rate, median p95 latency, spend for the selected period, each with change vs the preceding equal-length period.
- **Filters** — service picker, date range, and text search (service name or region), all synced to the URL and the API (`?service=&from=&to=&q=`).
- **Copy morning brief** — copies a short plain-text summary for a chat message or ticket.
- **Per-service trend** — expandable row with daily error-rate and p95 sparklines.
- **Dark default + light toggle**, remembered between visits.

## Rough edges in the data, and how they're handled

Cleaning happens in code in `src/lib/usage.ts` (`cleanRows`); the JSON file is never modified.

- **Exact duplicate row** (`payments-api`, 2026-10-12) — removed.
- **Mislabelled row** (2026-10-19, `Payments-API`): the row's requests/p95/cost match `web-gateway`'s usual profile (588k requests, 46 ms, $147) while `web-gateway` is missing that day and `payments-api` already has a normal row. Re-attributed by rule, not by hardcoding: trim/lowercase names; when a row's normalised name already has a row that date and another known service is missing, compare the row with the missing service's median profile and re-attribute only on a clear match; otherwise leave it flagged as unattributed.
- **Null p95** (`media-resize` 2026-10-05, `auth-api` 2026-10-15) — treated as no reading: excluded from latency aggregates, shown as a gap in the trend, never zero-filled. Requests, errors and cost still count.
- **Negative cost** (`search`, 2026-10-09, −$130.28) — kept as a real credit in totals, flagged in the data-quality strip.
- **Name casing** (`Payments-API`) — normalised to lowercase; the data-quality strip under the filters summarises every fix applied.

Unit tests in `src/lib/usage.test.ts` cover each rough edge, the `search` callout, and a synthetic mislabelled row.

## One thing we would change

The insight rule uses fixed thresholds (1.5×) tuned for this dataset. With more history we'd learn per-service baselines (e.g. median absolute deviation over 90 days) and flag on statistical surprise instead, which would catch slow drifts that never cross a fixed multiplier.

## Project notes

`HANDOFF.md` is the ledger: decisions, ticket graph, work log. `AGENTS.md` holds the agent rules.

Linting and formatting: ESLint (`eslint-config-next`) and Prettier (`.prettierrc.json`, 120-col). Run `npm run lint` and `npm run format` before committing.
