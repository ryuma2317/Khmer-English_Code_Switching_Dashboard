import type { Recording } from './workspace';

/**
 * PM-81: Pure search, filter and sort helpers for the recording list.
 * Every function returns a new array and never mutates its input or the records in it.
 */

export interface RecordingFilters {
  /** `completed` uses the record's derived completion, not the raw source label. */
  completion?: 'completed' | 'incomplete';
  approval?: 'approved' | 'unapproved';
  /** `missing` means unknown (null) duration. A known duration of 0 seconds is `known`. */
  duration?: 'missing' | 'known';
  /** Keeps records whose collector, annotator, or either one is missing or blank. */
  missingContributor?: 'collector' | 'annotator' | 'any';
  projectKey?: string;
}

export type SortField = 'id' | 'duration' | 'state';
export type SortDirection = 'asc' | 'desc';

/** Khmer text often uses zero-width spaces as invisible word breaks; they must not block a match. */
const ZERO_WIDTH_SPACE = /​/g;
const fold = (value: string) => value.normalize('NFC').replace(ZERO_WIDTH_SPACE, '').toLowerCase().normalize('NFC');

/**
 * Case-insensitive, NFC-normalized search over recording ID and transcript.
 * Whitespace-separated query terms must all appear (in any order); an empty query keeps everything.
 */
export function search(records: readonly Recording[], query: string, includeFilename = false): Recording[] {
  const terms = fold(query).trim().split(/\s+/).filter(Boolean);
  if (terms.length === 0) return [...records];
  return records.filter(record => {
    const filename = includeFilename ? record.audio.split(/[\\/]/).pop()?.split('?')[0] ?? '' : '';
    const haystack = `${fold(record.taskId)}\n${fold(record.transcript)}\n${fold(filename)}`;
    return terms.every(term => haystack.includes(term));
  });
}

const missing = (value: string | null) => value === null || value.trim() === '';

/** Applies every set filter with AND logic. Unset filters are ignored. */
export function filterRecordings(records: readonly Recording[], filters: RecordingFilters): Recording[] {
  return records.filter(record => {
    if (filters.completion && record.completed !== (filters.completion === 'completed')) return false;
    if (filters.approval && record.approved !== (filters.approval === 'approved')) return false;
    if (filters.duration && (record.seconds === null) !== (filters.duration === 'missing')) return false;
    if (filters.missingContributor === 'collector' && !missing(record.collector)) return false;
    if (filters.missingContributor === 'annotator' && !missing(record.annotator)) return false;
    if (filters.missingContributor === 'any' && !missing(record.collector) && !missing(record.annotator)) return false;
    if (filters.projectKey !== undefined && record.projectKey !== filters.projectKey) return false;
    return true;
  });
}

/** Clearing filters returns the full set in its original order. */
export function clearFilters(records: readonly Recording[]): Recording[] {
  return [...records];
}

const codeUnitCompare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

function naturalCompare(a: string, b: string): number {
  const left = a.split(/(\d+)/);
  const right = b.split(/(\d+)/);
  for (let i = 0; i < Math.min(left.length, right.length); i++) {
    if (left[i] === right[i]) continue;
    if (i % 2 === 1) {
      const x = left[i].replace(/^0+/, '');
      const y = right[i].replace(/^0+/, '');
      if (x.length !== y.length) return x.length - y.length;
      if (x !== y) return codeUnitCompare(x, y);
    }
    return codeUnitCompare(left[i], right[i]);
  }
  return left.length - right.length || codeUnitCompare(a, b);
}

/**
 * Locale-independent natural order: case-insensitive, digit runs compare by numeric value
 * ("task-2" < "task-10"), everything else by UTF-16 code unit, so the result never depends on
 * the runtime's ICU data. Exact-case comparison breaks the remaining ties.
 */
export function compareRecordingIds(a: string, b: string): number {
  return naturalCompare(fold(a), fold(b)) || naturalCompare(a.normalize('NFC'), b.normalize('NFC')) || codeUnitCompare(a, b);
}

/** The same task ID can exist in two projects or sources; the unique key makes the order total. */
const byId = (a: Recording, b: Recording) => compareRecordingIds(a.taskId, b.taskId) || codeUnitCompare(a.key, b.key);

/** Workflow order: approved, then completed but not approved, then incomplete. */
const stateRank = (record: Recording) => (record.approved ? 0 : record.completed ? 1 : 2);

/**
 * Deterministic sort. Unknown durations always come last in either direction.
 * Ties on duration or state are broken by ascending recording ID, then by record key.
 */
export function sortRecordings(records: readonly Recording[], field: SortField, direction: SortDirection = 'asc'): Recording[] {
  const sign = direction === 'asc' ? 1 : -1;
  const compare = (a: Recording, b: Recording): number => {
    if (field === 'id') return sign * byId(a, b);
    if (field === 'duration') {
      if (a.seconds === null || b.seconds === null) {
        if (a.seconds !== b.seconds) return a.seconds === null ? 1 : -1;
      } else if (a.seconds !== b.seconds) {
        return sign * (a.seconds - b.seconds);
      }
      return byId(a, b);
    }
    return sign * (stateRank(a) - stateRank(b)) || byId(a, b);
  };
  return [...records].sort(compare);
}
