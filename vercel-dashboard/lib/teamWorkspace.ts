import { contributorMappings, type Workspace, type MemberInfo } from './workspace';

export const TEAM_SESSION_KEY = 'corpus-active-team';

export function withRoster(workspace: Workspace, roster: MemberInfo[]): Workspace {
  const members = new Map(workspace.members.map(member => [member.id, member]));
  for (const member of roster) members.set(member.id, member);
  return { ...workspace, members: [...members.values()] };
}

export function memberWorkspace(workspace: Workspace, userId: string): Workspace {
  const mappings = workspace.mappings.filter(mapping => mapping.memberId === userId);
  const targets = workspace.targets.filter(target => target.memberId === userId);
  const projects = workspace.projects.filter(project =>
    mappings.some(mapping => mapping.projectKey === project.key)
      || targets.some(target => target.projectKey === project.key))
    .map(project => ({ ...project, coverage: project.coverage === 'complete' ? 'partial' as const : project.coverage }));
  const projectKeys = new Set(projects.map(project => project.key));
  const recordings = projects.flatMap(project => {
    const authors = contributorMappings(workspace, project.key, 'annotator');
    const collectors = contributorMappings(workspace, project.key, 'collector');
    return workspace.recordings.filter(record => record.projectKey === project.key
      && (authors.get(record.annotator ?? '') === userId || collectors.get(record.collector ?? '') === userId));
  });
  return {
    ...workspace, projects, recordings, mappings, targets, batches: [],
    members: workspace.members.filter(member => member.id === userId),
    selectedProject: projectKeys.has(workspace.selectedProject) ? workspace.selectedProject : projects[0]?.key ?? '',
  };
}
