# HANDOFF

**State:** Done. T1–T8 complete; code pushed to the public repo below.

## Decisions

| # | Decision | Choice |
|---|---|---|
| D1 | Stack | Next.js (App Router, TypeScript), plain CSS custom properties, `@ui-sdk/react` + `@ui-sdk/core`, Modern Web Guidance |
| D2 | Repo skills | `ui-sdk`, `modern-web-guidance` only (`skills-lock.json`) |
| D3 | Raw input | `data/service-usage.json`, byte-identical to the supplied file, read-only |
| D4 | Page job | Triage: what is degrading first, then headline health numbers and a per-service breakdown |
| D6 | Mislabelled row (2026-10-19 `Payments-API`) | Re-attribute to `web-gateway` and show a data-quality note. Rule-based, not hardcoded: drop exact duplicates; trim and lowercase names; when a row's normalised name already has a row that date and another known service is missing that date, compare the row's requests, p95 and cost with the missing service's median profile and re-attribute only on a clear match; otherwise leave it unattributed and flagged |
| D7 | Extras | Data-quality strip; Copy morning brief button; shareable URL filter state; expandable per-service trend |
| D8 | Negative cost (`search`, 2026-10-09, −$130.28) | Keep as a real credit in totals, exactly as recorded; flag it in the data-quality strip |
| D9 | Null `p95_ms` (`media-resize` 2026-10-05, `auth-api` 2026-10-15) | Treat as no reading: exclude from latency aggregates, show a gap in the trend, never zero-fill. Requests, errors and cost for those rows still count |
| D10 | Headline numbers | Error rate (errors ÷ requests), latency (median of daily p95 readings), spend (total cost) for the selected period. Each shows change vs the preceding equal-length period when one exists. Per-service rows carry a worsening/steady badge from the D11 rule |
| D11 | Automatic call-out rule | Per service, compare the latest 7 days with the 7 before. Flag when error rate is ≥1.5× and ≥0.5 percentage points higher AND p95 is ≥1.5× higher. Also report the onset: first day of the sustained run walking back from the end while p95 stays above 1.25× the service's median. Expected on this data: `search` only, onset 2026-10-21 |
| D12 | Filter scope | Core slice: service picker (All services + 8 names) synced to the URL. Next slice: date range (presets + from/to) and text search over service name or region, synced to the URL |
| D13 | Run command | `npm install` once, then `npm run dev` on http://localhost:3000. API reads the JSON on the server; no database or build-data step |
| D14 | Colour mode | Dark by default with a light toggle that remembers the choice; both themes polished and contrast-checked |
| D15 | Repository | Public `yravnit/id8-usage-dashboard`; one commit per ticket with the ticket ID in the subject; push after T7 verification |

## Open questions

None.

## Data notes

- 241 rows, keys `date, service, region, requests, errors, p95_ms, cost_usd`; 30 dates (2026-10-01 to 2026-10-30); 8 real services, one region each.
- Exact duplicate: `payments-api`, 2026-10-12.
- Mislabel: on 2026-10-19 `web-gateway` is absent and a `Payments-API` row sits in the last slot: 588,035 requests, p95 46 ms, $147.03. `web-gateway` normally runs 350k–680k requests, p95 42–47 ms, $87–165; `payments-api` runs 54k–99k, p95 162–203 ms, $53–101 and already has a normal row that day.
- Null `p95_ms`: `media-resize` 2026-10-05, `auth-api` 2026-10-15.
- Negative `cost_usd`: `search` 2026-10-09, −130.28 (neighbours $70–145).
- `search` degrades from 2026-10-21: error rate 0.43–0.77% and p95 221–272 ms through 10-20, then 0.99% / 335 ms on 10-21, 1.28% / 598 ms on 10-23, 3.59% / 1389 ms on 10-30. Requests and spend flat.
- `reports` is steadily slow (p95 ~850–1020 ms) and low volume.

## Tickets

| ID | Ticket | Blocked by | Unblocks | Status | Done when |
|---|---|---|---|---|---|
| T1 | [blocker] Scaffold Next.js + TS app, install `@ui-sdk/react` and `@ui-sdk/core`, scripts (`dev`, `build`, `test`), copy verified skills + raw data | — | T2–T8 | done | `npm run dev` serves a placeholder; `npm run build` passes |
| T2 | [blocker] `src/lib/usage.ts`: rule-based cleaning (D6), null p95, cost policy, aggregation, period deltas, insight rule, quality notes; unit tests incl. synthetic rows | T1 | T3, T5 | done | `npm test` covers every rough edge above, the `search` callout, and a made-up mislabelled row |
| T3 | [blocker] `GET /api/usage`: cleaned rows, summary, insights, quality notes; accepts `service`, `from`, `to`, `q` | T1, T2 | T4, T6 | done | Correct JSON for no filter, one service, and bad params |
| T4 | [blocker] Core slice — morning screen: insight callout, KPI trio, service filter, per-service breakdown, data-quality strip, Copy morning brief; wired to API | T3 | T5, T6, T7 | done | Real data in browser; filter changes numbers and URL; brief copies; 320–1280px pass |
| T5 | Stretch slice — date range + text search, URL state for all filters | T4 | T7 | done | Filters round-trip through API and URL; covered by a test |
| T6 | Stretch slice — expandable per-service trend (daily error rate and p95) | T4 | T7 | done | Expanding a row shows its daily series matching the data layer; covered by a test |
| T7 | [blocker] Polish + verification: loading/empty/error states, keyboard and a11y, MWG cross-check, browser screenshots | T4, T5, T6 | T8 | done | Checklist in log with evidence; clean console |
| T8 | README, final HANDOFF, public GitHub repo, commit per ticket | T7 | — | done | Public URL opens; README steps work from a clean clone |

## Work log

| Date | Ticket | Change | Verified |
|---|---|---|---|
| 2026-12-17 | — | Installed `ui-sdk`, `modern-web-guidance` in `.agents/skills/`; added `skills-lock.json`; copied raw data to `data/service-usage.json` | Source hash matches; 2 skill dirs present |
| 2026-12-17 | — | Profiled data file; recorded data notes, decisions D1–15, ticket graph | Reviewed against brief; no open questions |
| 2026-12-17 | T1–T6 | Next.js 16.5.3 scaffold; `usage.ts` cleaning/aggregation/insight; `GET /api/usage`; morning screen with filters, quality strip, copy brief, trends; dark-default + light toggle | `npm test` 10/10 pass; `npx tsc --noEmit` clean; `npm run build` pass; dev server: `/` 200, `/api/usage` 200 (240 rows, `search` insight) |
| 2026-12-17 | T7 | Browser pass: screenshots at 320/390/768/1280px (dark + light); service/search/date filters, trend expand, reset exercised via CDP; keyboard Tab shows 2px solid focus outline; mono numerals switched to system stack (Geist Mono rendered spaced digits); table header cells left-aligned; D5 row removed | Console clean except favicon 404 (fixed with `icon.svg`); `npm test` 10/10; `npm run build` pass |
| 2026-12-17 | T8 | README written (run steps, rough edges + handling, one thing to change); per-ticket commits T1–T4; T5/T6 landed inside the T4 slice files | git log T1 f273c8f, T2 5560863, T3 2332465, T4 8458118 |
| 2026-12-17 | T8 | Public repo created and pushed; `gh repo view` confirms PUBLIC, default branch `main` | https://github.com/yravnit/id8-usage-dashboard |
