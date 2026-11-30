import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { clearFilters, filterRecordings, search, sortRecordings } from '../src/lib/recordingList';
import { applyPreview, EMPTY, previewImport, type Recording, type Source } from '../src/lib/workspace';

// Expected IDs below are written by hand from this table; none are computed by the code under test.
//
// id      project  seconds  completed  approved  collector   annotator  transcript
// rec-1   P1       60       yes        yes       member_a    ann_1      Khmer + "market"
// rec-2   P1       unknown  yes        no        (null)      ann_2      Khmer + "Project", "deadline"
// rec-10  P2       0        no         no        member_b    (null)     English only, "Hello"
// rec-3   P2       90       yes        yes       (blank)     ann_1      Khmer + "hello"
// rec-4   P1       unknown  no         no        (null)      (null)     (empty)
// REC-5   P2       60       yes        no        member_c    ann_3      English with NFD accents

const P1 = '["label-studio","42"]';
const P2 = '["speech-platform","native"]';

function rec(taskId: string, source: Source, projectKey: string, fields: Partial<Recording>): Recording {
  return {
    key: `${projectKey.slice(0, -1)},"${taskId}"]`, projectKey, taskId, source, audio: `${taskId}.wav`,
    seconds: null, collector: null, annotator: null, assignedAnnotator: null, transcript: '', state: 'unknown',
    completed: false, approved: false, topic: '', speaker: '', updatedAt: null, annotations: [], raw: {}, issues: [], history: [],
    ...fields,
  };
}

const records = (): Recording[] => [
  rec('rec-1', 'label-studio', P1, { seconds: 60, completed: true, approved: true, state: 'completed', collector: 'member_a', annotator: 'ann_1', transcript: 'ខ្ញុំចង់ទៅ market ថ្ងៃនេះ' }),
  rec('rec-2', 'label-studio', P1, { seconds: null, completed: true, state: 'completed', annotator: 'ann_2', transcript: 'Project ហ្នឹង deadline ថ្ងៃអាទិត្យ' }),
  rec('rec-10', 'speech-platform', P2, { seconds: 0, state: 'draft', collector: 'member_b', transcript: 'Hello everyone, welcome to class' }),
  rec('rec-3', 'speech-platform', P2, { seconds: 90, completed: true, approved: true, state: 'approved', collector: '  ', annotator: 'ann_1', transcript: 'សួស្តី hello' }),
  rec('rec-4', 'label-studio', P1, { seconds: null, state: 'unannotated' }),
  // NFD: "e" followed by U+0301 COMBINING ACUTE ACCENT.
  rec('REC-5', 'speech-platform', P2, { seconds: 60, completed: true, state: 'submitted', collector: 'member_c', annotator: 'ann_3', transcript: 'Résumé review at the café' }),
];

const ids = (list: Recording[]) => list.map(record => record.taskId);
const ALL = ['rec-1', 'rec-2', 'rec-10', 'rec-3', 'rec-4', 'REC-5'];

// --- Search ---

test('search: Khmer-only query matches Khmer transcript text', () => {
  assert.deepEqual(ids(search(records(), 'ថ្ងៃនេះ')), ['rec-1']);
  assert.deepEqual(ids(search(records(), 'ថ្ងៃ')), ['rec-1', 'rec-2']);
  assert.deepEqual(ids(search(records(), 'សួស្តី')), ['rec-3']);
});

test('search: English-only query is case-insensitive', () => {
  assert.deepEqual(ids(search(records(), 'HELLO')), ['rec-10', 'rec-3']);
  assert.deepEqual(ids(search(records(), 'Deadline')), ['rec-2']);
});

test('search: mixed Khmer-English query matches as a phrase and as terms in any order', () => {
  assert.deepEqual(ids(search(records(), 'សួស្តី hello')), ['rec-3']);
  assert.deepEqual(ids(search(records(), 'ចង់ទៅ market')), ['rec-1']);
  assert.deepEqual(ids(search(records(), 'deadline ហ្នឹង')), ['rec-2']);
  assert.deepEqual(ids(search(records(), 'សួស្តី class')), []);
});

test('search: matches recording ID case-insensitively, including substrings of longer IDs', () => {
  assert.deepEqual(ids(search(records(), 'rec-1')), ['rec-1', 'rec-10']);
  assert.deepEqual(ids(search(records(), 'rec-5')), ['REC-5']);
  assert.deepEqual(ids(search(records(), 'REC-3')), ['rec-3']);
});

test('search: only ID and transcript are searched, not contributor fields', () => {
  assert.deepEqual(ids(search(records(), 'member_a')), []);
  assert.deepEqual(ids(search(records(), 'ann_1')), []);
});

test('search: NFC query matches NFD transcript and NFD query matches the same record', () => {
  assert.deepEqual(ids(search(records(), 'résumé')), ['REC-5']); // NFC é
  assert.deepEqual(ids(search(records(), 'RÉSUMÉ')), ['REC-5']); // NFC uppercase É
  assert.deepEqual(ids(search(records(), 'café')), ['REC-5']); // NFD é
  assert.deepEqual(ids(search(records(), 'resume')), []); // accents are significant
});

test('search: mixed Khmer-English query finds NFC and NFD forms of the same text', () => {
  const list = [
    rec('nfc', 'speech-platform', P2, { transcript: 'ខ្ញុំ café' }),
    rec('nfd', 'speech-platform', P2, { transcript: 'ខ្ញុំ café' }),
    rec('plain', 'speech-platform', P2, { transcript: 'ខ្ញុំ cafe' }),
  ];
  assert.deepEqual(ids(search(list, 'ខ្ញុំ café')), ['nfc', 'nfd']);
  assert.deepEqual(ids(search(list, 'ខ្ញុំ café')), ['nfc', 'nfd']);
});

test('search: zero-width spaces between Khmer words do not block a match', () => {
  const list = [
    rec('zw-1', 'speech-platform', P2, { transcript: 'ខ្ញុំ​ចង់​ទៅ school' }),
    rec('zw-2', 'speech-platform', P2, { transcript: 'ទៅ' }),
  ];
  assert.deepEqual(ids(search(list, 'ខ្ញុំចង់ទៅ')), ['zw-1']);
  assert.deepEqual(ids(search(list, 'ខ្ញុំ​ចង់')), ['zw-1']);
});

test('search: query whitespace is trimmed; empty or blank query returns every record in order', () => {
  assert.deepEqual(ids(search(records(), '   hello\t ')), ['rec-10', 'rec-3']);
  assert.deepEqual(ids(search(records(), '')), ALL);
  assert.deepEqual(ids(search(records(), ' \t\n ')), ALL);
  assert.deepEqual(ids(search(records(), '​')), ALL);
});

test('search: no match returns an empty list', () => {
  assert.deepEqual(ids(search(records(), 'zzz-not-present')), []);
});

// --- Filters ---

test('filter: completion and approval state', () => {
  assert.deepEqual(ids(filterRecordings(records(), { completion: 'completed' })), ['rec-1', 'rec-2', 'rec-3', 'REC-5']);
  assert.deepEqual(ids(filterRecordings(records(), { completion: 'incomplete' })), ['rec-10', 'rec-4']);
  assert.deepEqual(ids(filterRecordings(records(), { approval: 'approved' })), ['rec-1', 'rec-3']);
  assert.deepEqual(ids(filterRecordings(records(), { approval: 'unapproved' })), ['rec-2', 'rec-10', 'rec-4', 'REC-5']);
});

test('filter: missing duration is unknown only; a known 0-second duration is not missing', () => {
  assert.deepEqual(ids(filterRecordings(records(), { duration: 'missing' })), ['rec-2', 'rec-4']);
  assert.deepEqual(ids(filterRecordings(records(), { duration: 'known' })), ['rec-1', 'rec-10', 'rec-3', 'REC-5']);
});

test('filter: missing contributor treats null and blank identities as missing', () => {
  assert.deepEqual(ids(filterRecordings(records(), { missingContributor: 'collector' })), ['rec-2', 'rec-3', 'rec-4']);
  assert.deepEqual(ids(filterRecordings(records(), { missingContributor: 'annotator' })), ['rec-10', 'rec-4']);
  assert.deepEqual(ids(filterRecordings(records(), { missingContributor: 'any' })), ['rec-2', 'rec-10', 'rec-3', 'rec-4']);
});

test('filter: project', () => {
  assert.deepEqual(ids(filterRecordings(records(), { projectKey: P2 })), ['rec-10', 'rec-3', 'REC-5']);
  assert.deepEqual(ids(filterRecordings(records(), { projectKey: '["label-studio","999"]' })), []);
});

test('filter: combined filters use AND logic', () => {
  assert.deepEqual(ids(filterRecordings(records(), { completion: 'completed', duration: 'missing' })), ['rec-2']);
  assert.deepEqual(ids(filterRecordings(records(), { completion: 'completed', approval: 'unapproved', projectKey: P2 })), ['REC-5']);
  assert.deepEqual(ids(filterRecordings(records(), { duration: 'known', missingContributor: 'any', projectKey: P2 })), ['rec-10', 'rec-3']);
  assert.deepEqual(ids(filterRecordings(records(), { duration: 'missing', missingContributor: 'annotator', projectKey: P1 })), ['rec-4']);
  assert.deepEqual(ids(filterRecordings(records(), { approval: 'approved', completion: 'incomplete' })), []);
});

test('filter: no filters set returns every record in order', () => {
  assert.deepEqual(ids(filterRecordings(records(), {})), ALL);
});

test('filter: search and filters compose', () => {
  assert.deepEqual(ids(filterRecordings(search(records(), 'ថ្ងៃ'), { duration: 'missing' })), ['rec-2']);
  assert.deepEqual(ids(filterRecordings(search(records(), 'hello'), { completion: 'completed' })), ['rec-3']);
});

test('clearFilters returns the full set unchanged after filtering', () => {
  const input = records();
  assert.deepEqual(ids(filterRecordings(input, { duration: 'missing', projectKey: P1 })), ['rec-2', 'rec-4']);
  const cleared = clearFilters(input);
  assert.deepEqual(ids(cleared), ALL);
  assert.deepEqual(cleared, records());
  assert.notEqual(cleared, input);
  cleared.pop();
  assert.equal(input.length, 6);
});

// --- Sorting ---

test('sort: by ID uses natural, case-insensitive order', () => {
  assert.deepEqual(ids(sortRecordings(records(), 'id')), ['rec-1', 'rec-2', 'rec-3', 'rec-4', 'REC-5', 'rec-10']);
  assert.deepEqual(ids(sortRecordings(records(), 'id', 'desc')), ['rec-10', 'REC-5', 'rec-4', 'rec-3', 'rec-2', 'rec-1']);
  const numeric = ['10', '9', '100', '2'].map(id => rec(id, 'label-studio', P1, {}));
  assert.deepEqual(ids(sortRecordings(numeric, 'id')), ['2', '9', '10', '100']);
});

test('sort: by duration puts unknown durations last in both directions; 0 is a known duration', () => {
  assert.deepEqual(ids(sortRecordings(records(), 'duration')), ['rec-10', 'rec-1', 'REC-5', 'rec-3', 'rec-2', 'rec-4']);
  assert.deepEqual(ids(sortRecordings(records(), 'duration', 'desc')), ['rec-3', 'rec-1', 'REC-5', 'rec-10', 'rec-2', 'rec-4']);
});

test('sort: by state orders approved, completed, incomplete with ID tie-breaks', () => {
  assert.deepEqual(ids(sortRecordings(records(), 'state')), ['rec-1', 'rec-3', 'rec-2', 'REC-5', 'rec-4', 'rec-10']);
  assert.deepEqual(ids(sortRecordings(records(), 'state', 'desc')), ['rec-4', 'rec-10', 'rec-2', 'REC-5', 'rec-1', 'rec-3']);
});

test('sort: ties are deterministic regardless of input order', () => {
  const reversed = records().reverse();
  assert.deepEqual(ids(sortRecordings(reversed, 'duration')), ['rec-10', 'rec-1', 'REC-5', 'rec-3', 'rec-2', 'rec-4']);
  assert.deepEqual(ids(sortRecordings(reversed, 'state')), ['rec-1', 'rec-3', 'rec-2', 'REC-5', 'rec-4', 'rec-10']);
  const sameSeconds = [
    rec('b', 'label-studio', P1, { seconds: 30 }), rec('a', 'label-studio', P1, { seconds: 30 }), rec('c', 'label-studio', P1, { seconds: 30 }),
  ];
  assert.deepEqual(ids(sortRecordings(sameSeconds, 'duration')), ['a', 'b', 'c']);
  assert.deepEqual(ids(sortRecordings(sameSeconds, 'duration', 'desc')), ['a', 'b', 'c']);
  const unknownOnly = [rec('z', 'label-studio', P1, {}), rec('y', 'label-studio', P1, {})];
  assert.deepEqual(ids(sortRecordings(unknownOnly, 'duration')), ['y', 'z']);
});

test('sort: the same task ID in two projects is ordered by record key', () => {
  const ls = rec('dup', 'label-studio', P1, { seconds: 30 });
  const native = rec('dup', 'speech-platform', P2, { seconds: 30 });
  for (const field of ['id', 'duration', 'state'] as const) {
    assert.deepEqual(sortRecordings([native, ls], field).map(r => r.key), ['["label-studio","42","dup"]', '["speech-platform","native","dup"]']);
    assert.deepEqual(sortRecordings([ls, native], field).map(r => r.key), ['["label-studio","42","dup"]', '["speech-platform","native","dup"]']);
  }
});

// --- Empty input and immutability ---

test('every function handles empty input', () => {
  assert.deepEqual(search([], 'hello'), []);
  assert.deepEqual(search([], ''), []);
  assert.deepEqual(filterRecordings([], { duration: 'missing', projectKey: P1 }), []);
  assert.deepEqual(clearFilters([]), []);
  assert.deepEqual(sortRecordings([], 'id'), []);
  assert.deepEqual(sortRecordings([], 'duration', 'desc'), []);
  assert.deepEqual(sortRecordings([], 'state'), []);
});

test('no function mutates the input array or its records', () => {
  const input = records();
  for (const record of input) Object.freeze(record);
  Object.freeze(input);
  const before = JSON.stringify(input);
  const outputs = [
    search(input, ''), search(input, 'hello'), filterRecordings(input, {}), filterRecordings(input, { duration: 'missing' }), clearFilters(input),
    sortRecordings(input, 'id'), sortRecordings(input, 'id', 'desc'), sortRecordings(input, 'duration'), sortRecordings(input, 'duration', 'desc'),
    sortRecordings(input, 'state'), sortRecordings(input, 'state', 'desc'),
  ];
  for (const output of outputs) assert.notEqual(output, input);
  assert.equal(JSON.stringify(input), before);
  assert.deepEqual(ids(input), ALL);
});

// --- Imported synthetic fixture ---

test('synthetic Label Studio fixture: search, filters and sort on imported records', () => {
  const options = { filename: 'synthetic_edge_cases.json', source: 'label-studio' as const, projectId: '', projectName: 'Demo', coverage: 'unknown' as const };
  const content = readFileSync('fixtures/synthetic_edge_cases.json', 'utf8');
  const imported = applyPreview(structuredClone(EMPTY), previewImport(content, options, structuredClone(EMPTY))).recordings;
  const idSet = (list: Recording[]) => ids(list).sort();
  assert.deepEqual(idSet(search(imported, 'ខ្ញុំគិតថា')), ['5']);
  assert.deepEqual(idSet(search(imported, 'lunch')), ['2']);
  assert.deepEqual(idSet(search(imported, 'ហ្នឹង deadline')), ['4']);
  assert.deepEqual(idSet(filterRecordings(imported, { duration: 'missing' })), ['5']);
  assert.deepEqual(idSet(filterRecordings(imported, { missingContributor: 'collector' })), ['5']);
  assert.deepEqual(idSet(filterRecordings(imported, { completion: 'completed', duration: 'known' })), ['2', '4']);
  assert.deepEqual(idSet(filterRecordings(imported, { completion: 'incomplete' })), ['1', '3']);
  assert.deepEqual(ids(sortRecordings(imported, 'duration')), ['3', '1', '2', '4', '5']);
  assert.deepEqual(ids(sortRecordings(imported, 'duration', 'desc')), ['4', '2', '1', '3', '5']);
});
