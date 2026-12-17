# AGENTS.md

Read `HANDOFF.md` before any work. These rules apply to every agent, every session.

## HANDOFF.md

- `HANDOFF.md` is the project ledger: state, decisions, open questions, tickets, work log.
- Read it first. It outranks memory and chat history.
- Update it after every unit of work, including doc and config changes:
  - ticket status: `todo`, `doing`, `blocked`, `done`
  - one work-log row: date, ticket, change, verification (command + result)
  - decisions and open questions when they change
- Work is not finished while `HANDOFF.md` is stale.
- It is public: no secrets, tokens, personal notes or employer details.

## Vertical slices

- Every slice runs end to end: data → API → UI → verified in the running app. No layer-only tickets.
- Each slice leaves `npm run dev` working, `npm test` green and `npm run build` passing.
- Ship the smallest slice a person can judge. Stretches wait until the core slice is committed.

## Tickets and blockers

- All work lives in the ticket table in `HANDOFF.md`. No ticket, no code.
- Columns: `ID | Ticket | Blocked by | Unblocks | Status | Done when`.
- `[blocker]` tickets gate others and go first, in the smallest form that unblocks their dependents.
- A ticket with an unfinished blocker stays `blocked`. When a blocker closes, update its dependents in the same edit.
- One `doing` ticket at a time unless told otherwise.
- `done` requires the Done-when check to have run and passed; evidence goes in the work log.
- New work found mid-slice: add a ticket and its blockers before fixing.
- Commit per ticket: `T4: <subject>`.

## Stack

- Next.js (App Router, TypeScript), plain CSS custom properties. No other UI or CSS framework.
- ui-sdk: read `.agents/skills/ui-sdk/SKILL.md` and `node_modules/@ui-sdk/react/docs/llms.txt` first. Import from component entries, never the package root. `@layer ui-sdk;` is the first line of the global stylesheet.
- Modern Web Guidance: before HTML, CSS or client JS work, run `npx -y modern-web-guidance@latest search "<query>"` then `retrieve "<id>"`; log the guide IDs.
- `data/service-usage.json` is read-only raw input. Cleaning happens in code, with tests.

## Checks

- `npm test` and `npm run build` pass before `done`.
- UI work is checked in a real browser at 320, 390, 768 and 1280px, with a keyboard-only pass and a clean console. Record it.

## Submission

- Public repo. No secrets, no `.env`, no employer code.
- README: one-command run, rough edges and how they are handled, one thing we would change.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
