# Verification record — 7 December 2026

## Automated checks

Environment: Windows, Node.js 22.23.4. `npm test`: **7 passed, 0 failed**. `npm run check`: passed.

- Triage → inspection → approval, with timestamped event snapshots.
- Rejection of skipped stages, blank notes, missing team, stale version; failed writes do not add audit events.
- Unresolved repair blocks completion approval; return clears active inspection while preserving old evidence in history.
- Rejection requires a reason and has a distinct terminal status.
- New complaint validates ward and survives SQLite close/reopen.
- Suggestions at all three stages are read-only; tested template, successful mocked provider, and provider failure paths.
- HTTP login/logout, protected routes, cookie flags, cross-origin POST rejection, conflict response and Tamil assets.

## Browser checks

- Chrome: signed in, reviewed queue and complaint detail.
- Mobile viewport verified at **390 CSS pixels**; document scroll width 360px, no horizontal overflow.
- Selected complaint, typed Tamil triage note/team, advanced to inspection and observed the new history entry.
- Reload preserved the stored transition.
- Visually inspected Tamil mobile complaint detail, stage indicator, wrapped text and touch controls.
- Requested assistance; observed the explicit rule-based fallback label.
- Edited the suggestion and appended it to the local note; the UI explicitly reported that it was not yet saved to the server.
- Added `translate="no"` and a no-translation meta hint after the browser automatically translated the Tamil UI. Reload confirmed the Tamil title and text.

## Limitations of validation

The configured live provider request failed; **a successful real OpenAI response was not verified**. The production provider integration is implemented, and its success parsing was tested with a mock response. No credential value was logged or stored in the repository. Browser interaction verified the triage transition and suggestion editing; final approval/rejection/return paths were verified by automated domain/API tests, not all repeated manually in the browser.

No public deployment or Docker run was tested. No real field workers participated, and the Tamil wording has not been independently reviewed. No load test, assistive-technology audit, or penetration test was performed.

## Follow-up AI diagnosis

Real Tamil requests at all three stages returned HTTP 429 quota exhaustion, each using explicitly labelled fallback and leaving case/history unchanged. Added regression tests for safe diagnostics, incomplete output rejection, authenticated officer-only status mutation, and fresh production password enforcement.

## Final rerun — 10 December 2026

`npm test`: 10 passed, 0 failed. `npm run check`: passed. Three real stage calls again returned `quota_exhausted` (HTTP 429), all using template fallback. No case/history changes. GitHub authentication is now valid. No remote push/deploy was performed.
