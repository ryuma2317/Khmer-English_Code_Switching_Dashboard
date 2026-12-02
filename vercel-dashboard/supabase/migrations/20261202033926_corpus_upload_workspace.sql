-- Preserve older combined submissions while giving each new file its own identity.
create or replace function public.corpus_annotation_coverage(p_snapshot jsonb)
returns jsonb language sql immutable set search_path = '' as $$
  with recordings as (
    select record, case when pg_catalog.jsonb_typeof(record -> 'seconds') = 'number'
      then (record ->> 'seconds')::numeric end as duration
    from pg_catalog.jsonb_array_elements(p_snapshot -> 'recordings') as record
    where record ->> 'transcript' ~ '[^[:space:]]'
  ), per_record as (
    select coalesce(coverage.seconds, duration) as seconds
    from recordings
    cross join lateral (select coalesce(record #> '{raw,annotation,segments}',
      record #> '{raw,job,annotation,segments}', record #> '{raw,annotations}', record #> '{raw,job,annotations}') as segments) as source
    cross join lateral (
      select sum(upper(piece) - lower(piece)) as seconds
      from pg_catalog.unnest((
        select pg_catalog.range_agg(pg_catalog.numrange(start_at, end_at, '[)'))
        from (
          select case when pg_catalog.jsonb_typeof(segment -> 'start') = 'number'
                        and pg_catalog.jsonb_typeof(segment -> 'end') = 'number'
                      then (segment ->> 'start')::numeric end as start_at,
                 case when pg_catalog.jsonb_typeof(segment -> 'end') = 'number'
                      then least((segment ->> 'end')::numeric, recordings.duration) end as end_at
          from pg_catalog.jsonb_array_elements(
            case when pg_catalog.jsonb_typeof(source.segments) = 'array' then source.segments else '[]'::jsonb end
          ) as segment
          where segment ->> 'text' ~ '[^[:space:]]'
        ) as bounds where start_at >= 0 and end_at > start_at
      )) as piece
    ) as coverage
  )
  select pg_catalog.jsonb_build_object('annotated_seconds', coalesce(sum(seconds), 0),
    'untimed', count(*) filter (where seconds is null))
  from per_record;
$$;

alter table public.corpus_project_annotations add column submission_id uuid not null default gen_random_uuid();
create unique index corpus_legacy_submission_id on public.corpus_project_annotations(submission_id);

create table public.corpus_annotation_uploads (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null,
  project_id uuid not null,
  owner_id uuid not null references auth.users(id) on delete cascade,
  author text not null,
  filename text not null,
  fingerprint text not null check (fingerprint ~ '^[0-9a-f]{64}$'),
  snapshot jsonb not null,
  record_keys text[] not null,
  coverage jsonb generated always as (public.corpus_annotation_coverage(snapshot)) stored,
  created_at timestamptz not null default now(),
  foreign key (team_id, project_id) references public.corpus_voice_projects(team_id, id) on delete cascade,
  unique (team_id, project_id, fingerprint)
);
alter table public.corpus_annotation_uploads enable row level security;
revoke all on public.corpus_annotation_uploads from public, anon, authenticated;
grant select, insert, delete on public.corpus_annotation_uploads to service_role;

-- Use the native task ID across export variants. Label Studio keeps its project namespace.
create function public.corpus_submission_keys(p_snapshot jsonb)
returns text[] language sql immutable set search_path = '' as $$
  select coalesce(array_agg(distinct case when row ->> 'source' = 'speech-platform'
    then 'native:' || (row ->> 'taskId') else 'label:' || (row ->> 'key') end), '{}'::text[])
  from pg_catalog.jsonb_array_elements(p_snapshot -> 'recordings') row;
$$;

create function public.corpus_add_annotation_upload(p_team uuid, p_project uuid, p_actor uuid,
  p_filename text, p_fingerprint text, p_snapshot jsonb)
returns text language plpgsql set search_path = '' as $$
declare
  uploader text;
  keys text[] := public.corpus_submission_keys(p_snapshot);
begin
  select member.name into uploader from public.corpus_members member
  join public.corpus_voice_projects project on project.team_id = member.team_id
  where member.team_id = p_team and member.user_id = p_actor and member.active and project.id = p_project;
  if not found then return 'missing'; end if;
  if cardinality(keys) <> pg_catalog.jsonb_array_length(p_snapshot -> 'recordings') then return 'duplicate'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_project::text, 0));
  if exists (select 1 from public.corpus_annotation_uploads upload
    where upload.team_id = p_team and upload.project_id = p_project
      and (upload.fingerprint = p_fingerprint or upload.record_keys && keys))
    or exists (select 1 from public.corpus_project_annotations previous
      where previous.team_id = p_team and previous.project_id = p_project
        and public.corpus_submission_keys(previous.snapshot) && keys)
  then return 'duplicate'; end if;
  insert into public.corpus_annotation_uploads(team_id, project_id, owner_id, author, filename, fingerprint, snapshot, record_keys)
  values (p_team, p_project, p_actor, uploader, p_filename, p_fingerprint, p_snapshot, keys);
  return 'saved';
end;
$$;

create function public.corpus_annotation_feed(p_team uuid, p_actor uuid, p_project uuid, p_details boolean)
returns jsonb language sql stable set search_path = '' as $$
  with actor as (
    select role from public.corpus_members where team_id = p_team and user_id = p_actor and active
  ), submissions as (
    select fresh.id, fresh.project_id, fresh.owner_id, fresh.author, fresh.filename,
      fresh.created_at, fresh.coverage, fresh.snapshot, false as legacy
    from public.corpus_annotation_uploads fresh cross join actor
    where fresh.team_id = p_team and (actor.role = 'lead' or fresh.owner_id = p_actor)
    union all
    select old.submission_id, old.project_id, old.owner_id, old.author, 'Earlier annotation uploads',
      old.updated_at, public.corpus_annotation_coverage(old.snapshot), old.snapshot, true
    from public.corpus_project_annotations old cross join actor
    where old.team_id = p_team and (actor.role = 'lead' or old.owner_id = p_actor)
  )
  select coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
    'id', upload.id, 'project_id', upload.project_id, 'owner_id', upload.owner_id,
    'author', upload.author, 'filename', upload.filename, 'updated_at', upload.created_at,
    'count', (select count(*) from pg_catalog.jsonb_array_elements(upload.snapshot -> 'recordings') row
      where row ->> 'transcript' ~ '[^[:space:]]'),
    'legacy', upload.legacy, 'records', case when p_details then (
      select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
        'id', coalesce(row ->> 'taskId', row ->> 'key', ''), 'name', coalesce(row ->> 'audio', ''), 'transcript', row ->> 'transcript',
        'seconds', timing.coverage -> 'annotated_seconds', 'timed', (timing.coverage ->> 'untimed') = '0'
      )), '[]'::jsonb) from pg_catalog.jsonb_array_elements(upload.snapshot -> 'recordings') row
      cross join lateral (select public.corpus_annotation_coverage(pg_catalog.jsonb_build_object(
        'recordings', pg_catalog.jsonb_build_array(row))) as coverage) timing
      where row ->> 'transcript' ~ '[^[:space:]]'
    ) else '[]'::jsonb end) || upload.coverage order by upload.created_at desc, upload.id)
    from submissions upload where p_project is null or upload.project_id = p_project), '[]'::jsonb)
  from actor;
$$;

create function public.corpus_remove_annotation_upload(p_team uuid, p_actor uuid, p_id uuid)
returns boolean language plpgsql set search_path = '' as $$
begin
  if not exists(select 1 from public.corpus_members
    where team_id = p_team and user_id = p_actor and active) then return false; end if;
  delete from public.corpus_annotation_uploads where team_id = p_team and owner_id = p_actor and id = p_id;
  if found then return true; end if;
  delete from public.corpus_project_annotations where team_id = p_team and owner_id = p_actor and submission_id = p_id;
  return found;
end;
$$;

alter table public.corpus_voice_uploads add column fingerprint text check (fingerprint ~ '^[0-9a-f]{64}$');
create unique index corpus_audio_fingerprint on public.corpus_voice_uploads(team_id, project_id, fingerprint)
  where fingerprint is not null;

create function public.corpus_reserve_audio(p_team uuid, p_project uuid, p_actor uuid, p_id uuid,
  p_filename text, p_mime text, p_bytes integer, p_fingerprint text)
returns jsonb language plpgsql set search_path = '' as $$
declare path text;
begin
  if not exists(select 1 from public.corpus_members member
    join public.corpus_voice_projects project on project.team_id = member.team_id
    where member.team_id = p_team and member.user_id = p_actor and member.active and project.id = p_project)
  then return '{}'::jsonb; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_project::text, 1));
  if exists(select 1 from public.corpus_voice_uploads where team_id = p_team and project_id = p_project
    and id <> p_id and fingerprint = p_fingerprint)
  then return '{"duplicate":true}'::jsonb; end if;
  if exists(select 1 from public.corpus_voice_uploads where id = p_id and fingerprint is not null
    and fingerprint <> p_fingerprint) then return '{}'::jsonb; end if;
  path := public.corpus_begin_voice(p_team, p_project, p_actor, p_id, p_filename, p_mime, p_bytes);
  if path is null then return '{}'::jsonb; end if;
  update public.corpus_voice_uploads set fingerprint = p_fingerprint where id = p_id;
  return pg_catalog.jsonb_build_object('path', path);
end;
$$;

create function public.corpus_remove_audio(p_team uuid, p_actor uuid, p_id uuid)
returns boolean language sql set search_path = '' as $$
  with removed as (
    delete from public.corpus_voice_uploads upload where upload.team_id = p_team and upload.id = p_id
      and upload.owner_id = p_actor and exists(select 1 from public.corpus_members
        where team_id = p_team and user_id = p_actor and active)
    returning id
  )
  select exists(select 1 from removed);
$$;

revoke all on function public.corpus_submission_keys(jsonb),
  public.corpus_add_annotation_upload(uuid,uuid,uuid,text,text,jsonb),
  public.corpus_annotation_feed(uuid,uuid,uuid,boolean),
  public.corpus_remove_annotation_upload(uuid,uuid,uuid),
  public.corpus_reserve_audio(uuid,uuid,uuid,uuid,text,text,integer,text),
  public.corpus_remove_audio(uuid,uuid,uuid) from public, anon, authenticated;
grant execute on function public.corpus_submission_keys(jsonb),
  public.corpus_add_annotation_upload(uuid,uuid,uuid,text,text,jsonb),
  public.corpus_annotation_feed(uuid,uuid,uuid,boolean),
  public.corpus_remove_annotation_upload(uuid,uuid,uuid),
  public.corpus_reserve_audio(uuid,uuid,uuid,uuid,text,text,integer,text),
  public.corpus_remove_audio(uuid,uuid,uuid) to service_role;

create or replace function public.corpus_voice_view(p_team uuid, p_actor uuid, p_project uuid)
returns jsonb language sql stable set search_path = '' as $$
  with actor as (
    select role from public.corpus_members where team_id = p_team and user_id = p_actor and active
  ), uploads as (
    select upload.* from public.corpus_voice_uploads upload cross join actor
    where upload.team_id = p_team and upload.completed_at is not null
      and (actor.role = 'lead' or upload.owner_id = p_actor)
  ), totals as (
    select project_id, count(*) as count, coalesce(sum(duration_seconds), 0) as recorded_seconds,
      count(*) filter (where duration_seconds is null) as untimed_recordings
    from uploads group by project_id
  ), by_author as (
    select project_id, owner_id, author, count(*) as count, coalesce(sum(duration_seconds), 0) as recorded_seconds,
      count(*) filter (where duration_seconds is null) as untimed_recordings, max(completed_at) as last_upload
    from uploads where p_project is null or project_id = p_project group by project_id, owner_id, author
  ), recent as (
    select upload.id, upload.project_id, upload.author, upload.owner_id, upload.filename, upload.completed_at, upload.duration_seconds
    from uploads upload where p_project is null or upload.project_id = p_project
    order by upload.completed_at desc, upload.id
  )
  select pg_catalog.jsonb_build_object(
    'role', actor.role,
    'projects', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', project.id,
      'name', project.name, 'count', coalesce(totals.count, 0), 'recorded_seconds', coalesce(totals.recorded_seconds, 0),
      'untimed_recordings', coalesce(totals.untimed_recordings, 0)) order by project.name)
      from public.corpus_voice_projects project left join totals on totals.project_id = project.id
      where project.team_id = p_team), '[]'::jsonb),
    'members', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
      'id', member.user_id, 'name', member.name, 'role', member.role) order by member.name, member.user_id)
      from public.corpus_members member where member.team_id = p_team and member.active and actor.role = 'lead'), '[]'::jsonb),
    'contributors', coalesce((select pg_catalog.jsonb_agg(pg_catalog.to_jsonb(by_author) order by by_author.author)
      from by_author), '[]'::jsonb),
    'uploads', coalesce((select pg_catalog.jsonb_agg(pg_catalog.to_jsonb(recent) order by recent.completed_at desc, recent.id)
      from recent), '[]'::jsonb)
  )
  from actor;
$$;
