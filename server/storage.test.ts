import { describe, expect, it } from 'vitest';
import pg from 'pg';
import { fromRows, postgresStorage, toRows } from './storage';
import { createCore } from './core';
import { fixtureState } from '../src/domain/fixtures';
import { seedState } from '../src/domain/seed';
import type { Action } from '../src/domain/actions';

const roundTrip = (s: ReturnType<typeof seedState>) => {
  const { rows, meta } = toRows(s);
  return fromRows(rows.map((r) => ({ kind: r.kind, id: r.id, data: JSON.parse(r.json) })), meta);
};

describe('rows layout', () => {
  it('splits the state into rows and puts it back exactly, keeping list order', () => {
    const paid = fixtureState(Date.now());
    paid.charges = [
      { ref: 'ch-2', userId: 'c-kenneth', amount: 5000, action: { type: 'acceptBid' }, nonce: 'n2', status: 'pending', at: 2 },
      { ref: 'ch-1', userId: 'c-kenneth', amount: 9000, action: { type: 'acceptBid' }, nonce: 'n1', status: 'paid', at: 1 },
    ];
    for (const s of [seedState(), fixtureState(Date.now()), paid]) {
      const back = roundTrip(s);
      expect(back).toEqual({ ...JSON.parse(JSON.stringify(s)), sessionUserId: null });
      expect(back.jobs.map((j) => j.id)).toEqual(s.jobs.map((j) => j.id));
    }
    expect(roundTrip(paid).charges!.map((c) => c.ref)).toEqual(['ch-2', 'ch-1']);
  });
  it('one row per person, job and post', () => {
    const s = fixtureState(Date.now());
    const { rows } = toRows(s);
    expect(rows.filter((r) => r.kind === 'users').length).toBe(Object.keys(s.users).length);
    expect(rows.filter((r) => r.kind === 'jobs').length).toBe(s.jobs.length);
    expect(rows.filter((r) => r.kind === 'posts').length).toBe(s.posts.length);
  });
});

// Runs against a real database when ALLYFE_TEST_PG is set (e.g. postgres://postgres@localhost:5499/allyfe_test).
const PG = process.env.ALLYFE_TEST_PG;
describe.skipIf(!PG)('postgres storage', () => {
  const like: Action = { type: 'toggleLike', postId: '' };
  it('moves the old one-row data across, saves only changed rows, and loads it back', async () => {
    const pool = new pg.Pool({ connectionString: PG });
    await pool.query('drop table if exists allyfe_state, allyfe_records, allyfe_meta, allyfe_auth');
    const start = fixtureState(Date.now());
    await pool.query('create table allyfe_state (id int primary key, rev int not null, data jsonb not null, updated_at timestamptz not null default now())');
    await pool.query('insert into allyfe_state (id, rev, data) values (1, 7, $1)', [JSON.stringify(start)]);

    const core = await createCore(await postgresStorage(PG!), { seed: fixtureState });
    expect(core.snapshot().rev).toBe(7);
    const post = start.posts[0];
    const r = await core.apply({ userId: 'c-kenneth', action: { ...like, postId: post.id } as Action, now: Date.now(), nonce: 'likeit001' });
    expect(r.ok).toBe(true);
    // The first save after the move writes every row; later saves only what changed.
    expect(Number((await pool.query('select count(*) from allyfe_records')).rows[0].count)).toBeGreaterThan(20);
    const r2 = await core.apply({ userId: 'c-kenneth', action: { ...like, postId: start.posts[1].id } as Action, now: Date.now(), nonce: 'likeit002' });
    expect(r2.ok).toBe(true);
    const touched = await pool.query("select kind, id from allyfe_records where updated_at = (select max(updated_at) from allyfe_records)");
    expect(touched.rows.filter((x) => x.kind !== 'alerts')).toEqual([{ kind: 'posts', id: start.posts[1].id }]);
    expect((await pool.query("select value from allyfe_meta where key = 'rev'")).rows[0].value).toBe(9);

    // A fresh server start reads the rows back.
    const again = await createCore(await postgresStorage(PG!), { seed: fixtureState });
    expect(again.snapshot().rev).toBe(9);
    expect(again.snapshot().state).toEqual(core.snapshot().state);
    expect(again.snapshot().state.posts.find((p) => p.id === post.id)!.likes).toContain('c-kenneth');
    // The old row is left alone as a backup.
    expect((await pool.query('select rev from allyfe_state')).rows[0].rev).toBe(7);
    await pool.end();
  });
});
