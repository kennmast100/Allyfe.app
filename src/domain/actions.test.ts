import { describe, expect, it } from 'vitest';
import { DomainError, SYSTEM_USER, reduce, systemTick, type Action, type BidDraft, type JobDraft } from './actions';
import { fixtureState } from './fixtures';
import { viewFor } from './view';
import { addRating, billableMaterials, combineOffers, journeyIndex, journeySteps, compareOffers, dayKey, earliestWorkDay, jobStars, misdescribedSplit, rankArtisans, supplyNeed, workEndDay } from './rules';
import type { AppState, Artisan, Job, Supervisor } from './types';

// Monday 2 Nov 2026, 09:00 local time.
const T0 = new Date(2026, 10, 2, 9, 0, 0).getTime();
let clock = T0;
const at = (t: number) => (clock = t);
const run = (s: AppState, ...actions: Action[]) => actions.reduce((acc, a) => reduce(acc, a, (clock += 1000)), s);
const as = (s: AppState, userId: string, ...actions: Action[]) => run(s, { type: 'signIn', userId }, ...actions);

/**
 * A client's money as if Allyfe still had top-ups: a starting balance, plus everything credited to them,
 * minus everything they paid into Allyfe. Clients now pay each job exactly and keep only small balances,
 * so this checks the same amounts whatever was paid by card or sent back to it.
 */
const CLIENT_START: Record<string, number> = { 'c-kenneth': 400000, 'c-ada': 300000, 'c-tolu': 150000, 'c-ngozi': 500000 };
const flow = (st: AppState, uid: string) =>
  // 'out' lines on a client's list are records (money released to others, or sent back to their card), not wallet moves.
  (st.txns[uid] ?? []).reduce((n, x) => n + (x.kind === 'in' ? x.amount : x.kind === 'hold' ? -x.amount : 0), 0);
/** Everything Allyfe has paid out (or is paying out) to a provider's bank account. */
const paid = (st: AppState, uid: string) => (st.payouts ?? []).filter((p) => p.userId === uid && p.kind === 'payout').reduce((n, p) => n + p.amount, 0);
const bal = (st: AppState, uid: string) => (CLIENT_START[uid] ?? 0) + flow(st, uid) - flow(fixtureState(T0), uid);

const WED = '2026-11-04';
const draft = (over: Partial<JobDraft> = {}): JobDraft => ({
  title: 'Fix leaking shower and kitchen tap',
  desc: 'The shower mixer drips constantly and the kitchen sink tap is loose. Bathroom is upstairs, pipes are ½ inch PVC.',
  addr: '12 Woji Road',
  category: 'Plumber',
  tier: 'Basic',
  preferredDays: [WED],
  media: [],
  honest: true,
  ...over,
});
const bid = (over: Partial<BidDraft> = {}): BidDraft => ({
  lines: [
    { key: 'pl-shower', name: '', unit: '', unitPrice: 0, qty: 1 },
    { key: 'pl-ptfe', name: '', unit: '', unitPrice: 0, qty: 2 },
    { key: 'custom:x', name: 'Silicone sealant', unit: 'tube', unitPrice: 2500, qty: 1 },
  ],
  serviceFee: 20000,
  day: WED,
  message: 'Includes removing the old mixer.',
  ...over,
});
// shower 25,000 + 2 × PTFE 300 + sealant 2,500 = 28,100 materials; + 20,000 workmanship = 48,100; + 5% Allyfe service fee (2,405) = 50,505

function posted(over: Partial<JobDraft> = {}) {
  at(T0);
  const s = as(fixtureState(T0), 'c-kenneth', { type: 'postJob', draft: draft(over) });
  return { s, job: s.jobs[0] };
}
function awarded() {
  let { s, job } = posted();
  s = as(s, 'a-ibrahim', { type: 'submitBid', jobId: job.id, bid: bid() });
  s = as(s, 'c-kenneth', { type: 'acceptBid', jobId: job.id, bidId: s.jobs[0].bids[0].id });
  return { s, job };
}
const J = (s: AppState, id: string) => s.jobs.find((j) => j.id === id)!;
const lineOf = (j: Job, key: string) => j.supply!.lines.find((l) => l.key === key)!;
/** A vendor offers every outstanding line at the given unit prices (default: the quoted budget price). */
/** Today's market prices used in these tests (shower mixer 25,000; PTFE tape 300; sealant 2,500: ₦28,100 for the standard job). */
const PRICE: Record<string, number> = { 'pl-shower': 25000, 'pl-ptfe': 300, 'custom:silicone sealant': 2500, 'pl-elbow': 300, 'pa-emul': 30000 };
function offerAll(s: AppState, jobId: string, vendorId: string, prices: Record<string, number> = {}, deliveryFee = 0) {
  const j = J(s, jobId);
  const need = supplyNeed(j.supply!);
  const items = j.supply!.lines.filter((l) => need[l.id] > 0).map((l) => ({ lineId: l.id, qty: need[l.id], unitPrice: prices[l.key] ?? PRICE[l.key] ?? 1000 }));
  return as(s, vendorId, { type: 'submitOffer', jobId, items, deliveryFee, deliveryDays: 1, note: '' });
}
/** Rep picks the vendor(s) and sends the quotation; artisan checks any substitute; the client pays, which issues the purchase orders. */
function approveAndOrder(s: AppState, jobId: string, kind: 'single' | 'combined', vendorId?: string) {
  s = as(s, 'r-ifeoma', { type: 'recommendPlan', jobId, kind, vendorId });
  if (J(s, jobId).supply!.plan!.needsArtisan) s = as(s, J(s, jobId).artisanId!, { type: 'artisanReviewSupply', jobId, ok: true, note: '' });
  return as(s, J(s, jobId).clientId, { type: 'clientReviewSupply', jobId, ok: true, note: '' });
}
/** Oil Mill supplies everything at budget price; Kenneth receives it. */
function delivered() {
  let { s, job } = awarded();
  s = offerAll(s, job.id, 'v-oilmill');
  s = approveAndOrder(s, job.id, 'single', 'v-oilmill');
  const po = J(s, job.id).supply!.orders[0];
  s = as(s, 'v-oilmill', { type: 'confirmPO', jobId: job.id, poId: po.id, confirmed: {} });
    s = as(s, 'r-ifeoma', { type: 'dispatchPO', jobId: job.id, poId: po.id, waybill: 'Rider Musa, 0803 555 0101' }); // Allyfe picks it up
  s = as(s, 'c-kenneth', { type: 'receivePO', jobId: job.id, poId: po.id, received: {} });
  return { s, job };
}

describe('rules', () => {
  it('books work no earlier than 24 hours after posting, from 8am', () => {
    expect(earliestWorkDay(new Date(2026, 10, 2, 7, 0).getTime())).toBe('2026-11-03'); // Tue 8am is 25h later
    expect(earliestWorkDay(new Date(2026, 10, 2, 9, 0).getTime())).toBe('2026-11-04'); // Tue 8am is only 23h later
  });
  it('turns the two rating answers into stars out of 5', () => {
    expect(jobStars(5, 5)).toBe(5);
    expect(jobStars(5, 4)).toBe(4.5);
    expect(jobStars(1, 1)).toBe(1);
    expect(() => jobStars(6, 1)).toThrow();
  });
  it('averages job stars, including halves', () => {
    expect(addRating(4, 1, 4.5)).toEqual([4.25, 2]);
  });
  it('ranks a long, strong track record above one lucky review', () => {
    const base = fixtureState(T0).users['a-emeka'] as Artisan;
    const veteran = { ...base, id: 'v', rating: 4.8, ratingCount: 150, jobsDone: 160 };
    const newcomer = { ...base, id: 'n', rating: 5, ratingCount: 1, jobsDone: 1 };
    expect(rankArtisans([newcomer, veteran]).map((a) => a.id)).toEqual(['v', 'n']);
  });
  it('takes already-delivered materials off a new quotation', () => {
    const line = (key: string, qty: number, unitPrice = 1000) => ({ key, name: key, unit: 'piece', unitPrice, qty });
    const { billable, covered } = billableMaterials([line('a', 3), line('b', 1)], [line('a', 2), line('c', 5)]);
    expect(billable).toEqual([line('a', 1), line('b', 1)]);
    expect(covered).toEqual([line('a', 2)]);
  });
  it('gives the artisan 10% of the service fee when a job is misdescribed, and refunds 90%', () => {
    expect(misdescribedSplit(20000)).toEqual({ artisan: 2000, clientRefund: 18000 });
    expect(misdescribedSplit(20001)).toEqual({ artisan: 2000, clientRefund: 18001 });
  });
});

describe('posting', () => {
  it('posts without payment and alerts only matching artisans in the same city', () => {
    const { s, job } = posted();
    expect(job.status).toBe('open');
    expect(bal(s, 'c-kenneth')).toBe(400000);
    expect(s.alerts['a-ibrahim']?.[0].text).toMatch(/New plumbing job in Port Harcourt/);
    expect(s.alerts['a-femi']).toBeUndefined(); // Lagos plumber
    expect((s.alerts['a-emeka'] ?? []).some((a) => a.jobId === job.id)).toBe(false); // woodworker
  });
  it('requires a detailed description', () => {
    at(T0);
    const s = as(fixtureState(T0), 'c-kenneth');
    expect(() => reduce(s, { type: 'postJob', draft: draft({ desc: 'Tap leaking' }) }, T0)).toThrow(/more detail/);
  });
  it('refuses days less than 24 hours away', () => {
    at(T0);
    const s = as(fixtureState(T0), 'c-kenneth');
    expect(() => reduce(s, { type: 'postJob', draft: draft({ preferredDays: ['2026-11-03'] }) }, T0)).toThrow(/24 hours/);
  });
});

describe('bidding', () => {
  it('names catalogue items from the list; artisans give quantities and specs, never material prices', () => {
    let { s, job } = posted();
    s = as(s, 'a-ibrahim', { type: 'submitBid', jobId: job.id, bid: bid({ lines: [{ key: 'pl-shower', name: 'x', unit: 'x', unitPrice: 99999, qty: 1, spec: 'Chrome' }, { key: 'custom:x', name: 'Silicone sealant', unit: 'tube', unitPrice: 0, qty: 1 }] }) });
    expect(s.jobs[0].bids[0].lines).toEqual([
      { key: 'pl-shower', name: 'Shower mixer set', unit: 'set', unitPrice: 0, qty: 1, spec: 'Chrome' },
      { key: 'custom:silicone sealant', name: 'Silicone sealant', unit: 'tube', unitPrice: 0, qty: 1 },
    ]);
    expect(s.alerts['c-kenneth'][0].text).toMatch(/₦20,000 workmanship and 2 materials for market vendors to price/);
  });
  it('keeps artisans in other cities and trades out', () => {
    const { s, job } = posted();
    expect(() => as(s, 'a-femi', { type: 'submitBid', jobId: job.id, bid: bid() })).toThrow(/Lagos|Port Harcourt/);
    expect(() => as(s, 'a-emeka', { type: 'submitBid', jobId: job.id, bid: bid() })).toThrow(DomainError);
  });
  it('lets a busy artisan suggest a new day, which the client books by accepting', () => {
    let { s, job } = posted();
    expect(() => as(s, 'a-ibrahim', { type: 'submitBid', jobId: job.id, bid: bid({ day: '2026-11-02' }) })).toThrow(/24 hours/);
    expect(() => as(s, 'a-ibrahim', { type: 'submitBid', jobId: job.id, bid: bid({ day: '2027-03-01' }) })).toThrow(/three months/);
    expect(() => as(s, 'a-ibrahim', { type: 'submitBid', jobId: job.id, bid: bid({ day: '' }) })).toThrow(/Pick a day/);
    s = as(s, 'a-ibrahim', { type: 'submitBid', jobId: job.id, bid: bid({ day: '2026-11-06' }) });
    expect(s.jobs[0].bids[0]).toMatchObject({ day: '2026-11-06', newDay: true });
    expect(s.alerts['c-kenneth'][0].text).toMatch(/busy on your days and suggest 2026-11-06/);
    s = as(s, 'c-kenneth', { type: 'acceptBid', jobId: job.id, bidId: s.jobs[0].bids[0].id });
    expect(J(s, job.id).scheduledDay).toBe('2026-11-06');
    // A day the client picked is not a new day.
    const again = posted();
    const t = as(again.s, 'a-ibrahim', { type: 'submitBid', jobId: again.job.id, bid: bid() });
    expect(t.jobs[0].bids[0].newDay).toBeUndefined();
  });
  it('lets the client ask for a different day, and the artisan agree, suggest another or keep theirs', () => {
    let { s, job } = posted();
    s = as(s, 'a-ibrahim', { type: 'submitBid', jobId: job.id, bid: bid() });
    const bidId = s.jobs[0].bids[0].id;
    const B = (st: AppState) => J(st, job.id).bids[0];
    expect(() => as(s, 'a-ibrahim', { type: 'askDay', jobId: job.id, bidId, day: '2026-11-06' })).toThrow(/clients/);
    expect(() => as(s, 'c-kenneth', { type: 'askDay', jobId: job.id, bidId, day: WED })).toThrow(/already offers/);
    expect(() => as(s, 'c-kenneth', { type: 'askDay', jobId: job.id, bidId, day: '2026-11-02' })).toThrow(/24 hours/);
    expect(() => as(s, 'a-ibrahim', { type: 'answerDay', jobId: job.id, bidId, answer: 'agree' })).toThrow(/not asking/);

    // Agree: the quotation now offers the client's day.
    s = as(s, 'c-kenneth', { type: 'askDay', jobId: job.id, bidId, day: '2026-11-06' });
    expect(B(s).askedDay).toBe('2026-11-06');
    expect(s.alerts['a-ibrahim'][0].text).toMatch(/asks if you can do .* on 2026-11-06 instead of 2026-11-04/);
    expect(() => as(s, 'a-chidi', { type: 'answerDay', jobId: job.id, bidId, answer: 'agree' })).toThrow();
    const agreed = as(s, 'a-ibrahim', { type: 'answerDay', jobId: job.id, bidId, answer: 'agree' });
    expect(B(agreed)).toMatchObject({ day: '2026-11-06' });
    expect(B(agreed).askedDay).toBeUndefined();
    expect(B(agreed).newDay).toBeUndefined();
    expect(agreed.alerts['c-kenneth'][0].text).toMatch(/can do .* on 2026-11-06\. Accept the quotation/);

    // Another day: marked as a new day from the artisan.
    expect(() => as(s, 'a-ibrahim', { type: 'answerDay', jobId: job.id, bidId, answer: 'other' })).toThrow(/Pick a day/);
    const other = as(s, 'a-ibrahim', { type: 'answerDay', jobId: job.id, bidId, answer: 'other', day: '2026-11-09' });
    expect(B(other)).toMatchObject({ day: '2026-11-09', newDay: true });
    expect(other.alerts['c-kenneth'][0].text).toMatch(/can't do 2026-11-06 .* suggests 2026-11-09/);

    // Keep: the quotation's day stays.
    const kept = as(s, 'a-ibrahim', { type: 'answerDay', jobId: job.id, bidId, answer: 'keep' });
    expect(B(kept).day).toBe(WED);
    expect(B(kept).askedDay).toBeUndefined();

    // Accepting while a request is unanswered books the quotation's day.
    const booked = as(s, 'c-kenneth', { type: 'acceptBid', jobId: job.id, bidId });
    expect(J(booked, job.id).scheduledDay).toBe(WED);
    expect(B(booked).askedDay).toBeUndefined();
  });
  it('blocks unverified artisans', () => {
    const { s, job } = posted({ category: 'Electrician', title: 'Sockets' });
    expect(() => as(s, 'a-grace', { type: 'submitBid', jobId: job.id, bid: bid({ lines: [] }) })).toThrow(/verification/);
  });
});

describe('the full journey', () => {
  it('accept → Allyfe Supply → delivered → started → finished → job done → rated, with the right payouts', () => {
    let { s, job } = awarded();
    expect(J(s, job.id).status).toBe('awarded');
    // Accepting costs nothing yet: market vendors still have to price the materials.
    expect(J(s, job.id).escrow).toBe(0);
    expect(bal(s, 'c-kenneth')).toBe(400000);
    const sp = J(s, job.id).supply!;
    expect(sp).toMatchObject({ status: 'sourcing', repId: 'r-ifeoma' });
    expect(sp.lines.map((l) => [l.key, l.qty])).toEqual([['pl-shower', 1], ['pl-ptfe', 2], ['custom:silicone sealant', 1]]);
    expect(s.alerts['v-mile3'][0].text).toMatch(/New supply request/);
    expect(s.alerts['v-tradefair']).toBeUndefined(); // Lagos vendor
    expect((s.alerts['v-glass'] ?? []).some((a) => a.jobId === job.id)).toBe(false); // doesn't sell plumbing materials

    s = offerAll(s, job.id, 'v-oilmill');
    s = as(s, 'r-ifeoma', { type: 'recommendPlan', jobId: job.id, kind: 'single', vendorId: 'v-oilmill' });
    // The rep sends one total: ₦28,100 materials + ₦20,000 workmanship.
    expect(J(s, job.id).supply!.plan).toMatchObject({ total: 28100, allyfeFee: 2405, due: 50505, needsArtisan: false });
    expect(s.alerts['c-kenneth'][0].text).toMatch(/pay ₦50,505/i);
    s = as(s, 'c-kenneth', { type: 'clientReviewSupply', jobId: job.id, ok: true, note: '' });
    expect(bal(s, 'c-kenneth')).toBe(400000 - 50505);
    expect(J(s, job.id).escrow).toBe(50505);
    const po = J(s, job.id).supply!.orders[0];
    expect(po).toMatchObject({ vendorId: 'v-oilmill', status: 'issued' });
    s = as(s, 'v-oilmill', { type: 'confirmPO', jobId: job.id, poId: po.id, confirmed: {} });
    s = as(s, 'r-ifeoma', { type: 'dispatchPO', jobId: job.id, poId: po.id, waybill: 'Rider Musa' }); // Allyfe picks it up
    expect(J(s, job.id).status).toBe('materials_on_the_way');
    s = as(s, 'c-kenneth', { type: 'receivePO', jobId: job.id, poId: po.id, received: {} });
    expect(paid(s, 'v-oilmill')).toBe(28100);
    // Allyfe's fee on the materials (1,405) is earned on delivery; the workmanship and its fee (1,000) stay held.
    expect(J(s, job.id).escrow).toBe(21000);
    expect(J(s, job.id).supply!.status).toBe('complete');
    expect(J(s, job.id).status).toBe('ready');
    expect(s.alerts['a-ibrahim'][0].text).toMatch(/All materials .* are at the client's home/i);

    // Not before the scheduled day (Wednesday).
    expect(() => as(s, 'a-ibrahim', { type: 'startWork', jobId: job.id })).toThrow(/scheduled day/);
    at(new Date(2026, 10, 4, 9).getTime());
    s = as(s, 'a-ibrahim', { type: 'startWork', jobId: job.id }, { type: 'finishWork', jobId: job.id });
    expect(s.alerts['c-kenneth'][0].text).toMatch(/finished/);
    const before = paid(s, 'a-ibrahim');
    s = as(s, 'c-kenneth', { type: 'completeJob', jobId: job.id });
    // ₦20,000 service fee minus the 5% Allyfe fee on a Basic job.
    expect(paid(s, 'a-ibrahim')).toBe(before + 19000);
    // Allyfe: 1,405 client fee on materials + 1,000 client fee on workmanship + 1,000 (5%) from the artisan.
    expect(s.wallets['allyfe'] - fixtureState(T0).wallets['allyfe']).toBe(3405);
    expect(J(s, job.id).escrow).toBe(0);

    s = as(s, 'c-kenneth', { type: 'rateJob', jobId: job.id, work: 5, attitude: 4, text: 'Neat' });
    const ib = s.users['a-ibrahim'] as Artisan;
    expect(J(s, job.id).rating?.stars).toBe(4.5);
    expect(ib.ratingCount).toBe(81);
    expect(ib.rating).toBeCloseTo((4.8 * 80 + 4.5) / 81, 2);
  });

  it('skips vendors when the quotation has no materials', () => {
    let { s, job } = posted();
    s = as(s, 'a-ibrahim', { type: 'submitBid', jobId: job.id, bid: bid({ lines: [] }) });
    s = as(s, 'c-kenneth', { type: 'acceptBid', jobId: job.id, bidId: s.jobs[0].bids[0].id });
    expect(s.jobs[0].status).toBe('ready');
    expect(s.jobs[0].supply).toBeUndefined();
  });

  it('routes Premium jobs through the supervisor', () => {
    let { s, job } = posted({ tier: 'Premium' });
    s = as(s, 'a-ibrahim', { type: 'submitBid', jobId: job.id, bid: bid({ lines: [] }) });
    s = as(s, 'c-kenneth', { type: 'acceptBid', jobId: job.id, bidId: s.jobs[0].bids[0].id });
    at(new Date(2026, 10, 4, 9).getTime());
    s = as(s, 'a-ibrahim', { type: 'startWork', jobId: job.id }, { type: 'finishWork', jobId: job.id });
    expect(s.jobs[0].status).toBe('supervisor_check');
    expect(() => as(s, 'c-kenneth', { type: 'completeJob', jobId: job.id })).toThrow(DomainError);
    s = run(s, { type: 'supervisorApprove', jobId: job.id });
    s = as(s, 'c-kenneth', { type: 'completeJob', jobId: job.id });
    expect(s.jobs[0].status).toBe('completed');
  });

  it('lets an admin assign the Premium supervisor; only that supervisor inspects', () => {
    let { s, job } = posted({ tier: 'Premium' });
    // A second supervisor in Port Harcourt.
    s = { ...s, users: { ...s.users, 's-ada': { ...(s.users['s-sunday'] as Supervisor), id: 's-ada', name: 'Ada Ikwu', phone: '0803 000 3299' } } };
    expect(() => as(s, 'c-kenneth', { type: 'assignSupervisor', jobId: job.id, supervisorId: 's-ada' })).toThrow(/admin/i);
    expect(() => as(s, 'allyfe-admin', { type: 'assignSupervisor', jobId: job.id, supervisorId: 's-garba' })).toThrow(/Abuja/);
    s = as(s, 'allyfe-admin', { type: 'assignSupervisor', jobId: job.id, supervisorId: 's-ada' });
    expect(s.jobs[0].supervisorId).toBe('s-ada');
    expect(s.alerts['s-ada'][0].text).toMatch(/You are the Allyfe supervisor/);
    expect(s.alerts['c-kenneth'][0].text).toMatch(/Ada Ikwu is your Allyfe supervisor/);
    s = as(s, 'a-ibrahim', { type: 'submitBid', jobId: job.id, bid: bid({ lines: [] }) });
    s = as(s, 'c-kenneth', { type: 'acceptBid', jobId: job.id, bidId: s.jobs[0].bids[0].id });
    at(new Date(2026, 10, 4, 9).getTime());
    const sundayAlerts = (s.alerts['s-sunday'] ?? []).length;
    s = as(s, 'a-ibrahim', { type: 'startWork', jobId: job.id }, { type: 'finishWork', jobId: job.id });
    expect(s.alerts['s-ada'][0].text).toMatch(/Inspect it/);
    expect((s.alerts['s-sunday'] ?? []).length).toBe(sundayAlerts); // only the assigned supervisor is told
    expect(() => as(s, 's-sunday', { type: 'inspectWork', jobId: job.id, approve: true, note: '' })).toThrow(/Ada Ikwu/);
    s = as(s, 'allyfe-admin', { type: 'assignSupervisor', jobId: job.id, supervisorId: 's-sunday' });
    expect(s.alerts['s-ada'][0].text).toMatch(/another supervisor/);
    expect(s.alerts['s-sunday'][0].text).toMatch(/waiting for your inspection/);
    s = as(s, 's-sunday', { type: 'inspectWork', jobId: job.id, approve: true, note: '' });
    expect(s.jobs[0].status).toBe('awaiting_client');
  });

  it('warns admins when a finished Premium job has no supervisor in its city', () => {
    let { s, job } = posted({ tier: 'Premium' });
    const users = { ...s.users };
    delete users['s-sunday'];
    s = { ...s, users };
    s = as(s, 'a-ibrahim', { type: 'submitBid', jobId: job.id, bid: bid({ lines: [] }) });
    s = as(s, 'c-kenneth', { type: 'acceptBid', jobId: job.id, bidId: s.jobs[0].bids[0].id });
    at(new Date(2026, 10, 4, 9).getTime());
    s = as(s, 'a-ibrahim', { type: 'startWork', jobId: job.id }, { type: 'finishWork', jobId: job.id });
    expect(s.alerts['allyfe-admin'][0].text).toMatch(/no supervisor in Port Harcourt/);
  });

  it('deletes an account: personal details wiped, records kept, blocked while work is in progress', () => {
    let { s, job } = awarded();
    expect(() => as(s, 'c-kenneth', { type: 'deleteAccount', confirm: 'DELETE' })).toThrow(/Finish or cancel/);
    expect(() => as(s, 'a-ibrahim', { type: 'deleteAccount', confirm: 'DELETE' })).toThrow(/Finish or cancel/);
    expect(() => as(s, 'allyfe-admin', { type: 'deleteAccount', confirm: 'DELETE' })).toThrow(/Admin accounts/);
    // Someone with nothing in progress.
    const who = Object.values(s.users).find((x) => x.role === 'client' && !s.jobs.some((j) => j.clientId === x.id && !['completed', 'refunded', 'cancelled'].includes(j.status)))!.id;
    expect(() => as(s, who, { type: 'deleteAccount', confirm: 'yes' })).toThrow(/Type DELETE/);
    const txnsBefore = s.txns[who];
    s = as(s, who, { type: 'deleteAccount', confirm: 'delete' });
    const u = s.users[who];
    expect(u).toMatchObject({ name: 'Deleted user', phone: '', area: '' });
    expect(u.deletedAt).toBeGreaterThan(0);
    expect(s.txns[who]).toEqual(txnsBefore); // payment records stay
    expect(J(s, job.id).clientId).toBe('c-kenneth');
    // An idle artisan: their feed posts and verification documents go too.
    const idle = Object.values(s.users).find((x) => x.role === 'artisan' && !s.jobs.some((j) => j.artisanId === x.id && !['completed', 'refunded', 'cancelled'].includes(j.status)) && !(s.payouts ?? []).some((p) => p.userId === x.id && p.status !== 'sent'))!;
    s = as(s, idle.id, { type: 'createPost', text: 'Finished this bathroom today', media: ['tiles'] });
    s = as(s, idle.id, { type: 'deleteAccount', confirm: 'DELETE' });
    expect(s.posts.some((p) => p.authorId === idle.id)).toBe(false);
    expect((s.users[idle.id] as Artisan).verification.files).toEqual({});
  });

  it('applies the 10% rule to the service fee; only an admin releases it; the materials stay with the client', () => {
    let { s, job } = delivered();
    const before = bal(s, 'c-kenneth');
    const ibrahim = paid(fixtureState(T0), 'a-ibrahim');
    s = as(s, 'a-ibrahim', { type: 'flagMisdescribed', jobId: job.id });
    expect(s.jobs[0].status).toBe('not_as_described');
    expect(bal(s, 'c-kenneth')).toBe(before + 18000 + 1000); // 90% of the workmanship, plus Allyfe's fee on it
    expect(paid(s, 'a-ibrahim')).toBe(ibrahim); // the 10% is held, not paid
    expect(s.jobs[0]).toMatchObject({ escrow: 2000, misdescribed: { fee: 2000 } });
    expect(s.alerts['allyfe-admin'][0].text).toMatch(/not as described/);
    for (const who of ['a-ibrahim', 'c-kenneth', 'r-ifeoma']) expect(() => as(s, who, { type: 'decideMisdescribed', jobId: job.id, release: true, note: 'ok' })).toThrow(/Only admins/);
    expect(() => as(s, 'allyfe-admin', { type: 'decideMisdescribed', jobId: job.id, release: true, note: ' ' })).toThrow(/short reason/);
    s = as(s, 'allyfe-admin', { type: 'decideMisdescribed', jobId: job.id, release: true, note: 'Photos show a second bathroom not in the description.' });
    expect(paid(s, 'a-ibrahim') - ibrahim).toBe(2000);
    expect(s.jobs[0].escrow).toBe(0);
    expect(() => as(s, 'allyfe-admin', { type: 'decideMisdescribed', jobId: job.id, release: false, note: 'again' })).toThrow(/already been decided/);
  });

  it('lets the admin return the visit fee to the client instead, even after the client disputes', () => {
    let { s, job } = delivered();
    s = as(s, 'a-ibrahim', { type: 'flagMisdescribed', jobId: job.id });
    s = as(s, 'c-kenneth', { type: 'raiseConcern', jobId: job.id, reason: 'The work was not done as agreed.' });
    const before = bal(s, 'c-kenneth');
    s = as(s, 'allyfe-admin', { type: 'decideMisdescribed', jobId: job.id, release: false, note: 'The job matched the description.' });
    expect(bal(s, 'c-kenneth') - before).toBe(2000);
    expect(s.jobs[0]).toMatchObject({ status: 'not_as_described', escrow: 0, misdescribed: { decided: { outcome: 'client' } } });
  });
});

describe('no-shows', () => {
  it('gives the artisan 1★ and refunds everything except delivered materials', () => {
    let { s, job } = delivered();
    expect(() => as(s, 'c-kenneth', { type: 'reportNoShow', jobId: job.id })).toThrow(/from that day/);
    at(new Date(2026, 10, 4, 15).getTime());
    s = as(s, 'c-kenneth', { type: 'reportNoShow', jobId: job.id });
    const ib = s.users['a-ibrahim'] as Artisan;
    expect(ib.ratingCount).toBe(81);
    expect(ib.rating).toBeCloseTo((4.8 * 80 + 1) / 81, 2);
    s = as(s, 'c-kenneth', { type: 'requestRefund', jobId: job.id });
    expect(bal(s, 'c-kenneth')).toBe(400000 - 28100 - 1405); // only the materials (and Allyfe's fee on them) are kept
    expect(s.jobs[0].status).toBe('refunded');
  });

  it('lets a new artisan take over, billing only what is still needed', () => {
    let { s, job } = delivered();
    at(new Date(2026, 10, 4, 15).getTime());
    s = as(s, 'c-kenneth', { type: 'reportNoShow', jobId: job.id }, { type: 'chooseAnotherArtisan', jobId: job.id });
    expect(s.jobs[0].status).toBe('open');
    expect(s.jobs[0].escrow).toBe(21000); // the old workmanship and Allyfe's fee on it are still held
    expect(() => as(s, 'a-ibrahim', { type: 'submitBid', jobId: job.id, bid: bid() })).toThrow(/missed this job/);

    // Ibrahim's fellow plumber does not exist in seed data, so make Femi a Port Harcourt plumber for this test.
    (s.users['a-femi'] as Artisan).city = 'Port Harcourt';
    const day = s.jobs[0].preferredDays[0];
    // Needs the same shower mixer (already delivered) plus 2 extra elbows, and charges 25,000.
    s = as(s, 'a-femi', {
      type: 'submitBid',
      jobId: job.id,
      bid: bid({ day, serviceFee: 25000, lines: [{ key: 'pl-shower', name: '', unit: '', unitPrice: 0, qty: 1 }, { key: 'pl-elbow', name: '', unit: '', unitPrice: 0, qty: 2 }] }),
    });
    const walletBefore = bal(s, 'c-kenneth');
    s = as(s, 'c-kenneth', { type: 'acceptBid', jobId: job.id, bidId: s.jobs[0].bids.find((b) => b.artisanId === 'a-femi')!.id });
    expect(bal(s, 'c-kenneth')).toBe(walletBefore);
    expect(s.jobs[0].supply!.lines.map((l) => [l.key, l.qty])).toEqual([['pl-elbow', 2]]);
    // Elbows priced at 300 each: 600 + 25,000 workmanship − 20,000 already held = 5,600 to pay.
    s = offerAll(s, job.id, 'v-oilmill');
    s = as(s, 'r-ifeoma', { type: 'recommendPlan', jobId: job.id, kind: 'single', vendorId: 'v-oilmill' });
    // 600 + 25,000 − 20,000 held = 5,600, plus the 5% fee (280).
    expect(s.jobs[0].supply!.plan!.due).toBe(5880);
    s = as(s, 'c-kenneth', { type: 'clientReviewSupply', jobId: job.id, ok: true, note: '' });
    expect(bal(s, 'c-kenneth')).toBe(walletBefore - 5880);
  });

  it('refunds the difference when the new artisan costs less', () => {
    let { s, job } = delivered();
    at(new Date(2026, 10, 4, 15).getTime());
    s = as(s, 'c-kenneth', { type: 'reportNoShow', jobId: job.id }, { type: 'chooseAnotherArtisan', jobId: job.id });
    (s.users['a-femi'] as Artisan).city = 'Port Harcourt';
    s = as(s, 'a-femi', { type: 'submitBid', jobId: job.id, bid: bid({ day: s.jobs[0].preferredDays[0], serviceFee: 15000, lines: [{ key: 'pl-shower', name: '', unit: '', unitPrice: 0, qty: 1 }] }) });
    const walletBefore = bal(s, 'c-kenneth');
    s = as(s, 'c-kenneth', { type: 'acceptBid', jobId: job.id, bidId: s.jobs[0].bids.find((b) => b.artisanId === 'a-femi')!.id });
    expect(bal(s, 'c-kenneth')).toBe(walletBefore + 5000);
    expect(s.jobs[0].status).toBe('ready'); // everything needed is already on site
  });

  it('refunds in full when cancelled before anything is delivered', () => {
    let { s, job } = awarded();
    s = offerAll(s, job.id, 'v-oilmill');
    s = approveAndOrder(s, job.id, 'single', 'v-oilmill');
    s = as(s, 'c-kenneth', { type: 'requestRefund', jobId: job.id });
    expect(bal(s, 'c-kenneth')).toBe(400000);
    expect(J(s, job.id).supply!.orders[0].status).toBe('cancelled');
    expect(J(s, job.id).supply!.status).toBe('cancelled');
    expect(s.alerts['v-oilmill'][0].text).toMatch(/don't send/);
  });
});

describe('Allyfe Supply demo data', () => {
  it('has a supply request at every stage, with consistent money', () => {
    const s = fixtureState(T0);
    const st = (id: string) => [J(s, id).status, J(s, id).supply!.status];
    expect(st('j-v1')).toEqual(['awarded', 'sourcing']);
    expect(st('j-v6')).toEqual(['awarded', 'approval']);
    expect(st('j-v2')).toEqual(['awarded', 'ordering']);
    expect(st('j-v3')).toEqual(['materials_on_the_way', 'delivering']);
    expect(st('j-v5')).toEqual(['awarded', 'sourcing']);
    expect(st('j-v4')).toEqual(['ready', 'complete']);
    expect(J(s, 'j-v5').supply!.orders[0]).toMatchObject({ vendorId: 'v-mile3', status: 'refused' });
    expect(J(s, 'j-v6').supply!.plan).toMatchObject({ total: 125000, due: 125000 + 45000 + 8500, allyfeFee: 8500, substitutions: 1, needsArtisan: true });
    expect(J(s, 'j-v6').supply!.plan!.artisanOkAt).toBeUndefined(); // Kenneth can approve the substitute himself
    expect(J(s, 'j-v4').escrow).toBe(70000 + 3500); // only the workmanship and Allyfe's 5% fee on it are left
    expect(bal(s, 'c-kenneth')).toBe(400000);
    expect(bal(s, 'c-ada')).toBe(300000);
  });

  it('lets every demo request carry on', () => {
    at(T0);
    let s = fixtureState(T0);
    const po2 = J(s, 'j-v2').supply!.orders[0];
    s = as(s, 'v-mile3', { type: 'confirmPO', jobId: 'j-v2', poId: po2.id, confirmed: {} }, { type: 'collectRefusedPO', jobId: 'j-v5', poId: J(s, 'j-v5').supply!.orders[0].id });
    s = as(s, 'c-kenneth', { type: 'receivePO', jobId: 'j-v3', poId: J(s, 'j-v3').supply!.orders[0].id, received: {} }, { type: 'clientReviewSupply', jobId: 'j-v6', ok: true, note: '', override: true });
    expect(J(s, 'j-v3').status).toBe('ready');
    s = as(s, 'r-ifeoma', { type: 'recommendPlan', jobId: 'j-v5', kind: 'single', vendorId: 'v-oilmill' }, { type: 'recommendPlan', jobId: 'j-v1', kind: 'combined', vendorIds: ['v-mile3', 'v-oilmill'] });
    // Kenneth already paid for the refused fittings, so the new Oil Mill quotation needs only the difference.
    expect(J(s, 'j-v5').supply!.plan!.due).toBe(1700 + 85); // the difference plus the 5% fee on it
    expect(J(s, 'j-v6').supply!.orders[0].vendorId).toBe('v-mile3');
    expect(new Set(J(s, 'j-v1').supply!.plan!.allocations.map((a) => a.vendorId))).toEqual(new Set(['v-mile3', 'v-oilmill']));
  });
});

describe('sample projects', () => {
  it('runs both Abuja samples through the whole workflow', () => {
    const s = fixtureState(T0);
    const s1 = J(s, 'j-s1');
    expect(s1).toMatchObject({ status: 'completed', escrow: 0, rating: { stars: 5 } });
    expect(s1.supply).toMatchObject({ status: 'complete', repId: 'r-halima', repRating: { stars: 5 } });
    expect(s1.supply!.orders.map((o) => o.status)).toEqual(['received']);
    const s2 = J(s, 'j-s2');
    expect(s2).toMatchObject({ status: 'completed', escrow: 0, tier: 'Premium', rating: { stars: 4.5 } });
    // Combined vendors, a substitute, a short confirmation, cracked cartons re-sourced, ₦200 left over and returned.
    expect(s2.supply!.orders.map((o) => [o.vendorId, o.status])).toEqual([['v-deidei', 'received'], ['v-garki', 'received'], ['v-deidei', 'received']]);
    expect(s2.supply!.refunded).toBe(214); // ₦200 left over plus the 7% Premium fee on it
    expect(s2.history.some((h) => /substitutes are technically suitable/.test(h.label))).toBe(true);
    expect(s2.history.some((h) => /Supervisor approved/.test(h.label))).toBe(true);
    expect(paid(s, 'a-kunle')).toBe(162000); // 180,000 less the 10% Premium fee
    expect(bal(s, 'c-tolu')).toBe(150000);
    expect(bal(s, 'c-ngozi')).toBe(500000);
  });
});

describe('combined quotation demo', () => {
  it('combines a vendor with half the list and another with the rest into one quotation and two orders', () => {
    at(T0);
    let s = fixtureState(T0);
    const sp = J(s, 'j-c1').supply!;
    expect(sp.status).toBe('sourcing');
    // Neither vendor has everything, and nothing is combined automatically.
    expect(compareOffers(sp)).toEqual([]);
    // Halima ticks Wuse and Utako.
    const combo = combineOffers(sp, ['v-wuse', 'v-utako'])!;
    expect(combo.complete).toBe(true);
    const gas = sp.lines.find((l) => l.key === 'ac-gas')!.id;
    expect(combo.allocations.filter((a) => a.lineId === gas).map((a) => [a.vendorId, a.qty])).toEqual([['v-wuse', 2], ['v-utako', 2]]);
    // Materials: Wuse 2×17,500 + 2×7,200 + 3×4,900 = 64,100; Utako 2×17,800 + 2×2,400 + 27,000 = 67,400.
    expect(combo.materials).toBe(64100 + 67400);

    expect(() => as(s, 'r-halima', { type: 'recommendPlan', jobId: 'j-c1', kind: 'combined', deliveryFee: 4000 })).toThrow(/at least two vendors/);
    s = as(s, 'r-halima', { type: 'recommendPlan', jobId: 'j-c1', kind: 'combined', vendorIds: ['v-wuse', 'v-utako'], deliveryFee: 4000 });
    const plan = J(s, 'j-c1').supply!.plan!;
    // 131,500 materials + 4,000 delivery + 40,000 workmanship = 175,500; + 5% = 8,775.
    expect(plan).toMatchObject({ kind: 'combined', total: 135500, allyfeFee: 8775, due: 184275 });
    s = as(s, 'c-tolu', { type: 'clientReviewSupply', jobId: 'j-c1', ok: true, note: '' });
    const orders = J(s, 'j-c1').supply!.orders;
    expect(orders.map((o) => [o.vendorId, o.lines.map((l) => l.qty)])).toEqual([['v-wuse', [2, 2, 3]], ['v-utako', [2, 2, 1]]]);
    // Each vendor sees only its own order and prices.
    const w = viewFor(s, 'v-wuse').jobs.find((j) => j.id === 'j-c1')!.supply!;
    expect(w.orders.filter((o) => o.vendorId === 'v-wuse')).toHaveLength(1);
    expect(w.orders.filter((o) => o.vendorId !== 'v-wuse').every((o) => o.vendorId === '' && o.lines.every((l) => l.unitPrice === 0))).toBe(true);
  });
});

describe('refusing a combined delivery', () => {
  it('returns every vendor\'s goods and tells each vendor', () => {
    at(T0);
    let s = fixtureState(T0);
    s = as(s, 'r-halima', { type: 'recommendPlan', jobId: 'j-c1', kind: 'combined', vendorIds: ['v-wuse', 'v-utako'], deliveryFee: 4000 });
    s = as(s, 'c-tolu', { type: 'clientReviewSupply', jobId: 'j-c1', ok: true, note: '' });
    const [w, u] = J(s, 'j-c1').supply!.orders;
    s = as(s, 'v-wuse', { type: 'confirmPO', jobId: 'j-c1', poId: w.id, confirmed: {} });
    s = as(s, 'v-utako', { type: 'confirmPO', jobId: 'j-c1', poId: u.id, confirmed: {} });
    s = as(s, 'r-halima', { type: 'dispatchPO', jobId: 'j-c1', poId: w.id, waybill: 'Rider Musa' }, { type: 'dispatchPO', jobId: 'j-c1', poId: u.id, waybill: 'Rider Musa' });
    s = as(s, 'c-tolu', { type: 'refusePO', jobId: 'j-c1', poId: w.id, reason: 'Poor quality or substandard', note: '' });
    expect(J(s, 'j-c1').supply!.orders.map((o) => o.status)).toEqual(['refused', 'refused']);
    for (const v of ['v-wuse', 'v-utako']) expect(s.alerts[v][0].text).toMatch(/did NOT accept the combined delivery .* Allyfe's rider will return them/);
    s = as(s, 'v-wuse', { type: 'collectRefusedPO', jobId: 'j-c1', poId: w.id });
    s = as(s, 'v-utako', { type: 'collectRefusedPO', jobId: 'j-c1', poId: u.id });
    expect(J(s, 'j-c1').supply!.orders.every((o) => o.refusal?.pickedUpAt)).toBe(true);
  });
});

describe('activity each person sees', () => {
  it('hides vendor payments and vendor names from the artisan, and vendor offers from the client', () => {
    const { s, job } = delivered();
    const artisan = viewFor(s, 'a-ibrahim').jobs.find((j) => j.id === job.id)!.history.map((h) => h.label).join('\n');
    expect(artisan).not.toMatch(/paid to|₦28,100|Oil Mill|offered|savings/);
    expect(artisan).toMatch(/Client received PO-/);
    expect(artisan).toMatch(/on the way to the client/);
    const client = viewFor(s, 'c-kenneth').jobs.find((j) => j.id === job.id)!.history.map((h) => h.label).join('\n');
    expect(client).not.toMatch(/offered the full list|Oil Mill/);
    expect(client).toMatch(/You received PO-.*paid to the vendor/);
    const rep = viewFor(s, 'r-ifeoma').jobs.find((j) => j.id === job.id)!.history.map((h) => h.label).join('\n');
    expect(rep).toMatch(/Oil Mill Electricals & Plumbing offered the full list/);
    expect(rep).toMatch(/₦28,100 paid to Oil Mill/);
  });
});

describe('Allyfe Supply rules', () => {
  it('combines only the vendors the representative picks, never allocating stock twice', () => {
    let { s, job } = awarded();
    s = offerAll(s, job.id, 'v-oilmill', {}, 1000); // full, at budget
    // Mile 3: only the shower mixer, cheaper, and only 1 of the 2 PTFE rolls.
    const j = J(s, job.id);
    s = as(s, 'v-mile3', { type: 'submitOffer', jobId: job.id, deliveryFee: 500, deliveryDays: 1, note: '', items: [{ lineId: lineOf(j, 'pl-shower').id, qty: 1, unitPrice: 22000 }, { lineId: lineOf(j, 'pl-ptfe').id, qty: 1, unitPrice: 250 }] });
    const opts = compareOffers(J(s, job.id).supply!);
    expect(opts.map((o) => o.kind)).toEqual(['single']); // no automatic combination
    const single = opts[0];
    const combined = combineOffers(J(s, job.id).supply!, ['v-oilmill', 'v-mile3'])!;
    expect(single).toMatchObject({ vendorId: 'v-oilmill', total: 28100, complete: true });
    // Shower and 1 PTFE from Mile 3; the second PTFE and the sealant from Oil Mill.
    expect(combined.total).toBe(22000 + 250 + 300 + 2500); // vendors charge no delivery; Allyfe adds its own fee
    expect(combined.complete).toBe(true);
    const ptfe = combined.allocations.filter((a) => a.lineId === lineOf(J(s, job.id), 'pl-ptfe').id);
    expect(ptfe.map((a) => [a.vendorId, a.qty])).toEqual([['v-mile3', 1], ['v-oilmill', 1]]);
    expect(combined.total).toBeLessThan(single.total);
  });

  it('refuses a combination with a vendor who would supply nothing, or with only one vendor', () => {
    let { s, job } = awarded();
    s = offerAll(s, job.id, 'v-oilmill');
    // Mile 3 offers only a dearer shower mixer, so Oil Mill covers everything more cheaply.
    s = as(s, 'v-mile3', { type: 'submitOffer', jobId: job.id, deliveryDays: 1, note: '', items: [{ lineId: lineOf(J(s, job.id), 'pl-shower').id, qty: 1, unitPrice: 30000 }] });
    expect(() => as(s, 'r-ifeoma', { type: 'recommendPlan', jobId: job.id, kind: 'combined', vendorIds: ['v-oilmill', 'v-mile3'] })).toThrow(/Mile 3 Building Supplies is not needed/);
    expect(() => as(s, 'r-ifeoma', { type: 'recommendPlan', jobId: job.id, kind: 'combined', vendorIds: ['v-oilmill'] })).toThrow(/at least two vendors/);
  });

  it('is not first-come, first-served: the rep can pick a later, better offer', () => {
    let { s, job } = awarded();
    s = offerAll(s, job.id, 'v-oilmill');
    s = offerAll(s, job.id, 'v-mile3', { 'pl-shower': 23000 });
    s = approveAndOrder(s, job.id, 'single', 'v-mile3');
    expect(J(s, job.id).supply!.orders.map((o) => o.vendorId)).toEqual(['v-mile3']);
  });

  it('only the representative picks vendors; nothing is ordered until the client pays', () => {
    let { s, job } = awarded();
    s = offerAll(s, job.id, 'v-oilmill');
    expect(() => as(s, 'a-ibrahim', { type: 'recommendPlan', jobId: job.id, kind: 'single', vendorId: 'v-oilmill' })).toThrow(/Only reps/);
    expect(() => as(s, 'c-kenneth', { type: 'recommendPlan', jobId: job.id, kind: 'single', vendorId: 'v-oilmill' })).toThrow(/Only reps/);
    expect(() => as(s, 'c-kenneth', { type: 'clientReviewSupply', jobId: job.id, ok: true, note: '' })).toThrow(/no materials quotation/);
    s = as(s, 'r-ifeoma', { type: 'recommendPlan', jobId: job.id, kind: 'single', vendorId: 'v-oilmill' });
    expect(J(s, job.id).supply!.orders).toEqual([]);
    expect(J(s, job.id).supply!.status).toBe('approval');
    s = as(s, 'c-kenneth', { type: 'clientReviewSupply', jobId: job.id, ok: true, note: '' });
    expect(J(s, job.id).supply!.status).toBe('ordering');
  });

  it('lets the client cancel for free before paying', () => {
    let { s, job } = awarded();
    s = offerAll(s, job.id, 'v-oilmill');
    s = as(s, 'c-kenneth', { type: 'requestRefund', jobId: job.id });
    expect(bal(s, 'c-kenneth')).toBe(400000);
    expect(J(s, job.id)).toMatchObject({ status: 'refunded', escrow: 0 });
    expect(J(s, job.id).supply!.status).toBe('cancelled');
  });

  it('asks the client to decline and get another option', () => {
    let { s, job } = awarded();
    s = offerAll(s, job.id, 'v-oilmill');
    s = as(s, 'r-ifeoma', { type: 'recommendPlan', jobId: job.id, kind: 'single', vendorId: 'v-oilmill' });
    s = as(s, 'c-kenneth', { type: 'clientReviewSupply', jobId: job.id, ok: false, note: 'Too dear' });
    expect(J(s, job.id).supply).toMatchObject({ status: 'sourcing', plan: undefined });
    expect(bal(s, 'c-kenneth')).toBe(400000);
    expect(s.alerts['r-ifeoma'][0].text).toMatch(/Too dear/);
  });

  it('asks the client to approve, and pay for, any extra cost or substitution', () => {
    let { s, job } = awarded();
    const j = J(s, job.id);
    s = as(s, 'v-oilmill', {
      type: 'submitOffer', jobId: job.id, deliveryFee: 2000, deliveryDays: 1, note: '',
      items: [
        { lineId: lineOf(j, 'pl-shower').id, qty: 1, unitPrice: 27000, substitute: 'Shower mixer, Grohe' },
        { lineId: lineOf(j, 'pl-ptfe').id, qty: 2, unitPrice: 300 },
        { lineId: lineOf(j, 'custom:silicone sealant').id, qty: 1, unitPrice: 2500 },
      ],
    });
    s = as(s, 'r-ifeoma', { type: 'recommendPlan', jobId: job.id, kind: 'single', vendorId: 'v-oilmill' });
    // 27,000 + 600 + 2,500 = 30,100 materials (the vendor's delivery fee is ignored), plus 20,000 workmanship.
    expect(J(s, job.id).supply!.plan).toMatchObject({ total: 30100, due: 50100 + 2505, substitutions: 1, needsArtisan: true });
    expect(s.alerts['a-ibrahim'][0].text).toMatch(/Substitute in the vendor list/);
    expect(() => as(s, 'c-kenneth', { type: 'clientReviewSupply', jobId: job.id, ok: true, note: '' })).toThrow(/artisan has to confirm/);
    s = as(s, 'a-ibrahim', { type: 'artisanReviewSupply', jobId: job.id, ok: true, note: '' });
    const before = bal(s, 'c-kenneth');
    s = as(s, 'c-kenneth', { type: 'clientReviewSupply', jobId: job.id, ok: true, note: '' });
    expect(bal(s, 'c-kenneth')).toBe(before - 52605);
    expect(J(s, job.id).supply!.orders[0].lines[0]).toMatchObject({ substitute: 'Shower mixer, Grohe', unitPrice: 27000 });
  });

  it('lets the artisan send a substitute back for re-sourcing', () => {
    let { s, job } = awarded();
    const j = J(s, job.id);
    s = as(s, 'v-oilmill', {
      type: 'submitOffer', jobId: job.id, deliveryFee: 0, deliveryDays: 1, note: '',
      items: [{ lineId: lineOf(j, 'pl-shower').id, qty: 1, unitPrice: 20000, substitute: 'Bath mixer' }, { lineId: lineOf(j, 'pl-ptfe').id, qty: 2, unitPrice: 300 }, { lineId: lineOf(j, 'custom:silicone sealant').id, qty: 1, unitPrice: 2500 }],
    });
    s = as(s, 'r-ifeoma', { type: 'recommendPlan', jobId: job.id, kind: 'single', vendorId: 'v-oilmill' });
    expect(() => as(s, 'a-ibrahim', { type: 'artisanReviewSupply', jobId: job.id, ok: false, note: '' })).toThrow(/what is wrong/);
    s = as(s, 'a-ibrahim', { type: 'artisanReviewSupply', jobId: job.id, ok: false, note: 'Wrong mixer type' });
    expect(J(s, job.id).supply).toMatchObject({ status: 'sourcing', plan: undefined });
    expect(s.alerts['r-ifeoma'][0].text).toMatch(/Wrong mixer type/);
  });

  it('reserves stock only on confirmation and returns unconfirmed quantities to sourcing', () => {
    let { s, job } = awarded();
    s = offerAll(s, job.id, 'v-oilmill');
    s = approveAndOrder(s, job.id, 'single', 'v-oilmill');
    const po = J(s, job.id).supply!.orders[0];
    const ptfe = lineOf(J(s, job.id), 'pl-ptfe').id;
    expect(Object.values(supplyNeed(J(s, job.id).supply!)).every((q) => q === 0)).toBe(true);
    s = as(s, 'v-oilmill', { type: 'confirmPO', jobId: job.id, poId: po.id, confirmed: { [ptfe]: 1 } });
    expect(supplyNeed(J(s, job.id).supply!)[ptfe]).toBe(1);
    expect(J(s, job.id).supply!.status).toBe('sourcing');
    expect(s.alerts['r-ifeoma'][0].text).toMatch(/only confirm part/);
  });

  it('returns a declined purchase order to the sourcing pool', () => {
    let { s, job } = awarded();
    s = offerAll(s, job.id, 'v-oilmill');
    s = offerAll(s, job.id, 'v-mile3', { 'pl-shower': 26000 });
    s = approveAndOrder(s, job.id, 'single', 'v-oilmill');
    s = as(s, 'v-oilmill', { type: 'declinePO', jobId: job.id, poId: J(s, job.id).supply!.orders[0].id, note: 'Out of stock' });
    const sp = J(s, job.id).supply!;
    expect(sp.status).toBe('sourcing');
    expect(compareOffers(sp).map((o) => o.vendorIds)).toEqual([['v-mile3']]); // Mile 3's offer still stands
  });

  it('pays only for what arrived and re-sources a short delivery', () => {
    let { s, job } = awarded();
    s = offerAll(s, job.id, 'v-oilmill');
    s = approveAndOrder(s, job.id, 'single', 'v-oilmill');
    const po = J(s, job.id).supply!.orders[0];
    const ptfe = lineOf(J(s, job.id), 'pl-ptfe').id;
    s = as(s, 'v-oilmill', { type: 'confirmPO', jobId: job.id, poId: po.id, confirmed: {} });
    s = as(s, 'r-ifeoma', { type: 'dispatchPO', jobId: job.id, poId: po.id, waybill: 'GIG 1' }); // Allyfe picks it up
    s = as(s, 'c-kenneth', { type: 'receivePO', jobId: job.id, poId: po.id, received: { [ptfe]: 1 } });
    expect(paid(s, 'v-oilmill')).toBe(28100 - 300);
    expect(supplyNeed(J(s, job.id).supply!)[ptfe]).toBe(1);
    expect(J(s, job.id).status).toBe('awarded');
  });

  it('returns unspent materials money to the client when everything is delivered', () => {
    let { s, job } = awarded();
    s = offerAll(s, job.id, 'v-oilmill');
    s = approveAndOrder(s, job.id, 'single', 'v-oilmill');
    const po = J(s, job.id).supply!.orders[0];
    const ptfe = lineOf(J(s, job.id), 'pl-ptfe').id;
    // Oil Mill only has 1 PTFE roll after all; Mile 3 supplies the other one cheaper.
    s = as(s, 'v-oilmill', { type: 'confirmPO', jobId: job.id, poId: po.id, confirmed: { [ptfe]: 1 } });
    s = as(s, 'r-ifeoma', { type: 'dispatchPO', jobId: job.id, poId: po.id, waybill: 'GIG 2' }); // Allyfe picks it up
    s = as(s, 'c-kenneth', { type: 'receivePO', jobId: job.id, poId: po.id, received: {} });
    s = offerAll(s, job.id, 'v-mile3', { 'pl-ptfe': 200 });
    s = as(s, 'r-ifeoma', { type: 'recommendPlan', jobId: job.id, kind: 'single', vendorId: 'v-mile3' });
    expect(J(s, job.id).supply!.plan!.due).toBe(0); // already paid for
    s = as(s, 'c-kenneth', { type: 'clientReviewSupply', jobId: job.id, ok: true, note: '' });
    const po2 = J(s, job.id).supply!.orders[1];
    s = as(s, 'v-mile3', { type: 'confirmPO', jobId: job.id, poId: po2.id, confirmed: {} });
    s = as(s, 'r-ifeoma', { type: 'dispatchPO', jobId: job.id, poId: po2.id, waybill: 'Rider' }); // Allyfe picks it up
    const before = bal(s, 'c-kenneth');
    s = as(s, 'c-kenneth', { type: 'receivePO', jobId: job.id, poId: po2.id, received: {} });
    expect(bal(s, 'c-kenneth')).toBe(before + 105); // ₦100 saved plus the 5% fee on it
    expect(J(s, job.id).supply!.refunded).toBe(105);
    expect(J(s, job.id).escrow).toBe(21000);
    expect(J(s, job.id).deliveredMaterials.find((m) => m.key === 'pl-ptfe')).toMatchObject({ qty: 2, unitPrice: 250 });
  });

  it('keeps an auditable record of every step', () => {
    const { s, job } = delivered();
    const log = J(s, job.id).history.map((h) => h.label).join('\n');
    for (const step of [/Supply request SR-/, /offered the full list/, /picked one vendor/, /Client approved the quotation and paid ₦50,505/, /1 purchase order issued/, /confirmed PO-.*stock reserved/, /picked up from Oil Mill/, /Client received PO-/, /All materials delivered and reconciled/])
      expect(log).toMatch(step);
  });

  it('only matching vendors in the same city can offer', () => {
    const { s, job } = awarded();
    expect(() => offerAll(s, job.id, 'v-glass')).toThrow(/don't sell plumbing/);
    expect(() => offerAll(s, job.id, 'v-tradefair')).toThrow(/Port Harcourt/);
    expect(() => offerAll(s, job.id, 'a-chidi')).toThrow(/Only vendors/);
  });
});

describe('vendor matching', () => {
  it('only sends requests to verified vendors who sell that kind of material', () => {
    let { s, job } = posted({ category: 'Painter', title: 'Paint two rooms', desc: 'Two bedrooms, walls only, about 3 m high. Old paint is peeling in one corner of the bigger room.' });
    s = as(s, 'a-blessing', { type: 'submitBid', jobId: job.id, bid: bid({ lines: [{ key: 'pa-emul', name: '', unit: '', unitPrice: 0, qty: 2 }] }) });
    s = as(s, 'c-kenneth', { type: 'acceptBid', jobId: job.id, bidId: s.jobs[0].bids[0].id });
    expect(s.alerts['v-mile3'][0].text).toMatch(/Paint two rooms/);
    expect((s.alerts['v-oilmill'] ?? []).some((a) => /Paint two rooms/.test(a.text))).toBe(false);
    expect(() => offerAll(s, job.id, 'v-oilmill')).toThrow(/don't sell painting/);
  });
});

describe('profiles', () => {
  it('lets an artisan work as a team and keep apprentices', () => {
    let s = as(fixtureState(T0), 'a-emeka', { type: 'updateProfile', kind: 'team', teamName: 'Uche Woodworks', teamMembers: ['Emeka Uche', 'Obinna'], bio: '' });
    s = run(s, { type: 'addApprentice', name: 'Ifeanyi', phone: '0803 222 0000', photo: 'room' });
    const e = s.users['a-emeka'] as Artisan;
    expect(e.kind).toBe('team');
    expect(e.apprentices.map((a) => a.name)).toEqual(['Chinedu Okafor', 'Ifeanyi']);
    expect(() => run(s, { type: 'updateProfile', kind: 'team', teamName: 'X', teamMembers: ['Solo'], bio: '' })).toThrow(/2 members/);
  });
});

describe('Allyfe fee', () => {
  it('on Premium jobs takes 10% from the artisan and adds 7% to the client total', () => {
    let { s, job } = posted({ tier: 'Premium' });
    s = as(s, 'a-ibrahim', { type: 'submitBid', jobId: job.id, bid: bid({ lines: [], serviceFee: 30000 }) });
    s = as(s, 'c-kenneth', { type: 'acceptBid', jobId: job.id, bidId: s.jobs[0].bids[0].id });
    at(new Date(2026, 10, 4, 9).getTime());
    s = as(s, 'a-ibrahim', { type: 'startWork', jobId: job.id }, { type: 'finishWork', jobId: job.id });
    s = run(s, { type: 'supervisorApprove', jobId: job.id });
    const before = paid(s, 'a-ibrahim');
    s = as(s, 'c-kenneth', { type: 'completeJob', jobId: job.id });
    expect(paid(s, 'a-ibrahim')).toBe(before + 27000);
    expect(s.wallets['allyfe'] - fixtureState(T0).wallets['allyfe']).toBe(3000 + 2100);
    expect(bal(s, 'c-kenneth')).toBe(400000 - 30000 - 2100); // workmanship plus the 7% Allyfe service fee
  });
});

describe('delivery by Allyfe', () => {
  it('lets the rep add the delivery fee; the client pays it with the quotation; Allyfe gets it when everything arrives', () => {
    let { s, job } = awarded();
    s = offerAll(s, job.id, 'v-oilmill', {}, 5000); // a vendor's own delivery fee is ignored
    expect(J(s, job.id).supply!.offers[0].deliveryFee).toBe(0);
    s = as(s, 'r-ifeoma', { type: 'recommendPlan', jobId: job.id, kind: 'single', vendorId: 'v-oilmill', deliveryFee: 3000 });
    expect(J(s, job.id).supply!.plan).toMatchObject({ materials: 28100, delivery: 3000, total: 31100, allyfeFee: 2555, due: 53655 });
    s = as(s, 'c-kenneth', { type: 'clientReviewSupply', jobId: job.id, ok: true, note: '' });
    const po = J(s, job.id).supply!.orders[0];
    s = as(s, 'v-oilmill', { type: 'confirmPO', jobId: job.id, poId: po.id, confirmed: {} });
    expect(() => as(s, 'v-oilmill', { type: 'dispatchPO', jobId: job.id, poId: po.id, waybill: 'My van' })).toThrow(/Only reps/);
    expect(() => as(s, 'r-ifeoma', { type: 'dispatchPO', jobId: job.id, poId: po.id, waybill: ' ' })).toThrow(/delivery details/);
    s = as(s, 'r-ifeoma', { type: 'dispatchPO', jobId: job.id, poId: po.id, waybill: 'Allyfe rider Musa' });
    expect(s.alerts['v-oilmill'][0].text).toMatch(/Allyfe is collecting/);
    expect(s.alerts['c-kenneth'][0].text).toMatch(/on the way.*Allyfe rider Musa/);
    const allyfe = s.wallets['allyfe'];
    s = as(s, 'c-kenneth', { type: 'receivePO', jobId: job.id, poId: po.id, received: {} });
    expect(paid(s, 'v-oilmill')).toBe(28100); // goods only
    expect(s.wallets['allyfe'] - allyfe).toBe(3000 + 1555); // delivery, plus the client fee on materials and delivery
    expect(J(s, job.id).escrow).toBe(21000);
  });

  it('lets the client approve a substitute without waiting for the artisan, and tells the artisan', () => {
    let { s, job } = awarded();
    const j = J(s, job.id);
    s = as(s, 'v-oilmill', {
      type: 'submitOffer', jobId: job.id, deliveryDays: 1, note: '',
      items: [{ lineId: lineOf(j, 'pl-shower').id, qty: 1, unitPrice: 24000, substitute: 'Shower mixer, Grohe' }, { lineId: lineOf(j, 'pl-ptfe').id, qty: 2, unitPrice: 300 }, { lineId: lineOf(j, 'custom:silicone sealant').id, qty: 1, unitPrice: 2500 }],
    });
    s = as(s, 'r-ifeoma', { type: 'recommendPlan', jobId: job.id, kind: 'single', vendorId: 'v-oilmill' });
    expect(s.alerts['a-ibrahim'][0].text).toMatch(/Substitute in the vendor list.*Shower mixer, Grohe instead of Shower mixer set/);
    expect(() => as(s, 'c-kenneth', { type: 'clientReviewSupply', jobId: job.id, ok: true, note: '' })).toThrow(/approve them yourself/);
    s = as(s, 'c-kenneth', { type: 'clientReviewSupply', jobId: job.id, ok: true, note: '', override: true });
    expect(J(s, job.id).supply!.orders).toHaveLength(1);
    expect(J(s, job.id).history.some((h) => /without waiting for the artisan/.test(h.label))).toBe(true);
    expect(s.alerts['a-ibrahim'].some((a) => /approved the substitute .* without waiting/.test(a.text))).toBe(true);
  });
});

describe('communication through the representative', () => {
  it('carries client ↔ rep and vendor ↔ rep messages, never client ↔ vendor', () => {
    let { s, job } = awarded();
    s = offerAll(s, job.id, 'v-oilmill');
    s = as(s, 'c-kenneth', { type: 'sendSupplyMessage', jobId: job.id, thread: 'v-oilmill', text: 'Is it chrome?' });
    s = as(s, 'v-oilmill', { type: 'sendSupplyMessage', jobId: job.id, thread: 'client', text: 'Yes sir' });
    const m = J(s, job.id).supply!.messages;
    // Whatever thread they ask for, a client only writes to the rep and a vendor only to the rep.
    expect(m.map((x) => [x.thread, x.from])).toEqual([['client', 'c-kenneth'], ['v-oilmill', 'v-oilmill']]);
    expect(s.alerts['r-ifeoma'][0].text).toMatch(/Oil Mill.*Yes sir/);
    expect(s.alerts['v-oilmill'].some((a) => /chrome/.test(a.text))).toBe(false);
    s = as(s, 'r-ifeoma', { type: 'sendSupplyMessage', jobId: job.id, thread: 'client', text: 'Yes, chrome finish.' });
    expect(s.alerts['c-kenneth'][0].text).toMatch(/Ifeoma Briggs \(Allyfe representative\).*chrome finish/);
    expect(() => as(s, 'a-ibrahim', { type: 'sendSupplyMessage', jobId: job.id, thread: 'client', text: 'hi' })).toThrow(/Allyfe representative/);
    expect(() => as(s, 'v-glass', { type: 'sendSupplyMessage', jobId: job.id, thread: 'v-glass', text: 'hi' })).toThrow(/not for your shop/);
  });

  it('lets the client rate the representative once the materials are in, for their appraisal', () => {
    let { s, job } = awarded();
    expect(() => as(s, 'c-kenneth', { type: 'rateRep', jobId: job.id, stars: 5, text: '' })).toThrow(/once all the materials/);
    ({ s } = delivered());
    const id = s.jobs[0].id;
    const before = s.users['r-ifeoma'] as { rating: number; ratingCount: number };
    s = as(s, 'c-kenneth', { type: 'rateRep', jobId: id, stars: 4, text: 'Quick updates' });
    const r = s.users['r-ifeoma'] as { rating: number; ratingCount: number };
    expect(r.ratingCount).toBe(before.ratingCount + 1);
    expect(J(s, id).supply!.repRating).toMatchObject({ stars: 4, text: 'Quick updates' });
    expect(() => as(s, 'c-kenneth', { type: 'rateRep', jobId: id, stars: 5, text: '' })).toThrow(/already reviewed/);
    expect(s.alerts['r-ifeoma'][0].text).toMatch(/★ 4/);
  });
});

describe('refusing materials', () => {
  it('does not pay the vendor, returns the goods to them, and re-sources the items', () => {
    let { s, job } = awarded();
    s = offerAll(s, job.id, 'v-oilmill');
    s = approveAndOrder(s, job.id, 'single', 'v-oilmill');
    const po = J(s, job.id).supply!.orders[0];
    s = as(s, 'v-oilmill', { type: 'confirmPO', jobId: job.id, poId: po.id, confirmed: {} });
    s = as(s, 'r-ifeoma', { type: 'dispatchPO', jobId: job.id, poId: po.id, waybill: 'Rider Musa' }); // Allyfe picks it up
    expect(() => as(s, 'c-kenneth', { type: 'refusePO', jobId: job.id, poId: po.id, reason: 'Made up', note: '' })).toThrow(/reason/);
    expect(() => as(s, 'c-kenneth', { type: 'refusePO', jobId: job.id, poId: po.id, reason: 'Other', note: '' })).toThrow(/what is wrong/);
    s = as(s, 'c-kenneth', { type: 'refusePO', jobId: job.id, poId: po.id, reason: 'Poor quality or substandard', note: 'Tap is plastic, not chrome' });
    expect(paid(s, 'v-oilmill')).toBe(0);
    expect(J(s, job.id).status).toBe('awarded');
    expect(J(s, job.id).supply!.status).toBe('sourcing');
    expect(J(s, job.id).escrow).toBe(50505); // still held for the materials, workmanship and fee
    expect(s.alerts['v-oilmill'].some((a) => /did NOT accept .* Allyfe's rider will return them/.test(a.text))).toBe(true);
    s = as(s, 'v-oilmill', { type: 'collectRefusedPO', jobId: job.id, poId: po.id });
    expect(J(s, job.id).supply!.orders[0].refusal!.pickedUpAt).toBeDefined();
    expect(() => as(s, 'v-oilmill', { type: 'collectRefusedPO', jobId: job.id, poId: po.id })).toThrow(/Already/);
    // Another vendor supplies it properly and is paid on receipt.
    const mile3Before = paid(s, 'v-mile3');
    s = offerAll(s, job.id, 'v-mile3');
    s = approveAndOrder(s, job.id, 'single', 'v-mile3');
    const po2 = J(s, job.id).supply!.orders[1];
    s = as(s, 'v-mile3', { type: 'confirmPO', jobId: job.id, poId: po2.id, confirmed: {} });
    s = as(s, 'r-ifeoma', { type: 'dispatchPO', jobId: job.id, poId: po2.id, waybill: 'GIG 4471' }); // Allyfe picks it up
    s = as(s, 'c-kenneth', { type: 'receivePO', jobId: job.id, poId: po2.id, received: {} });
    expect(paid(s, 'v-mile3')).toBe(mile3Before + 28100);
    expect(J(s, job.id).status).toBe('ready');
  });
});

describe('feed', () => {
  it('lets vendors list materials in stock, but not artisans', () => {
    at(T0);
    let s = as(fixtureState(T0), 'v-mile3', { type: 'createPost', image: 'tiles', text: 'New tiles in', stock: { name: 'Floor tiles', price: 9500, unit: 'carton' } });
    expect(s.posts[0].stock).toEqual({ name: 'Floor tiles', price: 9500, unit: 'carton' });
    expect(() => as(s, 'a-emeka', { type: 'createPost', image: 'tiles', text: 'x', stock: { name: 'Wood', price: 1, unit: 'x' } })).toThrow(/Only vendors/);
    expect(() => as(s, 'c-kenneth', { type: 'createPost', image: 'tiles', text: 'x' })).toThrow(/artisans and vendors/);
  });
  it('posts, likes and comments', () => {
    at(T0);
    let s = as(fixtureState(T0), 'a-emeka', { type: 'createPost', image: 'cabinet', text: 'New kitchen' });
    const pid = s.posts[0].id;
    s = as(s, 'c-kenneth', { type: 'toggleLike', postId: pid }, { type: 'addComment', postId: pid, text: 'Lovely' });
    expect(s.posts[0].likes).toEqual(['c-kenneth']);
    expect(s.posts[0].comments[0].text).toBe('Lovely');
  });
  it('uses the date helpers consistently', () => {
    expect(dayKey(new Date(2026, 0, 5))).toBe('2026-01-05');
  });
});

describe('cleaners', () => {
  it('quote workmanship only: no materials, vendors or representative', () => {
    let { s, job } = posted({ category: 'Cleaner', title: 'Deep clean a 3-bedroom flat', desc: 'Three bedrooms, two bathrooms and the kitchen after painting. Paint spots on the tiles and dust everywhere.' });
    expect(() => as(s, 'a-joy', { type: 'submitBid', jobId: job.id, bid: bid({ lines: [{ key: 'custom:x', name: 'Bleach', unit: 'bottle', unitPrice: 0, qty: 1 }] }) })).toThrow(/workmanship only/);
    s = as(s, 'a-joy', { type: 'submitBid', jobId: job.id, bid: bid({ lines: [], serviceFee: 30000 }) });
    s = as(s, 'c-kenneth', { type: 'acceptBid', jobId: job.id, bidId: J(s, job.id).bids[0].id });
    const j = J(s, job.id);
    expect(j.supply).toBeUndefined();
    expect(j.status).toBe('ready');
    // Straight from the accepted (paid) workmanship to Work started: no vendor or materials steps.
    const steps = journeySteps(j).map((x) => x.key);
    expect(steps).not.toContain('vendor');
    expect(steps).not.toContain('delivered');
    expect(steps[journeyIndex(j)]).toBe('started');
    expect(steps[journeyIndex(j) - 1]).toBe('accepted');
    expect(s.alerts['v-glass']?.some((a) => a.jobId === job.id) ?? false).toBe(false);
    expect(s.alerts['r-ifeoma']?.some((a) => a.jobId === job.id) ?? false).toBe(false);
  });
});

describe('profile pictures', () => {
  it('any user can set and remove a profile picture', () => {
    at(T0);
    let s = fixtureState(T0);
    const pic = 'data:image/jpeg;base64,/9j/4AAQ';
    for (const id of ['c-kenneth', 'a-emeka', 'v-mile3', 'r-ifeoma']) {
      s = as(s, id, { type: 'setProfilePhoto', photo: pic });
      expect(s.users[id].avatar.photo).toBe(pic);
    }
    s = as(s, 'c-kenneth', { type: 'setProfilePhoto' });
    expect(s.users['c-kenneth'].avatar.photo).toBeUndefined();
    expect(() => as(s, 'c-kenneth', { type: 'setProfilePhoto', photo: 'javascript:alert(1)' })).toThrow(/Upload a photo/);
  });
});

describe('exact location', () => {
  it('stores the phone GPS fix with the job and shares it like the address', () => {
    const geo = { lat: 4.8156123456, lng: 7.0498123456, accuracy: 8.4, at: T0 };
    let { s, job } = posted({ geo });
    expect(J(s, job.id).geo).toEqual({ lat: 4.815612, lng: 7.049812, accuracy: 8, at: T0 });
    expect(viewFor(s, 'a-ibrahim').jobs.find((j) => j.id === job.id)!.geo).toBeUndefined(); // not hired yet
    s = as(s, 'a-ibrahim', { type: 'submitBid', jobId: job.id, bid: bid() });
    s = as(s, 'c-kenneth', { type: 'acceptBid', jobId: job.id, bidId: J(s, job.id).bids[0].id });
    expect(viewFor(s, 'a-ibrahim').jobs.find((j) => j.id === job.id)!.geo).toMatchObject({ lat: 4.815612 });
    expect(viewFor(s, 'r-ifeoma').jobs.find((j) => j.id === job.id)!.geo).toMatchObject({ lat: 4.815612 });
    expect(viewFor(s, 'v-oilmill').jobs.find((j) => j.id === job.id)?.geo).toBeUndefined();
    expect(() => posted({ geo: { lat: 51.5, lng: -0.12, accuracy: 10, at: T0 } })).toThrow(/location could not be used/);
  });
});

describe('support chat', () => {
  it('lets anyone complain to Allyfe; the bot answers at once and an admin replies in the same chat', () => {
    let { s, job } = awarded();
    expect(() => as(s, 'c-kenneth', { type: 'openTicket', topic: 'job', text: 'help' })).toThrow(/at least 10 characters/);
    expect(() => as(s, 'c-ada', { type: 'openTicket', topic: 'job', jobId: job.id, text: 'Something is wrong here.' })).toThrow(/part of/);
    s = as(s, 'c-kenneth', { type: 'openTicket', topic: 'artisan', jobId: job.id, text: 'The artisan was rude on the phone.' });
    const t = s.tickets![0];
    expect(t).toMatchObject({ ref: 'HELP-1002', userId: 'c-kenneth', jobId: job.id, status: 'open' });
    expect(t.messages.map((m) => m.from)).toEqual(['c-kenneth', 'bot']);
    expect(s.alerts['allyfe-admin'][0]).toMatchObject({ ticketId: t.id });
    // Other people can't read or write in it; the admin can.
    expect(viewFor(s, 'c-ada').tickets).toEqual([]);
    expect(viewFor(s, 'a-ibrahim').tickets).toEqual([]);
    expect(viewFor(s, 'allyfe-admin').tickets!.map((x) => x.id)).toContain(t.id);
    expect(() => as(s, 'c-ada', { type: 'supportMessage', ticketId: t.id, text: 'hi' })).toThrow(/someone else/);
    expect(() => as(s, 'allyfe-admin', { type: 'openTicket', topic: 'other', text: 'Admins cannot open tickets.' })).toThrow(/Admins answer/);
    s = as(s, 'allyfe-admin', { type: 'supportMessage', ticketId: t.id, text: 'Sorry about that. We have spoken to Ibrahim.' });
    expect(s.alerts['c-kenneth'][0]).toMatchObject({ ticketId: t.id });
    s = as(s, 'allyfe-admin', { type: 'resolveTicket', ticketId: t.id });
    expect(s.tickets![0].status).toBe('resolved');
    // Writing again reopens it.
    s = as(s, 'c-kenneth', { type: 'supportMessage', ticketId: t.id, text: 'He called again.' });
    expect(s.tickets![0].status).toBe('open');
  });

  it('works on data saved before support existed', () => {
    at(T0);
    const old = fixtureState(T0);
    delete old.tickets;
    const s = as(old, 'v-mile3', { type: 'openTicket', topic: 'payment', text: 'My payment for PO-4142 has not arrived.' });
    expect(s.tickets).toHaveLength(1);
    expect(viewFor(old, 'c-kenneth').tickets).toEqual([]);
  });
});

describe('lifestyle essentials', () => {
  const hair = { category: 'Barber' as const, title: 'Haircut for two boys', desc: 'Two boys aged 8 and 11 need low cuts at home on Saturday morning. We have a chair and good light in the parlour.' };
  it('are workmanship only, Basic or Pro, and go straight to the professionals in the city', () => {
    let { s, job } = posted(hair);
    expect(s.alerts['a-tobi'].some((a) => a.jobId === job.id)).toBe(true);
    expect(s.alerts['a-joy']?.some((a) => a.jobId === job.id) ?? false).toBe(false);
    expect(() => as(s, 'a-tobi', { type: 'submitBid', jobId: job.id, bid: bid({ lines: [{ key: 'custom:x', name: 'Clipper oil', unit: 'bottle', unitPrice: 0, qty: 1 }] }) })).toThrow(/workmanship only/);
    s = as(s, 'a-tobi', { type: 'submitBid', jobId: job.id, bid: bid({ lines: [], serviceFee: 8000 }) });
    s = as(s, 'c-kenneth', { type: 'acceptBid', jobId: job.id, bidId: J(s, job.id).bids[0].id });
    expect(J(s, job.id).supply).toBeUndefined();
    expect(J(s, job.id).status).toBe('ready');
    at(T0);
    expect(() => as(fixtureState(T0), 'c-kenneth', { type: 'postJob', draft: draft({ ...hair, tier: 'Premium' }) })).toThrow(/Basic or Pro/);
  });
});

describe('admin switches roles', () => {
  const s0 = () => (at(T0), fixtureState(T0));
  it('makes an artisan a supervisor, withdraws their waiting quotations, and can switch them back', () => {
    let { s, job } = posted();
    s = as(s, 'a-david', { type: 'submitBid', jobId: job.id, bid: bid() });
    expect(() => as(s, 'a-david', { type: 'changeRole', userId: 'a-david', to: 'supervisor' })).toThrow(/admin/);
    s = as(s, 'allyfe-admin', { type: 'changeRole', userId: 'a-david', to: 'supervisor' });
    const sv = s.users['a-david'];
    expect(sv.role).toBe('supervisor');
    expect(sv.role === 'supervisor' && sv.trade).toBe('Plumber');
    expect(J(s, job.id).bids.some((b) => b.artisanId === 'a-david')).toBe(false);
    expect(s.alerts['a-david'][0].text).toMatch(/supervisor/);
    s = as(s, 'allyfe-admin', { type: 'changeRole', userId: 'a-david', to: 'artisan' });
    const back = s.users['a-david'] as Artisan;
    expect(back.role).toBe('artisan');
    expect(back.ratingCount).toBe(30);
    expect(back.verification.status).toBe('verified');
  });
  it('makes an artisan a representative for the markets the admin gives', () => {
    let s = s0();
    expect(() => as(s, 'allyfe-admin', { type: 'changeRole', userId: 'a-david', to: 'rep', markets: [' '] })).toThrow(/market/);
    s = as(s, 'allyfe-admin', { type: 'changeRole', userId: 'a-david', to: 'rep', markets: ['Mile 3 Market', ' Rumuokoro  Market '] });
    const r = s.users['a-david'];
    expect(r.role === 'rep' && r.markets).toEqual(['Mile 3 Market', 'Rumuokoro Market']);
    // A representative now: shares the city's supply requests with Ifeoma.
    expect(() => as(s, 'a-david', { type: 'submitBid', jobId: 'x', bid: bid() })).toThrow();
  });
  it("won't switch an artisan in the middle of a job, or a client", () => {
    const { s } = awarded();
    expect(() => as(s, 'allyfe-admin', { type: 'changeRole', userId: 'a-ibrahim', to: 'supervisor' })).toThrow(/in progress/);
    expect(() => as(s, 'allyfe-admin', { type: 'changeRole', userId: 'c-kenneth', to: 'rep', markets: ['Mile 3'] })).toThrow(/Only artisans/);
  });
});

describe('supervisors', () => {
  it('approve finished Premium work in their city so the client can pay', () => {
    at(T0);
    let s = fixtureState(T0);
    expect(J(s, 'j-sv1').status).toBe('supervisor_check');
    expect(s.alerts['s-sunday'].some((a) => a.jobId === 'j-sv1')).toBe(true);
    expect(() => as(s, 's-garba', { type: 'inspectWork', jobId: 'j-sv1', approve: true, note: '' })).toThrow(/Port Harcourt/);
    s = as(s, 's-sunday', { type: 'inspectWork', jobId: 'j-sv1', approve: true, note: 'Screen is level and sealed.' });
    expect(J(s, 'j-sv1').status).toBe('awaiting_client');
    expect(s.users['s-sunday'].role === 'supervisor' && s.users['s-sunday'].inspections).toBe(1);
    expect(s.alerts['c-kenneth'][0].text).toMatch(/Sunday Amadi.*approved/);
  });
  it('send work back with a note, and the artisan finishes again', () => {
    at(T0);
    let s = fixtureState(T0);
    expect(() => as(s, 's-sunday', { type: 'inspectWork', jobId: 'j-sv1', approve: false, note: 'bad' })).toThrow(/what needs fixing/);
    s = as(s, 's-sunday', { type: 'inspectWork', jobId: 'j-sv1', approve: false, note: 'Silicone at the bottom corner is missing; reseal it.' });
    expect(J(s, 'j-sv1').status).toBe('in_progress');
    expect(s.alerts['a-ikenna'][0].text).toMatch(/reseal/);
    s = as(s, 'a-ikenna', { type: 'finishWork', jobId: 'j-sv1' });
    expect(J(s, 'j-sv1').status).toBe('supervisor_check');
    expect(J(s, 'j-sv1').inspections).toHaveLength(1);
  });
  it('see the Premium jobs in their city with the address and numbers, but no money', () => {
    at(T0);
    const s = fixtureState(T0);
    const v = viewFor(s, 's-sunday');
    const j = v.jobs.find((x) => x.id === 'j-sv1')!;
    expect(j.addr).not.toBe('');
    expect(j.escrow).toBe(0);
    expect(j.serviceFee).toBeUndefined();
    expect(v.users['c-kenneth'].phone).not.toBe('');
    expect(v.jobs.filter((x) => x.addr).every((x) => x.tier === 'Premium' && x.city === 'Port Harcourt')).toBe(true);
    // Nobody else gets the kept artisan profile's private details.
    const other = viewFor(s, 'c-kenneth').users['s-sunday'];
    expect(other.role === 'supervisor' && other.formerArtisan?.bank).toBe('');
    expect(other.phone).toBe('');
  });
});

describe('no wallets: payouts and refunds', () => {
  const tick = (s: AppState, now: number) => systemTick(s, now, { simulatePayouts: true }) ?? s;
  it('charges clients in full by card or transfer, and refunds to the card or account', () => {
    let { s, job } = awarded();
    s = offerAll(s, job.id, 'v-oilmill');
    s = approveAndOrder(s, job.id, 'single', 'v-oilmill');
    expect(s.txns['c-kenneth'][0].label).toMatch(/card or bank transfer/);
    expect(s.wallets['c-kenneth']).toBeUndefined();
    s = as(s, 'c-kenneth', { type: 'requestRefund', jobId: job.id });
    const rf = s.payouts![0];
    expect(rf).toMatchObject({ kind: 'refund', userId: 'c-kenneth', status: 'processing', to: 'the card or account you paid with', jobId: job.id });
    expect(rf.amount).toBe(bal(s, 'c-kenneth') - bal(fixtureState(T0), 'c-kenneth') + rf.amount - 0); // everything held came back
    s = tick(s, clock);
    expect(s.payouts![0].status).toBe('sent');
  });
  it('pays the vendor and the artisan straight to their bank when the client confirms', () => {
    let { s, job } = delivered();
    const vp = s.payouts!.find((p) => p.userId === 'v-oilmill' && p.jobId === job.id)!;
    expect(vp).toMatchObject({ kind: 'payout', amount: 28100, status: 'processing' });
    expect(s.alerts['v-oilmill'][0].text).toMatch(/on its way to/);
    at(new Date(2026, 10, 4, 9).getTime());
    s = as(s, 'a-ibrahim', { type: 'startWork', jobId: job.id }, { type: 'finishWork', jobId: job.id });
    s = as(s, 'c-kenneth', { type: 'completeJob', jobId: job.id });
    expect(s.payouts![0]).toMatchObject({ userId: 'a-ibrahim', amount: 19000, kind: 'payout' });
    expect(s.wallets['a-ibrahim']).toBeUndefined();
    s = tick(s, clock);
    expect((s.payouts ?? []).every((p) => p.status === 'sent')).toBe(true);
  });
  it("fails a payout to someone without a confirmed bank account until they add one", () => {
    let { s, job } = delivered();
    delete s.users['v-oilmill'].payoutTo;
    // Re-run the vendor's payout as if it had just been made.
    const vp = s.payouts!.find((p) => p.userId === 'v-oilmill')!;
    vp.status = 'processing';
    s = tick(s, clock);
    expect(s.payouts!.find((p) => p.id === vp.id)!).toMatchObject({ status: 'failed' });
    expect(s.alerts['allyfe-admin'][0].text).toMatch(/failed/);
    // The name must match the shop or its owner.
    expect(() => as(s, 'v-oilmill', { type: 'setPayoutAccount', bank: { bankName: 'GTBank', accountNumber: '0123456789', accountName: 'Somebody Else' } })).toThrow(/doesn't match/);
    s = as(s, 'v-oilmill', { type: 'setPayoutAccount', bank: { bankName: 'GTBank', accountNumber: '0123456789', accountName: (s.users['v-oilmill'] as { ownerName: string }).ownerName.toUpperCase() } });
    expect(s.payouts!.find((p) => p.id === vp.id)!).toMatchObject({ status: 'processing', attempts: 2, to: 'GTBank •••• 6789' });
    s = tick(s, clock);
    expect(s.payouts!.find((p) => p.id === vp.id)!.status).toBe('sent');
    void job;
  });
  it('lets an admin retry a failed payout, and keeps payout results to the server', () => {
    let { s } = delivered();
    const vp = s.payouts![0];
    expect(() => as(s, 'v-oilmill', { type: 'settlePayout', payoutId: vp.id, ok: true })).toThrow(/Only Allyfe/);
    s = reduce({ ...s, sessionUserId: SYSTEM_USER }, { type: 'settlePayout', payoutId: vp.id, ok: false, reason: 'Account closed.' }, clock);
    expect(() => as(s, 'v-oilmill', { type: 'retryPayout', payoutId: vp.id })).toThrow(/admin/);
    s = as(s, 'allyfe-admin', { type: 'retryPayout', payoutId: vp.id });
    expect(s.payouts![0]).toMatchObject({ status: 'processing', attempts: 2 });
  });
  it('releases payment automatically 3 days after the work is finished if the client says nothing', () => {
    let { s, job } = delivered();
    const fin = new Date(2026, 10, 4, 9).getTime();
    at(fin);
    s = as(s, 'a-ibrahim', { type: 'startWork', jobId: job.id }, { type: 'finishWork', jobId: job.id });
    expect(s.alerts['c-kenneth'][0].text).toMatch(/within 3 days/);
    expect(J(tick(s, fin + 71 * 3600_000), job.id).status).toBe('awaiting_client');
    s = tick(s, fin + 73 * 3600_000);
    expect(J(s, job.id).status).toBe('completed');
    expect(s.payouts!.find((p) => p.userId === 'a-ibrahim' && p.jobId === job.id)).toMatchObject({ amount: 19000, status: 'sent' });
    expect(s.alerts['c-kenneth'][0].text).toMatch(/Allyfe paid/);
  });
  it("doesn't release automatically once the client raises a concern", () => {
    let { s, job } = delivered();
    const fin = new Date(2026, 10, 4, 9).getTime();
    at(fin);
    s = as(s, 'a-ibrahim', { type: 'startWork', jobId: job.id }, { type: 'finishWork', jobId: job.id });
    s = as(s, 'c-kenneth', { type: 'raiseConcern', jobId: job.id, reason: 'The work was not done as agreed.' });
    s = tick(s, fin + 100 * 3600_000);
    expect(J(s, job.id).status).toBe('disputed');
  });
  it('pays the vendor automatically 3 days after dispatch if the client neither confirms nor refuses', () => {
    let { s, job } = awarded();
    s = offerAll(s, job.id, 'v-oilmill');
    s = approveAndOrder(s, job.id, 'single', 'v-oilmill');
    const po = J(s, job.id).supply!.orders[0];
    s = as(s, 'v-oilmill', { type: 'confirmPO', jobId: job.id, poId: po.id, confirmed: {} });
    s = as(s, 'r-ifeoma', { type: 'dispatchPO', jobId: job.id, poId: po.id, waybill: 'Rider Musa, 0803 555 0101' });
    expect(s.alerts['c-kenneth'][0].text).toMatch(/within 3 days/);
    s = tick(s, clock + 73 * 3600_000);
    expect(J(s, job.id).supply!.orders[0].status).toBe('received');
    expect(s.payouts!.some((p) => p.userId === 'v-oilmill' && p.amount === 28100)).toBe(true);
  });
  it('has nothing due the moment the demo data is reset', () => {
    at(T0);
    expect(systemTick(fixtureState(T0), T0, { simulatePayouts: true })).toBeNull();
  });
  it('only signs up artisans and vendors whose bank account is in their own name', () => {
    at(T0);
    const profile = {
      role: 'artisan' as const, name: 'Ngozi Peters', city: 'Lagos' as const, area: 'Yaba', kind: 'individual' as const, teamName: '', teamMembers: [], trade: 'Barber' as const,
      categories: [], specialisations: [], years: 3, bio: '', bank: { bankName: 'Kuda', accountNumber: '1234567890', accountName: 'John Doe' },
    };
    expect(() => reduce(fixtureState(T0), { type: 'registerUser', phone: '08035550199', profile }, T0, 'reg00001')).toThrow(/doesn't match your name/);
    const s = reduce(fixtureState(T0), { type: 'registerUser', phone: '08035550199', profile: { ...profile, bank: { ...profile.bank, accountName: 'PETERS NGOZI A.' } } }, T0, 'reg00002');
    const u = s.users[s.sessionUserId!];
    expect(u.payoutTo).toMatchObject({ accountName: 'PETERS NGOZI A.' });
    expect(viewFor(s, 'c-kenneth').users[u.id].payoutTo).toBeUndefined();
  });
});

describe('community feed', () => {
  const start = () => {
    at(T0);
    return fixtureState(T0);
  };
  it('posts up to ten photos, keeps the first as the cover, and checks before & after', () => {
    let s = start();
    expect(() => as(s, 'c-kenneth', { type: 'createPost', media: ['room'], text: 'Hi' })).toThrow(/artisans and vendors/);
    expect(() => as(s, 'a-emeka', { type: 'createPost', media: [], text: 'Hi' })).toThrow(/at least one photo/);
    expect(() => as(s, 'a-emeka', { type: 'createPost', media: Array(11).fill('room'), text: 'Hi' })).toThrow(/up to 10/);
    expect(() => as(s, 'a-emeka', { type: 'createPost', media: ['room', 'tiles', 'cabinet'], beforeAfter: true, text: 'Hi' })).toThrow(/exactly two/);
    expect(() => as(s, 'a-emeka', { type: 'createPost', media: ['data:video/mp4;base64,AA', 'data:video/mp4;base64,BB'], text: 'Hi' })).toThrow(/one video/);
    s = as(s, 'a-emeka', { type: 'createPost', media: ['cabinet', 'wardrobe'], text: '  New wardrobe  ', place: ' Rumuola ' });
    expect(s.posts[0]).toMatchObject({ image: 'cabinet', media: ['cabinet', 'wardrobe'], text: 'New wardrobe', place: 'Rumuola' });
    s = as(s, 'a-emeka', { type: 'createPost', media: ['room', 'tiles'], beforeAfter: true, text: 'Before and after' });
    expect(s.posts[0].beforeAfter).toBe(true);
    // The older single-photo form still works.
    s = as(s, 'a-emeka', { type: 'createPost', image: 'solar', text: 'Old app' });
    expect(s.posts[0]).toMatchObject({ image: 'solar', media: ['solar'] });
  });
  it('saves privately and lets only the author or an admin delete', () => {
    let s = start();
    s = as(s, 'a-emeka', { type: 'createPost', media: ['cabinet'], text: 'Cabinets' });
    const id = s.posts[0].id;
    s = as(s, 'c-kenneth', { type: 'toggleSave', postId: id });
    expect(s.saved?.['c-kenneth']).toEqual([id]);
    expect(viewFor(s, 'c-ada').saved).toEqual({});
    expect(viewFor(s, 'c-kenneth').saved).toEqual({ 'c-kenneth': [id] });
    expect(() => as(s, 'a-chidi', { type: 'deletePost', postId: id })).toThrow(/Only the person/);
    const gone = as(s, 'a-emeka', { type: 'deletePost', postId: id });
    expect(gone.posts.some((p) => p.id === id)).toBe(false);
    expect(gone.saved?.['c-kenneth']).toEqual([]);
    expect(as(s, 'allyfe-admin', { type: 'deletePost', postId: id }).posts.some((p) => p.id === id)).toBe(false);
    s = as(s, 'c-kenneth', { type: 'toggleSave', postId: id });
    expect(s.saved?.['c-kenneth']).toEqual([]);
  });
});

describe('admin verification review', () => {
  const ready = () => {
    let s = fixtureState(T0);
    s = as(s, 'a-grace', { type: 'addVerificationFile', key: 'w1', image: 'cabinet' }, { type: 'addVerificationFile', key: 'w2', image: 'room' }, { type: 'addVerificationFile', key: 'w3', image: 'ceiling' }, { type: 'submitVerification' });
    return s;
  };
  const grace = (s: AppState) => s.users['a-grace'] as Artisan;

  it('tells admins when photos are sent, and only an admin can approve', () => {
    let s = ready();
    expect(grace(s).verification.status).toBe('review');
    expect(grace(s).verification.submittedAt).toBeGreaterThan(0);
    expect(s.alerts['allyfe-admin'][0].text).toMatch(/Grace Nwosu .*sent verification photos/);
    expect(() => as(s, 'a-grace', { type: 'reviewVerification', userId: 'a-grace', approve: true, note: '' })).toThrow(DomainError);
    expect(() => as(s, 'c-kenneth', { type: 'reviewVerification', userId: 'a-grace', approve: true, note: '' })).toThrow(DomainError);
    s = as(s, 'allyfe-admin', { type: 'reviewVerification', userId: 'a-grace', approve: true, note: '' });
    expect(grace(s).verification.status).toBe('verified');
    expect(grace(s).verification.review).toMatchObject({ outcome: 'approved' });
    expect(s.alerts['a-grace'][0].text).toMatch(/You are verified/);
    expect(() => as(s, 'allyfe-admin', { type: 'reviewVerification', userId: 'a-grace', approve: true, note: '' })).toThrow(/already verified/);
  });

  it('sends photos back with a reason, clears the ones to retake, and takes them again', () => {
    let s = ready();
    expect(() => as(s, 'allyfe-admin', { type: 'reviewVerification', userId: 'a-grace', approve: false, note: 'blurry' })).toThrow(/at least 10/);
    s = as(s, 'allyfe-admin', { type: 'reviewVerification', userId: 'a-grace', approve: false, note: 'The ID photo is too blurry to read.', redo: ['id', 'nope'] });
    const v = grace(s).verification;
    expect(v.status).toBe('partial');
    expect(v.files.id).toBeUndefined();
    expect(v.files.selfie).toBe('room');
    expect(v.review).toMatchObject({ outcome: 'rejected', redo: ['id'], note: 'The ID photo is too blurry to read.' });
    expect(s.alerts['a-grace'][0].text).toMatch(/too blurry.*Government ID/);
    expect(() => as(s, 'a-grace', { type: 'submitVerification' })).toThrow(/every photo/);
    s = as(s, 'a-grace', { type: 'addVerificationFile', key: 'id', image: 'room' }, { type: 'submitVerification' });
    expect(grace(s).verification.status).toBe('review');
    expect(s.alerts['allyfe-admin'][0].text).toMatch(/sent their verification photos again/);
  });

  it('can only review artisans and vendors who have sent their photos', () => {
    const s = fixtureState(T0);
    expect(() => as(s, 'allyfe-admin', { type: 'reviewVerification', userId: 'a-grace', approve: true, note: '' })).toThrow(/not sent/);
    expect(() => as(s, 'allyfe-admin', { type: 'reviewVerification', userId: 'c-kenneth', approve: true, note: '' })).toThrow(/Only artisans and vendors/);
  });
});

describe('admin settles a concern', () => {
  const finished = () => {
    let { s, job } = delivered();
    at(new Date(2026, 10, 4, 9).getTime());
    s = as(s, 'a-ibrahim', { type: 'startWork', jobId: job.id }, { type: 'finishWork', jobId: job.id });
    expect(() => as(s, 'c-kenneth', { type: 'raiseConcern', jobId: job.id, reason: 'bad' })).toThrow(/at least 10/);
    s = as(s, 'c-kenneth', { type: 'raiseConcern', jobId: job.id, reason: 'Two rows of tiles are uneven.' });
    return { s, job, artisan: paid(s, 'a-ibrahim'), client: bal(s, 'c-kenneth'), allyfe: s.wallets.allyfe ?? 0 };
  };
  const settle = (s: AppState, jobId: string, outcome: 'artisan' | 'client' | 'split' | 'resume', artisanShare?: number) =>
    as(s, 'allyfe-admin', { type: 'resolveDispute', jobId, outcome, artisanShare, note: 'Spoke to both people on the phone.' });

  it('records the reason, tells the artisan and the admins, and only an admin can settle', () => {
    const { s, job } = finished();
    expect(J(s, job.id)).toMatchObject({ status: 'disputed', escrow: 21000, dispute: { reason: 'Two rows of tiles are uneven.', from: 'awaiting_client' } });
    expect(s.alerts['a-ibrahim'][0].text).toMatch(/tiles are uneven/);
    expect(s.alerts['allyfe-admin'][0].text).toMatch(/raised a concern.*tiles are uneven/);
    for (const who of ['a-ibrahim', 'c-kenneth']) expect(() => as(s, who, { type: 'resolveDispute', jobId: job.id, outcome: 'artisan', note: 'Spoke to both people.' })).toThrow(/Only admins/);
    expect(() => as(s, 'allyfe-admin', { type: 'resolveDispute', jobId: job.id, outcome: 'artisan', note: 'ok' })).toThrow(/at least 10/);
  });

  it('splits: pays the artisan for the part done (minus the Allyfe fee) and refunds the rest with the client fee', () => {
    const f = finished();
    expect(() => settle(f.s, f.job.id, 'split', 0)).toThrow(/split/);
    expect(() => settle(f.s, f.job.id, 'split', 20000)).toThrow(/split/);
    const s = settle(f.s, f.job.id, 'split', 8000);
    expect(paid(s, 'a-ibrahim') - f.artisan).toBe(7600);
    expect(bal(s, 'c-kenneth') - f.client).toBe(13000);
    expect(s.wallets.allyfe - f.allyfe).toBe(400);
    expect(J(s, f.job.id)).toMatchObject({ status: 'completed', escrow: 0, dispute: { decided: { outcome: 'split', artisan: 7600, clientRefund: 13000 } } });
    expect(s.alerts['c-kenneth'][0].text).toMatch(/₦13,000 is being refunded/);
    expect(() => settle(s, f.job.id, 'client')).toThrow(DomainError);
  });

  it('refunds the client in full, or pays the artisan in full', () => {
    const f = finished();
    let s = settle(f.s, f.job.id, 'client');
    expect(bal(s, 'c-kenneth') - f.client).toBe(21000);
    expect(paid(s, 'a-ibrahim')).toBe(f.artisan);
    expect(J(s, f.job.id).status).toBe('refunded');
    s = settle(f.s, f.job.id, 'artisan');
    expect(paid(s, 'a-ibrahim') - f.artisan).toBe(19000);
    expect(bal(s, 'c-kenneth')).toBe(f.client);
    expect(s.wallets.allyfe - f.allyfe).toBe(2000);
    expect(J(s, f.job.id).status).toBe('completed');
  });

  it('lets the job continue, restarting the 3-day clock', () => {
    const f = finished();
    const s = settle(f.s, f.job.id, 'resume');
    expect(J(s, f.job.id)).toMatchObject({ status: 'awaiting_client', escrow: 21000, awaitingSince: clock });
  });
});

describe('artisans concentrate on one job at a time', () => {
  it('hides new jobs from an artisan who is working, and refuses their quotations, except when a client asks for them personally', () => {
    let { s } = awarded(); // Ibrahim is now hired by Kenneth
    s = as(s, 'c-ada', { type: 'postJob', draft: draft({ title: 'Kitchen tap' }) });
    const tap = s.jobs[0];
    expect((s.alerts['a-ibrahim'] ?? []).some((a) => a.jobId === tap.id)).toBe(false);
    expect(s.alerts['a-david'].some((a) => a.jobId === tap.id)).toBe(true);
    expect(viewFor(s, 'a-ibrahim').jobs.some((j) => j.id === tap.id)).toBe(false);
    expect(viewFor(s, 'a-david').jobs.some((j) => j.id === tap.id)).toBe(true);
    expect(() => as(s, 'a-ibrahim', { type: 'submitBid', jobId: tap.id, bid: bid() })).toThrow(/Finish “Fix leaking shower/);
    s = as(s, 'c-ada', { type: 'postJob', draft: draft({ title: 'Outside tap', invitedArtisanId: 'a-ibrahim' }) });
    const asked = s.jobs[0];
    expect(viewFor(s, 'a-ibrahim').jobs.some((j) => j.id === asked.id)).toBe(true);
    s = as(s, 'a-ibrahim', { type: 'submitBid', jobId: asked.id, bid: bid() });
    expect(J(s, asked.id).bids[0].artisanId).toBe('a-ibrahim');
  });

  it("withdraws the artisan's other quotations when they are hired, and tells those clients", () => {
    let { s, job } = posted();
    s = as(s, 'c-ada', { type: 'postJob', draft: draft({ title: 'Kitchen tap' }) });
    const tap = s.jobs[0];
    s = as(s, 'a-ibrahim', { type: 'submitBid', jobId: job.id, bid: bid() }, { type: 'submitBid', jobId: tap.id, bid: bid() });
    s = as(s, 'c-kenneth', { type: 'acceptBid', jobId: job.id, bidId: J(s, job.id).bids[0].id });
    expect(J(s, tap.id).bids[0].status).toBe('declined');
    expect(s.alerts['c-ada'][0].text).toMatch(/Ibrahim Sani took another job/);
    expect(() => as(s, 'c-ada', { type: 'acceptBid', jobId: tap.id, bidId: J(s, tap.id).bids[0].id })).toThrow(/no longer available/);
  });
});

describe('how long the work takes', () => {
  it('keeps the number of days on the quotation and tells the client', () => {
    let { s, job } = posted();
    expect(() => as(s, 'a-ibrahim', { type: 'submitBid', jobId: job.id, bid: bid({ days: 0 }) })).toThrow(/1 to 60/);
    expect(() => as(s, 'a-ibrahim', { type: 'submitBid', jobId: job.id, bid: bid({ days: 61 }) })).toThrow(/1 to 60/);
    s = as(s, 'a-ibrahim', { type: 'submitBid', jobId: job.id, bid: bid({ days: 3 }) });
    expect(s.jobs[0].bids[0].days).toBe(3);
    expect(s.alerts['c-kenneth'][0].text).toMatch(/3 days of work/);
    expect(workEndDay(WED, 3)).toBe('2026-11-06');
    expect(workEndDay(WED, 1)).toBe(WED);
  });
});

describe('voice notes', () => {
  const voice = 'data:audio/webm;base64,GkXfo0AgQoaBAUL3gQFC8oEEQvOBCEKC';
  it('lets the client explain the job in a voice note instead of a long description', () => {
    at(T0);
    expect(() => as(fixtureState(T0), 'c-kenneth', { type: 'postJob', draft: draft({ desc: 'Shower' }) })).toThrow(/more detail/);
    const s = as(fixtureState(T0), 'c-kenneth', { type: 'postJob', draft: draft({ desc: '', voiceNote: voice }) });
    expect(s.jobs[0]).toMatchObject({ voiceNote: voice, desc: '' });
    expect(viewFor(s, 'a-ibrahim').jobs.find((j) => j.id === s.jobs[0].id)?.voiceNote).toBe(voice);
    expect(() => as(fixtureState(T0), 'c-kenneth', { type: 'postJob', draft: draft({ voiceNote: 'https://evil.example/x.exe' }) })).toThrow(/voice note/);
  });
});

describe('buying materials only', () => {
  const mdraft = (over: Partial<import('./actions').MaterialsDraft> = {}): import('./actions').MaterialsDraft => ({
    title: 'Cement and blocks for my fence',
    desc: 'Dangote cement and 6-inch blocks, delivered to the gate.',
    addr: '12 Woji Road',
    media: [],
    lines: [
      { name: 'Dangote cement', qty: 10, unit: 'bag' },
      { name: '6-inch blocks', qty: 200, unit: 'block' },
    ],
    withRep: false,
    ...over,
  });
  const order = (over = {}) => {
    at(T0);
    const s = as(fixtureState(T0), 'c-kenneth', { type: 'postMaterials', draft: mdraft(over) });
    return { s, j: s.jobs[0] };
  };
  const offer = (s: AppState, jobId: string, vendorId: string, cement: number, blocks: number, deliveryFee: number) => {
    const [l1, l2] = J(s, jobId).supply!.lines;
    return as(s, vendorId, { type: 'submitOffer', jobId, items: [{ lineId: l1.id, qty: 10, unitPrice: cement }, { lineId: l2.id, qty: 200, unitPrice: blocks }], deliveryFee, deliveryDays: 2, note: '' });
  };

  it('goes to verified vendors in every city, with no artisan', () => {
    const { s, j } = order();
    expect(j.materials).toEqual({ withRep: false });
    expect(j.status).toBe('awarded');
    expect(j.artisanId).toBeUndefined();
    expect(j.supply!.ref).toMatch(/^MO-/);
    // A Lagos vendor and an Abuja vendor are both asked, though the client is in Port Harcourt.
    expect(s.alerts['v-tradefair']?.[0].jobId).toBe(j.id);
    expect(s.alerts['v-wuse']?.[0].jobId).toBe(j.id);
    expect(viewFor(s, 'v-tradefair').jobs.some((x) => x.id === j.id)).toBe(true);
    // Vendors see what to price but not the address until they have an order.
    const seen = viewFor(s, 'v-tradefair').jobs.find((x) => x.id === j.id)!;
    expect(seen.desc).toContain('Dangote');
    expect(seen.addr).toBe('');
    // No representative on a direct order.
    expect(viewFor(s, 'r-ifeoma').jobs.some((x) => x.id === j.id)).toBe(false);
  });

  it('without a representative the client compares and buys; the vendor delivers and is paid with delivery', () => {
    let { s, j } = order();
    expect(() => offer(s, j.id, 'v-tradefair', 9000, 500, -1)).toThrow(/delivery fee/);
    s = offer(s, j.id, 'v-tradefair', 9000, 500, 15000); // 90,000 + 100,000 + 15,000 = 205,000
    s = offer(s, j.id, 'v-mile3', 9500, 480, 5000); // 95,000 + 96,000 + 5,000 = 196,000
    expect(s.alerts['c-kenneth'][0].text).toContain('Mile 3');
    const cv = viewFor(s, 'c-kenneth').jobs.find((x) => x.id === j.id)!;
    expect(cv.supply!.offers.length).toBe(2);
    expect(() => as(s, 'r-ifeoma', { type: 'recommendPlan', jobId: j.id, kind: 'single', vendorId: 'v-mile3' })).toThrow(/directly/);
    const before = flow(s, 'c-kenneth');
    s = as(s, 'c-kenneth', { type: 'buyOffer', jobId: j.id, vendorId: 'v-mile3' });
    j = J(s, j.id);
    // 196,000 + 5% Allyfe fee
    expect(before - flow(s, 'c-kenneth')).toBe(196000 + 9800);
    const o = j.supply!.orders[0];
    expect(o.vendorId).toBe('v-mile3');
    // The other vendor is told and their price closed.
    expect(j.supply!.offers.find((x) => x.vendorId === 'v-tradefair')!.status).toBe('withdrawn');
    expect(s.alerts['v-tradefair'][0].text).toContain('another vendor');
    expect(o.deliveryFee).toBe(5000);
    // The vendor now sees the address and delivers.
    expect(viewFor(s, 'v-mile3').jobs.find((x) => x.id === j.id)!.addr).toBe('12 Woji Road');
    s = as(s, 'v-mile3', { type: 'confirmPO', jobId: j.id, poId: o.id, confirmed: {} });
    expect(() => as(s, 'v-tradefair', { type: 'dispatchPO', jobId: j.id, poId: o.id, waybill: 'x' })).toThrow();
    s = as(s, 'v-mile3', { type: 'dispatchPO', jobId: j.id, poId: o.id, waybill: 'Our van · 0803 000 1414 · 3pm' });
    s = as(s, 'c-kenneth', { type: 'receivePO', jobId: j.id, poId: o.id, received: {} });
    j = J(s, j.id);
    expect(j.status).toBe('completed');
    expect(paid(s, 'v-mile3') - paid(fixtureState(T0), 'v-mile3')).toBe(196000);
    expect(j.escrow).toBe(0);
  });

  it('with a representative the best price and quality comes from the rep', () => {
    let { s, j } = order({ withRep: true });
    expect(j.supply!.repId).toBe('r-ifeoma');
    s = offer(s, j.id, 'v-tradefair', 9000, 500, 15000);
    s = offer(s, j.id, 'v-mile3', 9500, 480, 5000);
    // The client doesn't see the vendors' offers, and can't buy directly.
    expect(viewFor(s, 'c-kenneth').jobs.find((x) => x.id === j.id)!.supply!.offers.length).toBe(0);
    expect(() => as(s, 'c-kenneth', { type: 'buyOffer', jobId: j.id, vendorId: 'v-mile3' })).toThrow(/representative/);
    s = as(s, 'r-ifeoma', { type: 'recommendPlan', jobId: j.id, kind: 'single', vendorId: 'v-mile3' });
    expect(J(s, j.id).supply!.plan!.delivery).toBe(5000);
    s = as(s, 'c-kenneth', { type: 'clientReviewSupply', jobId: j.id, ok: true, note: '' });
    j = J(s, j.id);
    const o = j.supply!.orders[0];
    s = as(s, 'v-mile3', { type: 'confirmPO', jobId: j.id, poId: o.id, confirmed: {} }, { type: 'dispatchPO', jobId: j.id, poId: o.id, waybill: 'Van at 3pm' });
    s = as(s, 'c-kenneth', { type: 'receivePO', jobId: j.id, poId: o.id, received: {} });
    expect(J(s, j.id).status).toBe('completed');
    expect(paid(s, 'v-mile3') - paid(fixtureState(T0), 'v-mile3')).toBe(196000);
  });

  it("buying from a vendor's post asks that vendor only", () => {
    const { s, j } = order({ vendorId: 'v-tradefair', withRep: true });
    expect(j.materials).toEqual({ withRep: false, vendorId: 'v-tradefair' });
    expect(s.alerts['v-mile3']?.[0]?.jobId).not.toBe(j.id);
    expect(viewFor(s, 'v-mile3').jobs.some((x) => x.id === j.id)).toBe(false);
    expect(() => offer(s, j.id, 'v-mile3', 1, 1, 0)).toThrow(/another vendor/);
    expect(() => offer(s, j.id, 'v-tradefair', 9000, 500, 0)).not.toThrow();
  });

  it('the client can cancel before buying', () => {
    let { s, j } = order();
    s = offer(s, j.id, 'v-mile3', 9500, 480, 5000);
    s = as(s, 'c-kenneth', { type: 'cancelJob', jobId: j.id });
    expect(J(s, j.id).status).toBe('cancelled');
    expect(J(s, j.id).supply!.offers.every((o) => o.status === 'withdrawn')).toBe(true);
  });
});
