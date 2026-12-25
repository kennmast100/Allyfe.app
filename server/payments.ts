import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { DomainError, chargeFor, type Action } from '../src/domain/actions';
import type { AppState, BankDetails, Charge, Payout } from '../src/domain/types';
import type { createCore } from './core';
import { BANK_CODES, PaystackError, type PaystackApi } from './paystack';

type Core = Awaited<ReturnType<typeof createCore>>;

export type StartResult = { kind: 'free' } | { kind: 'pay'; url: string; ref: string; amount: number } | { kind: 'error'; status: number; error: string };
export type CompleteResult = { ok: true; message: string; jobId?: string } | { ok: false; status: number; message: string; jobId?: string };

export class BankLookupError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

/**
 * Real money through Paystack:
 * - A paying action (accepting a quotation, approving materials) is held until the client has paid exactly what it
 *   costs at checkout; then it is applied. If it can no longer be applied, the payment is refunded straight away.
 * - Refunds go back against the client's own payment for that job.
 * - Payouts are bank transfers when `transfers` is on (it needs a Registered Business account on Paystack).
 *   With transfers off, staging (`demo`) simulates them and production leaves them processing.
 * - Bank accounts are looked up with the bank, so the name check uses the bank's own account name.
 */
export function createPayments(o: { core: Core; api: PaystackApi; secretKey: string; transfers: boolean; demo: boolean }) {
  const { core, api } = o;
  const inflight = new Map<string, Promise<CompleteResult>>();
  const kobo = (naira: number) => Math.round(naira * 100);
  const charge = (ref: string) => (core.snapshot().state.charges ?? []).find((c) => c.ref === ref);
  const pushAlert = (d: AppState, uid: string, text: string, jobId?: string) =>
    (d.alerts[uid] ??= []).unshift({ id: 'al-pay-' + randomBytes(5).toString('hex'), text, at: Date.now(), read: false, ...(jobId ? { jobId } : {}) });
  const admins = (d: AppState) => Object.values(d.users).filter((u) => u.role === 'admin');

  async function start(userId: string, action: Action, now: number, nonce: string, origin: string): Promise<StartResult> {
    let amount: number;
    try {
      amount = chargeFor(core.snapshot().state, userId, action, now, nonce);
    } catch (e) {
      if (e instanceof DomainError) return { kind: 'error', status: 422, error: e.message };
      throw e;
    }
    if (!(amount > 0)) return { kind: 'free' };
    const ref = 'alf_' + randomBytes(9).toString('hex');
    const jobId = (action as { jobId?: string }).jobId;
    try {
      const init = await api.initialize({
        email: `${userId.replace(/[^a-z0-9-]/gi, '').toLowerCase()}@customers.allyfe.app`,
        amountKobo: kobo(amount),
        reference: ref,
        callbackUrl: `${origin}/?paid=1`,
        metadata: { userId, jobId, action: action.type, cancel_action: `${origin}/?paid=0` },
      });
      await core.mutate((d) => {
        (d.charges ??= []).unshift({ ref, userId, ...(jobId ? { jobId } : {}), amount, action, nonce, status: 'pending', at: Date.now() });
      });
      return { kind: 'pay', url: init.authorizationUrl, ref, amount };
    } catch (e) {
      console.error('paystack initialize failed', e instanceof Error ? e.message : e);
      return { kind: 'error', status: 502, error: "Payment couldn't start just now. Please try again." };
    }
  }

  /** Gives a payment back in full and tells the client why. */
  async function refundCharge(c: Charge, why: string): Promise<void> {
    let refunded = true;
    try {
      await api.refund({ transaction: c.ref });
    } catch (e) {
      refunded = false;
      console.error('paystack refund failed', c.ref, e instanceof Error ? e.message : e);
    }
    await core.mutate((d) => {
      const x = (d.charges ?? []).find((y) => y.ref === c.ref);
      if (!x) return null;
      if (refunded) {
        x.status = 'refunded';
        x.refunded = x.amount;
      }
      x.note = why;
      pushAlert(d, c.userId, refunded ? `${why} Your payment of ₦${c.amount.toLocaleString('en-NG')} is being refunded to the card or account you paid with.` : `${why} Allyfe will refund your payment of ₦${c.amount.toLocaleString('en-NG')}.`, c.jobId);
      if (!refunded) for (const a of admins(d)) pushAlert(d, a.id, `Refund needed: payment ${c.ref} (₦${c.amount.toLocaleString('en-NG')}) could not be refunded automatically. ${why}`, c.jobId);
    });
  }

  async function finish(ref: string, userId?: string): Promise<CompleteResult> {
    const c = charge(ref);
    if (!c || (userId && c.userId !== userId)) return { ok: false, status: 404, message: 'Payment not found.' };
    if (c.status === 'paid') return { ok: true, message: 'Payment received.', jobId: c.jobId };
    if (c.status === 'refunded') return { ok: false, status: 409, message: c.note ?? 'This payment was refunded.', jobId: c.jobId };
    let t;
    try {
      t = await api.verify(ref);
    } catch (e) {
      console.error('paystack verify failed', ref, e instanceof Error ? e.message : e);
      return { ok: false, status: 502, message: "We couldn't confirm your payment yet. If you were charged, it will show here within a few minutes.", jobId: c.jobId };
    }
    if (t.status !== 'success') return { ok: false, status: 402, message: 'The payment was not completed. Nothing was taken.', jobId: c.jobId };
    if (t.currency !== 'NGN' || t.amount !== kobo(c.amount)) {
      await refundCharge(c, "The amount paid didn't match the amount due.");
      return { ok: false, status: 409, message: "The amount paid didn't match. Your payment is being refunded.", jobId: c.jobId };
    }
    const marked = await core.mutate((d) => {
      const x = (d.charges ?? []).find((y) => y.ref === ref);
      if (!x || x.status !== 'pending') return null;
      x.status = 'paid';
      x.paidAt = Date.now();
    });
    if (!marked) return finish(ref, userId);
    // The job may have changed while the client was at checkout: check the action still costs exactly this.
    let reason: string | undefined;
    try {
      if (chargeFor(core.snapshot().state, c.userId, c.action as Action, Date.now(), c.nonce) !== c.amount) reason = 'The price changed while you were paying.';
    } catch (e) {
      reason = e instanceof DomainError ? e.message : 'Something went wrong.';
    }
    if (!reason) {
      const r = await core.apply({ userId: c.userId, action: c.action as Action, now: Date.now(), nonce: c.nonce });
      if (r.ok) return { ok: true, message: 'Payment received. Allyfe is holding it for this job.', jobId: c.jobId };
      reason = r.error;
    }
    await refundCharge(c, reason.endsWith('.') ? reason : reason + '.');
    return { ok: false, status: 409, message: `${reason} Your payment is being refunded.`, jobId: c.jobId };
  }

  /** Confirms a payment after checkout (the client's return, or Paystack's webhook). Safe to call twice. */
  function complete(ref: string, userId?: string): Promise<CompleteResult> {
    const running = inflight.get(ref);
    if (running) return running;
    const p = finish(ref, userId).finally(() => inflight.delete(ref));
    inflight.set(ref, p);
    return p;
  }

  const settle = (p: Payout, ok: boolean, reason?: string) => {
    if (!ok) console.error('payout failed', `${p.kind} ${p.ref} of ₦${p.amount.toLocaleString()} to ${core.snapshot().state.users[p.userId]?.name ?? p.userId}: ${reason ?? 'the bank did not accept it'}`);
    return settleNow(p, ok, reason);
  };
  const settleNow = (p: Payout, ok: boolean, reason?: string) => core.system({ type: 'settlePayout', payoutId: p.id, ok, ...(ok ? {} : { reason: reason ?? 'The bank did not accept this payout.' }) });
  const setProviderRef = (id: string, ref: string) =>
    core.mutate((d) => {
      const x = (d.payouts ?? []).find((y) => y.id === id);
      if (!x || x.status !== 'processing' || x.providerRef) return null;
      x.providerRef = ref;
    });

  async function refundPayout(p: Payout) {
    const st = core.snapshot().state;
    const paid = (st.charges ?? []).filter((c) => c.userId === p.userId && c.jobId === p.jobId && c.status === 'paid' && c.amount - (c.refunded ?? 0) > 0);
    if (!paid.length) {
      // Jobs paid before Paystack was connected (demo data) were never real money.
      if (o.demo) return settle(p, true);
      return settle(p, false, 'Allyfe could not find the card payment for this refund. Allyfe support will contact you.');
    }
    if (!(await setProviderRef(p.id, 'refund:' + paid.map((c) => c.ref).join(',')))) return;
    let left = p.amount;
    for (const c of paid) {
      if (left <= 0) break;
      const amt = Math.min(left, c.amount - (c.refunded ?? 0));
      try {
        await api.refund({ transaction: c.ref, amountKobo: kobo(amt) });
      } catch (e) {
        console.error('paystack refund failed', p.ref, c.ref, e instanceof Error ? e.message : e);
        return settle(p, false, "Your bank or card provider didn't accept the refund. Allyfe support will sort it out.");
      }
      left -= amt;
      await core.mutate((d) => {
        const x = (d.charges ?? []).find((y) => y.ref === c.ref);
        if (x) x.refunded = (x.refunded ?? 0) + amt;
      });
    }
    if (left > 0) return settle(p, false, 'Part of this refund is more than was paid by card. Allyfe support will contact you.');
    return settle(p, true);
  }

  async function transferPayout(p: Payout) {
    const u = core.snapshot().state.users[p.userId];
    if (!o.transfers) {
      if (o.demo) return settle(p, !!u?.payoutTo, 'No confirmed bank account. Add your bank account in Payouts.');
      return; // Production without transfers: stays processing until transfers are switched on.
    }
    const to = u?.payoutTo;
    if (!to || to.provider !== 'paystack') return settle(p, false, 'Confirm your bank account again in Payouts so Allyfe can pay you.');
    const reference = `alf-po-${p.id}-${p.attempts}`.toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 50);
    if (!(await setProviderRef(p.id, reference))) return;
    try {
      const t = await api.transfer({ amountKobo: kobo(p.amount), recipient: to.recipient, reference, reason: p.label.slice(0, 100) });
      if (t.status === 'success') return settle(p, true);
      if (t.status === 'failed' || t.status === 'reversed') return settle(p, false);
      if (t.status === 'otp') {
        console.error('paystack transfer needs OTP: turn off transfer OTP in the Paystack dashboard', reference);
        return settle(p, false, 'Allyfe could not send this payout yet. Allyfe will send it again.');
      }
      // pending / processing: Paystack's webhook reports the result.
    } catch (e) {
      console.error('paystack transfer failed', reference, e instanceof Error ? e.message : e);
      return settle(p, false, e instanceof PaystackError && e.status === 400 ? 'The bank did not accept this payout. Check your bank account in Payouts.' : 'Allyfe could not send this payout yet. Allyfe will send it again.');
    }
  }

  let running = false;
  let again = false;
  /** Sends every processing payout and refund that hasn't gone to Paystack yet. Call after each change. */
  async function process(): Promise<void> {
    if (running) {
      again = true;
      return;
    }
    running = true;
    try {
      const todo = (core.snapshot().state.payouts ?? []).filter((p) => p.status === 'processing' && !p.providerRef);
      for (const p of todo.reverse()) await (p.kind === 'refund' ? refundPayout(p) : transferPayout(p));
      // Checkouts nobody finished within two days are dropped.
      const stale = Date.now() - 2 * 86_400_000;
      if ((core.snapshot().state.charges ?? []).some((c) => c.status === 'pending' && c.at < stale))
        await core.mutate((d) => {
          d.charges = (d.charges ?? []).filter((c) => !(c.status === 'pending' && c.at < stale));
        });
    } catch (e) {
      console.error('payout processing failed', e);
    } finally {
      running = false;
      if (again) {
        again = false;
        void process();
      }
    }
  }

  /** Paystack's webhook. Returns false when the signature is wrong (the request did not come from Paystack). */
  async function webhook(raw: string, signature: string | undefined): Promise<boolean> {
    const expected = createHmac('sha512', o.secretKey).update(raw).digest('hex');
    if (!signature || signature.length !== expected.length || !timingSafeEqual(Buffer.from(signature), Buffer.from(expected))) return false;
    const ev = JSON.parse(raw) as { event?: string; data?: { reference?: string; reason?: string } };
    const ref = ev.data?.reference;
    if (!ref) return true;
    if (ev.event === 'charge.success') await complete(ref);
    else if (ev.event === 'transfer.success' || ev.event === 'transfer.failed' || ev.event === 'transfer.reversed') {
      const p = (core.snapshot().state.payouts ?? []).find((x) => x.providerRef === ref && x.status === 'processing');
      if (p) await settle(p, ev.event === 'transfer.success', ev.event === 'transfer.reversed' ? 'The bank sent this payout back. Check your bank account in Payouts.' : undefined);
    }
    return true;
  }

  /**
   * Looks the account up with the bank. Anything the phone claimed as "verified" is thrown away first.
   * Staging falls back to the typed name if the lookup is unavailable (Paystack test mode limits lookups).
   */
  async function verifyBank(input: BankDetails): Promise<BankDetails> {
    const b: BankDetails = { bankName: String(input?.bankName ?? ''), accountNumber: String(input?.accountNumber ?? '').replace(/\s/g, ''), accountName: String(input?.accountName ?? '') };
    const code = BANK_CODES[b.bankName];
    if (!code || !/^\d{10}$/.test(b.accountNumber)) return b; // the app's own checks explain what's wrong
    let accountName: string;
    try {
      accountName = (await api.resolveAccount(b.accountNumber, code)).accountName;
    } catch (e) {
      const status = e instanceof PaystackError ? e.status : 0;
      if (o.demo) {
        console.warn('bank lookup unavailable on staging, using the typed name:', e instanceof Error ? e.message : e);
        return b;
      }
      if (status >= 400 && status < 500 && status !== 401 && status !== 429) throw new BankLookupError("We couldn't find that account. Check the account number and the bank.", 422);
      throw new BankLookupError("We couldn't check your bank account just now. Please try again in a few minutes.", 503);
    }
    let recipient: string | undefined;
    try {
      recipient = (await api.createRecipient({ name: accountName, accountNumber: b.accountNumber, bankCode: code })).recipientCode;
    } catch (e) {
      console.error('paystack recipient failed', e instanceof Error ? e.message : e);
    }
    return { ...b, verified: { accountName, ...(recipient ? { recipient } : {}) } };
  }

  return { start, complete, process, webhook, verifyBank };
}

/** Removes any bank "verification" a phone tries to send; only the server's bank lookup may set it. */
export function stripVerified<T extends { bank?: BankDetails }>(x: T): T {
  if (!x?.bank || typeof x.bank !== 'object') return x;
  const { verified: _drop, ...bank } = x.bank;
  return { ...x, bank };
}
