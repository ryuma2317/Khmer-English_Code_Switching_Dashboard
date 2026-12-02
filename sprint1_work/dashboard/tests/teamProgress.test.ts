import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { teamProgress } from '../src/lib/teamProgress';
import { EMPTY, UNATTRIBUTED, applyPreview, contribution, previewImport } from '../src/lib/workspace';

function demoWorkspace() {
  const filename = 'native_review_sample.json';
  const workspace = applyPreview(EMPTY, previewImport(readFileSync('fixtures/' + filename, 'utf8'), {
    filename, projectId: '', projectName: 'Native test', coverage: 'complete', source: 'speech-platform',
  }, EMPTY));
  workspace.members = [{ id: 'author-a', name: 'Demo A' }, { id: 'collector-a', name: 'Demo B' }];
  workspace.mappings = [
    { projectKey: workspace.selectedProject, role: 'annotator', actor: 'member_a', memberId: 'author-a' },
    { projectKey: workspace.selectedProject, role: 'collector', actor: 'member_a', memberId: 'collector-a' },
  ];
  return workspace;
}

test('team rows reconcile known approved seconds, submitted work and missing duration separately', () => {
  const workspace = demoWorkspace();
  const projectKey = workspace.selectedProject;
  const [author, collector] = teamProgress(workspace, projectKey);
  assert.equal(author.id, 'author-a');
  assert.deepEqual([author.count, author.seconds, author.remaining], [2, 30, 35970]);
  assert.deepEqual([author.awaitingReview, author.missingEvidence, author.followUpCount], [1, 1, 2]);
  assert.equal(collector.seconds, 0);
  assert.equal(contribution(workspace, projectKey, 'collector', 'approved').find(row => row.id === collector.id)?.seconds, 30);
});

test('unmapped approvals and submissions stay visible without inferring credit from assignment', () => {
  const workspace = demoWorkspace();
  const projectKey = workspace.selectedProject;
  workspace.mappings = [{ projectKey, role: 'annotator', actor: 'assigned-alias', memberId: 'author-a' }];
  const rows = teamProgress(workspace, projectKey);
  const unattributed = rows.find(row => row.id === UNATTRIBUTED);
  assert.deepEqual([unattributed?.seconds, unattributed?.awaitingReview, unattributed?.missingEvidence, unattributed?.followUpCount], [30, 1, 3, 3]);
  assert.equal(rows.find(row => row.id === 'author-a')?.seconds, 0);
});

test('zero, unset and unconfirmed targets have no remaining figure; above target clamps to zero', () => {
  const workspace = demoWorkspace();
  const projectKey = workspace.selectedProject;
  for (const [seconds, confirmed, remaining] of [[0, true, null], [null, false, null], [60, false, null], [15, true, 0]] as const) {
    workspace.targets = [{ projectKey, memberId: 'author-a', basis: 'approved', seconds, confirmed }];
    const row = teamProgress(workspace, projectKey).find(item => item.id === 'author-a');
    assert.equal(row?.target?.seconds, seconds);
    assert.equal(row?.remaining, remaining);
  }
});
