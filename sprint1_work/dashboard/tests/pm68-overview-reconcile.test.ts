/**
 * PM-68: reconcile overview metrics with hand-tallied source records.
 * Expected literals come from docs/PM-68_RECONCILIATION.md and were counted by hand from the
 * raw fixtures. Do not derive them from the implementation.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { applyPreview, EMPTY, metrics, previewImport, type ImportOptions, type Recording, type Workspace } from '../src/lib/workspace';

const nativeOptions: ImportOptions = { filename: 'native_review_sample.json', source: 'speech-platform', projectId: '', projectName: 'Synthetic native review', coverage: 'complete' };
const labelOptions: ImportOptions = { filename: 'synthetic_edge_cases.json', source: 'label-studio', projectId: '42', projectName: 'Synthetic compatibility', coverage: 'unknown' };
const nativeFixture = () => readFileSync('fixtures/native_review_sample.json', 'utf8');
const labelFixture = () => readFileSync('fixtures/synthetic_edge_cases.json', 'utf8');

function importInto(workspace: Workspace, content: string, options: ImportOptions): Workspace {
  const preview = previewImport(content, options, workspace);
  assert.equal(preview.ok, true, preview.errors.join(' '));
  return applyPreview(workspace, preview);
}
const stateCounts = (records: Recording[]) => records.reduce<Record<string, number>>((acc, r) => ({ ...acc, [r.state]: (acc[r.state] ?? 0) + 1 }), {});
const unknownIds = (records: Recording[]) => records.filter(r => r.seconds === null).map(r => r.taskId).sort();
const eligibleIds = (records: Recording[]) => records.filter(r => r.approved && r.seconds !== null).map(r => r.taskId).sort();

// Hand-tallied tables (docs/PM-68_RECONCILIATION.md)
const NATIVE = { count: 4, seconds: 135, missingDuration: 1, completed: 3, completedSeconds: 90, completedUnknown: 1, needsTranscript: 1, approved: 2, approvedSeconds: 30 };
const NATIVE_STATES = { approved: 2, submitted: 1, draft: 1 };
const LABEL = { count: 5, seconds: 315, missingDuration: 1, completed: 3, completedSeconds: 210, completedUnknown: 1, needsTranscript: 2, approved: 0, approvedSeconds: 0 };
const LABEL_STATES = { completed: 3, unannotated: 1, cancelled: 1 };
const COMBINED = { count: 9, seconds: 450, missingDuration: 2, completed: 6, approved: 2, approvedSeconds: 30 };

function assertTable(actual: ReturnType<typeof metrics>, expected: Partial<ReturnType<typeof metrics>>) {
  for (const [key, value] of Object.entries(expected)) assert.equal(actual[key as keyof typeof actual], value, `metric ${key}`);
}

test('PM-68 native fixture: overview equals hand tally (missing duration, approved/submitted/draft)', () => {
  const data = importInto(structuredClone(EMPTY), nativeFixture(), nativeOptions);
  assertTable(metrics(data.recordings), NATIVE);
  assert.deepEqual(stateCounts(data.recordings), NATIVE_STATES);
  assert.deepEqual(unknownIds(data.recordings), ['synthetic-approved-unknown']);
  assert.deepEqual(eligibleIds(data.recordings), ['synthetic-approved-known']);
});

test('PM-68 Label Studio fixture: overview equals hand tally (duplicate, cancelled, no approval evidence)', () => {
  const data = importInto(structuredClone(EMPTY), labelFixture(), labelOptions);
  assertTable(metrics(data.recordings), LABEL);
  assert.deepEqual(stateCounts(data.recordings), LABEL_STATES);
  assert.deepEqual(unknownIds(data.recordings), ['5']);
  assert.deepEqual(eligibleIds(data.recordings), []);
});

test('PM-68 selected source: overview scoped to the selected project equals that source only', () => {
  let data = importInto(structuredClone(EMPTY), nativeFixture(), nativeOptions);
  data = importInto(data, labelFixture(), labelOptions);
  assert.equal(data.selectedProject, JSON.stringify(['speech-platform', 'synthetic-native']));
  const selected = data.recordings.filter(r => r.projectKey === data.selectedProject);
  assertTable(metrics(selected), NATIVE);
  assert.deepEqual(stateCounts(selected), NATIVE_STATES);
  const other = data.recordings.filter(r => r.projectKey === JSON.stringify(['label-studio', '42']));
  assertTable(metrics(other), LABEL);
  assertTable(metrics(data.recordings), COMBINED);
});

test('PM-68 re-importing the selected source leaves the overview unchanged', () => {
  const once = importInto(structuredClone(EMPTY), nativeFixture(), nativeOptions);
  const twice = importInto(once, nativeFixture(), nativeOptions);
  assertTable(metrics(twice.recordings), NATIVE);
  assert.deepEqual(stateCounts(twice.recordings), NATIVE_STATES);
});
