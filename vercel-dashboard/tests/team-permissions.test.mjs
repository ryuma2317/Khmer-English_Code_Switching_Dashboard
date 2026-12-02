import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import test from 'node:test';
import { PGlite } from '@electric-sql/pglite';

test('team access follows invitation, membership, and snapshot revision rules', async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon;
      create role authenticated;
      create role service_role bypassrls;
      create schema auth;
      create table auth.users (id uuid primary key);
      create schema storage;
      create table storage.buckets (
        id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]
      );
    `);
    await db.exec(await readFile(new URL('../supabase/migrations/20261201000000_corpus_teams.sql', import.meta.url), 'utf8'));
    await db.exec(await readFile(new URL('../supabase/migrations/20261201074935_corpus_voice_projects.sql', import.meta.url), 'utf8'));
    await db.exec(await readFile(new URL('../supabase/migrations/20261201083042_corpus_project_annotations.sql', import.meta.url), 'utf8'));
    await db.exec("insert into corpus_teams(name) values ('Existing Team'), (' existing team ')");
    await db.exec(await readFile(new URL('../supabase/migrations/20261201154536_corpus_team_name_uniqueness.sql', import.meta.url), 'utf8'));
    const lead = '10000000-0000-0000-0000-000000000001';
    const member = '10000000-0000-0000-0000-000000000002';
    const outsider = '10000000-0000-0000-0000-000000000003';
    await db.query('insert into auth.users values ($1), ($2), ($3)', [lead, member, outsider]);
    await db.exec('set role service_role');

    async function value(sql, args) {
      const { rows } = await db.query(sql + ' as result', args);
      return rows[0].result;
    }

    const team = await value('select corpus_create_team_with_project($1,$2,$3,$4,$5)', [lead, 'lead@example.com', 'Lead', 'Corpus', 'Voices']);
    const createTeam = (name, projectName = 'Voices') =>
      value('select corpus_create_team_with_project($1,$2,$3,$4,$5)', [lead, 'lead@example.com', 'Lead', name, projectName]);
    await assert.rejects(createTeam(' cOrPuS '), /duplicate key/);
    assert.equal((await db.query("select count(*)::int as total from corpus_teams where lower(btrim(name)) = 'existing team'")).rows[0].total, 2);
    await assert.rejects(createTeam('EXISTING TEAM'), /duplicate key/);
    await db.exec("delete from corpus_teams where name = 'Existing Team'");
    await assert.rejects(createTeam(' Existing Team '), /duplicate key/);
    await db.exec("update corpus_teams set name = 'Former team' where name = ' existing team '");
    assert.ok(await createTeam('Existing Team'));
    await assert.rejects(value('select corpus_add_voice_project($1,$2,$3)', [team, lead, ' vOiCeS ']), /duplicate key/);
    assert.ok(await createTeam('Second team', 'VOICES'));
    const read = (actor) => value('select corpus_read_team($1,$2)', [team, actor]);
    const accept = (actor, email) => value('select corpus_accept_invite($1,$2,$3,$4)', [team, actor, email, 'Member']);
    const save = (actor, revision) => value('select corpus_save_team($1,$2,$3,$4)', [team, actor, revision, { projects: [] }]);
    const remove = (actor, target) => value('select corpus_remove_member($1,$2,$3)', [team, actor, target]);

    assert.equal((await read(lead)).team.role, 'lead');
    assert.equal(await read(outsider), null);
    assert.equal(await accept(member, 'member@example.com'), false);

    await db.query("insert into corpus_invites values ($1, $2, now() - interval '8 days')", [team, 'member@example.com']);
    assert.equal(await accept(member, 'member@example.com'), false);
    await db.query('update corpus_invites set created_at = now() where team_id = $1', [team]);
    assert.equal(await accept(outsider, 'outsider@example.com'), false);
    assert.equal(await accept(member, 'member@example.com'), true);
    assert.equal(await accept(member, 'member@example.com'), true);
    assert.equal((await read(member)).team.role, 'member');

    const voice = (actor, project = null) => value('select corpus_voice_view($1,$2,$3)', [team, actor, project]);
    const project = (await voice(lead)).projects[0];
    assert.equal(project.name, 'Voices');
    assert.equal(project.count, 0);
    assert.equal(await voice(outsider), null);
    assert.equal(await value('select corpus_add_voice_project($1,$2,$3)', [team, member, 'Forbidden']), null);
    const memberUpload = '20000000-0000-0000-0000-000000000001';
    const leadUpload = '20000000-0000-0000-0000-000000000002';
    const reserve = (actor, id) => value('select corpus_begin_voice($1,$2,$3,$4,$5,$6,$7)',
      [team, project.id, actor, id, 'voice.wav', 'audio/wav', 500]);
    const complete = (actor, id) => value('select corpus_complete_voice($1,$2,$3)', [team, actor, id]);
    const file = (actor, id, pending = false) => value('select corpus_voice_file($1,$2,$3,$4)', [team, actor, id, pending]);
    assert.equal(await reserve(outsider, memberUpload), null);
    assert.equal(await reserve(member, memberUpload), [team, project.id, member, memberUpload].join('/'));
    assert.equal(await reserve(lead, memberUpload), null);
    assert.equal(await file(lead, memberUpload), null);
    assert.equal(await file(lead, memberUpload, true), null);
    assert.equal((await voice(lead)).projects[0].count, 0);
    assert.equal(await complete(lead, memberUpload), null);
    assert.equal(await complete(member, memberUpload), memberUpload);
    await reserve(lead, leadUpload);
    await complete(lead, leadUpload);
    assert.equal((await voice(lead)).projects[0].count, 2);
    assert.deepEqual((await voice(member)).uploads.map(item => item.id), [memberUpload]);
    assert.equal((await voice(member)).projects[0].count, 1);
    assert.equal(await file(member, leadUpload), null);
    assert.ok(await file(lead, memberUpload));
    const annotations = actor => value('select corpus_annotation_totals($1,$2)', [team, actor]);
    const own = actor => value('select corpus_read_own_annotations($1,$2,$3)', [team, project.id, actor]);
    const submit = (actor, revision) => value('select corpus_save_own_annotations($1,$2,$3,$4,$5,$6,$7,$8)',
      [team, project.id, actor, revision, { recordings: [] }, 10, 30, 1]);
    assert.deepEqual(await own(member), { revision: 0, snapshot: null });
    assert.equal(await own(outsider), null);
    assert.equal(await submit(outsider, 0), null);
    assert.equal(await submit(member, 0), 1);
    assert.equal(await submit(member, 0), null);
    assert.equal(await submit(lead, 0), 1);
    assert.equal(await submit(member, 1), 2);
    assert.equal((await annotations(lead)).length, 2);
    assert.deepEqual((await annotations(member)).map(row => [row.author, row.count, row.seconds, row.unknown]), [['Member',10,30,1]]);

    // Simulate submissions saved before annotated time was tracked.
    const legacy = { recordings: [
      { transcript: 'Sample', seconds: null, raw: { annotation: { segments: [
        { start: 2, end: 5, text: 'first' },
        { start: 4, end: 6.5, text: 'overlap' },
        { start: 8, end: 9, text: 'second' },
        { start: 9, end: 40, text: '' },
      ] } } },
      { transcript: 'Missing timing', seconds: null, raw: {} },
      { transcript: 'Completed', seconds: 12, completed: true },
      { transcript: 'Unverified', seconds: 10, completed: false },
    ] };
    assert.equal(await value('select corpus_save_own_annotations($1,$2,$3,$4,$5,$6,$7,$8)',
      [team, project.id, member, 2, legacy, 4, 22, 2]), 3);
    await db.exec('reset role');
    await db.exec(await readFile(new URL('../supabase/migrations/20261201164631_corpus_project_progress.sql', import.meta.url), 'utf8'));
    await db.exec('set role service_role');
    const [legacyProgress] = await annotations(member);
    assert.equal(legacyProgress.annotated_seconds, 17.5);
    assert.equal(legacyProgress.untimed, 2);
    assert.equal(legacyProgress.owner_id, member);
    const clearProgress = { recordings: [{ transcript: 'New', seconds: null,
      raw: { annotations: [{ start: 1, end: 3, text: 'New' }] } }] };
    assert.equal(await value('select corpus_save_own_annotations($1,$2,$3,$4,$5,$6,$7,$8)',
      [team, project.id, member, 3, clearProgress, 1, 0, 1]), 4);
    assert.equal((await annotations(member))[0].annotated_seconds, 2);
    assert.equal((await voice(lead)).members.length, 2);
    assert.deepEqual((await voice(member)).members, []);
    const completeWithDuration = (actor, id, duration) =>
      value('select corpus_complete_voice($1,$2,$3,$4)', [team, actor, id, duration]);
    assert.equal(await completeWithDuration(lead, memberUpload, 12.25), null);
    assert.equal(await completeWithDuration(member, memberUpload, 12.25), memberUpload);
    assert.equal(await completeWithDuration(member, memberUpload, 99), memberUpload);
    const teamProject = (await voice(lead)).projects[0];
    assert.equal(teamProject.recorded_seconds, 12.25);
    assert.equal(teamProject.untimed_recordings, 1);
    assert.equal((await voice(member)).uploads[0].duration_seconds, 12.25);

    const migrationFolder = new URL('../supabase/migrations/', import.meta.url);
    const migration = (await readdir(migrationFolder)).find(name => name.endsWith('_corpus_upload_workspace.sql'));
    assert.ok(migration);
    await db.exec('reset role');
    await db.exec(await readFile(new URL(migration, migrationFolder), 'utf8'));
    await db.exec('set role service_role');

    const feed = (actor, details = false) => value('select corpus_annotation_feed($1,$2,$3,$4)',
      [team, actor, project.id, details]);
    const annotated = { recordings: [{ key: 'task-alpha', taskId: 'alpha', source: 'speech-platform',
      audio: 'alpha.wav', transcript: 'Submitted transcript', seconds: 7.5, completed: false }] };
    const fileHash = 'a'.repeat(64);
    const addAnnotations = (actor, hash = fileHash, data = annotated) =>
      value('select corpus_add_annotation_upload($1,$2,$3,$4,$5,$6)', [team, project.id, actor, 'alpha.json', hash, data]);
    assert.equal(await addAnnotations(outsider), 'missing');
    assert.equal(await addAnnotations(member), 'saved');
    assert.equal(await addAnnotations(member), 'duplicate');
    assert.equal(await addAnnotations(lead, 'b'.repeat(64)), 'duplicate');
    assert.equal(await feed(outsider), null);
    assert.ok((await feed(lead)).some(item => item.legacy));
    const fresh = (await feed(member, true)).find(item => !item.legacy);
    assert.equal(fresh.annotated_seconds, 7.5);
    assert.deepEqual(fresh.records, [{ id: 'alpha', name: 'alpha.wav', transcript: 'Submitted transcript', seconds: 7.5, timed: true }]);
    assert.deepEqual((await feed(member)).find(item => item.id === fresh.id).records, []);
    const deleteAnnotation = (actor, id) => value('select corpus_remove_annotation_upload($1,$2,$3)', [team, actor, id]);
    assert.equal(await deleteAnnotation(lead, fresh.id), false);
    assert.equal(await deleteAnnotation(member, fresh.id), true);
    assert.ok((await feed(member)).every(item => item.legacy));
    assert.equal(await addAnnotations(member), 'saved');

    const reserveAudio = (actor, id, fingerprint, name = 'new.wav') =>
      value('select corpus_reserve_audio($1,$2,$3,$4,$5,$6,$7,$8)', [team, project.id, actor, id, name, 'audio/wav', 500, fingerprint]);
    const newAudioId = '20000000-0000-0000-0000-000000000003';
    const otherAudioId = '20000000-0000-0000-0000-000000000004';
    const reservation = await reserveAudio(member, newAudioId, fileHash);
    assert.ok(reservation.path);
    assert.deepEqual(await reserveAudio(member, newAudioId, fileHash), reservation);
    assert.deepEqual(await reserveAudio(lead, otherAudioId, fileHash, 'other.wav'), { duplicate: true });
    assert.equal(await completeWithDuration(member, newAudioId, 3), newAudioId);
    assert.equal((await voice(lead)).uploads.find(item => item.id === newAudioId).owner_id, member);
    const deleteAudio = (actor, id) => value('select corpus_remove_audio($1,$2,$3)', [team, actor, id]);
    assert.equal(await deleteAudio(lead, newAudioId), false);
    assert.equal(await deleteAudio(member, newAudioId), true);
    assert.ok((await voice(member)).uploads.every(item => item.id !== newAudioId));

    const legacyMigration = (await readdir(migrationFolder)).find(name => name.endsWith('_corpus_legacy_audio_fingerprints.sql'));
    assert.ok(legacyMigration);
    await db.exec('reset role');
    await db.exec(await readFile(new URL(legacyMigration, migrationFolder), 'utf8'));
    await db.exec('set role service_role');
    await db.query('update corpus_voice_uploads set fingerprint = $1 where id in ($2,$3)',
      [fileHash, memberUpload, leadUpload]);
    assert.deepEqual(await reserveAudio(member, otherAudioId, fileHash), { duplicate: true });
    assert.equal(await deleteAudio(lead, leadUpload), true);
    assert.deepEqual(await reserveAudio(member, otherAudioId, fileHash), { duplicate: true });

    assert.equal(await save(member, 0), null);
    assert.equal(await save(lead, 0), 1);
    assert.equal(await save(lead, 0), null);
    assert.deepEqual((await read(lead)).snapshot, { projects: [] });
    assert.equal(await remove(lead, lead), false);
    assert.equal(await remove(member, lead), false);
    assert.equal(await remove(lead, member), true);
    assert.equal(await read(member), null);
    assert.equal(await voice(member), null);
    assert.equal(await file(member, memberUpload), null);
    assert.equal(await complete(member, memberUpload), null);
    assert.equal(await annotations(member), null);
    assert.equal(await submit(member, 4), null);
    assert.equal(await accept(member, 'member@example.com'), false);
    assert.equal((await read(lead)).team.revision, 2);
    assert.equal(await save(lead, 1), null);

    for (const role of ['anon', 'authenticated']) {
      await db.exec(`set role ${role}`);
      await assert.rejects(db.query('select * from corpus_teams'), /permission denied/);
      await assert.rejects(read(lead), /permission denied/);
      await assert.rejects(voice(lead), /permission denied/);
      await assert.rejects(db.query('select * from corpus_voice_uploads'), /permission denied/);
      await assert.rejects(annotations(lead), /permission denied/);
      await assert.rejects(feed(lead, true), /permission denied/);
      await assert.rejects(addAnnotations(member), /permission denied/);
      await assert.rejects(db.query('select * from corpus_project_annotations'), /permission denied/);
    }
  } finally {
    await db.close();
  }
});
