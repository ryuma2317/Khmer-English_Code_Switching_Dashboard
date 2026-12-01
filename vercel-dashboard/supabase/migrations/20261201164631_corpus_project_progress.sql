-- Measure the union of nonblank transcript intervals per recording. Gaps and
-- overlaps must not inflate time, and this value does not change approval.
create function public.corpus_annotation_coverage(p_snapshot jsonb)
returns jsonb language sql immutable set search_path = '' as $$
  with recordings as (
    select record, case when pg_catalog.jsonb_typeof(record -> 'seconds') = 'number'
      then (record ->> 'seconds')::numeric end as duration
    from pg_catalog.jsonb_array_elements(p_snapshot -> 'recordings') as record
    where record ->> 'transcript' ~ '[^[:space:]]'
  ), per_record as (
    select coalesce(coverage.seconds, case when record -> 'completed' = 'true'::jsonb then duration end) as seconds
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

revoke all on function public.corpus_annotation_coverage(jsonb) from public, anon, authenticated;
grant execute on function public.corpus_annotation_coverage(jsonb) to service_role;

alter table public.corpus_project_annotations add column coverage jsonb
  generated always as (public.corpus_annotation_coverage(snapshot)) stored;

alter table public.corpus_voice_uploads add column duration_seconds double precision
  check (duration_seconds > 0 and duration_seconds <= 604800);

create function public.corpus_complete_voice(p_team uuid, p_actor uuid, p_id uuid, p_seconds double precision)
returns uuid language sql set search_path = '' as $$
  update public.corpus_voice_uploads upload
  set completed_at = coalesce(upload.completed_at, now()),
      duration_seconds = coalesce(upload.duration_seconds, p_seconds)
  where upload.id = p_id and upload.team_id = p_team and upload.owner_id = p_actor
    and exists (select 1 from public.corpus_members actor
      where actor.team_id = p_team and actor.user_id = p_actor and actor.active)
  returning upload.id;
$$;
revoke all on function public.corpus_complete_voice(uuid,uuid,uuid,double precision) from public, anon, authenticated;
grant execute on function public.corpus_complete_voice(uuid,uuid,uuid,double precision) to service_role;

create or replace function public.corpus_annotation_totals(p_team uuid, p_actor uuid)
returns jsonb language sql stable set search_path = '' as $$
  select coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
    'project_id', data.project_id, 'owner_id', data.owner_id, 'author', data.author, 'count', data.transcript_count,
    'seconds', data.known_seconds, 'unknown', data.unknown_duration_count, 'updated_at', data.updated_at)
    || data.coverage order by data.author, data.owner_id)
    from public.corpus_project_annotations data where data.team_id = p_team
      and (actor.role = 'lead' or data.owner_id = p_actor)), '[]'::jsonb)
  from public.corpus_members actor where actor.team_id = p_team and actor.user_id = p_actor and actor.active;
$$;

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
    select upload.id, upload.project_id, upload.author, upload.filename, upload.completed_at, upload.duration_seconds
    from uploads upload where p_project is null or upload.project_id = p_project
    order by upload.completed_at desc, upload.id limit 100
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
