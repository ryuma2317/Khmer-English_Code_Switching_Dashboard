insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('corpus-voice', 'corpus-voice', false, 20971520,
  array['audio/wav','audio/mpeg','audio/mp4','audio/aac','audio/ogg','audio/webm','audio/flac']);

create table public.corpus_voice_projects (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.corpus_teams(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 80),
  unique (team_id, id)
);
create unique index corpus_voice_project_name on public.corpus_voice_projects(team_id, lower(name));

create table public.corpus_voice_uploads (
  id uuid primary key,
  team_id uuid not null,
  project_id uuid not null,
  owner_id uuid references auth.users(id) on delete set null,
  author text not null,
  filename text not null check (char_length(filename) between 1 and 180),
  mime_type text not null check (mime_type in ('audio/wav','audio/mpeg','audio/mp4','audio/aac','audio/ogg','audio/webm','audio/flac')),
  size_bytes integer not null check (size_bytes between 1 and 20971520),
  object_path text not null unique,
  created_at timestamptz not null default now(),
  completed_at timestamptz,
  foreign key (team_id, project_id) references public.corpus_voice_projects(team_id, id) on delete cascade
);
create index corpus_voice_upload_project on public.corpus_voice_uploads(team_id, project_id, completed_at desc) where completed_at is not null;
create index corpus_voice_upload_owner on public.corpus_voice_uploads(owner_id, team_id, project_id, completed_at desc);

alter table public.corpus_voice_projects enable row level security;
alter table public.corpus_voice_uploads enable row level security;
revoke all on public.corpus_voice_projects, public.corpus_voice_uploads from public, anon, authenticated;
grant select, insert, update, delete on public.corpus_voice_projects, public.corpus_voice_uploads to service_role;

create function public.corpus_create_team_with_project(p_actor uuid, p_email text, p_display_name text, p_name text, p_project text)
returns uuid language plpgsql set search_path = '' as $$
declare team uuid;
begin
  team := public.corpus_create_team(p_actor, p_email, p_display_name, p_name);
  insert into public.corpus_voice_projects(team_id, name) values (team, p_project);
  return team;
end;
$$;

create function public.corpus_add_voice_project(p_team uuid, p_actor uuid, p_name text)
returns uuid language sql set search_path = '' as $$
  insert into public.corpus_voice_projects(team_id, name)
  select p_team, p_name from public.corpus_members
  where team_id = p_team and user_id = p_actor and active and role = 'lead'
  returning id;
$$;

create function public.corpus_begin_voice(p_team uuid, p_project uuid, p_actor uuid, p_id uuid, p_filename text, p_mime text, p_bytes integer)
returns text language plpgsql set search_path = '' as $$
declare upload_path text;
begin
  insert into public.corpus_voice_uploads(id, team_id, project_id, owner_id, author, filename, mime_type, size_bytes, object_path)
  select p_id, p_team, p_project, p_actor, actor.name, p_filename, p_mime, p_bytes,
    p_team::text || '/' || p_project::text || '/' || p_actor::text || '/' || p_id::text
  from public.corpus_members actor join public.corpus_voice_projects project on project.team_id = actor.team_id
  where actor.team_id = p_team and actor.user_id = p_actor and actor.active and project.id = p_project
  on conflict (id) do nothing;

  select upload.object_path into upload_path
  from public.corpus_voice_uploads upload join public.corpus_members actor on actor.team_id = upload.team_id
  where upload.id = p_id and upload.team_id = p_team and upload.project_id = p_project and upload.owner_id = p_actor
    and actor.user_id = p_actor and actor.active and upload.filename = p_filename
    and upload.mime_type = p_mime and upload.size_bytes = p_bytes;
  return upload_path;
end;
$$;

create function public.corpus_voice_file(p_team uuid, p_actor uuid, p_id uuid, p_pending boolean)
returns jsonb language sql stable set search_path = '' as $$
  select pg_catalog.jsonb_build_object('path', upload.object_path, 'size', upload.size_bytes, 'mime', upload.mime_type)
  from public.corpus_voice_uploads upload join public.corpus_members actor on actor.team_id = upload.team_id
  where upload.team_id = p_team and upload.id = p_id and actor.user_id = p_actor and actor.active
    and case when p_pending then upload.owner_id = p_actor
      else upload.completed_at is not null and (upload.owner_id = p_actor or actor.role = 'lead') end;
$$;

create function public.corpus_complete_voice(p_team uuid, p_actor uuid, p_id uuid)
returns uuid language sql set search_path = '' as $$
  update public.corpus_voice_uploads upload set completed_at = coalesce(completed_at, now())
  where upload.id = p_id and upload.team_id = p_team and upload.owner_id = p_actor
    and exists(select 1 from public.corpus_members actor
      where actor.team_id = p_team and actor.user_id = p_actor and actor.active)
  returning upload.id;
$$;

create function public.corpus_voice_view(p_team uuid, p_actor uuid, p_project uuid)
returns jsonb language sql stable set search_path = '' as $$
  with actor as (
    select role from public.corpus_members where team_id = p_team and user_id = p_actor and active
  ), uploads as (
    select upload.* from public.corpus_voice_uploads upload cross join actor
    where upload.team_id = p_team and upload.completed_at is not null
      and (actor.role = 'lead' or upload.owner_id = p_actor)
  ), totals as (
    select project_id, count(*) as total from uploads group by project_id
  ), by_author as (
    select project_id, author, count(*) as count
    from uploads where p_project is null or project_id = p_project group by project_id, owner_id, author
  ), recent as (
    select upload.id, upload.project_id, upload.author, upload.filename, upload.completed_at
    from uploads upload where p_project is null or upload.project_id = p_project
    order by upload.completed_at desc, upload.id limit 100
  )
  select pg_catalog.jsonb_build_object(
    'role', actor.role,
    'projects', coalesce((select pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object('id', project.id, 'name', project.name, 'count', coalesce(totals.total, 0))
      order by project.name)
      from public.corpus_voice_projects project left join totals on totals.project_id = project.id
      where project.team_id = p_team), '[]'::jsonb),
    'contributors', coalesce((select pg_catalog.jsonb_agg(pg_catalog.to_jsonb(by_author) order by by_author.author)
      from by_author), '[]'::jsonb),
    'uploads', coalesce((select pg_catalog.jsonb_agg(pg_catalog.to_jsonb(recent) order by recent.completed_at desc)
      from recent), '[]'::jsonb)
  )
  from actor;
$$;

revoke execute on function
  public.corpus_create_team_with_project(uuid,text,text,text,text),
  public.corpus_add_voice_project(uuid,uuid,text),
  public.corpus_begin_voice(uuid,uuid,uuid,uuid,text,text,integer),
  public.corpus_voice_file(uuid,uuid,uuid,boolean),
  public.corpus_complete_voice(uuid,uuid,uuid),
  public.corpus_voice_view(uuid,uuid,uuid)
from public, anon, authenticated;
grant execute on function
  public.corpus_create_team_with_project(uuid,text,text,text,text),
  public.corpus_add_voice_project(uuid,uuid,text),
  public.corpus_begin_voice(uuid,uuid,uuid,uuid,text,text,integer),
  public.corpus_voice_file(uuid,uuid,uuid,boolean),
  public.corpus_complete_voice(uuid,uuid,uuid),
  public.corpus_voice_view(uuid,uuid,uuid)
to service_role;
