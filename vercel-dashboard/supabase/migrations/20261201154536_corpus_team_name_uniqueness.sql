begin;
lock table public.corpus_teams in share row exclusive mode;

create schema corpus_private;
revoke all on schema corpus_private from public, anon, authenticated;
grant usage on schema corpus_private to service_role;

-- Reserve each existing name, including names shared by older teams.
create table corpus_private.team_name_reservations (
  normalized_name text primary key,
  uses integer not null check (uses >= 0)
);
alter table corpus_private.team_name_reservations enable row level security;
revoke all on corpus_private.team_name_reservations from public, anon, authenticated;
grant select, insert, update, delete on corpus_private.team_name_reservations to service_role;

insert into corpus_private.team_name_reservations(normalized_name, uses)
select lower(btrim(name)), count(*) from public.corpus_teams group by lower(btrim(name));

create function corpus_private.reserve_team_name()
returns trigger language plpgsql set search_path = '' as $$
declare
  previous_name text;
  next_name text;
begin
  if tg_op <> 'INSERT' then previous_name := lower(btrim(old.name)); end if;
  if tg_op <> 'DELETE' then next_name := lower(btrim(new.name)); end if;
  if previous_name is not distinct from next_name then return null; end if;

  if next_name is not null then
    insert into corpus_private.team_name_reservations(normalized_name, uses) values (next_name, 1);
  end if;
  if previous_name is not null then
    update corpus_private.team_name_reservations set uses = uses - 1 where normalized_name = previous_name;
    delete from corpus_private.team_name_reservations where normalized_name = previous_name and uses = 0;
  end if;
  return null;
end;
$$;
revoke all on function corpus_private.reserve_team_name() from public, anon, authenticated;
grant execute on function corpus_private.reserve_team_name() to service_role;

create trigger corpus_team_name_reservation
after insert or update of name or delete on public.corpus_teams
for each row execute function corpus_private.reserve_team_name();

create unique index corpus_voice_project_normalized_name
  on public.corpus_voice_projects(team_id, lower(btrim(name)));
drop index public.corpus_voice_project_name;
commit;
