import { unzipSync } from 'fflate';
import { MAX_FILE_BYTES, type Source } from './workspace';

type ObjectRow = Record<string, unknown>;
const object = (value: unknown): ObjectRow => value && typeof value === 'object' && !Array.isArray(value)
  ? value as ObjectRow : {};

export function unpackAnnotationArchive(bytes: Uint8Array, filename: string) {
  let total = 0;
  let count = 0;
  const entries = unzipSync(bytes, { filter(entry) {
    if (!/\.(json|jsonl)$/i.test(entry.name) || /(^|\/)(__MACOSX|\.[^/]+)(\/|$)/.test(entry.name)) return false;
    total += entry.originalSize;
    if (++count > 2000 || total > MAX_FILE_BYTES) throw new Error('The ZIP contains too many files or more than 20 MB of annotation data.');
    return true;
  } });
  const names = Object.keys(entries).sort();
  const manifests = names.filter(name => /(^|\/)asr\/manifest\.jsonl$/i.test(name));
  const rows: unknown[] = [];
  let manifest = false;
  let archiveProjectId = '';
  const decoder = new TextDecoder();
  for (const name of names) {
    if (/(^|\/)dataset\.json$/i.test(name)) {
      try {
        const dataset = object(JSON.parse(decoder.decode(entries[name])));
        if (typeof dataset.project_id === 'string') archiveProjectId = dataset.project_id.trim();
      } catch { /* The optional manifest metadata can be omitted. */ }
      continue;
    }
    if (manifests.length && !manifests.includes(name)) continue;
    let root: unknown;
    try {
      const text = decoder.decode(entries[name]).replace(/^\uFEFF/, '');
      root = /\.jsonl$/i.test(name) ? text.split(/\r?\n/).filter(line => line.trim()).map(line => JSON.parse(line)) : JSON.parse(text);
    } catch { throw new Error(`Could not read JSON in ${name}.`); }
    const wrapper = object(root);
    if (Array.isArray(wrapper.jobs)) {
      for (const nested of wrapper.jobs) {
        const record = object(nested);
        const job = object(record.job);
        if (typeof wrapper.id !== 'string') rows.push(nested);
        else if (record.job) rows.push({ ...record, job: { project_id: wrapper.id, ...job } });
        else rows.push({ project_id: wrapper.id, ...record });
      }
    } else if (Array.isArray(root)) {
      rows.push(...root);
    } else if (wrapper.job || wrapper.job_id || wrapper.recording_id || ('id' in wrapper && 'data' in wrapper)) {
      rows.push(root);
    }
    if (manifests.includes(name)) manifest = true;
  }
  if (!rows.length) throw new Error('The ZIP has no supported annotation JSON or ASR manifest.');
  const first = rows.map(object).find(row => row.job || row.job_id || row.recording_id || ('id' in row && 'data' in row));
  const source: Source | undefined = first
    ? (first.job || first.job_id || first.recording_id ? 'speech-platform' : 'label-studio') : undefined;
  const projectId = archiveProjectId || filename.replace(/\.zip$/i, '').trim().slice(0, 100) || 'imported-archive';
  return { content: JSON.stringify(rows), source, projectId, manifest };
}
