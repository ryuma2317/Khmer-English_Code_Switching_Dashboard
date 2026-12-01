create table public.corpus_teams (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 80),
  revision integer not null default 0,
  snapshot jsonb
);

create table public.corpus_members (
  team_id uuid not null references public.corpus_teams(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  email text not null,
  name text not null,
  role text not null check (role in ('lead', 'member')),
  active boolean not null default true,
  primary key (team_id, user_id)
);

create index corpus_members_identity on public.corpus_members(user_id) where active;

create table public.corpus_invites (
  team_id uuid not null references public.corpus_teams(id) on delete cascade,
  email text not null,
  created_at timestamptz not null default now(),
  primary key (team_id, email)
);

create index corpus_invites_email on public.corpus_invites(email);

alter table public.corpus_teams enable row level security;
alter table public.corpus_members enable row level security;
alter table public.corpus_invites enable row level security;
revoke all on public.corpus_teams, public.corpus_members, public.corpus_invites from public, anon, authenticated;
grant select, insert, update, delete on public.corpus_teams, public.corpus_members, public.corpus_invites to service_role;

create function public.corpus_create_team(p_actor uuid, p_email text, p_display_name text, p_name text)
returns uuid language plpgsql set search_path = '' as $$
declare new_id uuid;
begin
  insert into public.corpus_teams(name) values (p_name) returning id into new_id;
  insert into public.corpus_members(team_id, user_id, email, name, role)
    values (new_id, p_actor, p_email, p_display_name, 'lead');
  return new_id;
end;
$$;

create function public.corpus_accept_invite(p_team uuid, p_actor uuid, p_email text, p_display_name text)
returns boolean language plpgsql set search_path = '' as $$
begin
  delete from public.corpus_invites where team_id = p_team and email = p_email
    and created_at >= pg_catalog.now() - interval '7 days';
  if not found then
    return exists(select 1 from public.corpus_members where team_id = p_team and user_id = p_actor and active);
  end if;
  insert into public.corpus_members(team_id, user_id, email, name, role)
    values (p_team, p_actor, p_email, p_display_name, 'member')
    on conflict (team_id, user_id) do update
      set active = true, email = excluded.email, name = excluded.name;
  return true;
end;
$$;

create function public.corpus_read_team(p_team uuid, p_actor uuid)
returns jsonb language sql stable set search_path = '' as $$
  select pg_catalog.jsonb_build_object(
    'team', pg_catalog.jsonb_build_object('id', t.id, 'name', t.name, 'revision', t.revision, 'role', actor.role),
    'snapshot', t.snapshot,
    'roster', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
      'id', m.user_id, 'name', m.name, 'email', m.email, 'role', m.role, 'active', m.active
    ) order by m.name) from public.corpus_members m where m.team_id = t.id), '[]'::jsonb)
  )
  from public.corpus_teams t join public.corpus_members actor on actor.team_id = t.id
  where t.id = p_team and actor.user_id = p_actor and actor.active;
$$;

create function public.corpus_save_team(p_team uuid, p_actor uuid, p_revision integer, p_snapshot jsonb)
returns integer language sql set search_path = '' as $$
  update public.corpus_teams t set revision = t.revision + 1, snapshot = p_snapshot
  where t.id = p_team and t.revision = p_revision
    and exists(select 1 from public.corpus_members m
      where m.team_id = t.id and m.user_id = p_actor and m.active and m.role = 'lead')
  returning t.revision;
$$;

create function public.corpus_remove_member(p_team uuid, p_actor uuid, p_member uuid)
returns boolean language plpgsql set search_path = '' as $$
begin
  update public.corpus_members m set active = false
  where m.team_id = p_team and m.user_id = p_member and m.active and m.role = 'member'
    and exists(select 1 from public.corpus_members lead
      where lead.team_id = m.team_id and lead.user_id = p_actor and lead.active and lead.role = 'lead');
  if not found then return false; end if;
  update public.corpus_teams set revision = revision + 1 where id = p_team;
  return true;
end;
$$;

revoke execute on function
  public.corpus_create_team(uuid,text,text,text), public.corpus_accept_invite(uuid,uuid,text,text),
  public.corpus_read_team(uuid,uuid), public.corpus_save_team(uuid,uuid,integer,jsonb),
  public.corpus_remove_member(uuid,uuid,uuid)
from public, anon, authenticated;
grant execute on function
  public.corpus_create_team(uuid,text,text,text), public.corpus_accept_invite(uuid,uuid,text,text),
  public.corpus_read_team(uuid,uuid), public.corpus_save_team(uuid,uuid,integer,jsonb),
  public.corpus_remove_member(uuid,uuid,uuid)
to service_role;
