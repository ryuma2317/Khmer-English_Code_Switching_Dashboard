import { verifiedUser, teamDatabase } from '@/lib/authServer';
import { isWorkspace } from '@/lib/storage';
import { memberWorkspace, withRoster } from '@/lib/teamWorkspace';
import { EMPTY } from '@/lib/workspace';

export const dynamic = 'force-dynamic';

const LIMIT = 3 * 1024 * 1024;
const teamIdPattern = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const invitationCutoff = () => new Date(Date.now() - 7 * 86400 * 1000).toISOString();
type Team = { id: string; name: string; revision: number; role: 'lead' | 'member' };
type SnapshotRow = {
  team: Team;
  snapshot: unknown;
  roster: Array<{ id: string; email: string; name: string; role: Team['role']; active: boolean }>;
};
const json = (data: object, status = 200) => Response.json(data, {
  status, headers: { 'Cache-Control': 'private, no-store' },
});
const fail = (error: string, status: number) => json({ error }, status);

export async function GET(request: Request) {
  const id = new URL(request.url).searchParams.get('team');
  const user = await verifiedUser();
  if (!user) return id ? fail('Sign in to open a team.', 401) : json({ user: null, teams: [], invites: [] });
  const db = teamDatabase();
  if (!db) return fail('Shared workspaces are unavailable.', 503);
  if (id) {
    if (!teamIdPattern.test(id)) return fail('Team not found.', 404);
    const result = await db.rpc('corpus_read_team', { p_team: id, p_actor: user.id });
    if (result.error) return fail('The team could not be loaded.', 503);
    const row = result.data as SnapshotRow | null;
    if (!row) return fail('You do not have access to this team.', 404);
    const stored = row.snapshot ?? EMPTY;
    if (!isWorkspace(stored)) return fail('The team snapshot could not be read.', 500);
    const inactive = new Set(row.roster.filter(person => !person.active).map(person => person.id));
    const roster = row.roster.filter(person => person.active);
    const workspace = withRoster({
      ...stored, revision: row.team.revision,
      members: stored.members.filter(member => !inactive.has(member.id)),
      mappings: stored.mappings.filter(mapping => !inactive.has(mapping.memberId)),
      targets: stored.targets.filter(target => !inactive.has(target.memberId)),
    }, roster.map(({ id, name }) => ({ id, name })));
    if (row.team.role === 'member') return json({ team: row.team, workspace: memberWorkspace(workspace, user.id) });
    const pending = await db.from('corpus_invites').select('email').eq('team_id', id)
      .gte('created_at', invitationCutoff()).order('email');
    if (pending.error) return fail('Pending invitations could not be loaded.', 503);
    return json({ team: row.team, workspace, roster, invitations: pending.data });
  }
  const [memberships, invites] = await Promise.all([
    db.from('corpus_members').select('role,corpus_teams(id,name)').eq('user_id', user.id).eq('active', true),
    db.from('corpus_invites').select('corpus_teams(id,name)').eq('email', user.email)
      .gte('created_at', invitationCutoff()),
  ]);
  if (memberships.error || invites.error) return fail('Teams could not be loaded.', 503);
  const teamRows = memberships.data as unknown as Array<{ role: Team['role']; corpus_teams: Pick<Team, 'id' | 'name'> }>;
  const inviteRows = invites.data as unknown as Array<{ corpus_teams: Pick<Team, 'id' | 'name'> }>;
  const teams = teamRows.map(row => ({ ...row.corpus_teams, role: row.role })).sort((a, b) => a.name.localeCompare(b.name));
  return json({ user: { name: user.name, email: user.email }, teams, invites: inviteRows.map(row => row.corpus_teams) });
}

async function readBody(request: Request) {
  const reader = request.body?.getReader();
  if (!reader) return null;
  const decoder = new TextDecoder();
  const parts: string[] = [];
  let size = 0;
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > LIMIT) {
      await reader.cancel();
      return null;
    }
    parts.push(decoder.decode(value, { stream: true }));
  }
  parts.push(decoder.decode());
  return JSON.parse(parts.join('')) as Record<string, unknown> | null;
}

export async function POST(request: Request) {
  const origin = request.headers.get('origin');
  const fetchSite = request.headers.get('sec-fetch-site');
  if ((origin && origin !== new URL(request.url).origin) || (fetchSite && fetchSite !== 'same-origin')
    || !request.headers.get('content-type')?.startsWith('application/json')) {
    return fail('This action must come from the dashboard.', 403);
  }
  const user = await verifiedUser();
  if (!user) return fail('Sign in with a verified email to use a team workspace.', 401);
  const db = teamDatabase();
  if (!db) return fail('Shared workspaces are unavailable.', 503);
  let body: Record<string, unknown> | null;
  try { body = await readBody(request); } catch { return fail('Invalid request.', 400); }
  if (!body) return fail('A shared workspace save can contain up to 3 MiB.', 413);

  const identity = { p_actor: user.id, p_email: user.email, p_display_name: user.name };
  if (body.action === 'create') {
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    if (!name || name.length > 80) return fail('Enter a team name of up to 80 characters.', 400);
    const project = typeof body.project === 'string' ? body.project.trim() : name;
    if (!project || project.length > 80) return fail('Enter a recording project name of up to 80 characters.', 400);
    const result = await db.rpc('corpus_create_team_with_project', { ...identity, p_name: name, p_project: project });
    if (result.error?.code === '23505') return fail('A team already uses that name. Choose a different team name.', 409);
    return result.error ? fail('The team could not be created.', 503) : json({ id: result.data }, 201);
  }
  const id = typeof body.team === 'string' ? body.team : '';
  if (!teamIdPattern.test(id)) return fail('Choose a valid team.', 400);
  if (body.action === 'accept') {
    const result = await db.rpc('corpus_accept_invite', { ...identity, p_team: id });
    if (result.error) return fail('The invitation could not be accepted.', 503);
    return result.data ? json({ id }) : fail('No active invitation matches your email.', 404);
  }
  const membership = await db.from('corpus_members').select('role').eq('team_id', id)
    .eq('user_id', user.id).eq('active', true).maybeSingle();
  if (membership.error) return fail('Team access could not be checked.', 503);
  if (!membership.data) return fail('You do not have access to this team.', 404);
  if (membership.data.role !== 'lead') return fail('A team lead must make this change.', 403);

  if (body.action === 'invite' || body.action === 'revoke-invite') {
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return fail('Enter a valid email address.', 400);
    if (body.action === 'revoke-invite') {
      const result = await db.from('corpus_invites').delete().eq('team_id', id).eq('email', email);
      return result.error ? fail('The invitation could not be revoked.', 503) : json({ id });
    }
    const active = await db.from('corpus_members').select('user_id').eq('team_id', id)
      .eq('email', email).eq('active', true).limit(1);
    if (active.error) return fail('Team membership could not be checked.', 503);
    if (active.data.length) return fail('That email already belongs to this team.', 409);
    const result = await db.from('corpus_invites').upsert({ team_id: id, email, created_at: new Date().toISOString() });
    return result.error ? fail('The invitation could not be created.', 503) : json({ id });
  }
  if (body.action === 'remove-member') {
    if (typeof body.member !== 'string' || !teamIdPattern.test(body.member)) return fail('Choose a valid member.', 400);
    const result = await db.rpc('corpus_remove_member', { p_team: id, p_actor: user.id, p_member: body.member });
    if (result.error) return fail('The member could not be removed.', 503);
    return result.data ? json({ id }) : fail('That user is not an active member.', 404);
  }
  if (body.action === 'save' && isWorkspace(body.workspace)) {
    const result = await db.rpc('corpus_save_team', {
      p_team: id, p_actor: user.id, p_revision: body.workspace.revision, p_snapshot: body.workspace,
    });
    if (result.error) return fail('The workspace could not be saved.', 503);
    return typeof result.data === 'number'
      ? json({ revision: result.data }) : fail('The workspace changed. Reload it and try again.', 409);
  }
  return fail('Invalid team action or workspace data.', 400);
}
