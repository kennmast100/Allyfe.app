import { describe, expect, it } from 'vitest';
import { reduce, type Action } from './actions';
import { fixtureState } from './fixtures';
import { supplyNeed } from './rules';
import { viewFor } from './view';
import type { AppState, Artisan, Vendor } from './types';

const T0 = new Date(2026, 10, 2, 9, 0, 0).getTime();
let clock = T0;
const as = (s: AppState, userId: string, ...actions: Action[]) => [{ type: 'signIn', userId } as Action, ...actions].reduce((acc, a) => reduce(acc, a, (clock += 1000)), s);
const text = (v: AppState) => JSON.stringify(v);

describe('what each person can see', () => {
  const s = fixtureState(T0);

  it('signed out: public profiles and posts only, no phone numbers or money', () => {
    const v = viewFor(s, null);
    expect(Object.values(v.users).every((u) => u.phone === '' && u.bank === '')).toBe(true);
    expect(v.wallets).toEqual({});
    expect(v.alerts).toEqual({});
    expect(v.posts.length).toBe(s.posts.length);
    expect(v.jobs.every((j) => j.status === 'completed' && j.addr === '')).toBe(true); // review stubs only
  });

  it('clients only appear to people who deal with them or see them in a post, comment, like or review', () => {
    const inPublic = new Set<string>();
    for (const p of s.posts) [p.authorId, ...p.likes, ...p.comments.map((c) => c.authorId)].forEach((id) => inPublic.add(id));
    for (const j of s.jobs) if (j.status === 'completed' && j.rating) inPublic.add(j.clientId);
    const clients = Object.values(s.users).filter((u) => u.role === 'client');
    const v = viewFor(s, null);
    for (const c of clients) expect(!!v.users[c.id]).toBe(inPublic.has(c.id));
    // A new client who hasn't posted or hired anyone stays invisible to everyone but themselves and admins.
    const s2 = reduce({ ...s, sessionUserId: null }, { type: 'registerUser', phone: '+2348159990001', profile: { role: 'client', name: 'Quiet Person', city: 'Port Harcourt', area: 'GRA' } }, (clock += 1000), 'newclient1');
    const quiet = s2.sessionUserId!;
    expect(viewFor(s2, null).users[quiet]).toBeUndefined();
    expect(viewFor(s2, 'v-oilmill').users[quiet]).toBeUndefined();
    expect(viewFor(s2, quiet).users[quiet]).toBeTruthy();
    // Test builds pass the demo accounts so the sign-in picker can list them.
    expect(viewFor(s2, null, [quiet]).users[quiet]?.phone).toBe('');
    // An artisan sees the clients of jobs they're on even if those clients never posted.
    const job = s.jobs.find((j) => j.artisanId);
    if (job) expect(viewFor(s, job.artisanId!).users[job.clientId]).toBeTruthy();
    // Admins see every client.
    const admin = Object.values(s.users).find((u) => u.role === 'admin');
    if (admin) expect(clients.every((c) => viewFor(s, admin.id).users[c.id])).toBe(true);
  });

  it("never sends anyone else's bank details, verification documents, wallet or alerts", () => {
    const v = viewFor(s, 'c-kenneth');
    expect(Object.keys(v.wallets).every((k) => k === 'c-kenneth')).toBe(true);
    expect((v.payouts ?? []).every((p) => p.userId === 'c-kenneth')).toBe(true);
    expect(Object.values(v.users).every((u) => u.id === 'c-kenneth' || !u.payoutTo)).toBe(true);
    expect(Object.keys(v.alerts).every((k) => k === 'c-kenneth')).toBe(true);
    for (const u of Object.values(v.users)) {
      if (u.id === 'c-kenneth') continue;
      expect(u.bank).toBe('');
      if (u.role === 'artisan' || u.role === 'vendor') expect(u.verification.files).toEqual({});
    }
    expect(text(v)).not.toContain('UBA •••• 1414');
  });

  it('a vendor never sees the client phone or address (Allyfe delivers); they talk to the rep', () => {
    const v = viewFor(s, 'v-oilmill');
    const open = v.jobs.find((j) => j.id === 'j-v1')!; // a new request Oil Mill could take
    expect(open.addr).toBe('');
    expect(v.users['c-ada'].phone).toBe('');
    expect(open.desc).toBe('');
    expect(v.jobs.find((j) => j.id === 'j-v2')).toBeUndefined(); // Mile 3's order
    // Oil Mill sees only its own offer, never a competitor's, and no plan.
    expect(open.supply!.offers.every((o) => o.vendorId === 'v-oilmill')).toBe(true);
    expect(open.supply!.offers.length).toBe(1);

    const m = viewFor(s, 'v-mile3');
    expect(m.jobs.find((j) => j.id === 'j-v2')!.addr).toBe(''); // even with a purchase order
    expect(m.users['c-ada'].phone).toBe('');
    expect(m.users['c-kenneth'].phone).toBe('');
    expect(m.users['r-ifeoma'].phone).toBe('0803 000 1818');
    // Mile 3 sees its own conversation with the rep, not the client's.
    const j1 = m.jobs.find((j) => j.id === 'j-v1')!.supply!;
    expect(j1.messages.length).toBe(2);
    expect(j1.messages.every((x) => x.thread === 'v-mile3')).toBe(true);
    expect(text(m)).not.toContain('Nigerchin or Coleman');
  });

  it("an artisan sees open jobs in their trade without the address or other artisans' prices", () => {
    // Emeka bids; Chinedu (another woodworker) looks at the same open job.
    let st = as(s, 'a-emeka', { type: 'submitBid', jobId: 'j-seed3', bid: { lines: [{ key: 'hr-mdf', name: '', unit: '', unitPrice: 0, qty: 4 }], serviceFee: 90000, day: s.jobs.find((j) => j.id === 'j-seed3')!.preferredDays[0], message: 'Can do' } });
    const v = viewFor(st, 'a-chinedu');
    const j = v.jobs.find((x) => x.id === 'j-seed3')!;
    expect(j.addr).toBe('');
    expect(j.desc).not.toBe('');
    expect(j.bids).toHaveLength(1);
    expect(j.bids[0]).toMatchObject({ artisanId: '', serviceFee: 0, lines: [] });
    expect(text(v)).not.toContain('90000');
    expect(v.users['c-ada'].phone).toBe('');
    // Not their trade, not their city: not sent at all.
    expect(v.jobs.find((x) => x.id === 'j-seed2')).toBeUndefined();
  });

  it('the assigned artisan sees the address and client phone; the client sees every bid on their job', () => {
    const v = viewFor(s, 'a-tunde');
    const mine = v.jobs.find((j) => j.id === 'j-v2')!;
    expect(mine.addr).toBe('7 Ikwerre Road, D-Line');
    expect(v.users['c-ada'].phone).toBe('0803 000 2222');

    let st = as(s, 'a-chinedu', { type: 'submitBid', jobId: 'j-seed3', bid: { lines: [], serviceFee: 90000, day: s.jobs.find((j) => j.id === 'j-seed3')!.preferredDays[0], message: '' } });
    const c = viewFor(st, 'c-ada');
    expect(c.jobs.find((j) => j.id === 'j-seed3')!.bids[0]).toMatchObject({ artisanId: 'a-chinedu', serviceFee: 90000 });
    expect(c.users['a-chinedu'].phone).toBe(''); // not hired yet
  });

  it("a vendor sees how much is already ordered elsewhere, but not from whom or at what price", () => {
    let st = as(s, 'r-ifeoma', { type: 'recommendPlan', jobId: 'j-v1', kind: 'combined', vendorIds: ['v-mile3', 'v-oilmill'] });
    st = as(st, 'c-ada', { type: 'clientReviewSupply', jobId: 'j-v1', ok: true, note: '' });
    const sp = viewFor(st, 'v-oilmill').jobs.find((j) => j.id === 'j-v1')!.supply!;
    const others = sp.orders.filter((o) => o.vendorId !== 'v-oilmill');
    expect(others.length).toBe(1);
    expect(others[0]).toMatchObject({ vendorId: '', ref: '', deliveryFee: 0 });
    expect(others[0].lines.every((l) => l.unitPrice === 0 && l.name === '')).toBe(true);
    expect(Object.values(supplyNeed(sp)).every((q) => q === 0)).toBe(true);
  });

  it('the representative sees every offer; clients and artisans see the plan but not the offers', () => {
    const r = viewFor(s, 'r-ifeoma');
    expect(new Set(r.jobs.find((j) => j.id === 'j-v1')!.supply!.offers.map((o) => o.vendorId))).toEqual(new Set(['v-oilmill', 'v-mile3']));
    const c = viewFor(s, 'c-kenneth');
    const j6 = c.jobs.find((j) => j.id === 'j-v6')!;
    // Only the offer the rep picked, limited to the chosen items: enough for the client's phone to check and pay it.
    expect(j6.supply!.offers.map((o) => o.vendorId)).toEqual(['v-mile3']);
    expect(c.jobs.find((j) => j.id === 'j-v5')!.supply!.offers).toEqual([]); // no quotation yet
    expect(j6.supply!.plan?.due).toBe(170000 + 8500); // with the 5% Allyfe service fee
    // Paying works from the client's own copy of the data, as it does on the phone.
    const paid = reduce({ ...c, sessionUserId: 'c-kenneth' }, { type: 'clientReviewSupply', jobId: 'j-v6', ok: true, note: '', override: true }, T0, 'pay');
    expect(paid.jobs.find((j) => j.id === 'j-v6')!.supply!.orders).toHaveLength(1);
    // The client reaches the rep, not the vendors; and sees only their own conversation.
    expect(c.users['r-ifeoma'].phone).toBe('0803 000 1818');
    expect(c.users['v-mile3'].phone).toBe('');
    expect(c.jobs.find((j) => j.id === 'j-v3')!.supply!.messages.map((m) => m.thread)).toEqual(['client']);
    const musa = viewFor(s, 'a-musa').jobs.find((j) => j.id === 'j-v6')!.supply!;
    expect(musa.offers.map((o) => o.vendorId)).toEqual(['v-mile3']);
    expect(musa.messages).toEqual([]);
  });

  it("keeps apprentices' numbers private but still links collaborated projects", () => {
    const v = viewFor(s, 'c-kenneth');
    const emeka = v.users['a-emeka'] as Artisan;
    expect(emeka.apprentices[0].phone).toBe('');
    expect((v.users['a-chinedu'] as Artisan).mentors).toEqual(['a-emeka']);
    expect(text(v)).not.toContain('0803 000 1212');
  });

  it('keeps public reviews visible to everyone, without the job details', () => {
    const v = viewFor(s, 'a-emeka');
    const review = v.jobs.find((j) => j.id === 'j-seed0')!;
    expect(review.rating?.stars).toBe(5);
    expect(review.addr).toBe('');
    expect(review.bids).toEqual([]);
  });
});

describe('admin view', () => {
  it('shows the admin jobs marked not as described, with both phone numbers, and nothing else', () => {
    const st = fixtureState(Date.now());
    const v = viewFor(st, 'allyfe-admin');
    expect(v.jobs.map((j) => j.id)).toContain('j-nd1');
    const chatJobs = new Set((st.tickets ?? []).map((t) => t.jobId));
    expect(v.jobs.every((j) => j.misdescribed || j.dispute || j.status === 'disputed' || chatJobs.has(j.id) || (j.status === 'completed' && j.rating) || (j.tier === 'Premium' && !['completed', 'refunded', 'cancelled'].includes(j.status)))).toBe(true);
    expect(v.users['c-ngozi'].phone).not.toBe(''); // wrote to support
    expect(v.users['c-ada'].phone).not.toBe('');
    expect(v.users['a-joy'].phone).not.toBe('');
    expect(v.users['c-kenneth'].phone).toBe('');
    expect(Object.keys(v.wallets)).toEqual(['allyfe-admin'].filter((id) => id in st.wallets));
  });

  it('shows verification photos to admins and to nobody else', () => {
    const st = fixtureState(Date.now());
    expect(Object.keys((viewFor(st, 'allyfe-admin').users['a-grace'] as Artisan).verification.files)).toEqual(['id', 'selfie']);
    expect((viewFor(st, 'allyfe-admin').users['v-mile3'] as Vendor).verification.files).not.toEqual({});
    expect((viewFor(st, 'c-kenneth').users['a-grace'] as Artisan).verification.files).toEqual({});
    expect((viewFor(st, 'a-joy').users['v-mile3'] as Vendor).verification.files).toEqual({});
    expect((viewFor(st, 'a-grace').users['a-grace'] as Artisan).verification.files).toHaveProperty('id');
  });
});
