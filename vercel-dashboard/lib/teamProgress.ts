import { approvedTarget, contribution, contributorMappings, formatDuration, hours, UNATTRIBUTED, type ProjectInfo, type Recording, type Workspace } from './workspace';

export function teamFollowUp(record: Recording, memberId: string) {
  const awaitingReview = record.state === 'submitted';
  const missingEvidence = record.source === 'label-studio' || record.state === 'unknown'
    || (record.approved && record.seconds === null)
    || ((record.approved || awaitingReview) && memberId === UNATTRIBUTED);
  return { awaitingReview, missingEvidence };
}

export function teamProgress(workspace: Workspace, projectKey: string) {
  const rows = contribution(workspace, projectKey, 'annotator', 'approved').map(row => ({
    ...row, awaitingReview: 0, missingEvidence: 0, followUpCount: 0,
  }));
  const byId = new Map(rows.map(row => [row.id, row]));
  const authors = contributorMappings(workspace, projectKey, 'annotator');
  for (const record of workspace.recordings) {
    if (record.projectKey !== projectKey) continue;
    const member = (record.annotator && authors.get(record.annotator)) || UNATTRIBUTED;
    const row = byId.get(member);
    if (!row) continue;
    const { awaitingReview, missingEvidence } = teamFollowUp(record, member);
    if (awaitingReview) row.awaitingReview++;
    if (missingEvidence) row.missingEvidence++;
    if (awaitingReview || missingEvidence) row.followUpCount++;
  }
  return rows.filter(row => row.id !== UNATTRIBUTED || row.count > 0 || row.followUpCount > 0).map(row => {
    const target = row.id === UNATTRIBUTED ? null : approvedTarget(workspace, projectKey, row.id);
    const remaining = target?.confirmed && target.seconds !== null && target.seconds > 0
      ? Math.max(0, target.seconds - row.seconds) : null;
    return { ...row, target, remaining };
  }).sort((a, b) =>
    Number(b.followUpCount > 0) - Number(a.followUpCount > 0)
    || (b.remaining ?? 0) - (a.remaining ?? 0)
    || a.name.localeCompare(b.name),
  );
}

export function remainingLabel(row: ReturnType<typeof teamProgress>[number]) {
  if (row.id === UNATTRIBUTED) return 'Author not mapped';
  if (row.target?.seconds == null) return 'Target unset';
  if (!row.target.confirmed) return 'Target unconfirmed';
  if (row.target.seconds === 0) return 'Zero target';
  return row.remaining === null ? 'Unavailable' : formatDuration(row.remaining);
}

export function teamProgressCsv(
  rows: ReturnType<typeof teamProgress>, project: ProjectInfo, generatedAt: string,
) {
  const header = [
    'Project', 'Source format', 'Coverage', 'Last import UTC', 'Generated UTC', 'Attribution basis',
    'Credit basis', 'Member alias', 'Approved recordings', 'Known approved hours',
    'Approved recordings with unknown duration', 'Target hours', 'Remaining hours', 'Progress (%)',
  ];
  const values = rows.map(row => [
    project.name, project.source, project.coverage, project.lastImport ?? 'Unknown', generatedAt,
    'Annotation author', 'Explicit approval with measured duration', row.name, row.count,
    hours(row.seconds), row.unknown,
    row.target?.seconds == null || !row.target.confirmed ? remainingLabel(row) : hours(row.target.seconds),
    row.remaining === null ? remainingLabel(row) : hours(row.remaining),
    row.remaining === null || !row.target?.seconds || row.count === row.unknown
      ? 'Unavailable' : (100 * row.seconds / row.target.seconds).toFixed(1),
  ]);
  const quote = (value: string | number) => {
    const cell = String(value);
    const safe = /^[\s\u0000-\u001f]*[=+\-@]|^[\t\r\n]/u.test(cell) ? "'" + cell : cell;
    return '"' + safe.replaceAll('"', '""') + '"';
  };
  return [header, ...values].map(row => row.map(quote).join(',')).join('\r\n') + '\r\n';
}
