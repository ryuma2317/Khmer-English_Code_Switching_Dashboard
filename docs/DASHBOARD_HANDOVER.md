# Dashboard handover and demo guide

## Demo walkthrough

Run the app from [sprint1_work/dashboard](../sprint1_work/dashboard/README.md).
Use a fresh browser profile on the demo machine.

1. **Import.** Select **Preview native example** and confirm. The synthetic
   fixture has four recordings, three completed transcripts, two with explicit
   approval, and one approved recording with unknown duration. Refresh to
   demonstrate local persistence.
2. **Overview.** In the synthetic native project, check 135 known audio seconds,
   30 known approved seconds, and one unknown duration. Follow **Missing
   duration** to its recording.
3. **Members.** Add a member named `Demo Member`. Under **Annotation author**,
   map `member_a` to that member. The default target is 10 hours and the fixture
   gives about 0.0083 known approved hours. Use **Inspect recordings** to see
   the contributing records. The collector grouping uses its own mappings.
4. **Recordings.** Search for `synthetic-approved-known` and open its details.
   Show the transcript and source evidence. Press Escape to close the dialog.
5. **Import history.** Open the saved batch to show unique records, duplicates,
   rejected rows, and source checksum. Only confirmed previews create batches.

Keep the synthetic example as the fallback. Use openly shareable or approved
anonymized records when demonstrating a real export.

## Real platform export

A project owner or developer can download **Export → Manifest only** after at
least one annotation is approved. Extract `asr/manifest.jsonl`, select
**Speech Annotation Platform** in Import, and use the project ID from
`dataset.json` if the manifest does not include it.

The manifest demonstrates the transcripts and recording count. Approved hours
require explicit record-level approval and measured recording duration. Member
credit also requires a source author ID that can be mapped. If the team can
provide an authorized native snapshot with job status and audit data plus the
task's measured audio duration, import it for the progress demo. Independently
reconcile the source rows, IDs, approved seconds, and browser-reloaded totals
using the [real export verification procedure](SPRINT2_REVIEW_HANDOFF.md).

## Storage, re-import and recovery

- IndexedDB stores one revisioned workspace snapshot. A failed save or stale
  tab cannot replace the latest successful snapshot. Reload before retrying.
- Records are keyed by source, project and recording ID. A verified newer
  revision becomes selected. A stale or conflicting revision remains inspectable
  under **Other source versions** without changing selected totals. Identical
  evidence is deduplicated. An import with rejected rows requires acknowledgement.
- Source paths are displayed as references. The dashboard does not fetch audio.
  Corrections to source annotations belong in the annotation platform.
- Browser storage is specific to the profile and origin. Keep the original
  exports. A confirmed reset clears saved imports, mappings, targets and history.

See the [verification commands](../sprint1_work/dashboard/README.md#verify).
Real-data validation and the team rehearsal require the permitted dataset and
team participation.
