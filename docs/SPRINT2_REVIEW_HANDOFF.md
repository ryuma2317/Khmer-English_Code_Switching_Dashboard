# Sprint 2 walkthrough and verification handoff

## Walkthrough

Use the [Sprint 2 integration baseline](https://github.com/ryuma2317/Khmer-English_Code_Switching_Dashboard/commit/ea957d1ebcdd6e3f6b1dff0b0e547749e4f40d99). From `sprint1_work/dashboard`, run `npm ci` and `npm run dev -- --port 3132`. Open `http://localhost:3132/import` in a fresh browser profile so the demonstration starts with an empty workspace.

1. Choose **Preview native example**. The bundled synthetic example shows four recordings, two with explicit approval, and 30 approved seconds with known duration. One approved record has unknown duration. A submitted transcript contributes no approved time.
2. Cancel the preview and check the saved recording count. Preview it again, confirm, then reload. Check that all four recordings and the saved batch persist.
3. Upload `fixtures/malformed/manifest_one_broken_line.jsonl` with the native source selected and a separate synthetic project ID. Expect four valid recordings and one error on line 3. Check that confirmation requires acknowledgement. Cancel to keep the existing demonstration snapshot.
4. Ask LaiE and Sreynuth whether provenance, coverage, project context, and unknown duration are visible enough to use. Capture their feedback and any backlog changes in PM-22 and PM-27.

## Real export verification

For PM-54 and PM-63, use a permitted anonymized native export in a fresh profile. Record the export type, source version, coverage and project context. Hash the file with `Get-FileHash -Algorithm SHA256 -LiteralPath <path>`. Independently tally source rows, unique valid IDs, duplicates, rejected rows, known-duration records and seconds, and approved records with known seconds. Record a few representative anonymized IDs and any unavailable fields. Confirm the eligible rows, reload, and compare the preview and saved results with the independent tally. Record each discrepancy with the affected anonymized ID and steps to reproduce it.

The project owner confirmed a target of 10 hours of approved annotated audio per member. Measure recording duration once and retain unknown values. Keep questions about eligibility and contributor attribution in PM-77 for client-user confirmation.

## Planning and retrospectives

PM-46 records the five-person baseline of 55 gross hours per week. About 200 minutes of Scrum events per person leaves 38.3 hours across the team. Reserving 20% of that balance leaves 30.7 hours, so the plan budgets about 30 task-hours per week and 60 across two weeks. The 4 December product-readiness target and the unconfirmed 7–14 December presentation window are recorded. Use the approved PM-12 Definition of Done and the existing Jira owner assignments to review availability and scope with the team.

For PM-53 and PM-65, capture the actual discussion, the outcome of any previous action, and an agreed improvement with an owner and follow-up date. One proposal for discussion is to confirm a permitted sample owner and delivery date before committing to a sprint that depends on real-data reconciliation. For PM-94, record the team's decision on availability, scope, peer review, carryover and when archived work may be reused.
