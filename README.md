# ஒளி (Oli) — Chennai streetlight complaint workflow

A Tamil-first, mobile-friendly take-home project for Greater Chennai Corporation ward officers. **All complaints, locations, pole identifiers and officers are fictional. This is not an official GCC application or a live complaint channel.**

## Run locally

Requires **Node.js 22.13 or newer** with `node:sqlite`. Tested on Node 22.23.4 on Windows. No npm dependencies or build step are needed.

```powershell
cd "$env:USERPROFILE\OneDrive\Desktop\Projects\kenpath-streetlight"
npm.cmd start
```

Alternatively, double-click `START.cmd`. Open http://localhost:3000.

| Demo login | Value |
| --- | --- |
| Username | `officer` |
| Password | Prepared local `DEMO_PASSWORD` in ignored `.env`; shared privately with reviewers |

The database is created automatically at `data/streetlight.sqlite` and seeded only when empty. Restarting preserves complaints and history. Node 22 emits an experimental SQLite warning; this does not prevent operation. Sessions are in memory, so restarting requires signing in again.

For a fresh clone, copy `.env.example` to `.env` and set a unique `DEMO_PASSWORD` of at least 20 characters before running. No password is included in source. `npm start` loads it; values already in the process environment take precedence. Keep `.env` private. No API key is bundled or required for the workflow.

## Problem and users

A broken light may need an accurate location, a field visit, repair verification, and an officer's decision. A queue alone does not show what was checked or why a complaint was closed. Oli gives a ward officer one pending queue and a short record of each handoff, in Tamil, with large touch targets suitable for field use.

GCC's [complaints page](https://chennaicorporation.gov.in/gcc/complaints/) lists non-burning streetlights. Its [public grievance portal](https://erp.chennaicorporation.gov.in/pgr/) supports complaint registration and status lookup, including the 1913 channel. Its [Electrical Department page](https://www.chennaicorporation.gov.in/departments/electrical/index.htm) describes streetlight maintenance responsibilities and zonal complaint contacts. These sources establish the service context; **they do not establish this exact internal workflow or a ward officer's formal closure authority**. The three-stage flow is the assignment's design choice and would need validation with GCC staff before real use. Sources checked 7 December 2026.

## Workflow

| Stage | Officer input | Result of advancing | Assistance added after core workflow |
| --- | --- | --- | --- |
| முதற்கட்ட ஆய்வு / Triage | Location/pole verification note, priority, responsible team | Field inspection | Verification checklist and priority considerations |
| கள ஆய்வு / Field inspection | Observations and explicit result: repaired, unresolved, or pole/location not found | Officer decision | Questions to check on site; no invented inspection findings |
| அதிகாரி முடிவு / Officer decision | Written reason | Approve repair completion, reject complaint, or return for another inspection | Summary of saved evidence and missing information |

Approval means **repair completion**, not authorization to perform electrical work. It is blocked unless the recorded inspection result is `repaired`. Rejection requires a reason. Return requires a reason, moves to inspection, and clears the old inspection from the active record so it must be performed again. The previous evidence remains in history. Completed decisions are read-only in this demo.

Saving a note does not advance a complaint. Every accepted save, transition and decision creates a timestamped history entry in the same transaction as the complaint update. Stale writes are rejected with HTTP 409. No client can bypass the server's stage rules.

The queue sorts high-priority complaints first, then oldest. It supports stage/status, ward and text filters; counts are global, not filter-dependent. Age is elapsed time, **not an official SLA**. Seeded timestamps are relative to first launch.

## AI and human control

Current verification: all three real stage requests returned HTTP 429 (exhausted API credit), so no live generation has been verified. Safe diagnostic codes now distinguish quota from authentication/network failures. Credential expiry is unverified.

Set `OPENAI_API_KEY` on the server to enable the OpenAI Responses API. The model is configurable via `OPENAI_MODEL` (default `gpt-4.1-mini`). Only the selected fictional complaint and saved stage records are sent when the officer presses the assistance button. Requests use `store: false`; this is not a claim of zero provider retention. API keys never reach the browser.

The generated text appears in a separate editable box. The officer can edit, discard or append it to the note. It does **not** set priority, mark a repair as complete, advance stages or make a decision. Appending is still a local draft; the officer must save it. The AI module has no database or action tools. Prompts treat complaint text as untrusted evidence and prohibit invented findings, official rules and electrical repair instructions. These prompts reduce risk; they do not guarantee factual correctness.

Without a key, or after provider error/timeout/empty output, an explicitly labelled **rule-based demo template** appears. It is not presented as live AI. The workflow remains fully usable. Requests are limited to 30 per session per hour, use a 20-second timeout and cap returned text. This is a demo limit, not a complete production cost-control system.

## Technical decisions

- **Node HTTP + vanilla JavaScript/CSS:** one deployable process, no frontend build or third-party runtime dependencies. Small enough for a reviewer to inspect. A larger team product would use a routing framework and component architecture.
- **SQLite:** durable local data, atomic updates, ordered audit records and easy setup. Appropriate for one small demo instance; not a horizontally scaled deployment. Built-in `node:sqlite` is experimental in Node 22.
- **Server validation:** whitelisted actions, validated notes/wards/results, version checks and transactional history. History is append-only through this application, not cryptographically tamper-proof against a database administrator.
- **Demo authentication:** HttpOnly/SameSite session cookies, timing-safe password comparison, login throttling, origin checks and a restrictive Content Security Policy. A fresh demo password is supplied through the environment and shared privately with reviewers; the UI does not reveal it. Startup rejects missing or short passwords. No production identity or per-ward access control is implied.
- **Tamil and mobile layout:** Tamil labels and errors, system Tamil fonts, labelled fields, keyboard focus states, minimum 46px controls, and separate list/detail views on narrow screens. No external font request is needed.
- **Draft protection:** notes are saved locally by complaint/version as the officer types, then removed on successful save. This is not offline synchronization: the initial load and server saves require a connection. Browser storage can be cleared and is not suitable for sensitive real complaint data.

## Measuring impact

Before a field pilot, validate terminology, repair-verification evidence and officer permissions with ward and Electrical Department staff. Compare a baseline week with a matched pilot across similar complaint types and volumes. Proposed measures (targets, not measured results):

| Metric | Measurement | Pilot hypothesis |
| --- | --- | --- |
| Officer handling time | Observe active minutes per complaint, excluding repair travel/time | Median falls by 20% |
| Missing-information returns | Returned cases / cases reviewed | Falls by 15% relative to baseline |
| Decision completeness | Sample decisions with traceable observations and written reason | At least 95% |
| Wrong or premature closure | Independent sample of closure decisions, plus reopened cases | Must not increase |
| AI usefulness | Officer rating plus accepted/edited/discarded suggestions in a research pilot | Helpful in at least 60% of requests |
| Tamil usability | Task completion and observed errors with five field workers | At least four finish unaided |

The hypothesis is that fewer context switches and explicit missing fields reduce handling time. Faster closure alone is not success. The current app has timestamps and history, but does not instrument active handling time, reopening or AI acceptance analytics; those need a separate pilot design.

## Verify

```powershell
npm.cmd test
npm.cmd run check
```

Tests exercise the full workflow, invalid transitions, stale versions, required reasons, return semantics, SQLite persistence, authentication, CSRF-origin rejection and AI fallback/provider behavior. See `VALIDATION.md` for the actual verification record and `WALKTHROUGH.md` for a reviewer scenario.

## Files

```text
server.js             HTTP API, sessions, input boundaries, static serving
lib/store.js          SQLite, seed data, workflow invariants and history
lib/ai.js             Read-only AI generation and labelled fallback
public/               Tamil interface and responsive styles
test/                 Node test runner tests
Dockerfile            Single-instance container deployment
DEPLOYMENT.md         Hosting and submission checklist
```

## Scope limits

No GCC integration, real personal data, GIS verification, photo uploads, notifications, staff RBAC, citizen portal, automated dispatch, official SLA engine or electrical repair instructions. A field observation is an officer-entered note, not independently verified proof. The same demo officer handles all stages. There is no production backup/retention policy or independent audit store. Native Tamil-speaker field review is still needed before operational use.

This project was built with AI coding assistance. The candidate should review the implementation, validate the Tamil wording, and be ready to explain the tradeoffs before submitting.
