import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { createCore, memoryStorage } from './core';
import { BankLookupError, createPayments, stripVerified } from './payments';
import { PaystackError, type PaystackApi } from './paystack';
import type { Action } from '../src/domain/actions';
import { earliestWorkDay } from '../src/domain/rules';
import { fixtureState } from '../src/domain/fixtures';

const SECRET = 'sk_test_fake';

/** A Paystack stand-in that records calls and lets each test decide the answers. */
function fakePaystack() {
  const calls: { fn: string; args: unknown }[] = [];
  const paid = new Map<string, number>(); // reference → kobo the client paid
  const api: PaystackApi & { calls: typeof calls; pay(ref: string, kobo: number): void; resolveName: string; resolveFails?: PaystackError; transferStatus: string } = {
    calls,
    resolveName: 'KENNETH OBI',
    transferStatus: 'pending',
    pay: (ref, kobo) => paid.set(ref, kobo),
    async initialize(p) {
      calls.push({ fn: 'initialize', args: p });
      return { authorizationUrl: `https://checkout.paystack.test/${p.reference}` };
    },
    async verify(reference) {
      calls.push({ fn: 'verify', args: reference });
      const k = paid.get(reference);
      return k === undefined ? { status: 'abandoned', reference, amount: 0, currency: 'NGN' } : { status: 'success', reference, amount: k, currency: 'NGN' };
    },
    async resolveAccount(accountNumber, bankCode) {
      calls.push({ fn: 'resolve', args: { accountNumber, bankCode } });
      if (api.resolveFails) throw api.resolveFails;
      return { accountName: api.resolveName };
    },
    async createRecipient(p) {
      calls.push({ fn: 'recipient', args: p });
      return { recipientCode: 'RCP_real_' + p.accountNumber };
    },
    async transfer(p) {
      calls.push({ fn: 'transfer', args: p });
      return { status: api.transferStatus, reference: p.reference };
    },
    async refund(p) {
      calls.push({ fn: 'refund', args: p });
      return { status: 'pending' };
    },
    async banks() {
      return [];
    },
  };
  return api;
}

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

/** A client with a quotation waiting to be accepted (workmanship only, so the price is fixed). */
async function setup(opts: { transfers?: boolean; demo?: boolean } = {}) {
  const core = await createCore(memoryStorage(), { simulatePayouts: false, seed: fixtureState });
  const api = fakePaystack();
  const pay = createPayments({ core, api, secretKey: SECRET, transfers: opts.transfers ?? false, demo: opts.demo ?? false });
  await core.apply({ userId: 'c-kenneth', action: post, now: Date.now(), nonce: 'post1aaa' });
  const job = core.snapshot().state.jobs[0];
  await core.apply({ userId: 'a-chidi', action: { type: 'submitBid', jobId: job.id, bid: { lines: [], serviceFee: 15000, day: job.preferredDays[0], message: '' } }, now: Date.now(), nonce: 'bid1aaaa' });
  const bidId = core.snapshot().state.jobs[0].bids[0].id;
  const accept: Action = { type: 'acceptBid', jobId: job.id, bidId };
  return { core, api, pay, jobId: job.id, accept };
}

describe('Paystack payments', () => {
  it('holds a paying action until checkout, then applies it once', async () => {
    const { core, api, pay, jobId, accept } = await setup();
    const r = await pay.start('c-kenneth', accept, Date.now(), 'acc1aaaa', 'https://allyfe.test');
    expect(r.kind).toBe('pay');
    if (r.kind !== 'pay') return;
    expect(r.url).toContain('checkout.paystack.test');
    const init = api.calls.find((c) => c.fn === 'initialize')!.args as { amountKobo: number; callbackUrl: string };
    expect(init.amountKobo).toBe(r.amount * 100);
    expect(init.callbackUrl).toBe('https://allyfe.test/?paid=1');
    // Nothing happens to the job before the money arrives.
    expect(core.snapshot().state.jobs[0].status).toBe('open');
    expect((await pay.complete(r.ref, 'c-kenneth')).ok).toBe(false);

    api.pay(r.ref, r.amount * 100);
    const [a, b] = await Promise.all([pay.complete(r.ref, 'c-kenneth'), pay.complete(r.ref)]);
    expect(a.ok && b.ok).toBe(true);
    const st = core.snapshot().state;
    const j = st.jobs.find((x) => x.id === jobId)!;
    expect(j.artisanId).toBe('a-chidi');
    expect(j.escrow).toBe(r.amount);
    expect(st.charges![0].status).toBe('paid');
    // Confirming again changes nothing.
    expect((await pay.complete(r.ref)).ok).toBe(true);
    expect(core.snapshot().state.jobs.find((x) => x.id === jobId)!.escrow).toBe(r.amount);
  });

  it("refunds straight away when the job can't be accepted any more", async () => {
    const { core, api, pay, jobId, accept } = await setup();
    const r = await pay.start('c-kenneth', accept, Date.now(), 'acc2aaaa', 'https://allyfe.test');
    if (r.kind !== 'pay') throw new Error('expected a checkout');
    // The job is cancelled (from another phone) while the client is at checkout.
    expect((await core.apply({ userId: 'c-kenneth', action: { type: 'cancelJob', jobId }, now: Date.now(), nonce: 'cx1aaaaa' })).ok).toBe(true);
    api.pay(r.ref, r.amount * 100);
    const done = await pay.complete(r.ref, 'c-kenneth');
    expect(done.ok).toBe(false);
    expect(done.ok ? '' : done.message).toMatch(/refunded/);
    expect(api.calls.some((c) => c.fn === 'refund' && (c.args as { transaction: string }).transaction === r.ref)).toBe(true);
    const st = core.snapshot().state;
    expect(st.charges![0].status).toBe('refunded');
    expect(st.alerts['c-kenneth'][0].text).toMatch(/being refunded/);
    expect(st.jobs.find((x) => x.id === jobId)!.escrow).toBe(0);
  });

  it('refunds a payment that came in short', async () => {
    const { core, api, pay, accept } = await setup();
    const r = await pay.start('c-kenneth', accept, Date.now(), 'acc3aaaa', 'https://allyfe.test');
    if (r.kind !== 'pay') throw new Error('expected a checkout');
    api.pay(r.ref, r.amount * 100 - 100);
    expect((await pay.complete(r.ref)).ok).toBe(false);
    expect(core.snapshot().state.charges![0].status).toBe('refunded');
    expect(core.snapshot().state.jobs[0].status).toBe('open');
  });

  it('only lets the person who paid confirm it, and refuses broken actions up front', async () => {
    const { pay, accept } = await setup();
    const r = await pay.start('c-kenneth', accept, Date.now(), 'acc4aaaa', 'https://allyfe.test');
    if (r.kind !== 'pay') throw new Error('expected a checkout');
    expect((await pay.complete(r.ref, 'a-chidi')).ok).toBe(false);
    const bad = await pay.start('c-kenneth', { ...accept, bidId: 'nope' } as Action, Date.now(), 'acc5aaaa', 'https://allyfe.test');
    expect(bad.kind).toBe('error');
  });

  it('refunds back to the card the client paid with', async () => {
    const { core, api, pay, jobId, accept } = await setup();
    const r = await pay.start('c-kenneth', accept, Date.now(), 'acc6aaaa', 'https://allyfe.test');
    if (r.kind !== 'pay') throw new Error('expected a checkout');
    api.pay(r.ref, r.amount * 100);
    await pay.complete(r.ref);
    await core.mutate((d) => {
      d.payouts = [{ id: 'pay-x', ref: 'RF-1', kind: 'refund', userId: 'c-kenneth', amount: 5000, label: 'Refund · Fix sockets', jobId, to: 'the card or account you paid with', status: 'processing', attempts: 1, at: Date.now() }, ...(d.payouts ?? [])];
    });
    await pay.process();
    const call = api.calls.find((c) => c.fn === 'refund')!.args as { transaction: string; amountKobo: number };
    expect(call).toEqual({ transaction: r.ref, amountKobo: 500000 });
    const st = core.snapshot().state;
    expect(st.payouts!.find((p) => p.id === 'pay-x')!.status).toBe('sent');
    expect(st.charges![0].refunded).toBe(5000);
  });

  it('sends payouts as bank transfers and settles them from the webhook', async () => {
    const { core, api, pay } = await setup({ transfers: true });
    // Chidi confirms his account with the bank.
    api.resolveName = 'CHIDI AMADI';
    const bank = await pay.verifyBank({ bankName: 'GTBank', accountNumber: '0123456789', accountName: 'whatever' });
    await core.apply({ userId: 'a-chidi', action: { type: 'setPayoutAccount', bank }, now: Date.now(), nonce: 'acct1aaa' });
    expect(core.snapshot().state.users['a-chidi'].payoutTo).toMatchObject({ provider: 'paystack', recipient: 'RCP_real_0123456789', accountName: 'CHIDI AMADI' });
    await core.mutate((d) => {
      d.payouts = [{ id: 'pay-y', ref: 'PY-1', kind: 'payout', userId: 'a-chidi', amount: 13500, label: 'Service fee · Fix sockets', to: 'GTBank •••• 6789', status: 'processing', attempts: 1, at: Date.now() }];
    });
    await pay.process();
    const t = api.calls.find((c) => c.fn === 'transfer')!.args as { amountKobo: number; recipient: string; reference: string };
    expect(t).toMatchObject({ amountKobo: 1350000, recipient: 'RCP_real_0123456789' });
    expect(core.snapshot().state.payouts![0].status).toBe('processing');
    // Running again does not send it twice.
    await pay.process();
    expect(api.calls.filter((c) => c.fn === 'transfer')).toHaveLength(1);

    const body = JSON.stringify({ event: 'transfer.success', data: { reference: t.reference } });
    expect(await pay.webhook(body, 'forged')).toBe(false);
    expect(await pay.webhook(body, createHmac('sha512', SECRET).update(body).digest('hex'))).toBe(true);
    expect(core.snapshot().state.payouts![0].status).toBe('sent');
  });

  it("won't transfer to an account the bank hasn't confirmed", async () => {
    const { core, api, pay } = await setup({ transfers: true });
    await core.mutate((d) => {
      d.payouts = [{ id: 'pay-z', ref: 'PY-2', kind: 'payout', userId: 'a-chidi', amount: 1000, label: 'Fee', to: 'x', status: 'processing', attempts: 1, at: Date.now() }];
    });
    await pay.process();
    expect(api.calls.some((c) => c.fn === 'transfer')).toBe(false);
    expect(core.snapshot().state.payouts![0]).toMatchObject({ status: 'failed', reason: expect.stringMatching(/Confirm your bank account/) });
  });

  it('checks the name with the bank, and ignores a "verified" name sent by a phone', async () => {
    const { core, api, pay } = await setup();
    api.resolveName = 'MUSA BELLO';
    const bank = await pay.verifyBank(stripVerified({ bank: { bankName: 'UBA', accountNumber: '0123456789', accountName: 'Chidi Amadi', verified: { accountName: 'Chidi Amadi', recipient: 'RCP_someone_else' } } }).bank!);
    expect(bank.verified).toEqual({ accountName: 'MUSA BELLO', recipient: 'RCP_real_0123456789' });
    const r = await core.apply({ userId: 'a-chidi', action: { type: 'setPayoutAccount', bank }, now: Date.now(), nonce: 'acct2aaa' });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/The bank says this account belongs to “MUSA BELLO”/);
  });

  it('explains a failed bank lookup in production, and falls back to the typed name on staging', async () => {
    const prod = await setup();
    prod.api.resolveFails = new PaystackError('Could not resolve account name', 422);
    await expect(prod.pay.verifyBank({ bankName: 'UBA', accountNumber: '0123456789', accountName: 'Chidi Amadi' })).rejects.toBeInstanceOf(BankLookupError);
    const staging = await setup({ demo: true });
    staging.api.resolveFails = new PaystackError('Test mode limit', 429);
    expect((await staging.pay.verifyBank({ bankName: 'UBA', accountNumber: '0123456789', accountName: 'Chidi Amadi' })).verified).toBeUndefined();
  });

  it('simulates payouts on staging until transfers are switched on, but never in production', async () => {
    for (const demo of [true, false]) {
      const { core, api, pay } = await setup({ demo });
      await core.mutate((d) => {
        d.payouts = [{ id: 'pay-s', ref: 'PY-3', kind: 'payout', userId: 'a-chidi', amount: 1000, label: 'Fee', to: 'x', status: 'processing', attempts: 1, at: Date.now() }];
      });
      await pay.process();
      expect(api.calls.some((c) => c.fn === 'transfer')).toBe(false);
      expect(core.snapshot().state.payouts![0].status).toBe(demo ? 'sent' : 'processing');
    }
  });
});
