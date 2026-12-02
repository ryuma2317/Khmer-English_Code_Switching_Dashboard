-- Older uploads may already contain identical bytes. Keep them and still block new copies.
alter table public.corpus_voice_uploads add column legacy_fingerprint boolean not null default false;
update public.corpus_voice_uploads set legacy_fingerprint = true where completed_at is not null;
drop index public.corpus_audio_fingerprint;
create index corpus_legacy_audio_fingerprint on public.corpus_voice_uploads(team_id, project_id, fingerprint)
  where fingerprint is not null;
create unique index corpus_audio_fingerprint on public.corpus_voice_uploads(team_id, project_id, fingerprint)
  where fingerprint is not null and not legacy_fingerprint;
