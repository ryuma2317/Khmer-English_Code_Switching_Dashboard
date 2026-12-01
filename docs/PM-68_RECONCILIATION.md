# PM-68 Reconcile overview with selected source records

Parent: PM-18 (Dataset Overview Analytics Screen). Branch: `test/PM-68-overview-reconcile`.

Every expected value below was counted by hand from the raw fixture JSON using the rules in
[DATA_CONTRACT.md](DATA_CONTRACT.md) and the approved-only target policy. None were produced by running the
implementation. The test `sprint1_work/dashboard/tests/pm68-overview-reconcile.test.ts` imports the same fixtures
through `previewImport()` → `applyPreview()` and asserts `metrics()` equals these literals.

## What "the overview" currently is

| Location | Number shown | Computed from |
|---|---|---|
| `src/app/page.tsx` (Overview route) | none: static policy text and a link to Import | n/a |
| Workspace header (`src/components/ClientProviders.tsx`) | "N saved recordings" | `data.recordings.length`, all projects, ignores `selectedProject` |
| Import preview (`src/app/import/page.tsx`) | unknown durations, missing collectors, per-row duration/state/approved | inline counts over unsaved `preview.records` |
| `metrics()` in `src/lib/workspace.ts` | count, seconds, completed, completedSeconds, approved, approvedSeconds, missingDuration, completedUnknown, needsTranscript, affected | not rendered anywhere yet; tests only |

Because no screen renders overview totals yet, this reconciliation targets `metrics()`. It is the function the
PM-18 overview is expected to render.

## Counting rules applied by hand

- **Duration**: a finite number ≥ 0 counts as known. `null` or a missing value is unknown and contributes 0 to known seconds.
  Segment bounds and `lead_time` are never used as duration.
- **Native completion**: `annotation_status` is `submitted` or `approved` and there is a non-blank transcript segment.
- **Native approval**: `annotation_status` is `approved` (and complete).
- **Label Studio completion**: at least one non-cancelled annotation with non-blank textarea text.
  A task whose only annotation is cancelled counts as *cancelled*. A task with no annotations counts as *unannotated*.
- **Label Studio approval**: Label Studio exports carry no approval evidence, so **no** Label Studio record is approved.
- **Duplicates**: a repeated `(project, task id)` counts once.
- **Eligible seconds**: the sum of seconds over records that are approved **and** have a known duration.

## Fixture A: `fixtures/native_review_sample.json` (Speech Annotation Platform)

Project: `synthetic-native` (from `job.project_id`). 4 source rows, 4 unique.

| # | job.id | annotation_status | task.data.audio_duration | Known s | Unknown? | Completed? | Approved? | Eligible s |
|---|---|---|---|---|---|---|---|---|
| 1 | synthetic-approved-known | approved | 30 | 30 | no | yes | yes | 30 |
| 2 | synthetic-approved-unknown | approved | null | 0 | **yes** | yes | yes | 0 (unknown) |
| 3 | synthetic-submitted | submitted | 60 | 60 | no | yes | no | 0 |
| 4 | synthetic-draft | draft | 45 | 45 | no | no | no | 0 |

Each record has one segment with the text "Khmer English synthetic example" (non-blank) and language `en`, which is in
the configured `["km","en"]`, so the transcript is usable for rows 1–3.

| Metric | Working | Expected |
|---|---|---|
| Total recordings | 4 rows, no duplicate ids | **4** |
| Known duration (s) | 30 + 60 + 45 | **135** |
| Unknown-duration count | row 2 | **1** |
| State `approved` | rows 1, 2 | **2** |
| State `submitted` | row 3 | **1** |
| State `draft` | row 4 | **1** |
| Completed | rows 1, 2, 3 | **3** |
| Completed known seconds | 30 + 60 (row 2 unknown) | **90** |
| Completed with unknown duration | row 2 | **1** |
| Not completed (needs transcript) | row 4 | **1** |
| Approved | rows 1, 2 | **2** |
| **Eligible seconds** (approved + known) | row 1 only: 30 | **30** |

## Fixture B: `fixtures/synthetic_edge_cases.json` (Label Studio compatibility)

Project: `42`. 6 source rows, 5 unique (task 4 appears twice).

| # | task id | data.duration_seconds | Annotations | State | Known s | Unknown? | Completed? | Approved? | Eligible s |
|---|---|---|---|---|---|---|---|---|---|
| 1 | 1 | 60 | none | unannotated | 60 | no | no | no | 0 |
| 2 | 2 | 90 | 201 non-cancelled, text | completed | 90 | no | yes | no | 0 |
| 3 | 3 | 45 | 301 cancelled, empty result | cancelled | 45 | no | no | no | 0 |
| 4 | 4 | 120 | 401 + 402, both with text | completed | 120 | no | yes | no | 0 |
| 5 | 5 | *(absent)* | 501 non-cancelled, text | completed | 0 | **yes** | yes | no | 0 |
| (6) | 4 (repeat) | 120 | 402, text | same task, counted once | — | — | — | — | — |

| Metric | Working | Expected |
|---|---|---|
| Total recordings | 6 rows − 1 repeat of task 4 | **5** |
| Known duration (s) | 60 + 90 + 45 + 120 | **315** |
| Unknown-duration count | task 5 | **1** |
| State `completed` | tasks 2, 4, 5 | **3** |
| State `unannotated` | task 1 | **1** |
| State `cancelled` | task 3 | **1** |
| Completed known seconds | 90 + 120 (task 5 unknown) | **210** |
| Completed with unknown duration | task 5 | **1** |
| Not completed (needs transcript) | tasks 1, 3 | **2** |
| Approved | no approval evidence in Label Studio exports | **0** |
| **Eligible seconds** | none approved | **0** |

## Combined workspace (A imported first, then B)

The selected project should be the first one imported (`synthetic-native`). The overview for the *selected
source* must equal Fixture A. Totals across all records must equal A + B.

| Metric | A | B | All records |
|---|---|---|---|
| Total recordings | 4 | 5 | **9** |
| Known duration (s) | 135 | 315 | **450** |
| Unknown-duration count | 1 | 1 | **2** |
| Completed | 3 | 3 | **6** |
| Approved | 2 | 0 | **2** |
| Eligible seconds | 30 | 0 | **30** |

Re-importing Fixture A unchanged must leave every figure above unchanged.

## Open discrepancies

**PM-68 overview metrics: none.** All four PM-68 tests pass. Every hand-tallied value above equals what `metrics()`
returns after `previewImport()` → `applyPreview()`.

**D-1 (pre-existing, outside PM-68; environment): PM-63 sample checksum fails on a CRLF working copy**

| | Value |
|---|---|
| Test | `tests/sample-reconciliation.test.ts` › "PM-63: reconciles fixture sample against independent expectations and passes explicitly" |
| Expected `sourceChecksum` | `54d1388665d791ccecf0fe27f2b124bf2a4eebe0e67d2bf2e45c879aed907c53` |
| Actual `sourceChecksum` | `0544e603ca640b426ac6a58ccda81e45362bdb32e91d37c55fd8a0b1916d394c` |
| Other PM-63 checks (rows, unique, duration, completed) | all match |

Minimal reproduction, run from `sprint1_work/dashboard` in Git Bash:

```sh
sha256sum fixtures/synthetic_edge_cases.json                    # 0544e6…  (working copy, CRLF)
tr -d '\r' < fixtures/synthetic_edge_cases.json | sha256sum     # 54d138…  (expected)
git show HEAD:sprint1_work/dashboard/fixtures/synthetic_edge_cases.json | sha256sum   # 54d138…
git check-attr eol fixtures/synthetic_edge_cases.json          # eol: lf
```

The committed blob is correct, and `.gitattributes` declares `eol=lf`. This Windows working copy (`core.autocrlf=true`)
still has CRLF line endings because it was checked out without renormalizing. The test fails identically on a clean `dev`
checkout without the PM-68 changes. The test and engine were left unchanged as instructed. A likely fix, for the
team to decide: delete the local file and restore it from git
(`rm fixtures/synthetic_edge_cases.json && git checkout -- fixtures/synthetic_edge_cases.json`) so the working copy
honours `eol=lf`.

Gaps that are not test mismatches but matter for PM-18:

1. **The Overview screen renders no metrics.** `metrics()` is not used by any component.
2. **The "N saved recordings" header ignores the selected project.** With A and B imported and `synthetic-native`
   selected, the header shows 9, while the selected-source overview should show 4.
3. **`metrics()` has no per-state breakdown** (approved/submitted/draft/rejected/unknown,
   unannotated/cancelled). The per-state counts above are checked against each record's `state` field.
4. **No fixture covers native `rejected` or `unknown` annotation status.** These states are untested in reconciliation.

## Verification

Run on 2026-11-30 from `sprint1_work/dashboard` on branch `test/PM-68-overview-reconcile`. The run started with a clean
`.test-build/`, because a stale compiled `snapshot-sequences.test.js` from a PM-71 branch was present and has no
source on this branch.

| Command | Result |
|---|---|
| `npm test` | 65 tests: 64 pass, 1 fail (D-1 above; also fails on clean `dev`). All 4 PM-68 tests pass. |
| `npm run lint` | No ESLint warnings or errors |
| `npm run typecheck` | Clean |
| `npm run build` | Succeeds; 9 static pages |
