# Five-minute reviewer walkthrough

1. Run `npm start`, visit http://localhost:3000 and sign in as `officer` and the privately supplied `DEMO_PASSWORD`.
2. The five pending fictional complaints are sorted by priority, then age. Filter by ward or stage and search `SL-1042`.
3. Open `SL-1042`. At triage, enter a team and verification note. Save once to demonstrate history without a stage change. Request assistance, edit the separate suggestion, and append it only if useful. Advance to inspection.
4. Enter a fictional observation and select **சீரமைப்பு நிலுவை** (unresolved). Advance. Completion approval should be disabled. Enter a reason and return for another inspection. The earlier observation remains in history.
5. At inspection, enter new fictional repair-verification observations and select **சீரமைப்பு உறுதி** (repaired). Advance and request a decision-stage suggestion. Edit the reason yourself. Approve and accept the confirmation. The complaint becomes read-only and leaves the pending list.
6. Open the pre-seeded decision case `SL-1040` to try rejection with a reason. A blank reason cannot be submitted.
7. Add a new fictional complaint; it starts at triage. Reload or restart the server to verify persistence.
8. At phone width, select a list card to open its detail view; use the back button to return. Notes typed but not saved remain local drafts for that complaint version.

To demonstrate a real version conflict, open the same complaint in two tabs. Save a change in the first, then save the old form in the second. The second request is rejected instead of silently overwriting the first. Reload the second tab to fetch the latest version; its stale draft is not automatically merged.

Do not describe templates as live AI. The suggestion panel states which mode actually ran.
