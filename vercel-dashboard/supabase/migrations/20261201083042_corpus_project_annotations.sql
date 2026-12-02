create table public.corpus_project_annotations (
  team_id uuid not null,
  project_id uuid not null,
  owner_id uuid not null references auth.users(id) on delete cascade,
  author text not null,
  revision integer not null check (revision > 0),
  snapshot jsonb not null,
  transcript_count integer not null check (transcript_count > 0),
  known_seconds double precision not null check (known_seconds >= 0),
  unknown_duration_count integer not null check (unknown_duration_count between 0 and transcript_count),
  updated_at timestamptz not null default now(),
  primary key (team_id, project_id, owner_id),
  foreign key (team_id, project_id) references public.corpus_voice_projects(team_id, id) on delete cascade
);
create index corpus_project_annotations_owner on public.corpus_project_annotations(owner_id);
alter table public.corpus_project_annotations enable row level security;
revoke all on public.corpus_project_annotations from public, anon, authenticated;
grant select, insert, update, delete on public.corpus_project_annotations to service_role;

create function public.corpus_read_own_annotations(p_team uuid, p_project uuid, p_actor uuid)
returns jsonb language sql stable set search_path = '' as $$
  select pg_catalog.jsonb_build_object('revision', coalesce(data.revision, 0), 'snapshot', data.snapshot)
  from public.corpus_voice_projects project
  join public.corpus_members actor on actor.team_id = project.team_id
  left join public.corpus_project_annotations data on data.team_id = project.team_id
    and data.project_id = project.id and data.owner_id = actor.user_id
  where project.team_id = p_team and project.id = p_project and actor.user_id = p_actor and actor.active;
$$;

create function public.corpus_save_own_annotations(p_team uuid, p_project uuid, p_actor uuid, p_revision integer,
  p_snapshot jsonb, p_count integer, p_seconds double precision, p_unknown integer)
returns integer language sql set search_path = '' as $$
  insert into public.corpus_project_annotations as data
    (team_id, project_id, owner_id, author, revision, snapshot, transcript_count, known_seconds, unknown_duration_count)
  select p_team, p_project, p_actor, actor.name, p_revision + 1, p_snapshot, p_count, p_seconds, p_unknown
  from public.corpus_voice_projects project join public.corpus_members actor on actor.team_id = project.team_id
  where project.team_id = p_team and project.id = p_project and actor.user_id = p_actor and actor.active
    and (p_revision = 0 or exists(select 1 from public.corpus_project_annotations old
      where old.team_id = p_team and old.project_id = p_project and old.owner_id = p_actor and old.revision = p_revision))
  on conflict (team_id, project_id, owner_id) do update set
    author = excluded.author, revision = excluded.revision, snapshot = excluded.snapshot,
    transcript_count = excluded.transcript_count, known_seconds = excluded.known_seconds,
    unknown_duration_count = excluded.unknown_duration_count, updated_at = now()
  where data.revision = p_revision
  returning data.revision;
$$;

create function public.corpus_annotation_totals(p_team uuid, p_actor uuid)
returns jsonb language sql stable set search_path = '' as $$
  select coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
    'project_id', data.project_id, 'author', data.author, 'count', data.transcript_count,
    'seconds', data.known_seconds, 'unknown', data.unknown_duration_count) order by data.author)
    from public.corpus_project_annotations data where data.team_id = p_team
      and (actor.role = 'lead' or data.owner_id = p_actor)), '[]'::jsonb)
  from public.corpus_members actor where actor.team_id = p_team and actor.user_id = p_actor and actor.active;
$$;

revoke execute on function
  public.corpus_read_own_annotations(uuid,uuid,uuid),
  public.corpus_save_own_annotations(uuid,uuid,uuid,integer,jsonb,integer,double precision,integer),
  public.corpus_annotation_totals(uuid,uuid)
from public, anon, authenticated;
grant execute on function
  public.corpus_read_own_annotations(uuid,uuid,uuid),
  public.corpus_save_own_annotations(uuid,uuid,uuid,integer,jsonb,integer,double precision,integer),
  public.corpus_annotation_totals(uuid,uuid)
to service_role;
