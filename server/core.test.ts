import { describe, expect, it } from 'vitest';
import { createCore, memoryStorage } from './core';
import { reduce, type Action } from '../src/domain/actions';
import { earliestWorkDay } from '../src/domain/rules';
import { fixtureState } from '../src/domain/fixtures';

const post: Action = {
  type: 'postJob',
  draft: {
    title: 'Fix sockets',
    desc: 'Three double sockets in the kitchen stopped working after a power surge. The breaker trips when I reset it.',
    addr: '12 Woji Road',
    category: 'Electrician',
    tier: 'Basic',
    preferredDays: [earliestWorkDay(Date.now())],
    media: [],
    honest: true,
  },
};

describe('server core', () => {
  it('keeps nothing when the save fails, so the server and the database never disagree', async () => {
    const mem = memoryStorage();
    let broken = false;
    const storage = { load: mem.load, save: async (...a: Parameters<typeof mem.save>) => (broken ? Promise.reject(new Error('db down')) : mem.save(...a)) };
    const core = await createCore(storage, { seed: fixtureState });
    const before = core.snapshot();
    broken = true;
    const r = await core.apply({ userId: 'c-kenneth', action: post, now: Date.now(), nonce: 'fail00001' });
    expect(r.ok).toBe(false);
    expect(core.snapshot().rev).toBe(before.rev);
    expect(core.snapshot().state.jobs.length).toBe(before.state.jobs.length);
    broken = false;
    const ok = await core.apply({ userId: 'c-kenneth', action: post, now: Date.now(), nonce: 'fail00002' });
    expect(ok.ok).toBe(true);
    expect((await mem.load())!.rev).toBe(before.rev + 1);
  });

  it('produces the same ids as the phone did for the same action', async () => {
    const core = await createCore(memoryStorage(), { seed: fixtureState });
    const now = Date.now();
    const phone = reduce({ ...core.snapshot().state, sessionUserId: 'c-kenneth' }, post, now, 'abc123xyz');
    const r = await core.apply({ userId: 'c-kenneth', action: post, now, nonce: 'abc123xyz' });
    expect(r.ok).toBe(true);
    expect(r.state.jobs[0].id).toBe(phone.jobs[0].id);
    expect(r.state.jobs[0].ref).toBe(phone.jobs[0].ref);
    expect(r.state.sessionUserId).toBeNull();
    expect(r.rev).toBe(2);
  });

  it('shares changes between users: what one posts, the other sees', async () => {
    const core = await createCore(memoryStorage(), { seed: fixtureState });
    await core.apply({ userId: 'c-kenneth', action: post, now: Date.now(), nonce: 'n1aaaaaa' });
    const jobId = core.snapshot().state.jobs[0].id;
    const day = core.snapshot().state.jobs[0].preferredDays[0];
    const r = await core.apply({ userId: 'a-chidi', action: { type: 'submitBid', jobId, bid: { lines: [{ key: 'el-socket', name: '', unit: '', unitPrice: 0, qty: 3 }], serviceFee: 15000, day, message: '' } }, now: Date.now(), nonce: 'n2aaaaaa' });
    expect(r.ok).toBe(true);
    expect(core.snapshot().state.jobs[0].bids[0].artisanId).toBe('a-chidi');
    expect(core.snapshot().state.alerts['c-kenneth'][0].text).toMatch(/Chidi Amadi sent a quotation for “Fix sockets”/);
  });

  it('refuses broken rules with the reason and leaves the state alone', async () => {
    const core = await createCore(memoryStorage(), { seed: fixtureState });
    const before = core.snapshot().rev;
    const r = await core.apply({ userId: 'c-kenneth', action: { type: 'withdraw', amount: 99_000_000 }, now: Date.now(), nonce: 'n3aaaaaa' });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.status).toBe(422);
    expect(core.snapshot().rev).toBe(before);
  });

  it('rejects unknown users, device-only actions and bad nonces', async () => {
    const core = await createCore(memoryStorage(), { seed: fixtureState });
    expect((await core.apply({ userId: 'nobody', action: { type: 'withdraw', amount: 5 }, now: Date.now(), nonce: 'n4aaaaaa' })).ok).toBe(false);
    expect((await core.apply({ userId: 'c-kenneth', action: { type: 'signIn', userId: 'co-toolhub' }, now: Date.now(), nonce: 'n5aaaaaa' })).ok).toBe(false);
    expect((await core.apply({ userId: 'c-kenneth', action: { type: 'withdraw', amount: 5 }, now: Date.now(), nonce: '../x' })).ok).toBe(false);
  });

  it('refuses payout settlement and auto-release when a phone sends them', async () => {
    const core = await createCore(memoryStorage(), { seed: fixtureState });
    const a = await core.apply({ userId: 'allyfe-admin', action: { type: 'autoRelease' }, now: Date.now(), nonce: 'n8aaaaaa' });
    expect(a.ok).toBe(false);
    if (!a.ok) expect(a.status).toBe(403);
    const b = await core.apply({ userId: 'a-chidi', action: { type: 'settlePayout', payoutId: 'x', ok: true }, now: Date.now(), nonce: 'n9aaaaaa' });
    expect(b.ok).toBe(false);
  });

  it('can block testing shortcuts such as reset (production)', async () => {
    const core = await createCore(memoryStorage(), { allowDemoActions: false, seed: fixtureState });
    const r = await core.apply({ userId: 'c-kenneth', action: { type: 'reset' }, now: Date.now(), nonce: 'n7aaaaaa' });
    expect(r.ok).toBe(false);
  });

  it('keeps state across restarts', async () => {
    const storage = memoryStorage();
    const a = await createCore(storage, { seed: fixtureState });
    await a.apply({ userId: 'c-kenneth', action: post, now: Date.now(), nonce: 'n6aaaaaa' });
    const b = await createCore(storage, { seed: fixtureState });
    expect(b.snapshot().state.jobs[0].title).toBe('Fix sockets');
    expect(b.snapshot().rev).toBe(2);
  });
});
