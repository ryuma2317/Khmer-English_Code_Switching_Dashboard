'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { TEAM_SESSION_KEY } from '../../lib/teamWorkspace';

type Team = { id: string; name: string; role: 'lead' | 'member' };
type TeamIndex = { user: { name: string; email: string }; teams: Team[]; invites: Array<Pick<Team, 'id' | 'name'>> };
type TeamDetails = { roster: Array<{ id: string; name: string; email: string; role: Team['role'] }>; invitations: Array<{ email: string }> };

async function request<T = unknown>(path = '/api/teams', body?: object): Promise<T> {
  const response = await fetch(path, body && {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  const data = await response.json() as T & { error?: string };
  if (!response.ok) throw new Error(data?.error ?? 'The request failed.');
  return data;
}

function openWorkspace(teamId?: string) {
  if (teamId) sessionStorage.setItem(TEAM_SESSION_KEY, teamId);
  else sessionStorage.removeItem(TEAM_SESSION_KEY);
  location.assign(teamId ? '/dashboard' : '/dashboard?demo=1');
}

export function OpenDemo() {
  return <button className="button" onClick={() => openWorkspace()}>Open the public demo</button>;
}

function TeamSettings({ team }: { team: Team }) {
  const [data, setData] = useState<TeamDetails | null>(null);
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [confirmMember, setConfirmMember] = useState('');
  const path = '/api/teams?team=' + encodeURIComponent(team.id);
  useEffect(() => {
    let active = true;
    request<TeamDetails>(path).then(result => { if (active) setData(result); })
      .catch(failure => { if (active) setError(failure.message); });
    return () => { active = false; };
  }, [path]);

  async function update(body: object, message: string) {
    setBusy(true); setError(''); setNotice('');
    try {
      await request('/api/teams', { ...body, team: team.id });
      setData(await request<TeamDetails>(path));
      setNotice(message);
      return true;
    } catch (failure) { setError((failure as Error).message); }
    finally { setBusy(false); }
    return false;
  }

  async function invite(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const saved = await update({ action: 'invite', email },
      'Invitation saved. Share the website URL with your teammate. They can sign in and accept it in Teams.');
    if (saved) setEmail('');
  }

  async function removeMember(member: string) {
    if (await update({ action: 'remove-member', member }, 'Team access removed.')) setConfirmMember('');
  }

  return (
    <section className="team-settings">
      <form className="inline-form" onSubmit={invite}>
        <label>Teammate’s sign-in email<input type="email" autoComplete="off" required maxLength={254}
          value={email} onChange={event => setEmail(event.target.value)} /></label>
        <button type="submit" className="button primary" disabled={busy}>Invite member</button>
      </form>
      {error && <p role="alert" className="error-notice">{error}</p>}
      {notice && <p role="status" className="helper">{notice}</p>}
      {data && (
        <>
          <ul className="mapping-list" aria-label="Team members">
            {data.roster.map(person => (
              <li key={person.id}>
                <strong>{person.name}</strong><span>{person.email}</span><span className="badge">{person.role}</span>
                {person.role === 'member' && (confirmMember === person.id ? (
                  <div className="actions">
                    <button type="button" className="button" disabled={busy}
                      onClick={() => void removeMember(person.id)}>Confirm removal</button>
                    <button type="button" className="button" disabled={busy} onClick={() => setConfirmMember('')}>Cancel</button>
                  </div>
                ) : <button type="button" className="button" disabled={busy}
                  aria-label={`Remove ${person.name}`} onClick={() => setConfirmMember(person.id)}>Remove</button>)}
              </li>
            ))}
          </ul>
          {data.invitations.length > 0 && <ul className="mapping-list" aria-label="Pending invitations">
            {data.invitations.map(item => (
              <li key={item.email}>
                <span>{item.email}</span><span className="badge warn">Invitation pending</span>
                <button type="button" className="button" disabled={busy} aria-label={`Revoke invitation for ${item.email}`}
                  onClick={() => void update({ action: 'revoke-invite', email: item.email }, 'Invitation revoked.')}>Revoke</button>
              </li>
            ))}
          </ul>}
        </>
      )}
    </section>
  );
}

export function TeamHub() {
  const [data, setData] = useState<TeamIndex | null>(null);
  const [error, setError] = useState('');
  const [teamName, setTeamName] = useState('');
  const [projectName, setProjectName] = useState('');
  const [busy, setBusy] = useState(false);
  const [settings, setSettings] = useState('');
  useEffect(() => {
    let active = true;
    request<TeamIndex>().then(result => {
      if (!result.user) throw new Error('Your session ended. Reload to sign in again.');
      if (active) setData(result);
    })
      .catch(failure => { if (active) setError(failure.message); });
    return () => { active = false; };
  }, []);

  async function change(body: object) {
    setBusy(true); setError('');
    try {
      await request('/api/teams', body);
      setData(await request<TeamIndex>());
      if (body && 'action' in body && body.action === 'create') {
        setTeamName('');
        setProjectName('');
      }
    } catch (failure) { setError((failure as Error).message); }
    finally { setBusy(false); }
  }

  if (!data) return <p role={error ? 'alert' : 'status'}>{error || 'Loading teams…'}</p>;
  return (
    <>
      <div className="snapshot-strip">
        <div><strong>{data.user.name}</strong><span className="muted">{data.user.email}</span></div>
        <div>
          <button className="button" type="button" onClick={() => openWorkspace()}>Local demo</button>
          <form method="post" action="/auth/signout" onSubmit={() => sessionStorage.removeItem(TEAM_SESSION_KEY)}>
            <button type="submit" className="button">Sign out</button>
          </form>
        </div>
      </div>
      {error && <p className="error-notice" role="alert">{error}</p>}
      <div className="two-column">
        <section className="panel">
          <div className="section-title"><h2>Create a team</h2></div>
          <form className="form-grid" onSubmit={event => { event.preventDefault(); void change({ action: 'create', name: teamName, project: projectName }); }}>
            <label>Team name<input required maxLength={80} value={teamName} onChange={event => setTeamName(event.target.value)} /></label>
            <label>Recording project<input required maxLength={80} value={projectName} onChange={event => setProjectName(event.target.value)} /></label>
            <button type="submit" className="button primary" disabled={busy}>Create team</button>
          </form>
        </section>
        <section className="panel">
          <div className="section-title"><h2>Invitations</h2></div>
          {data.invites.length ? data.invites.map(invite => (
            <div className="team-item" key={invite.id}>
              <strong>{invite.name}</strong>
              <button className="button primary" disabled={busy} onClick={() => void change({ action: 'accept', team: invite.id })}>Accept invitation</button>
            </div>
          )) : <p className="muted">No invitations for your signed-in email.</p>}
        </section>
      </div>
      <section className="panel">
        <div className="section-title"><h2>Your teams</h2></div>
        {!data.teams.length && <p className="muted">Create a team or accept an invitation to open a shared workspace.</p>}
        {data.teams.map(team => (
          <div className="team-item" key={team.id}>
            <div><strong>{team.name}</strong> <span className="badge">{team.role}</span></div>
            <div className="actions">
              <button className="button primary" onClick={() => openWorkspace(team.id)}>Open workspace</button>
              {team.role === 'lead' && <button className="button" aria-expanded={settings === team.id}
                onClick={() => setSettings(settings === team.id ? '' : team.id)}>Manage members</button>}
            </div>
            {settings === team.id && <TeamSettings team={team} />}
          </div>
        ))}
      </section>
    </>
  );
}
