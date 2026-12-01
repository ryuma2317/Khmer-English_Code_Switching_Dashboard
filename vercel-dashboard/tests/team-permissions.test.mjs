import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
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
    `);
    await db.exec(await readFile(new URL('../supabase/migrations/20261201000000_corpus_teams.sql', import.meta.url), 'utf8'));
    const lead = '10000000-0000-0000-0000-000000000001';
    const member = '10000000-0000-0000-0000-000000000002';
    const outsider = '10000000-0000-0000-0000-000000000003';
    await db.query('insert into auth.users values ($1), ($2), ($3)', [lead, member, outsider]);
    await db.exec('set role service_role');

    async function value(sql, args) {
      const { rows } = await db.query(sql + ' as result', args);
      return rows[0].result;
    }

    const team = await value('select corpus_create_team($1,$2,$3,$4)', [lead, 'lead@example.com', 'Lead', 'Corpus']);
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

    assert.equal(await save(member, 0), null);
    assert.equal(await save(lead, 0), 1);
    assert.equal(await save(lead, 0), null);
    assert.deepEqual((await read(lead)).snapshot, { projects: [] });
    assert.equal(await remove(lead, lead), false);
    assert.equal(await remove(member, lead), false);
    assert.equal(await remove(lead, member), true);
    assert.equal(await read(member), null);
    assert.equal(await accept(member, 'member@example.com'), false);
    assert.equal((await read(lead)).team.revision, 2);
    assert.equal(await save(lead, 1), null);

    for (const role of ['anon', 'authenticated']) {
      await db.exec(`set role ${role}`);
      await assert.rejects(db.query('select * from corpus_teams'), /permission denied/);
      await assert.rejects(read(lead), /permission denied/);
    }
  } finally {
    await db.close();
  }
});
