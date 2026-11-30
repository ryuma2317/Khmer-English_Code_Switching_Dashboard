# Dashboard handover and demo guide

## Demo walkthrough

Run the app from [sprint1_work/dashboard](../sprint1_work/dashboard/README.md).
Use a fresh browser profile on the demo machine.

1. **Import (0:00–1:00).** Select **Preview native example** and confirm. The synthetic
   fixture has four recordings, three completed transcripts, two with explicit
   approval, and one approved recording with unknown duration. Refresh to
   demonstrate local persistence.
2. **Overview (1:00–2:00).** In the synthetic native project, check 135 known audio seconds,
   30 known approved seconds, and one unknown duration. Follow **Missing
   duration** to its recording.
3. **Members and team follow-up (2:00–3:25).** Add a member named `Demo Member`. Under **Annotation author**,
   map `member_a` to that member. The default target is 10 hours and the fixture
   gives about 0.0083 known approved hours. Use **Inspect recordings** to see
   the contributing records. On **Overview → Team progress**, the same member
   has one recording awaiting review and one with a missing measured duration.
   Follow the **Follow-up recordings** link to see both. Custom targets display
   progress only when confirmed.
4. **Recordings (3:25–4:15).** Search for `synthetic-approved-known` and open its details.
   Show the transcript and source evidence. Press Escape to close the dialog.
5. **Import history (4:15–5:00).** Open the saved batch to show unique records, duplicates,
   rejected rows, and source checksum. Only confirmed previews create batches.

Keep the synthetic example as the fallback. Install dependencies and build on
the demo machine in advance. Run `npm start` to rehearse from the local build
without relying on the annotation platform or internet at presentation time.
Use approved anonymized records if demonstrating a real export.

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

The Next.js routes render derived views of the same IndexedDB snapshot.
Overview and Members obtain approved hours from the same author mappings.
Team follow-up flags use submitted state, unknown approval, missing measured
duration on an approved record, or unmapped authorship. An annotation assigned
to a user does not credit that user as its author. A record with two flags
appears once in the follow-up results.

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
Automated browser checks cover desktop and mobile layouts in Chrome. Firefox
and Safari acceptance remains open under [PM-29](https://soksambath2317.atlassian.net/browse/PM-29).
Real-data validation and the team rehearsal require the permitted dataset and
team participation.
