import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { applyPreview, EMPTY, metrics, previewImport, type ImportOptions, type Preview, type Recording, type Workspace } from '../src/lib/workspace';

/**
 * PM-71: import Label Studio snapshots in sequence and check record count and known seconds.
 * Expected values are hand-written from the fixtures in tests/fixtures/pm71 (project 42):
 *
 * file           task 101            task 102         task 103          task 104
 * base.json      60s  @ 11-01 09:00  90s @ 11-01      unknown @ 11-01   -
 * updated.json   75s  @ 11-02 09:00  same as base     same as base      -
 * partial.json   -                   same as base     -                 30s @ 11-01
 * stale.json     999s @ 10-30 09:00  -                -                 -
 * conflict.json  80s  @ 11-01 09:00  -                -                 -
 *   (same ID and same revision as base, different content)
 */

const options: ImportOptions = { filename: 'snapshot.json', source: 'label-studio', projectId: '', projectName: 'PM-71', coverage: 'unknown' };
const read = (name: string) => readFileSync(`tests/fixtures/pm71/${name}`, 'utf8');

function importFile(workspace: Workspace, content: string, importOptions: ImportOptions = options): { workspace: Workspace; preview: Preview } {
  const preview = previewImport(content, importOptions, workspace);
  assert.equal(preview.ok, true, preview.errors.join(' '));
  return { workspace: applyPreview(workspace, preview), preview };
}

const start = () => structuredClone(EMPTY);
const find = (workspace: Workspace, taskId: string) => workspace.recordings.find(record => record.taskId === taskId)!;
const ids = (workspace: Workspace) => workspace.recordings.map(record => record.taskId).sort();
const durationOf = (raw: unknown) => (raw as { data: { duration_seconds?: number } }).data.duration_seconds;
const totals = (workspace: Workspace) => {
  const m = metrics(workspace.recordings);
  return { count: m.count, seconds: m.seconds, missingDuration: m.missingDuration };
};

test('PM-71 baseline: base snapshot imports 3 records and 150 known seconds', () => {
  const { workspace } = importFile(start(), read('base.json'));
  assert.deepEqual(totals(workspace), { count: 3, seconds: 150, missingDuration: 1 });
});

test('PM-71 scenario 1 (repeated): same export twice leaves count and seconds unchanged', () => {
  const first = importFile(start(), read('base.json')).workspace;
  const second = importFile(first, read('base.json'));
  assert.deepEqual(totals(second.workspace), { count: 3, seconds: 150, missingDuration: 1 });
  const { added, updated, unchanged, stale, conflicts } = second.preview.batch;
  assert.deepEqual({ added, updated, unchanged, stale, conflicts }, { added: 0, updated: 0, unchanged: 3, stale: 0, conflicts: 0 });
  assert.deepEqual(second.workspace.recordings, first.recordings);
});

test('PM-71 scenario 2 (updated): newer revision changes only that record', () => {
  const first = importFile(start(), read('base.json')).workspace;
  const second = importFile(first, read('updated.json'));
  assert.deepEqual(totals(second.workspace), { count: 3, seconds: 165, missingDuration: 1 });
  const { added, updated, unchanged, stale, conflicts } = second.preview.batch;
  assert.deepEqual({ added, updated, unchanged, stale, conflicts }, { added: 0, updated: 1, unchanged: 2, stale: 0, conflicts: 0 });
  assert.equal(find(second.workspace, '101').seconds, 75);
  assert.equal(find(second.workspace, '101').updatedAt, '2026-11-02T09:00:00.000Z');
  assert.equal(find(second.workspace, '101').history.length, 1);
  assert.equal(durationOf(find(second.workspace, '101').history[0]), 60);
  assert.deepEqual(find(second.workspace, '102'), find(first, '102'));
  assert.deepEqual(find(second.workspace, '103'), find(first, '103'));
});

test('PM-71 scenario 3 (partial): records omitted from a later snapshot are kept, not deleted', () => {
  const first = importFile(start(), read('base.json')).workspace;
  const second = importFile(first, read('partial.json'));
  assert.deepEqual(ids(second.workspace), ['101', '102', '103', '104']);
  assert.deepEqual(totals(second.workspace), { count: 4, seconds: 180, missingDuration: 1 });
  const { added, updated, unchanged, stale, conflicts } = second.preview.batch;
  assert.deepEqual({ added, updated, unchanged, stale, conflicts }, { added: 1, updated: 0, unchanged: 1, stale: 0, conflicts: 0 });
  assert.deepEqual(find(second.workspace, '101'), find(first, '101'));
  assert.deepEqual(find(second.workspace, '103'), find(first, '103'));
});

test('PM-71 scenario 4 (stale): older revision imported after newer does not overwrite it', () => {
  const base = importFile(start(), read('base.json')).workspace;
  const newer = importFile(base, read('updated.json')).workspace;
  const after = importFile(newer, read('stale.json'));
  assert.deepEqual(totals(after.workspace), { count: 3, seconds: 165, missingDuration: 1 });
  assert.equal(after.preview.batch.stale, 1);
  assert.ok(after.preview.batch.issues.some(issue => issue.includes('Task 101: stale')));
  assert.equal(find(after.workspace, '101').seconds, 75);
  assert.equal(find(after.workspace, '101').updatedAt, '2026-11-02T09:00:00.000Z');
});

test('PM-71 scenario 4 (stale): older full snapshot after a newer one keeps the newer record', () => {
  const newer = importFile(start(), read('updated.json')).workspace;
  const after = importFile(newer, read('base.json'));
  assert.deepEqual(totals(after.workspace), { count: 3, seconds: 165, missingDuration: 1 });
  const { added, updated, unchanged, stale, conflicts } = after.preview.batch;
  assert.deepEqual({ added, updated, unchanged, stale, conflicts }, { added: 0, updated: 0, unchanged: 2, stale: 1, conflicts: 0 });
  assert.equal(find(after.workspace, '101').seconds, 75);
});

test('PM-71 scenario 5 (conflict): same ID and revision with different content is flagged, not silently applied', () => {
  const first = importFile(start(), read('base.json')).workspace;
  const after = importFile(first, read('conflict.json'));
  assert.equal(after.preview.batch.conflicts, 1);
  assert.ok(after.preview.batch.issues.some(issue => issue.includes('Task 101: conflict')));
  assert.deepEqual(totals(after.workspace), { count: 3, seconds: 150, missingDuration: 1 });
  assert.equal(find(after.workspace, '101').seconds, 60);
});

test('PM-71 scenario 5 (conflict): both conflicting snapshots are kept as evidence', () => {
  const first = importFile(start(), read('base.json')).workspace;
  const after = importFile(first, read('conflict.json')).workspace;
  const record: Recording = find(after, '101');
  const evidenceDurations = [record.raw, ...record.history].map(durationOf).sort((a, b) => (a ?? 0) - (b ?? 0));
  assert.deepEqual(evidenceDurations, [60, 80]);
});

test('PM-71 regression: unchanged synthetic fixture imported twice keeps 5 records and 315 seconds', () => {
  const content = readFileSync('fixtures/synthetic_edge_cases.json', 'utf8');
  const first = importFile(start(), content);
  assert.deepEqual(totals(first.workspace), { count: 5, seconds: 315, missingDuration: 1 });
  assert.equal(first.preview.batch.sourceRows, 6);
  assert.equal(first.preview.batch.duplicates, 1);
  const second = importFile(first.workspace, content);
  assert.deepEqual(totals(second.workspace), { count: 5, seconds: 315, missingDuration: 1 });
  const { added, updated, unchanged, stale, conflicts } = second.preview.batch;
  assert.deepEqual({ added, updated, unchanged, stale, conflicts }, { added: 0, updated: 0, unchanged: 5, stale: 0, conflicts: 0 });
});

test('PM-71 regression: synthetic fixture followed by the PM-71 sequence keeps both projects\' records', () => {
  let workspace = importFile(start(), readFileSync('fixtures/synthetic_edge_cases.json', 'utf8')).workspace;
  for (const name of ['base.json', 'updated.json', 'partial.json', 'stale.json', 'conflict.json']) workspace = importFile(workspace, read(name)).workspace;
  assert.deepEqual(totals(workspace), { count: 9, seconds: 510, missingDuration: 2 });
});

/**
 * Native Speech Platform sequence (annotation responses, project "pm71-native").
 * Revision field is job.annotation_modified_at; IDs are strings ("007" must stay "007").
 *
 * file                 rec-a                007               rec-c
 * native_base.json     30s  @ 11-01 09:00   45s @ 11-01       unknown @ 11-01
 * native_updated.json  40s  @ 11-02 09:00   same as base      same as base
 * native_stale.json    999s @ 10-30 09:00   -                 -
 */
const nativeOptions: ImportOptions = { filename: 'native.json', source: 'speech-platform', projectId: '', projectName: 'PM-71 native', coverage: 'unknown' };
const importNative = (workspace: Workspace, name: string) => importFile(workspace, read(name), nativeOptions);
const nativeDuration = (raw: unknown) => (raw as { task: { data: { audio_duration: number | null } } }).task.data.audio_duration;

test('PM-71 native baseline: string IDs are kept and 3 records total 75 known seconds', () => {
  const { workspace } = importNative(start(), 'native_base.json');
  assert.deepEqual(totals(workspace), { count: 3, seconds: 75, missingDuration: 1 });
  assert.deepEqual(ids(workspace), ['007', 'rec-a', 'rec-c']);
  assert.equal(find(workspace, '007').key, '["speech-platform","pm71-native","007"]');
});

test('PM-71 native scenario 1 (repeated): same native export twice leaves count and seconds unchanged', () => {
  const first = importNative(start(), 'native_base.json').workspace;
  const second = importNative(first, 'native_base.json');
  assert.deepEqual(totals(second.workspace), { count: 3, seconds: 75, missingDuration: 1 });
  const { added, updated, unchanged, stale, conflicts } = second.preview.batch;
  assert.deepEqual({ added, updated, unchanged, stale, conflicts }, { added: 0, updated: 0, unchanged: 3, stale: 0, conflicts: 0 });
  assert.deepEqual(second.workspace.recordings, first.recordings);
});

test('PM-71 native scenario 2 (updated): newer annotation_modified_at changes only that record', () => {
  const first = importNative(start(), 'native_base.json').workspace;
  const second = importNative(first, 'native_updated.json');
  assert.deepEqual(totals(second.workspace), { count: 3, seconds: 85, missingDuration: 1 });
  const { added, updated, unchanged, stale, conflicts } = second.preview.batch;
  assert.deepEqual({ added, updated, unchanged, stale, conflicts }, { added: 0, updated: 1, unchanged: 2, stale: 0, conflicts: 0 });
  assert.equal(find(second.workspace, 'rec-a').seconds, 40);
  assert.equal(find(second.workspace, 'rec-a').updatedAt, '2026-11-02T09:00:00.000Z');
  assert.equal(find(second.workspace, 'rec-a').history.length, 1);
  assert.equal(nativeDuration(find(second.workspace, 'rec-a').history[0]), 30);
  assert.deepEqual(find(second.workspace, '007'), find(first, '007'));
  assert.deepEqual(find(second.workspace, 'rec-c'), find(first, 'rec-c'));
});

test('PM-71 native scenario 4 (stale): older annotation_modified_at after newer does not overwrite it', () => {
  const base = importNative(start(), 'native_base.json').workspace;
  const newer = importNative(base, 'native_updated.json').workspace;
  const after = importNative(newer, 'native_stale.json');
  assert.deepEqual(totals(after.workspace), { count: 3, seconds: 85, missingDuration: 1 });
  assert.equal(after.preview.batch.stale, 1);
  assert.ok(after.preview.batch.issues.some(issue => issue.includes('Task rec-a: stale')));
  assert.equal(find(after.workspace, 'rec-a').seconds, 40);
  assert.equal(find(after.workspace, 'rec-a').updatedAt, '2026-11-02T09:00:00.000Z');
});

test('PM-71 native scenario 4 (stale): older full native snapshot after a newer one keeps the newer record', () => {
  const newer = importNative(start(), 'native_updated.json').workspace;
  const after = importNative(newer, 'native_base.json');
  assert.deepEqual(totals(after.workspace), { count: 3, seconds: 85, missingDuration: 1 });
  const { added, updated, unchanged, stale, conflicts } = after.preview.batch;
  assert.deepEqual({ added, updated, unchanged, stale, conflicts }, { added: 0, updated: 0, unchanged: 2, stale: 1, conflicts: 0 });
  assert.equal(find(after.workspace, 'rec-a').seconds, 40);
});

test('PM-71 native + Label Studio: both sources coexist without key collisions', () => {
  const ls = importFile(start(), read('base.json')).workspace;
  const both = importNative(ls, 'native_base.json').workspace;
  assert.deepEqual(totals(both), { count: 6, seconds: 225, missingDuration: 2 });
  assert.deepEqual(ids(both), ['007', '101', '102', '103', 'rec-a', 'rec-c']);
});

/**
 * Within-file conflict (conflict_in_file.json): task 101 appears twice with the same revision
 * (2026-11-01 09:00) but different content (60s, then 80s); task 102 is 90s.
 */
test('PM-71 within-file conflict: duplicate row with same revision is flagged and counted once', () => {
  const { workspace, preview } = importFile(start(), read('conflict_in_file.json'));
  assert.equal(preview.batch.sourceRows, 3);
  assert.equal(preview.batch.duplicates, 1);
  assert.equal(preview.batch.unique, 2);
  assert.ok(preview.batch.issues.some(issue => issue.includes('Row 2, task 101') && issue.includes('conflict')));
  assert.deepEqual(totals(workspace), { count: 2, seconds: 150, missingDuration: 0 });
  assert.equal(find(workspace, '101').seconds, 60);
});

test('PM-71 within-file conflict: both conflicting rows are kept as evidence', () => {
  const { workspace } = importFile(start(), read('conflict_in_file.json'));
  const record = find(workspace, '101');
  const evidenceDurations = [record.raw, ...record.history].map(durationOf).sort((a, b) => (a ?? 0) - (b ?? 0));
  assert.deepEqual(evidenceDurations, [60, 80]);
});
