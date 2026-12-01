# PM-71 Results: Repeated, Updated, Partial and Conflicting Snapshots

Parent: PM-25 (Safe Repeated Imports & Task Deduplication Engine)
Branch: `test/PM-71-snapshot-sequences`
Date: 2026-11-30

## Scope

Snapshots are imported in sequence through the real engine (`previewImport` then `applyPreview`
in `sprint1_work/dashboard/src/lib/workspace.ts`). Nothing is mocked. Each test checks the
record count and known seconds against hand-written expected values. Unknown durations count
as 0 seconds and are tracked separately as "missing".

- Tests: `sprint1_work/dashboard/tests/snapshot-sequences.test.ts`
- New fixtures: `sprint1_work/dashboard/tests/fixtures/pm71/`
- The existing `fixtures/synthetic_edge_cases.json` was not modified; it is used as regression input.
- The engine was not modified.

How records are identified:

| Source | Record key | Revision field | ID type |
|---|---|---|---|
| Label Studio | `["label-studio", project, task id]` | task `updated_at` | numeric source ID, stored as a string |
| Speech Platform (native) | `["speech-platform", project_id, job id]` | `job.annotation_modified_at` (falls back to `job.updated_at`) | string, kept exactly (`"007"` stays `"007"`) |

### Fixtures

Label Studio (project 42):

| Fixture | Task 101 | Task 102 | Task 103 | Task 104 |
|---|---|---|---|---|
| `base.json` | 60 s, rev 2026-11-01 09:00 | 90 s, rev 11-01 | unknown, rev 11-01 | – |
| `updated.json` | 75 s, rev 2026-11-02 09:00 | same as base | same as base | – |
| `partial.json` | – | same as base | – | 30 s, rev 11-01 |
| `stale.json` | 999 s, rev 2026-10-30 09:00 | – | – | – |
| `conflict.json` | 80 s, rev 2026-11-01 09:00 (same revision as base) | – | – | – |
| `conflict_in_file.json` | two rows: 60 s and 80 s, both rev 11-01 09:00 | 90 s, rev 11-01 | – | – |

Speech Platform annotation responses (project `pm71-native`, revision = `annotation_modified_at`):

| Fixture | `rec-a` | `007` | `rec-c` |
|---|---|---|---|
| `native_base.json` | 30 s, rev 2026-11-01 09:00 | 45 s, rev 11-01 | unknown, rev 11-01 |
| `native_updated.json` | 40 s, rev 2026-11-02 09:00 | same as base | same as base |
| `native_stale.json` | 999 s, rev 2026-10-30 09:00 | – | – |

## Results

### Label Studio sequence

| # | Scenario | Sequence | Expected | Actual | Result |
|---|---|---|---|---|---|
| 0 | Baseline | base | 3 records, 150 s, 1 missing duration | Same | PASS |
| 1 | Repeated | base → base | 3 records, 150 s; batch: 0 added, 3 unchanged; records identical | Same | PASS |
| 2 | Updated | base → updated | 3 records, 165 s; batch: 1 updated, 2 unchanged; task 101 = 75 s with the 60 s version in history; 102 and 103 unchanged | Same | PASS |
| 3 | Partial | base → partial | 4 records (101–104), 180 s; batch: 1 added, 1 unchanged; omitted 101 and 103 kept unchanged | Same | PASS |
| 4a | Stale (single row) | base → updated → stale | 3 records, 165 s; batch: 1 stale, flagged; task 101 stays 75 s at rev 11-02 | Same | PASS |
| 4b | Stale (full older snapshot) | updated → base | 3 records, 165 s; batch: 1 stale, 2 unchanged; task 101 stays 75 s | Same | PASS |
| 5a | Conflict: flagged, not silently applied | base → conflict | 3 records, 150 s; batch: 1 conflict, flagged in issues; task 101 not replaced (stays 60 s) | Same | PASS |
| 5b | Conflict: both kept as evidence | base → conflict | Task 101 evidence (raw + history) holds both the 60 s and the 80 s version | Only 60 s; the 80 s version is discarded | **FAIL** |

### Native Speech Platform sequence

| # | Scenario | Sequence | Expected | Actual | Result |
|---|---|---|---|---|---|
| N0 | Baseline, string IDs | native_base | 3 records, 75 s, 1 missing; IDs `007`, `rec-a`, `rec-c` kept as strings | Same | PASS |
| N1 | Repeated | native_base → native_base | 3 records, 75 s; batch: 0 added, 3 unchanged; records identical | Same | PASS |
| N2 | Updated | native_base → native_updated | 3 records, 85 s; batch: 1 updated, 2 unchanged; `rec-a` = 40 s at rev 11-02 with the 30 s version in history; `007` and `rec-c` unchanged | Same | PASS |
| N4a | Stale (single row) | native_base → native_updated → native_stale | 3 records, 85 s; batch: 1 stale, flagged; `rec-a` stays 40 s at rev 11-02 | Same | PASS |
| N4b | Stale (full older snapshot) | native_updated → native_base | 3 records, 85 s; batch: 1 stale, 2 unchanged; `rec-a` stays 40 s | Same | PASS |
| NX | Native and Label Studio together | base → native_base | 6 records, 225 s, 2 missing; no key collisions | Same | PASS |

### Within-file conflict

| # | Scenario | Sequence | Expected | Actual | Result |
|---|---|---|---|---|---|
| F1 | Duplicate row flagged and counted once | conflict_in_file | 3 source rows, 1 duplicate, 2 unique; issue names row 2 / task 101 as a conflict; 2 records, 150 s; task 101 = 60 s (first row) | Same | PASS |
| F2 | Both conflicting rows kept as evidence | conflict_in_file | Task 101 evidence holds both the 60 s and the 80 s row | Only 60 s; the 80 s row is discarded | **FAIL** |

### Regression (existing fixture, unchanged)

| # | Scenario | Sequence | Expected | Actual | Result |
|---|---|---|---|---|---|
| R1 | Existing fixture twice | fixture → fixture | 5 records, 315 s, 1 missing; first import: 6 source rows, 1 in-file duplicate; second import: 5 unchanged | Same | PASS |
| R2 | Fixture + full Label Studio sequence | fixture → base → updated → partial → stale → conflict | 9 records, 510 s, 2 missing | Same | PASS |

**PM-71 total: 18 tests, 16 passed, 2 failed.** Both failures are the same known issue below.

## Known issues

### Conflicting versions are not kept as evidence (scenarios 5b and F2)

A conflict means two versions of the same record have the same ID and the same revision time but
different content. The engine cannot tell which one is correct.

| | Expected | Actual |
|---|---|---|
| Detection | Conflict detected and reported | ✅ Detected: counted in the batch (`conflicts` across imports, `duplicates` within one file) and listed in the batch issues |
| Stored value | Not silently replaced | ✅ The version already held is kept (the stored record across imports; the first row within a file) |
| Evidence | Both versions retained on the record for later review | ❌ Only the kept version remains. The other version is discarded and does not appear in `raw` or `history` |

- **Across imports (5b):** `applyPreview` only changes a stored record when the incoming row is
  newer (`updated`). A conflicting row is reported in that import's preview, but nothing from it
  is written to the workspace.
- **Within one file (F2):** `previewImport` keeps the first row and records an issue. The second
  row is never added to the record's evidence.
- **Impact:** the conflict is visible in the import report at the time of import. Afterwards a
  reviewer cannot see what the other version said, so they cannot resolve the conflict from the
  dashboard.
- **Status:** not fixed in PM-71 (test-only task). The fix belongs in the engine
  (`previewImport` / `applyPreview`) and should be tracked as a bug under PM-25. Both failing
  tests should pass once conflicting versions are retained as evidence.

## Not covered

- **Persistence and reload:** all sequences run on in-memory workspaces. Saving to browser storage
  (`storage.ts`) and reloading between imports is not tested here.
- **UI:** the Import page calls the same `previewImport` / `applyPreview` functions, but nothing
  was tested in a browser. Neither the conflict warnings in the preview nor the confirm flow was checked.
- **Other native formats:** the native sequence uses annotation responses only. Per-task exports
  (`job_id`), ASR JSONL manifests and paginated project snapshots were not run as sequences.
- **Native conflict and partial:** the native sequence covers repeated, updated and stale.
  Conflict and partial snapshots were only run with Label Studio.

## Full suite, lint and build

| Check | Result |
|---|---|
| `npm test` | 79 tests: 76 passed, 3 failed |
| `npm run lint` | Passed, no warnings or errors |
| `npm run typecheck` | Passed |
| `npm run build` | Passed |

The three failures:

1. **PM-71 scenario 5b**: conflict evidence, the known issue above.
2. **PM-71 F2**: within-file conflict evidence, the same known issue.
3. **PM-63 fixture checksum** (`sample-reconciliation.test.ts`): this failure is not caused by PM-71 and already happens on `dev`.
   The local checkout of `fixtures/synthetic_edge_cases.json` has CRLF line endings, but git
   stores it with LF (`.gitattributes` sets `eol=lf`). That changes its SHA-256. With LF line
   endings, the hash matches the expected value, so CI and fresh clones should pass.
