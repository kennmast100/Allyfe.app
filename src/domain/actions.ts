import type { AppState, Apprentice, HistoryEntry, Artisan, Supervisor, Payout, BankDetails, Category, City, Client, GeoPoint, ImageRef, SupportTicket, SupportTopic, Job, JobStatus, OfferItem, PurchaseOrder, QuoteLine, Rep, StockItem, Supply, Tier, TxnKind, User, Vendor } from './types';
import {
  CITIES,
  MIN_DESCRIPTION,
  CATEGORIES,
  JOB_ROLES,
  combineOffers,
  compareOffers,
  vendorOption,
  offerTotal,
  serviceName,
  tiersFor,
  clientFee,
  planCharge,
  supplyNeed,
  avatarFor,
  displayPhone,
  maskBank,
  normalizePhone,
  validAccountNumber,
  NO_SHOW_STARS,
  addRating,
  artisanQualifies,
  bidCharge,
  catalogItem,
  completionSplit,
  busyWith,
  isAudio,
  MAX_WORK_DAYS,
  disputeSplit,
  type DisputeOutcome,
  customKey,
  dayKey,
  earliestWorkDay,
  formatNaira,
  isOnOrAfterDay,
  CLOSED_STATUSES,
  jobStars,
  MATERIAL_REJECT_REASONS,
  misdescribedSplit,
  SUPPORT_HOURS,
  SUPPORT_TOPICS,
  validGeo,
  autoReleaseAt,
  accountNameMatches,
  workmanshipOnly,
} from './rules';
import { seedState } from './seed';

/** A rule was broken. The message is safe to show to the user. */
export class DomainError extends Error {}
const fail = (msg: string): never => {
  throw new DomainError(msg);
};

export type JobDraft = {
  title: string;
  desc: string;
  addr: string;
  category: Category;
  tier: Tier;
  preferredDays: string[];
  media: ImageRef[];
  /** A recorded voice note explaining the job. With one, the written details can be short. */
  voiceNote?: string;
  honest: boolean;
  invitedArtisanId?: string;
  specialisation?: string;
  /** The exact location from the phone's GPS, when the client shares it. */
  geo?: GeoPoint;
};

/** A client buying materials only, with no artisan. */
export type MaterialsDraft = {
  title: string;
  desc: string;
  addr: string;
  media: ImageRef[];
  voiceNote?: string;
  geo?: GeoPoint;
  /** What to buy. Vendors price each line. */
  lines: { name: string; qty: number; unit: string; spec?: string }[];
  /** An Allyfe representative compares the offers and sends the best price and quality. */
  withRep: boolean;
  /** Asked of one vendor only, from their post in the community feed. */
  vendorId?: string;
  postId?: string;
};

export type BidDraft = { lines: QuoteLine[]; serviceFee: number; day: string; message: string; /** How many days the work takes from the start day. */ days?: number };

/** Everything a new account fills in. The phone number comes from the verified code, never from this form. */
export type SignupProfile =
  | { role: 'client'; name: string; city: City; area: string; photo?: ImageRef }
  | {
      role: 'artisan';
      name: string;
      city: City;
      area: string;
      photo?: ImageRef;
      kind: 'individual' | 'team';
      teamName: string;
      teamMembers: string[];
      trade: Category;
      categories: Category[];
      specialisations: string[];
      years: number;
      bio: string;
      bank: BankDetails;
    }
  | { role: 'vendor'; name: string; ownerName: string; market: string; city: City; area: string; photo?: ImageRef; categories: Category[]; bank: BankDetails };

export type Action =
  | { type: 'signIn'; userId: string }
  | { type: 'registerUser'; phone: string; profile: SignupProfile }
  | { type: 'signOut' }
  | { type: 'reset' }
  | { type: 'toggleFavourite'; artisanId: string }
  | { type: 'withdraw'; amount: number }
  | { type: 'postJob'; draft: JobDraft }
  | { type: 'cancelJob'; jobId: string }
  | { type: 'postMaterials'; draft: MaterialsDraft }
  /** Materials order without a representative: the client buys one vendor's offer directly. */
  | { type: 'buyOffer'; jobId: string; vendorId: string }
  | { type: 'submitBid'; jobId: string; bid: BidDraft }
  | { type: 'acceptBid'; jobId: string; bidId: string }
  /** The client asks the artisan for a different day on a quotation. */
  | { type: 'askDay'; jobId: string; bidId: string; day: string }
  /** The artisan's answer: agree to the client's day, suggest another day, or keep the day in the quotation. */
  | { type: 'answerDay'; jobId: string; bidId: string; answer: 'agree' | 'other' | 'keep'; day?: string }
  /** `deliveryDays`: how soon the stock is ready for Allyfe to pick up. Vendors no longer charge delivery. */
  | { type: 'submitOffer'; jobId: string; items: OfferItem[]; deliveryFee?: number; deliveryDays: number; note: string }
  | { type: 'withdrawOffer'; jobId: string }
  /**
   * `deliveryFee`: what Allyfe charges to pick the materials up from the vendors and deliver them to site.
   * `vendorIds`: for a combined quotation, the vendors the representative chose to combine (at least two).
   */
  | { type: 'recommendPlan'; jobId: string; kind: 'single' | 'combined'; vendorId?: string; vendorIds?: string[]; deliveryFee?: number }
  | { type: 'withdrawPlan'; jobId: string }
  | { type: 'artisanReviewSupply'; jobId: string; ok: boolean; note: string }
  /** `override`: the client approves a substitute themselves instead of waiting for the artisan. */
  | { type: 'clientReviewSupply'; jobId: string; ok: boolean; note: string; override?: boolean }
  | { type: 'confirmPO'; jobId: string; poId: string; confirmed: Record<string, number> }
  | { type: 'declinePO'; jobId: string; poId: string; note: string }
  | { type: 'dispatchPO'; jobId: string; poId: string; waybill: string }
  | { type: 'receivePO'; jobId: string; poId: string; received: Record<string, number> }
  | { type: 'refusePO'; jobId: string; poId: string; reason: string; note: string }
  | { type: 'collectRefusedPO'; jobId: string; poId: string }
  | { type: 'sendSupplyMessage'; jobId: string; thread: string; text: string }
  | { type: 'rateRep'; jobId: string; stars: number; text: string }
  | { type: 'startWork'; jobId: string }
  | { type: 'flagMisdescribed'; jobId: string }
  /** Admin only: release the held 10% visit fee to the artisan, or return it to the client. */
  | { type: 'decideMisdescribed'; jobId: string; release: boolean; note: string }
  | { type: 'finishWork'; jobId: string }
  /** Artisans, vendors, representatives and supervisors: the bank account Allyfe pays them into. */
  | { type: 'setPayoutAccount'; bank: BankDetails }
  /** Admin: send a failed payout or refund again (after the person fixed their bank details, say). */
  | { type: 'retryPayout'; payoutId: string }
  /** System only (the server): the payment provider reports a payout or refund as sent or failed. */
  | { type: 'settlePayout'; payoutId: string; ok: boolean; reason?: string }
  /** System only (the server's timer): release payments the client didn't respond to in time. */
  | { type: 'autoRelease' }
  /** Testing shortcut: plays the supervisor's approval when no supervisor account is used. */
  | { type: 'supervisorApprove'; jobId: string }
  /** An Allyfe supervisor in the job's city: approve finished Premium work, or send it back with what to fix. */
  | { type: 'inspectWork'; jobId: string; approve: boolean; note: string }
  /**
   * Admin only: switch an account's role. Representatives and supervisors sign up as artisans; the admin makes
   * them a representative (with the markets they cover) or a supervisor, and can switch them back to artisan.
   */
  | { type: 'changeRole'; userId: string; to: 'artisan' | 'rep' | 'supervisor'; markets?: string[] }
  | { type: 'notFinished'; jobId: string }
  | { type: 'raiseConcern'; jobId: string; reason: string }
  /** Allyfe admin: settle a disputed job. `artisanShare` (split only): the part of the service fee the artisan earned, before Allyfe's fee. */
  | { type: 'resolveDispute'; jobId: string; outcome: DisputeOutcome; artisanShare?: number; note: string }
  | { type: 'completeJob'; jobId: string }
  | { type: 'rateJob'; jobId: string; work: number; attitude: number; text: string }
  | { type: 'reportNoShow'; jobId: string }
  | { type: 'requestRefund'; jobId: string }
  | { type: 'chooseAnotherArtisan'; jobId: string }
  | { type: 'demoStartDay'; jobId: string }
  | { type: 'updateProfile'; kind: 'individual' | 'team'; teamName: string; teamMembers: string[]; bio: string; specialisations?: string[] }
  /** Any user: set a profile picture, or remove it (no `photo`) to go back to the illustration. */
  | { type: 'setProfilePhoto'; photo?: ImageRef }
  | { type: 'addApprentice'; name: string; phone: string; photo: ImageRef }
  | { type: 'removeApprentice'; apprenticeId: string }
  | { type: 'addVerificationFile'; key: string; image: ImageRef }
  | { type: 'submitVerification' }
  | { type: 'approveVerification'; userId: string }
  /** Allyfe admin: approve submitted documents, or send them back with a reason and the photos to take again. */
  | { type: 'reviewVerification'; userId: string; approve: boolean; note: string; redo?: string[] }
  /** `media`: up to 10 photos (at most one video). `image` is the older single-photo form. */
  | { type: 'createPost'; media?: ImageRef[]; image?: ImageRef; text: string; stock?: StockItem; beforeAfter?: boolean; place?: string }
  | { type: 'toggleLike'; postId: string }
  | { type: 'toggleSave'; postId: string }
  /** The author, or an Allyfe admin, removes a post. */
  | { type: 'deletePost'; postId: string }
  | { type: 'addComment'; postId: string; text: string }
  | { type: 'markAlertsRead' }
  /** Any user except an admin: send a complaint or question to Allyfe. */
  | { type: 'openTicket'; topic: SupportTopic; jobId?: string; text: string }
  /** The ticket's owner or an Allyfe admin: write in a support chat. */
  | { type: 'supportMessage'; ticketId: string; text: string }
  /** The owner or an admin: close a support chat. Writing again reopens it. */
  | { type: 'resolveTicket'; ticketId: string }
  /** Any user except an admin: delete their own account. Refused while a job, order or payout is still in progress. */
  | { type: 'deleteAccount'; confirm: string }
  /** Admin: pick (or change) the supervisor who inspects a Premium job. */
  | { type: 'assignSupervisor'; jobId: string; supervisorId: string };

/** Actions that only change this device's session and never go to the server. */
export const LOCAL_ONLY_ACTIONS: Action['type'][] = ['signIn', 'signOut'];
/** Only the server's sign-up endpoint may create accounts, after checking the phone code. */
export const AUTH_ONLY_ACTIONS: Action['type'][] = ['registerUser'];
/** Only the server itself may run these: payout results from the payment provider, and the release timer. */
export const SYSTEM_ONLY_ACTIONS: Action['type'][] = ['settlePayout', 'autoRelease'];
/** Actions that take a client's money. With Paystack connected, the server applies them only after the payment is confirmed. */
/** Most photos (and videos) one feed post can carry. */
export const MAX_POST_MEDIA = 10;

export const PAYING_ACTIONS: Action['type'][] = ['acceptBid', 'clientReviewSupply', 'buyOffer'];
/** What an action would charge this person (Naira), or 0. Throws the action's own error if it would be refused. */
export function chargeFor(state: AppState, userId: string, action: Action, now: number, nonce: string): number {
  if (!PAYING_ACTIONS.includes(action.type)) return 0;
  const before = (state.txns[userId] ?? []).length;
  const next = reduce({ ...state, sessionUserId: userId }, action, now, nonce);
  return (next.txns[userId] ?? []).slice(0, Math.max(0, (next.txns[userId] ?? []).length - before)).filter((t) => t.kind === 'hold').reduce((t, x) => t + x.amount, 0);
}
/** The id the server acts under for SYSTEM_ONLY_ACTIONS. It is not a user account. */
export const SYSTEM_USER = 'allyfe-system';
/** Testing shortcuts the production server refuses. */
export const DEMO_ONLY_ACTIONS: Action['type'][] = ['reset', 'demoStartDay', 'supervisorApprove', 'approveVerification'];

/**
 * Applies an action and returns the new state. Throws DomainError if the action is not allowed.
 * Pass the same `now` and `nonce` on the phone and the server and new records get the same ids,
 * so the phone can show the result instantly and the server's copy still matches.
 */
const OPEN_ENDED: JobStatus[] = ['completed', 'refunded', 'cancelled'];
/** Supervisors who can inspect jobs in a city. */
export const supervisorsIn = (s: AppState, city: string) => Object.values(s.users).filter((u) => u.role === 'supervisor' && u.city === city && !u.deletedAt);
/** Why this person can't delete their account yet (empty when they can). */
export function accountBlockers(s: AppState, userId: string): string[] {
  const out: string[] = [];
  const live = s.jobs.filter((j) => !OPEN_ENDED.includes(j.status) && !(j.status === 'open' && j.clientId !== userId));
  const mine = live.filter(
    (j) =>
      j.clientId === userId ||
      j.artisanId === userId ||
      j.supervisorId === userId ||
      j.supply?.repId === userId ||
      j.supply?.orders.some((o) => o.vendorId === userId && ['issued', 'confirmed', 'dispatched'].includes(o.status)),
  );
  if (mine.length) out.push(`Finish or cancel “${mine[0].title}” first${mine.length > 1 ? ` (and ${mine.length - 1} other job${mine.length > 2 ? 's' : ''})` : ''}. Then you can delete your account.`);
  if ((s.payouts ?? []).some((p) => p.userId === userId && p.status !== 'sent')) out.push('A payment to you is still being sent or has failed. Wait for it, or contact Allyfe through Help, then delete your account.');
  if ((s.wallets[userId] ?? 0) > 0) out.push('You still have money with Allyfe. Withdraw it from Payments first.');
  return out;
}

export function reduce(prev: AppState, action: Action, now = Date.now(), nonce?: string): AppState {
  if (action.type === 'reset') return seedState(now);
  const s: AppState = structuredClone(prev);
  let n = 0;
  const id = (p: string) => (nonce ? `${p}-${nonce}-${n++}` : `${p}-${now.toString(36)}-${s.seq++}`);
  if (nonce) s.seq++;
  const today = dayKey(new Date(now));
  const me = (): User => (s.sessionUserId && s.users[s.sessionUserId]) || fail('Please sign in first.');
  const meAs = <R extends User['role']>(role: R) => {
    const u = me();
    if (u.role !== role) fail(`Only ${role}s can do that.`);
    return u as Extract<User, { role: R }>;
  };
  const name = (uid: string) => s.users[uid]?.name ?? 'Someone';
  const first = (uid: string) => name(uid).split(' ')[0];
  const job = (jobId: string) => s.jobs.find((j) => j.id === jobId) || fail('That job no longer exists.');
  const txn = (uid: string, label: string, amount: number, kind: TxnKind) => {
    (s.txns[uid] ??= []).unshift({ id: id('x'), label, amount, kind, at: now });
  };
  /**
   * Money leaving Allyfe for a person. Allyfe keeps no balances: providers are paid straight to their bank
   * account and clients are refunded to the card or account they paid with, through the payment provider.
   * Allyfe's own revenue goes to its company account (ALLYFE_ACCOUNT).
   */
  const credit = (uid: string, amount: number, label: string, jobId?: string) => {
    if (amount <= 0) return;
    if (uid === ALLYFE_ACCOUNT) {
      s.wallets[uid] = (s.wallets[uid] ?? 0) + amount;
      txn(uid, label, amount, 'in');
      return;
    }
    const u = s.users[uid];
    const refund = u?.role === 'client';
    if (refund) txn(uid, `${label} · refunded to the card or account you paid with`, amount, 'in');
    sendOut(uid, amount, label, refund ? 'refund' : 'payout', jobId);
  };
  const sendOut = (uid: string, amount: number, label: string, kind: Payout['kind'], jobId?: string) => {
    const list = (s.payouts ??= []);
    const u = s.users[uid];
    list.unshift({
      id: id('pay'), ref: `${kind === 'refund' ? 'RF' : 'PY'}-${100001 + list.length}`, kind, userId: uid, amount, label, ...(jobId ? { jobId } : {}),
      to: kind === 'refund' ? 'the card or account you paid with' : u && 'bank' in u && u.bank ? u.bank : 'your bank account',
      status: 'processing', attempts: 1, at: now,
    });
  };
  /** Where a provider's money goes, for alerts: "GTBank •••• 4471". */
  const bankOf = (uid: string) => {
    const u = s.users[uid];
    return u && 'bank' in u && u.bank ? u.bank : 'your bank account';
  };
  /** A client pays exactly what is due, by card or bank transfer. Allyfe holds it for this job only. */
  const pay = (uid: string, amount: number, label: string) => {
    if (amount <= 0) return;
    txn(uid, `${label} (card or bank transfer)`, amount, 'hold');
  };
  const system = () => {
    if (s.sessionUserId !== SYSTEM_USER) fail('Only Allyfe can do that.');
  };
  const payout = (payoutId: string) => (s.payouts ?? []).find((x) => x.id === payoutId) || fail('Payout not found.');
  /**
   * Checks bank details and returns the masked form for the profile plus where to pay. The account must be in
   * the person's own name (or the team's, shop's or owner's).
   * When Paystack is connected, the server looks the account up with the bank first and puts the bank's own
   * account name in `verified`; otherwise (staging, or this device alone) the name typed in is used.
   */
  const bankCheck = (b: BankDetails, names: (string | undefined)[]) => {
    if (!b.bankName) fail('Choose your bank.');
    if (!validAccountNumber(b.accountNumber)) fail('Account numbers are 10 digits.');
    const typed = b.accountName.trim().replace(/\s+/g, ' ');
    if (!b.verified && typed.length < 3) fail('Enter the name on the bank account.');
    const accountName = b.verified ? b.verified.accountName.trim().replace(/\s+/g, ' ') : typed;
    if (!accountNameMatches(accountName, ...names.filter((x): x is string => !!x)))
      fail(
        b.verified
          ? `The bank says this account belongs to “${accountName}”, which doesn't match your name. Allyfe only pays into an account in your own name${names.length > 1 ? ' (or your team, shop or owner name)' : ''}.`
          : `The account name “${accountName}” doesn't match your name. Allyfe only pays into an account in your own name${names.length > 1 ? ' (or your team, shop or owner name)' : ''}.`,
      );
    const recipient = b.verified?.recipient;
    return { bank: maskBank(b.bankName, b.accountNumber), payoutTo: recipient ? { recipient, accountName, provider: 'paystack' as const } : { recipient: 'RCP_' + id('r'), accountName } };
  };
  const alert = (uid: string, text: string, jobId?: string, ticketId?: string) => {
    (s.alerts[uid] ??= []).unshift({ id: id('al'), text, at: now, read: false, jobId, ...(ticketId ? { ticketId } : {}) });
  };
  const admins = () => Object.values(s.users).filter((u) => u.role === 'admin');
  const tickets = () => (s.tickets ??= []);
  const ticket = (ticketId: string) => {
    const t = tickets().find((x) => x.id === ticketId) || fail('That conversation no longer exists.');
    const u = me();
    if (u.role !== 'admin' && t.userId !== u.id) fail('This conversation belongs to someone else.');
    return t;
  };
  const supportText = (raw: string, min = 1) => {
    const text = raw.trim().slice(0, 1000);
    if (text.length < min) fail(min > 1 ? 'Tell us a little more so we can help (at least 10 characters).' : 'Type a message.');
    return text;
  };
  /** `views`: other wording for the client or artisan (null hides the line from them). */
  const log = (j: Job, label: string, by: string, views?: HistoryEntry['views']) => j.history.push({ label, by, at: now, ...(views ? { views } : {}) });
  const expect = (j: Job, ...st: Job['status'][]) => {
    if (!st.includes(j.status)) fail('This job has moved on. Refresh to see its latest status.');
  };
  const assignedArtisan = (j: Job) => {
    const a = meAs('artisan');
    if (j.artisanId !== a.id) fail('This job is assigned to another artisan.');
    return a;
  };
  /** A day suggested after posting: the same 24-hour notice a new job gets, and within three months. */
  const checkNewDay = (input: unknown): string => {
    const day = typeof input === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(input) ? input : fail('Pick a day for the work.');
    if (day < earliestWorkDay(now)) fail('Suggest a day at least 24 hours from now, so materials can be bought and delivered.');
    if (day > dayKey(new Date(now + 90 * 24 * 3600_000))) fail('Suggest a day within the next three months.');
    return day;
  };
  const ownClient = (j: Job) => {
    const c = meAs('client');
    if (j.clientId !== c.id) fail('Only the client who posted this job can do that.');
    return c;
  };
  const artisansFor = (j: Job) =>
    Object.values(s.users).filter((u): u is Artisan => u.role === 'artisan' && artisanQualifies(u, j) && !j.noShows.some((x) => x.artisanId === u.id) && !busyWith(s.jobs, u.id));
  /** Verified vendors in the job's city who sell that kind of material. */
  const vendorsFor = (j: Job) => Object.values(s.users).filter((u): u is Vendor => u.role === 'vendor' && vendorServes(u, j));
  const supplyOf = (j: Job) => j.supply || fail('This job has no materials to source.');
  const po = (j: Job, poId: string) => supplyOf(j).orders.find((o) => o.id === poId) || fail('Purchase order not found.');
  /** The representative coordinating this job's supply (or any rep in the city if none is assigned yet). */
  const repFor = (j: Job) => {
    const r = meAs('rep');
    if (j.materials && !j.materials.withRep) fail('The client is buying these materials directly from the vendors.');
    if (r.city !== j.city) fail(`This request is in ${j.city}. You cover ${r.city}.`);
    const sp = supplyOf(j);
    if (sp.repId && sp.repId !== r.id) fail('Another representative is coordinating this request.');
    sp.repId ??= r.id;
    return r;
  };
  const alertRep = (j: Job, text: string) => j.supply?.repId && alert(j.supply.repId, text, j.id);
  const pickRep = (city: City) => {
    const reps = Object.values(s.users).filter((u): u is Rep => u.role === 'rep' && u.city === city);
    const load = (r: Rep) => s.jobs.filter((x) => x.supply?.repId === r.id && !['complete', 'cancelled'].includes(x.supply.status)).length;
    return reps.sort((a, b) => load(a) - load(b))[0];
  };
  /** Keeps the supply and job status in step with the lines and orders; settles up when everything has arrived. */
  const syncSupply = (j: Job) => {
    const sp = j.supply;
    if (!sp || sp.status === 'cancelled' || sp.status === 'complete') return;
    if (sp.lines.every((l) => l.delivered >= l.qty)) {
      sp.status = 'complete';
      sp.plan = undefined;
      // Delivery was arranged by Allyfe: the delivery money goes to Allyfe's logistics account.
      if (sp.deliveryHeld) {
        credit(ALLYFE_ACCOUNT, sp.deliveryHeld, `Delivery (Allyfe logistics) · ${sp.ref}`);
        j.escrow -= sp.deliveryHeld;
      }
      // Reconciliation: whatever is left of the materials money goes back to the client, with its share of Allyfe's fee.
      const leftover = j.escrow - (j.serviceFee ?? 0) - (j.clientFee ?? 0);
      if (leftover > 0) {
        const feeBack = Math.min(j.clientFee ?? 0, clientFee(leftover, j.tier));
        credit(j.clientId, leftover + feeBack, `Materials savings returned · ${j.title}`, j.id);
        j.escrow -= leftover + feeBack;
        j.clientFee = (j.clientFee ?? 0) - feeBack;
        sp.refunded = leftover + feeBack;
      }
      // Allyfe's fee on the materials and delivery is earned once they're delivered; only the fee on the
      // workmanship stays held (and is refunded if the job is refunded later).
      const feeOnWork = Math.min(j.clientFee ?? 0, clientFee(j.serviceFee ?? 0, j.tier));
      const earned = (j.clientFee ?? 0) - feeOnWork;
      if (earned > 0) {
        credit(ALLYFE_ACCOUNT, earned, `Client service fee on materials · ${sp.ref}`);
        j.escrow -= earned;
        j.clientFee = feeOnWork;
      }
      j.deliveredMaterials.push(
        ...sp.lines.map((l) => {
          // What was actually paid per unit, from the received purchase orders.
          const got = sp.orders.flatMap((o) => (o.status === 'received' ? o.lines.filter((x) => x.lineId === l.id && x.received) : []));
          const paid = got.reduce((t, x) => t + x.received! * x.unitPrice, 0);
          const qty = got.reduce((t, x) => t + x.received!, 0);
          return { key: l.key, name: l.name, unit: l.unit, unitPrice: qty ? Math.round(paid / qty) : 0, qty: l.delivered, spec: l.spec };
        }),
      );
      if (j.materials) {
        // A materials-only order ends when everything has arrived.
        j.status = 'completed';
        log(j, `All materials delivered · order complete${sp.refunded ? ` · ${formatNaira(sp.refunded)} returned to client` : ''}`, 'Allyfe Supply');
        alert(j.clientId, `All your materials for “${j.title}” have arrived. Thank you for buying on Allyfe.`, j.id);
        alertRep(j, `Materials order ${sp.ref} for “${j.title}” is complete.`);
        return;
      }
      j.status = 'ready';
      log(j, `All materials delivered and reconciled${sp.refunded ? ` · ${formatNaira(sp.refunded)} savings returned to client` : ''}`, 'Allyfe Supply', { artisan: 'All materials delivered to the site' });
      alert(j.artisanId!, `All materials for “${j.title}” are at the client's home. Go and start work on ${j.scheduledDay}. Address: ${j.addr}.`, j.id);
      if (sp.refunded) alert(j.clientId, `All materials for “${j.title}” have arrived. ${formatNaira(sp.refunded)} you didn't need was refunded to you.`, j.id);
      alertRep(j, `Supply ${sp.ref} for “${j.title}” is complete.`);
      return;
    }
    const need = supplyNeed(sp);
    const anyNeed = Object.values(need).some((q) => q > 0);
    sp.status = sp.plan ? 'approval' : anyNeed ? 'sourcing' : sp.orders.some((o) => o.status === 'dispatched') ? 'delivering' : 'ordering';
    j.status = sp.orders.some((o) => o.status === 'dispatched') ? 'materials_on_the_way' : 'awarded';
  };
  const withdrawVendorOffer = (sp: Supply, vendorId: string) => sp.offers.filter((o) => o.vendorId === vendorId && o.status === 'active').forEach((o) => (o.status = 'withdrawn'));
  const refundEscrow = (j: Job, label: string) => {
    credit(j.clientId, j.escrow, label, j.id);
    j.escrow = 0;
    j.clientFee = 0;
  };

  /** The client (or the auto-release timer) accepts a delivery: the vendor is paid for what arrived. */
  const receiveOrder = (j: Job, o: PurchaseOrder, received: Record<string, number>, by: string) => {
    const sp = supplyOf(j);
    if (o.status !== 'dispatched') fail('This delivery is not on its way yet.');
    let paid = o.deliveryFee;
    const short: string[] = [];
    for (const l of o.lines) {
      const max = l.confirmed ?? l.qty;
      const q = Math.round(received[l.lineId] ?? max);
      if (!(q >= 0 && q <= max)) fail(`Enter between 0 and ${max} for ${l.name}.`);
      l.received = q;
      paid += q * l.unitPrice;
      sp.lines.find((x) => x.id === l.lineId)!.delivered += q;
      if (q < max) short.push(`${max - q} ${l.name}`);
    }
    if (paid - o.deliveryFee <= 0) fail('Nothing received. If the delivery is wrong, refuse it instead.');
    o.status = 'received';
    o.paid = paid;
    j.escrow -= paid;
    credit(o.vendorId, paid, `Materials · ${o.ref} · ${j.title}`, j.id);
    txn(j.clientId, `Materials paid to ${name(o.vendorId)} (${o.ref})`, paid, 'out');
    const shortNote = short.length ? ` · short: ${short.join(', ')} (returned to sourcing)` : '';
    log(j, `${by === name(j.clientId) ? 'Client received' : 'Released automatically:'} ${o.ref} · ${formatNaira(paid)} paid to ${name(o.vendorId)}${shortNote}`, by, { client: `You received ${o.ref} · ${formatNaira(paid)} paid to the vendor${shortNote}`, artisan: `Client received ${o.ref}${shortNote}` });
    alert(o.vendorId, `${name(j.clientId)} received ${o.ref}. ${formatNaira(paid)} is on its way to ${bankOf(o.vendorId)}.${short.length ? ` Short: ${short.join(', ')}.` : ''}`, j.id);
    if (short.length) alertRep(j, `${o.ref} arrived short (${short.join(', ')}). Those items are back in sourcing for ${sp.ref}.`);
    syncSupply(j);
  };
  /** Job done (by the client, or the auto-release timer): the artisan is paid, Allyfe keeps its fees. */
  const releaseWork = (j: Job, by: string) => {
    const split = completionSplit(j);
    const a = s.users[j.artisanId!] as Artisan;
    credit(a.id, split.artisan, `Service fee · ${j.title} (after ${split.rate} Allyfe fee)`, j.id);
    credit(ALLYFE_ACCOUNT, split.platform, `${split.rate} fee · ${j.tier} job ${j.ref}`);
    if (j.clientFee) credit(ALLYFE_ACCOUNT, j.clientFee, `Client service fee · ${j.tier} job ${j.ref}`);
    if (a.role === 'artisan') a.jobsDone += 1;
    txn(j.clientId, `Workmanship released · ${j.title}`, split.serviceFee, 'out');
    j.escrow = 0;
    j.clientFee = 0;
    j.status = 'completed';
    log(j, by === name(j.clientId) ? 'Job done · artisan paid' : 'Released automatically · artisan paid', by);
    alert(a.id, `${by === name(j.clientId) ? `${name(j.clientId)} confirmed the work` : `“${j.title}” was released automatically`}. ${formatNaira(split.artisan)} is on its way to ${bankOf(a.id)} (${formatNaira(split.serviceFee)} service fee minus the ${split.rate} Allyfe fee).`, j.id);
  };

  switch (action.type) {
    case 'signIn':
      if (!s.users[action.userId]) fail('Account not found.');
      s.sessionUserId = action.userId;
      break;
    case 'signOut':
      s.sessionUserId = null;
      break;
    case 'registerUser': {
      const phone = normalizePhone(action.phone) || fail('Enter a valid Nigerian mobile number.');
      if (Object.values(s.users).some((u) => normalizePhone(u.phone) === phone)) fail('This number already has an Allyfe account. Sign in instead.');
      const p = action.profile;
      const name = p.name.trim().replace(/\s+/g, ' ');
      if (name.length < 3) fail(p.role === 'vendor' ? "Enter your shop's name." : 'Enter your full name.');
      if (!CITIES.includes(p.city)) fail('Choose your city.');
      if (!p.area.trim()) fail('Enter your area or estate, e.g. GRA Phase 2.');
      const base = { name, phone: displayPhone(phone), city: p.city, area: `${p.area.trim()}, ${p.city}`, avatar: avatarFor(name, p.photo) };
      const names = p.role === 'vendor' ? [name, p.ownerName] : p.role === 'artisan' ? [name, p.teamName] : [name];
      const checkBank = (b: BankDetails) => bankCheck(b, names);
      const none = { status: 'none' as const, files: {} };
      let user: User;
      if (p.role === 'client') {
        user = { id: 'c-' + id('u'), role: 'client', ...base, bank: '' } satisfies Client;
      } else if (p.role === 'artisan') {
        if (!CATEGORIES.includes(p.trade)) fail('Choose your main job role.');
        const cats = [...new Set([p.trade, ...p.categories.filter((c) => CATEGORIES.includes(c))])];
        const allowed = new Set(JOB_ROLES.filter((r) => cats.includes(r.role)).flatMap((r) => r.specialisations));
        const specs = [...new Set(p.specialisations ?? [])].filter((x) => allowed.has(x));
        if (!(p.years >= 0 && p.years <= 60)) fail('Enter your years of experience.');
        const members = p.teamMembers.map((m) => m.trim()).filter(Boolean);
        if (p.kind === 'team' && !p.teamName.trim()) fail('Give your team a name.');
        if (p.kind === 'team' && members.length < 2) fail('A team needs at least 2 members.');
        user = {
          id: 'a-' + id('u'), role: 'artisan', ...base, trade: p.trade, categories: cats, specialisations: specs, rating: 0, ratingCount: 0, jobsDone: 0,
          years: Math.round(p.years), bio: p.bio.trim(), work: [], ...checkBank(p.bank), verification: none,
          kind: p.kind, teamName: p.kind === 'team' ? p.teamName.trim() : undefined, teamMembers: p.kind === 'team' ? members : [], apprentices: [],
        } satisfies Artisan;
      } else {
        if (!p.market.trim()) fail('Enter the market or street where your shop is.');
        if (p.ownerName.trim().length < 3) fail("Enter the owner's full name.");
        if (!p.categories.length || !p.categories.every((c) => CATEGORIES.includes(c))) fail('Choose at least one kind of material you sell.');
        if (p.categories.some(workmanshipOnly)) fail('Cleaning and lifestyle essentials have no materials to supply. Choose the materials you sell.');
        user = {
          id: 'v-' + id('u'), role: 'vendor', ...base, market: p.market.trim(), ownerName: p.ownerName.trim(), categories: p.categories,
          ...checkBank(p.bank), verification: none,
        } satisfies Vendor;
      }
      s.users[user.id] = user;
      s.wallets[user.id] = 0;
      s.sessionUserId = user.id;
      alert(user.id, user.role === 'client' ? 'Welcome to Allyfe! Post your first job to get quotations.' : 'Welcome to Allyfe! Verify your account so you can start getting work.');
      break;
    }
    case 'toggleFavourite': {
      const u = me();
      const fav = (s.favourites[u.id] ??= []);
      const i = fav.indexOf(action.artisanId);
      if (i >= 0) fav.splice(i, 1);
      else fav.push(action.artisanId);
      break;
    }
    case 'withdraw': {
      // Only for balances left from before Allyfe stopped keeping wallets: paid out in full.
      const u = me();
      const bal = s.wallets[u.id] ?? 0;
      if (!(bal > 0)) fail('You have no balance with Allyfe. Payments go straight to your bank.');
      s.wallets[u.id] = 0;
      txn(u.id, 'Old Allyfe balance paid out', bal, 'out');
      sendOut(u.id, bal, 'Old Allyfe balance', u.role === 'client' ? 'refund' : 'payout');
      break;
    }
    case 'setPayoutAccount': {
      const u = me();
      if (u.role === 'client' || u.role === 'admin') fail('Clients are refunded to the card or account they paid with.');
      const names = u.role === 'vendor' ? [u.name, u.ownerName] : u.role === 'artisan' ? [u.name, u.teamName] : [u.name];
      const { bank, payoutTo } = bankCheck(action.bank, names);
      u.bank = bank;
      u.payoutTo = payoutTo;
      // Payouts that failed for want of a working account go again to the new one.
      const again = (s.payouts ?? []).filter((x) => x.userId === u.id && x.status === 'failed');
      again.forEach((x) => Object.assign(x, { status: 'processing', to: bank, attempts: x.attempts + 1, reason: undefined, providerRef: undefined }));
      alert(u.id, `Payouts now go to ${bank} (${payoutTo.accountName}).${again.length ? ` ${again.length} failed payout${again.length > 1 ? 's are' : ' is'} being sent again.` : ''}`);
      break;
    }
    case 'retryPayout': {
      meAs('admin');
      const x = payout(action.payoutId);
      if (x.status !== 'failed') fail('Only failed payouts can be sent again.');
      x.status = 'processing';
      x.attempts += 1;
      x.reason = undefined;
      x.providerRef = undefined;
      x.to = x.kind === 'refund' ? x.to : bankOf(x.userId);
      break;
    }
    case 'settlePayout': {
      system();
      const x = payout(action.payoutId);
      if (x.status !== 'processing') break;
      if (action.ok) {
        x.status = 'sent';
        x.sentAt = now;
      } else {
        x.status = 'failed';
        x.reason = (action.reason ?? 'The bank did not accept it.').slice(0, 200);
        alert(x.userId, x.kind === 'refund' ? `Your refund ${x.ref} of ${formatNaira(x.amount)} didn't go through: ${x.reason} Allyfe will contact you.` : `Your payout ${x.ref} of ${formatNaira(x.amount)} didn't go through: ${x.reason} Check your bank account in Payments.`, x.jobId);
        admins().forEach((ad) => alert(ad.id, `${x.kind === 'refund' ? 'Refund' : 'Payout'} ${x.ref} to ${name(x.userId)} (${formatNaira(x.amount)}) failed: ${x.reason}`, x.jobId));
      }
      break;
    }
    case 'autoRelease': {
      system();
      for (const j of s.jobs) {
        for (const o of j.supply?.orders ?? [])
          if (o.status === 'dispatched' && o.dispatchedAt && now >= autoReleaseAt(o.dispatchedAt)) {
            receiveOrder(j, o, {}, 'Allyfe (no reply in 3 days)');
            alert(j.clientId, `You didn't confirm or refuse ${o.ref} within 3 days, so Allyfe paid the vendor for everything delivered. If something is wrong, contact Allyfe help.`, j.id);
          }
        if (j.status === 'awaiting_client' && j.awaitingSince && now >= autoReleaseAt(j.awaitingSince)) {
          releaseWork(j, 'Allyfe (no reply in 3 days)');
          alert(j.clientId, `You didn't tap Job done or raise a concern on “${j.title}” within 3 days, so Allyfe paid ${name(j.artisanId!)}. If something is wrong, contact Allyfe help.`, j.id);
        }
      }
      break;
    }

    /* ---------- posting & bidding ---------- */
    case 'postJob': {
      const c = meAs('client');
      const d = action.draft;
      if (!CATEGORIES.includes(d.category)) fail('Choose the kind of job.');
      if (!tiersFor(d.category).includes(d.tier)) fail(`${serviceName(d.category)} jobs are Basic or Pro. Premium is for building work that a supervisor inspects.`);
      if (!d.title.trim()) fail('Add a short job title so artisans know what you need.');
      if (d.voiceNote !== undefined && !isAudio(d.voiceNote)) fail('That voice note could not be used. Record it again.');
      if (!d.voiceNote && d.desc.trim().length < MIN_DESCRIPTION) fail(`Describe the job in more detail (at least ${MIN_DESCRIPTION} characters): sizes, quantities, what is broken and what you want.`);
      if (!d.addr.trim()) fail('Add the address where the work will happen.');
      if (d.geo && !validGeo(d.geo)) fail('That location could not be used. Make sure you are at the job site in Nigeria and try again.');
      if (!d.preferredDays.length) fail('Pick at least one day for the work.');
      const earliest = earliestWorkDay(now);
      if (d.preferredDays.some((x) => x < earliest)) fail('Work can only be booked at least 24 hours after you post, so vendors can buy and deliver the materials.');
      if (!d.honest) fail('Tick the box to confirm your description is truthful.');
      const j: Job = {
        id: id('j'), ref: CITY_CODE[c.city] + '-' + (4200 + s.seq), clientId: c.id, city: c.city, title: d.title.trim(), desc: d.desc.trim(), addr: d.addr.trim(), category: d.category, tier: d.tier,
        preferredDays: d.preferredDays.slice().sort(), media: d.media, ...(d.voiceNote ? { voiceNote: d.voiceNote } : {}), status: 'open', bids: [], invitedArtisanId: d.invitedArtisanId,
        ...(d.specialisation && JOB_ROLES.find((r) => r.role === d.category)?.specialisations.includes(d.specialisation) ? { specialisation: d.specialisation } : {}),
        escrow: 0, deliveredMaterials: [], noShows: [], history: [], createdAt: now,
        ...(d.geo ? { geo: { lat: +d.geo.lat.toFixed(6), lng: +d.geo.lng.toFixed(6), accuracy: Math.round(d.geo.accuracy), at: d.geo.at } } : {}),
      };
      log(j, 'Job posted', c.name);
      s.jobs.unshift(j);
      const targets = d.invitedArtisanId ? [d.invitedArtisanId] : artisansFor(j).map((a) => a.id);
      targets.forEach((aid) => alert(aid, d.invitedArtisanId ? `${c.name} wants you for “${j.title}”. Send your quotation.` : `New ${serviceName(d.category).toLowerCase()} job in ${c.city}: “${j.title}”. Read it and send your quotation.`, j.id));
      break;
    }
    case 'postMaterials': {
      const c = meAs('client');
      const d = action.draft;
      if (!d.title.trim()) fail('Add a short title, e.g. “Cement and blocks for my fence”.');
      if (d.voiceNote !== undefined && !isAudio(d.voiceNote)) fail('That voice note could not be used. Record it again.');
      if (!d.addr.trim()) fail('Add the delivery address.');
      if (d.geo && !validGeo(d.geo)) fail('That location could not be used. Make sure you are at the delivery address in Nigeria and try again.');
      const lines = d.lines.map((l) => ({ name: l.name.trim().slice(0, 80), qty: Math.round(l.qty), unit: (l.unit.trim() || 'piece').slice(0, 20), spec: (l.spec ?? '').trim().slice(0, 160) })).filter((l) => l.name);
      if (!lines.length) fail('Add at least one item you want to buy.');
      if (lines.length > 30) fail('Add up to 30 items per order.');
      const bad = lines.find((l) => !(l.qty >= 1 && l.qty <= 100000));
      if (bad) fail(`Enter how many ${bad.unit}s of ${bad.name} you need.`);
      let vendor: Vendor | undefined;
      if (d.vendorId) {
        const v = s.users[d.vendorId];
        if (v?.role !== 'vendor' || v.deletedAt || v.verification.status !== 'verified') fail('That vendor is not taking orders on Allyfe right now.');
        vendor = v as Vendor;
      }
      const withRep = !vendor && !!d.withRep;
      const jid = id('j');
      const ref = CITY_CODE[c.city] + '-' + (4200 + s.seq);
      const supplyId = id('s');
      const rep = withRep ? pickRep(c.city) : undefined;
      const j: Job = {
        id: jid, ref, clientId: c.id, city: c.city, title: d.title.trim().slice(0, 80), desc: d.desc.trim().slice(0, 1000), addr: d.addr.trim(), category: 'Builder', tier: 'Basic',
        preferredDays: [], media: d.media.slice(0, 10), ...(d.voiceNote ? { voiceNote: d.voiceNote } : {}), status: 'awarded', bids: [],
        materials: { withRep, ...(vendor ? { vendorId: vendor.id } : {}), ...(vendor && d.postId ? { postId: d.postId } : {}) },
        escrow: 0, deliveredMaterials: [], noShows: [], history: [], createdAt: now,
        ...(d.geo ? { geo: { lat: +d.geo.lat.toFixed(6), lng: +d.geo.lng.toFixed(6), accuracy: Math.round(d.geo.accuracy), at: d.geo.at } } : {}),
        supply: {
          id: supplyId, ref: 'MO-' + ref.replace(/^[A-Z]+-/, ''), repId: rep?.id, offers: [], orders: [], status: 'sourcing', at: now, messages: [],
          lines: lines.map((l, i) => ({ id: `${supplyId}-L${i + 1}`, key: 'custom', name: l.name, unit: l.unit, spec: l.spec, qty: l.qty, delivered: 0 })),
        },
      };
      log(j, vendor ? `Materials order sent to ${vendor.name}` : `Materials order posted${withRep ? ` · Allyfe representative${rep ? ` ${rep.name}` : ''} finds the best price` : ' · client compares the vendors'}`, c.name);
      s.jobs.unshift(j);
      const sp = j.supply!;
      const vendors = vendor ? [vendor] : vendorsFor(j);
      vendors.forEach((v) =>
        alert(v.id, vendor ? `${c.name} wants to buy from you: ${lines.length} item${lines.length > 1 ? 's' : ''} (“${j.title}”), delivery to ${c.area && !c.area.includes(c.city) ? c.area + ', ' + c.city : c.area || c.city}. Send your price and delivery fee.` : `New materials order ${sp.ref} from ${c.city}: ${lines.length} item${lines.length > 1 ? 's' : ''} (“${j.title}”). Send your prices and delivery fee.`, j.id),
      );
      if (rep) alert(rep.id, `New materials order ${sp.ref} (“${j.title}”). Vendors are pricing it; send ${c.name} the best price and quality.`, j.id);
      break;
    }
    case 'cancelJob': {
      const j = job(action.jobId);
      const c = ownClient(j);
      if (j.materials) {
        const sp = supplyOf(j);
        if (sp.orders.some((o) => o.status !== 'cancelled' && o.status !== 'declined')) fail('Some materials are already ordered. Contact Allyfe help to cancel the rest.');
        if (!['awarded'].includes(j.status)) fail('This order has moved on. Refresh to see its latest status.');
        if (j.escrow) refundEscrow(j, `Refund · ${j.title}`);
        sp.status = 'cancelled';
        sp.plan = undefined;
        j.status = 'cancelled';
        log(j, 'Materials order cancelled by client', c.name);
        new Set(sp.offers.filter((o) => o.status === 'active').map((o) => o.vendorId)).forEach((v) => alert(v, `${c.name} cancelled materials order ${sp.ref} (“${j.title}”).`, j.id));
        sp.offers.forEach((o) => (o.status = 'withdrawn'));
        alertRep(j, `${c.name} cancelled materials order ${sp.ref}.`);
        break;
      }
      expect(j, 'open');
      if (j.escrow) refundEscrow(j, `Refund · ${j.title}`);
      j.status = 'cancelled';
      log(j, 'Cancelled by client', c.name);
      j.bids.forEach((b) => b.status === 'pending' && alert(b.artisanId, `${c.name} cancelled “${j.title}”.`, j.id));
      break;
    }
    case 'submitBid': {
      const a = meAs('artisan');
      const j = job(action.jobId);
      expect(j, 'open');
      if (a.verification.status !== 'verified') fail('Finish verification before bidding on jobs.');
      if (j.invitedArtisanId && j.invitedArtisanId !== a.id) fail('This job was sent to a specific artisan.');
      if (j.noShows.some((x) => x.artisanId === a.id)) fail('You missed this job before, so you cannot bid on it again.');
      if (!artisanQualifies(a, j)) fail(a.city !== j.city ? `This job is in ${j.city}. You can only bid in ${a.city}.` : `${j.tier} jobs need a rating of 4.7★ or more.`);
      if (j.bids.some((b) => b.artisanId === a.id && b.status === 'pending')) fail('You have already bid on this job.');
      const current = busyWith(s.jobs, a.id);
      if (current && j.invitedArtisanId !== a.id) fail(`Finish “${current.title}” first. New jobs open up again when it's done; clients who ask for you directly can still get a quotation.`);
      const b = action.bid;
      const days = b.days === undefined ? undefined : Math.round(b.days);
      if (days !== undefined && !(days >= 1 && days <= MAX_WORK_DAYS)) fail(`Enter how many days the work takes: 1 to ${MAX_WORK_DAYS}.`);
      if (workmanshipOnly(j.category) && b.lines.length) fail(`${serviceName(j.category)} quotations are workmanship only: you bring your own supplies.`);
      const lines: QuoteLine[] = b.lines.map((l) => {
        const qty = Math.round(l.qty);
        if (!(qty >= 1 && qty <= 9999)) fail('Each material needs a quantity of at least 1.');
        if (l.key.startsWith('custom:')) {
          if (!l.name.trim()) fail('Give each extra material a name.');
          return { key: customKey(l.name), name: l.name.trim(), unit: l.unit.trim() || 'item', unitPrice: 0, qty, ...(l.spec?.trim() ? { spec: l.spec.trim().slice(0, 120) } : {}) };
        }
        const item = catalogItem(j.category, l.key) || fail('One of the materials is not on the list for this job type.');
        return { key: item.key, name: item.name, unit: item.unit, unitPrice: 0, qty, ...(l.spec?.trim() ? { spec: l.spec.trim().slice(0, 120) } : {}) };
      });
      if (!(b.serviceFee > 0)) fail('Set your service fee.');
      if (typeof b.day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(b.day)) fail('Pick a day for the work.');
      if (b.day < today) fail('That day has passed. Pick another.');
      // Busy on all the client's days: the artisan may suggest another, with the same 24-hour notice a new job gets.
      const newDay = !j.preferredDays.includes(b.day);
      if (newDay) checkNewDay(b.day);
      j.bids.push({ id: id('b'), artisanId: a.id, lines, serviceFee: Math.round(b.serviceFee), day: b.day, ...(newDay ? { newDay: true } : {}), message: b.message.trim(), ...(days ? { days } : {}), status: 'pending', at: now });
      alert(j.clientId, `${a.name} sent a quotation for “${j.title}”: ${formatNaira(b.serviceFee)} workmanship${lines.length ? ` and ${lines.length} material${lines.length > 1 ? 's' : ''} for market vendors to price` : ''}${days ? `, ${days} day${days > 1 ? 's' : ''} of work` : ''}.${newDay ? ` They are busy on your days and suggest ${b.day} instead.` : ''}`, j.id);
      break;
    }
    case 'askDay': {
      const j = job(action.jobId);
      const c = ownClient(j);
      expect(j, 'open');
      const b = j.bids.find((x) => x.id === action.bidId) || fail('That bid was withdrawn.');
      if (b.status !== 'pending') fail('That bid is no longer available.');
      const day = checkNewDay(action.day);
      if (day === b.day) fail(`${first(b.artisanId)} already offers that day.`);
      b.askedDay = day;
      alert(b.artisanId, `${c.name} asks if you can do “${j.title}” on ${day} instead of ${b.day}. Agree, suggest another day, or keep yours.`, j.id);
      break;
    }
    case 'answerDay': {
      const a = meAs('artisan');
      const j = job(action.jobId);
      expect(j, 'open');
      const b = j.bids.find((x) => x.id === action.bidId && x.artisanId === a.id) || fail('That bid was withdrawn.');
      if (b.status !== 'pending') fail('That bid is no longer available.');
      const asked = b.askedDay || fail('The client is not asking for another day.');
      if (action.answer === 'agree') {
        if (asked < earliestWorkDay(now)) fail('That day is now less than 24 hours away. Suggest another day.');
        b.day = asked;
        delete b.newDay;
        alert(j.clientId, `${a.name} can do “${j.title}” on ${asked}. Accept the quotation to book it.`, j.id);
      } else if (action.answer === 'other') {
        const day = checkNewDay(action.day);
        b.day = day;
        if (j.preferredDays.includes(day)) delete b.newDay;
        else b.newDay = true;
        alert(j.clientId, `${a.name} can't do ${asked} for “${j.title}” and suggests ${day} instead.`, j.id);
      } else if (action.answer === 'keep') {
        alert(j.clientId, `${a.name} can't do ${asked} for “${j.title}” and keeps ${b.day}. Accept the quotation or choose another artisan.`, j.id);
      } else fail('Bad request.');
      delete b.askedDay;
      break;
    }
    case 'acceptBid': {
      const j = job(action.jobId);
      const c = ownClient(j);
      expect(j, 'open');
      const b = j.bids.find((x) => x.id === action.bidId) || fail('That bid was withdrawn.');
      if (b.status !== 'pending') fail('That bid is no longer available.');
      if (b.day < today) fail('The day in this bid has passed. Ask for a new bid.');
      const elsewhere = busyWith(s.jobs, b.artisanId);
      if (elsewhere && j.invitedArtisanId !== b.artisanId) fail(`${first(b.artisanId)} has since started another job and can't take this one now. Choose another quotation.`);
      // Accepting books the day in the quotation; any day the client asked for and got no answer to is dropped.
      delete b.askedDay;
      const charge = bidCharge(j, b);
      if (charge.due > 0) pay(c.id, charge.due, `Paid into Allyfe · ${j.title}`);
      if (charge.due < 0) credit(c.id, -charge.due, `Difference returned · ${j.title}`, j.id);
      j.escrow += charge.due;
      if (charge.fee) j.clientFee = (j.clientFee ?? 0) + charge.fee;
      j.serviceFee = b.serviceFee;
      j.artisanId = b.artisanId;
      j.acceptedBidId = b.id;
      j.scheduledDay = b.day;
      // The artisan now concentrates on this job: their quotations on other open jobs are withdrawn,
      // except where a client asked for them personally.
      for (const other of s.jobs) {
        if (other.id === j.id || other.status !== 'open' || other.invitedArtisanId === b.artisanId) continue;
        const ob = other.bids.find((x) => x.artisanId === b.artisanId && x.status === 'pending');
        if (!ob) continue;
        ob.status = 'declined';
        alert(other.clientId, `${name(b.artisanId)} took another job, so their quotation for “${other.title}” was withdrawn. You can accept another quotation.`, other.id);
        alert(b.artisanId, `Your quotation for “${other.title}” was withdrawn so you can concentrate on “${j.title}”. New jobs show again when it's done.`, other.id);
      }
      j.bids.forEach((x) => {
        if (x.id === b.id) x.status = 'accepted';
        else if (x.status === 'pending') {
          x.status = 'declined';
          alert(x.artisanId, `${c.name} chose another artisan for “${j.title}”.`, j.id);
        }
      });
      log(j, `Accepted ${name(b.artisanId)}'s quotation · ${formatNaira(b.serviceFee)} workmanship${charge.payNow ? ` · ${formatNaira(charge.due)} paid into Allyfe (incl. Allyfe service fee)` : ' · materials to be priced by market vendors'}`, c.name, {
        artisan: `Accepted ${name(b.artisanId)}'s quotation · ${formatNaira(b.serviceFee)} workmanship`,
      });
      if (charge.billable.length && !workmanshipOnly(j.category)) {
        const supplyId = id('s');
        const rep = pickRep(j.city);
        j.supply = {
          id: supplyId, ref: 'SR-' + j.ref.replace(/^[A-Z]+-/, ''), repId: rep?.id, offers: [], orders: [], status: 'sourcing', at: now,
          messages: [],
          lines: charge.billable.map((l, i) => ({ id: `${supplyId}-L${i + 1}`, key: l.key, name: l.name, unit: l.unit, spec: l.spec ?? '', qty: l.qty, delivered: 0 })),
        };
        j.status = 'awarded';
        log(j, `Allyfe Supply request ${j.supply.ref} created: ${j.supply.lines.length} material line${j.supply.lines.length > 1 ? 's' : ''}${rep ? ` · coordinated by ${rep.name}` : ''}`, 'Allyfe Supply');
        vendorsFor(j).forEach((v) => alert(v.id, `New supply request in ${j.city}: ${j.supply!.lines.length} items for “${j.title}”. Add your unit prices for what you have in stock.`, j.id));
        if (rep) alert(rep.id, `New supply request ${j.supply.ref} for “${j.title}”. Vendors have been asked to price ${j.supply.lines.length} items.`, j.id);
        alert(c.id, `Market vendors are now pricing the materials for “${j.title}”. ${rep ? rep.name + ', your Allyfe representative,' : 'Your Allyfe representative'} will send you the best quotation to pay.`, j.id);
        alert(b.artisanId, `${c.name} accepted your quotation for “${j.title}”. Allyfe Supply is sourcing the materials; you start on ${b.day}.`, j.id);
      } else {
        j.supply = undefined;
        j.status = 'ready';
        // No materials to buy: straight from the paid workmanship to the start day.
        const onSite = j.deliveredMaterials.length > 0;
        log(j, onSite ? 'All materials already at the client’s home · ready to start' : 'No materials to buy · ready to start', 'Allyfe');
        alert(b.artisanId, `${c.name} accepted your quotation for “${j.title}” and paid the workmanship into Allyfe. ${onSite ? 'Materials are already on site. ' : ''}Start on ${b.day}. Address: ${j.addr}.`, j.id);
      }
      break;
    }

    /* ---------- Allyfe Supply ---------- */
    case 'submitOffer': {
      const v = meAs('vendor');
      const j = job(action.jobId);
      expect(j, 'awarded', 'materials_on_the_way');
      const sp = supplyOf(j);
      if (v.verification.status !== 'verified') fail('Finish verification before sending offers.');
      if (!vendorServes(v, j)) fail(j.materials ? 'This order was sent to another vendor.' : v.city !== j.city ? `This request is in ${j.city}. You supply ${v.city}.` : `You don't sell ${serviceName(j.category).toLowerCase()} materials. Add it to your profile first.`);
      if (sp.plan?.allocations.some((a) => a.vendorId === v.id)) fail('Your current offer is in a plan waiting for approval. You can change it if the plan is not approved.');
      const need = supplyNeed(sp);
      const items: OfferItem[] = [];
      for (const it of action.items) {
        const line = sp.lines.find((l) => l.id === it.lineId) || fail('One of the items is not on this request.');
        const qty = Math.round(it.qty);
        if (!(qty >= 1)) continue;
        if (!need[line.id]) fail(`${line.name} is already sourced.`);
        if (qty > need[line.id]) fail(`Only ${need[line.id]} ${line.unit}${need[line.id] > 1 ? 's' : ''} of ${line.name} are still needed.`);
        if (!(it.unitPrice > 0)) fail(`Add your price for ${line.name}.`);
        const substitute = it.substitute?.trim().slice(0, 120);
        if (items.some((x) => x.lineId === line.id)) fail(`${line.name} is listed twice.`);
        items.push({ lineId: line.id, qty, unitPrice: Math.round(it.unitPrice), ...(substitute ? { substitute } : {}) });
      }
      if (!items.length) fail('Offer at least one item: tick it and add a quantity and price.');
      if (!(action.deliveryDays >= 0 && action.deliveryDays <= 14)) fail(j.materials ? 'Delivery must be within 14 days.' : 'Stock must be ready for pickup within 14 days.');
      const deliveryFee = j.materials ? Math.round(action.deliveryFee ?? -1) : 0;
      if (j.materials && !(deliveryFee >= 0 && deliveryFee <= 2_000_000)) fail(`Add your delivery fee to ${j.city} (0 if delivery is free).`);
      withdrawVendorOffer(sp, v.id);
      sp.offers.push({ id: id('of'), vendorId: v.id, items, deliveryFee, deliveryDays: Math.round(action.deliveryDays), note: action.note.trim().slice(0, 300), status: 'active', at: now });
      const full = items.length === Object.values(need).filter((q) => q > 0).length && items.every((i) => i.qty === need[i.lineId]);
      log(j, `${v.name} offered ${full ? 'the full list' : `${items.length} of ${sp.lines.length} items`}`, v.name, { client: null, artisan: null });
      alertRep(j, `${v.name} sent a ${full ? 'full' : 'partial'} offer for ${sp.ref} (“${j.title}”).`);
      if (j.materials && !j.materials.withRep) alert(j.clientId, `${v.name} sent a price for “${j.title}”: ${formatNaira(offerTotal(items, deliveryFee))} with delivery. Compare and buy in the app.`, j.id);
      break;
    }
    case 'withdrawOffer': {
      const v = meAs('vendor');
      const sp = supplyOf(job(action.jobId));
      if (sp.plan?.allocations.some((a) => a.vendorId === v.id)) fail('Your offer is in a plan waiting for approval.');
      if (!sp.offers.some((o) => o.vendorId === v.id && o.status === 'active')) fail('You have no active offer here.');
      withdrawVendorOffer(sp, v.id);
      break;
    }
    case 'recommendPlan': {
      const j = job(action.jobId);
      const r = repFor(j);
      expect(j, 'awarded', 'materials_on_the_way');
      const sp = supplyOf(j);
      if (sp.plan) fail('A quotation is already with the client.');
      let opt;
      if (action.kind === 'combined') {
        // The representative chooses which vendors to combine; Allyfe never combines automatically.
        const picked = [...new Set(action.vendorIds ?? [])];
        if (picked.length < 2) fail('Pick at least two vendors to combine.');
        const gone = picked.find((v) => !sp.offers.some((o) => o.vendorId === v && o.status === 'active'));
        if (gone) fail(`${name(gone)} no longer has an offer on this request.`);
        opt = combineOffers(sp, picked) || fail('That combination is no longer available. Refresh the comparison.');
        const unused = picked.filter((v) => !opt!.vendorIds.includes(v));
        if (unused.length) fail(`${unused.map(name).join(' and ')} ${unused.length > 1 ? 'are' : 'is'} not needed in this combination: the others cover it more cheaply. Untick ${unused.length > 1 ? 'them' : 'it'}.`);
      } else {
        opt = compareOffers(sp).find((o) => o.vendorId === action.vendorId) || fail('That option is no longer available. Refresh the comparison.');
      }
      // Substitutes on a job need the artisan's check; on a materials-only order the client decides.
      const needsArtisan = opt.substitutions > 0 && !j.materials;
      // Materials-only orders: the vendors deliver, for the fee in their offers.
      const delivery = j.materials ? opt.delivery : Math.round(action.deliveryFee ?? 0);
      if (!(delivery >= 0 && delivery <= 500000)) fail('Enter the delivery fee (0 if Allyfe delivers free).');
      const total = opt.materials + delivery;
      const charge = planCharge(j, total);
      const plan = (sp.plan = {
        kind: opt.kind, allocations: opt.allocations, materials: opt.materials, delivery, total, due: charge.due, allyfeFee: charge.fee,
        substitutions: opt.substitutions, needsArtisan, recommendedAt: now,
      });
      syncSupply(j);
      const who = opt.vendorIds.map(name).join(' + ');
      log(j, `${r.name} picked ${opt.kind === 'single' ? 'one vendor' : 'a combination of vendors'} (${who}): materials ${formatNaira(opt.materials)} + delivery ${formatNaira(delivery)}${opt.complete ? '' : ' · partial, the rest stays in sourcing'}`, r.name, {
        client: `${r.name} sent the materials quotation: ${formatNaira(plan.due)} to pay`,
        artisan: `${r.name} sent the materials quotation to the client`,
      });
      if (needsArtisan && j.artisanId) {
        const subs = opt.allocations.filter((a) => a.substitute).map((a) => `${a.substitute} instead of ${sp.lines.find((l) => l.id === a.lineId)!.name}`);
        alert(j.artisanId!, `Substitute in the vendor list for “${j.title}”: ${subs.join('; ')}. Please check it is technically suitable.`, j.id);
      }
      alert(j.clientId, `${r.name} sent the materials quotation for “${j.title}”: pay ${formatNaira(plan.due)} to start delivery.${needsArtisan ? ' It includes a substitute; the artisan has been asked to check it, or you can approve it yourself.' : ''}`, j.id);
      break;
    }
    case 'withdrawPlan': {
      const j = job(action.jobId);
      const r = repFor(j);
      const sp = supplyOf(j);
      if (!sp.plan) fail('There is no quotation to withdraw.');
      sp.plan = undefined;
      syncSupply(j);
      log(j, 'Materials quotation withdrawn', r.name);
      break;
    }
    case 'artisanReviewSupply': {
      const j = job(action.jobId);
      const a = assignedArtisan(j);
      const sp = supplyOf(j);
      const plan = sp.plan || fail('There is no materials plan to review.');
      if (!plan.needsArtisan) fail('This plan has no substitutes to check.');
      if (plan.artisanOkAt) fail('You have already confirmed this plan.');
      if (!action.ok) {
        if (!action.note.trim()) fail('Tell the representative what is wrong with the materials.');
        sp.plan = undefined;
        syncSupply(j);
        log(j, `Artisan rejected the substitutes: ${action.note.trim()}`, a.name);
        alertRep(j, `${a.name} rejected the substitutes for ${sp.ref}: “${action.note.trim()}”. Please re-source.`);
        break;
      }
      plan.artisanOkAt = now;
      log(j, 'Artisan confirmed the substitutes are technically suitable', a.name);
      alert(j.clientId, `The materials quotation for “${j.title}” is ready. Pay ${formatNaira(plan.due)} to start delivery.`, j.id);
      alertRep(j, `${a.name} confirmed the substitutes for ${sp.ref}. The quotation is with the client.`);
      break;
    }
    case 'buyOffer':
    case 'clientReviewSupply': {
      const j = job(action.jobId);
      const c = ownClient(j);
      const sp = supplyOf(j);
      if (action.type === 'buyOffer') {
        if (!j.materials || j.materials.withRep) fail('Your Allyfe representative sends you the best offer to pay.');
        expect(j, 'awarded', 'materials_on_the_way');
        const opt = vendorOption(sp, action.vendorId) || fail(`${name(action.vendorId)} no longer has an offer here.`);
        const charge = planCharge(j, opt.total);
        sp.plan = { kind: 'single', allocations: opt.allocations, materials: opt.materials, delivery: opt.delivery, total: opt.total, due: charge.due, allyfeFee: charge.fee, substitutions: opt.substitutions, needsArtisan: false, recommendedAt: now };
      }
      const okAction = action.type === 'buyOffer' ? { ok: true, note: '', override: false } : action;
      const plan = sp.plan || fail('There is no materials quotation to approve.');
      if (okAction.ok && plan.needsArtisan && !plan.artisanOkAt && !okAction.override) fail('The artisan has to confirm the substitutes first, or approve them yourself.');
      if (!okAction.ok) {
        sp.plan = undefined;
        syncSupply(j);
        log(j, `Client declined the materials quotation${okAction.note.trim() ? `: ${okAction.note.trim()}` : ''}`, c.name);
        alertRep(j, `${c.name} declined the quotation for ${sp.ref}${okAction.note.trim() ? `: “${okAction.note.trim()}”` : ''}. Please look for another option.`);
        break;
      }
      // Re-check nothing is allocated twice and every offer still stands, before taking money.
      const need = supplyNeed(sp);
      const usedFromOffer = new Map<string, number>();
      for (const al of plan.allocations) {
        const offer = sp.offers.find((o) => o.id === al.offerId && o.status === 'active') || fail('A vendor withdrew their offer. Your representative will send a new quotation.');
        const it = offer.items.find((i) => i.lineId === al.lineId)!;
        const k = offer.id + '|' + al.lineId;
        usedFromOffer.set(k, (usedFromOffer.get(k) ?? 0) + al.qty);
        if ((usedFromOffer.get(k) ?? 0) > it.qty) fail('An allocation exceeds what the vendor offered.');
        need[al.lineId] -= al.qty;
        if (need[al.lineId] < 0) fail('An item would be allocated twice. Your representative will send a new quotation.');
      }
      const { due, fee } = planCharge(j, plan.total);
      if (due > 0) {
        pay(c.id, due, `Materials${j.escrow < (j.serviceFee ?? 0) ? ' and workmanship' : ''} paid into Allyfe · ${j.title}`);
        j.escrow += due;
        j.clientFee = (j.clientFee ?? 0) + fee;
      }
      plan.due = due;
      plan.allyfeFee = fee;
      plan.clientOkAt = now;
      if (!j.materials) sp.deliveryHeld = (sp.deliveryHeld ?? 0) + plan.delivery;
      if (plan.needsArtisan && !plan.artisanOkAt) {
        plan.clientOverrode = true;
        log(j, 'Client approved the substitutes without waiting for the artisan', c.name);
        alert(j.artisanId!, `${c.name} approved the substitute for “${j.title}” without waiting for your check. Please look at the materials when they arrive.`, j.id);
      }
      log(j, action.type === 'buyOffer' ? `Client bought from ${name(action.vendorId)} · ${formatNaira(due)} paid into Allyfe` : `Client approved the quotation and paid ${formatNaira(due)} into Allyfe`, c.name, { artisan: 'Client approved the materials quotation and paid' });
      // Payment made: one purchase order per vendor goes out straight away.
      const byVendor = new Map<string, PurchaseOrder['lines']>();
      for (const al of plan.allocations) {
        const line = sp.lines.find((l) => l.id === al.lineId)!;
        const list = byVendor.get(al.vendorId) ?? [];
        list.push({ lineId: al.lineId, name: al.substitute ? `${al.substitute} (instead of ${line.name})` : line.name, unit: line.unit, qty: al.qty, unitPrice: al.unitPrice, ...(al.substitute ? { substitute: al.substitute } : {}) });
        byVendor.set(al.vendorId, list);
      }
      for (const [vendorId, lines] of byVendor) {
        // Job supply: Allyfe collects from the vendor, who charges no delivery. Materials orders: the vendor delivers.
        const fee = j.materials ? (sp.offers.find((o) => o.vendorId === vendorId && o.status === 'active')?.deliveryFee ?? 0) : 0;
        const order: PurchaseOrder = { id: id('po'), ref: `PO-${sp.ref.replace('SR-', '')}-${sp.orders.length + 1}`, vendorId, lines, deliveryFee: fee, status: 'issued', at: now };
        sp.orders.push(order);
        // The offered stock now lives in the purchase order.
        withdrawVendorOffer(sp, vendorId);
        alert(vendorId, `Purchase order ${order.ref}: ${formatNaira(lines.reduce((t, l) => t + l.qty * l.unitPrice, 0) + fee)}. ${j.materials ? `Confirm your stock, then deliver to ${name(j.clientId)}: the address is in the order.` : 'Confirm your stock to reserve it; Allyfe will pick it up.'}`, j.id);
      }
      sp.plan = undefined;
      log(j, `${byVendor.size} purchase order${byVendor.size > 1 ? 's' : ''} issued by Allyfe Supply`, 'Allyfe Supply');
      syncSupply(j);
      alertRep(j, `${c.name} paid for ${sp.ref}. Purchase orders went to ${[...byVendor.keys()].map(name).join(' and ')}.`);
      // A materials order with everything bought: the other vendors' prices are no longer needed, and they are told.
      if (j.materials && !Object.values(supplyNeed(sp)).some((q) => q > 0))
        for (const o of sp.offers.filter((x) => x.status === 'active' && !byVendor.has(x.vendorId))) {
          o.status = 'withdrawn';
          alert(o.vendorId, `${c.name} bought “${j.title}” (${sp.ref}) from another vendor. Thanks for your price.`, j.id);
        }
      if (j.artisanId) alert(j.artisanId, `${c.name} paid for the materials for “${j.title}”. Delivery is being arranged.`, j.id);
      break;
    }
    case 'confirmPO': {
      const v = meAs('vendor');
      const j = job(action.jobId);
      const o = po(j, action.poId);
      if (o.vendorId !== v.id) fail('This purchase order is for another vendor.');
      if (o.status !== 'issued') fail('You have already answered this purchase order.');
      let total = 0;
      for (const l of o.lines) {
        const q = Math.round(action.confirmed[l.lineId] ?? l.qty);
        if (!(q >= 0 && q <= l.qty)) fail(`Confirm between 0 and ${l.qty} for ${l.name}.`);
        l.confirmed = q;
        total += q;
      }
      if (!total) fail('You confirmed nothing. Use Decline instead.');
      o.status = 'confirmed';
      const short = o.lines.filter((l) => (l.confirmed ?? 0) < l.qty);
      const shortText = short.length ? ` · ${short.map((l) => `${l.qty - (l.confirmed ?? 0)} ${l.name}`).join(', ')} returned to sourcing` : '';
      log(j, `${v.name} confirmed ${o.ref} · stock reserved${shortText}`, v.name, { client: `${o.ref} stock reserved${shortText}`, artisan: `${o.ref} stock reserved${shortText}` });
      if (short.length) alertRep(j, `${v.name} could only confirm part of ${o.ref}. ${short.length} item${short.length > 1 ? 's' : ''} returned to sourcing for ${supplyOf(j).ref}.`);
      syncSupply(j);
      break;
    }
    case 'declinePO': {
      const v = meAs('vendor');
      const j = job(action.jobId);
      const o = po(j, action.poId);
      if (o.vendorId !== v.id) fail('This purchase order is for another vendor.');
      if (o.status !== 'issued') fail('You have already answered this purchase order.');
      o.status = 'declined';
      log(j, `${v.name} declined ${o.ref}${action.note.trim() ? `: ${action.note.trim()}` : ''} · items returned to sourcing`, v.name, { client: `${o.ref} could not be supplied · being sourced again`, artisan: `${o.ref} could not be supplied · being sourced again` });
      alertRep(j, `${v.name} declined ${o.ref}. The items are back in sourcing for ${supplyOf(j).ref}.`);
      syncSupply(j);
      break;
    }
    case 'dispatchPO': {
      // Jobs: the representative arranges pickup from the vendor and delivery to site.
      // Materials-only orders: the vendor delivers (the representative may also record it).
      const j = job(action.jobId);
      const o = po(j, action.poId);
      const u = me();
      const r = j.materials && u.role === 'vendor' ? (o.vendorId === u.id ? u : fail('This purchase order is for another vendor.')) : repFor(j);
      if (o.status !== 'confirmed') fail('The vendor has to confirm the stock before it can be picked up.');
      if (!action.waybill.trim()) fail('Add the delivery details (rider, vehicle, phone, time) so the client knows what to expect.');
      o.status = 'dispatched';
      o.dispatchedAt = now;
      o.waybill = action.waybill.trim();
      log(j, `${o.ref} picked up from ${name(o.vendorId)} · ${o.waybill}`, r.name, { client: `${o.ref} on the way · ${o.waybill}`, artisan: `${o.ref} on the way to the client` });
      syncSupply(j);
      if (r.id !== o.vendorId) alert(o.vendorId, j.materials ? `Delivery of ${o.ref} recorded: ${o.waybill}.` : `Allyfe is collecting ${o.ref}: ${o.waybill}. Hand over the reserved stock.`, j.id);
      if (j.materials) alertRep(j, `${name(o.vendorId)} is delivering ${o.ref}: ${o.waybill}.`);
      alert(j.clientId, `Your materials for “${j.title}” are on the way (${o.ref}): ${o.waybill}. Check each item when it arrives, then confirm or refuse it. If you don't respond within 3 days, Allyfe pays the vendor automatically.`, j.id);
      break;
    }
    case 'receivePO': {
      const j = job(action.jobId);
      const c = ownClient(j);
      const o = po(j, action.poId);
      receiveOrder(j, o, action.received, c.name);
      break;
    }
    case 'refusePO': {
      const j = job(action.jobId);
      const c = ownClient(j);
      const sp = supplyOf(j);
      const o = po(j, action.poId);
      if (o.status !== 'dispatched') fail('You can refuse a delivery once it is on its way.');
      if (!(MATERIAL_REJECT_REASONS as readonly string[]).includes(action.reason)) fail('Choose a reason from the list.');
      if (action.reason === 'Other' && !action.note.trim()) fail('Tell the vendor what is wrong with the materials.');
      const note = action.note.trim();
      // A combined order (one quotation, several vendors) is refused as a whole: every vendor's goods
      // that are on the way go back, and each vendor is told their own goods are being returned.
      const refused = sp.orders.filter((x) => x.id === o.id || (x.at === o.at && x.status === 'dispatched'));
      for (const x of refused) {
        x.status = 'refused';
        x.refusal = { reason: action.reason, note, at: now };
        withdrawVendorOffer(sp, x.vendorId);
        alert(x.vendorId, `${c.name} did NOT accept ${refused.length > 1 ? `the combined delivery for “${j.title}”, which includes your order ${x.ref}` : `${x.ref} for “${j.title}”`}: ${action.reason}${note ? ` (“${note}”)` : ''}. Under your vendor contract you take the goods back: Allyfe's rider will return them to your shop. Confirm when you have them. This delivery is not paid.`, j.id);
      }
      const refs = refused.map((x) => x.ref).join(' and ');
      log(j, `Client refused ${refs}: ${action.reason} · items returned to sourcing`, c.name);
      alertRep(j, `${c.name} refused ${refs} (${action.reason}). ${refused.length > 1 ? `Goods go back to ${refused.map((x) => name(x.vendorId)).join(' and ')}. ` : ''}The items are back in sourcing for ${sp.ref}.`);
      if (j.artisanId) alert(j.artisanId, `${c.name} refused a materials delivery for “${j.title}” (${action.reason}). Allyfe Supply is re-sourcing it.`, j.id);
      syncSupply(j);
      break;
    }
    case 'collectRefusedPO': {
      const v = meAs('vendor');
      const j = job(action.jobId);
      const o = po(j, action.poId);
      if (o.vendorId !== v.id || o.status !== 'refused' || !o.refusal) fail('There is nothing to collect for this order.');
      if (o.refusal!.pickedUpAt) fail('Already marked as collected.');
      o.refusal!.pickedUpAt = now;
      log(j, `${v.name} got the refused goods of ${o.ref} back`, v.name, { client: `The refused goods of ${o.ref} are back with the vendor`, artisan: null });
      alert(j.clientId, `The materials you refused (${o.ref}) are back with the vendor.`, j.id);
      alertRep(j, `${v.name} confirmed the refused goods of ${o.ref} are back in their shop.`);
      break;
    }

    case 'sendSupplyMessage': {
      const j = job(action.jobId);
      const sp = supplyOf(j);
      const u = me();
      const text = action.text.trim().slice(0, 500);
      if (!text) fail('Type a message.');
      let thread = action.thread;
      if (u.role === 'client') {
        ownClient(j);
        thread = 'client';
      } else if (u.role === 'vendor') {
        const v = u;
        if (!sp.orders.some((o) => o.vendorId === v.id) && !sp.offers.some((o) => o.vendorId === v.id) && !vendorServes(v, j)) fail('This request is not for your shop.');
        thread = v.id;
      } else if (u.role === 'rep') {
        repFor(j);
        if (thread !== 'client' && s.users[thread]?.role !== 'vendor') fail('Choose the client or a vendor to message.');
      } else fail('Artisans talk to the client about the work. Materials go through the Allyfe representative.');
      const repId = sp.repId || fail('No representative has picked up this request yet.');
      sp.messages.push({ id: id('m'), thread, from: u.id, text, at: now });
      const to = u.role === 'rep' ? (thread === 'client' ? j.clientId : thread) : repId;
      alert(to, `${u.role === 'rep' ? `${u.name} (Allyfe representative)` : u.role === 'vendor' ? u.name : `${u.name} (client)`} · ${sp.ref}: “${text.length > 80 ? text.slice(0, 77) + '…' : text}”`, j.id);
      break;
    }
    case 'rateRep': {
      const j = job(action.jobId);
      const c = ownClient(j);
      const sp = supplyOf(j);
      if (sp.status !== 'complete') fail('You can review your representative once all the materials have arrived.');
      if (sp.repRating) fail('You have already reviewed your representative for this job.');
      const repId = sp.repId || fail('No representative handled this job.');
      const stars = Math.round(action.stars);
      if (!(stars >= 1 && stars <= 5)) fail('Choose 1 to 5 stars.');
      const r = s.users[repId] as Rep;
      [r.rating, r.ratingCount] = addRating(r.rating ?? 0, r.ratingCount ?? 0, stars);
      sp.repRating = { stars, text: action.text.trim().slice(0, 300), at: now };
      log(j, `Client rated the representative ★ ${stars}`, c.name, { artisan: null });
      alert(r.id, `${c.name} rated how you handled ${sp.ref} ★ ${stars}${sp.repRating.text ? `: “${sp.repRating.text}”` : '.'}`, j.id);
      break;
    }

    /* ---------- the work ---------- */
    case 'startWork': {
      const j = job(action.jobId);
      const a = assignedArtisan(j);
      expect(j, 'ready');
      if (!isOnOrAfterDay(j.scheduledDay!, now)) fail(`You can start on the scheduled day, ${j.scheduledDay}.`);
      j.status = 'in_progress';
      log(j, 'Work started', a.name);
      alert(j.clientId, `${a.name} has started work on “${j.title}”.`, j.id);
      break;
    }
    case 'flagMisdescribed': {
      const j = job(action.jobId);
      const a = assignedArtisan(j);
      expect(j, 'ready');
      const split = misdescribedSplit(j.serviceFee!);
      // The 10% visit fee stays with Allyfe until an admin checks the claim; everything else goes back now.
      j.clientFee = 0;
      credit(j.clientId, j.escrow - split.artisan, `Refund · ${j.title}`, j.id);
      j.escrow = split.artisan;
      j.misdescribed = { fee: split.artisan, at: now };
      j.status = 'not_as_described';
      log(j, `Artisan found the job not as described · ${formatNaira(split.artisan)} visit fee held for an Allyfe admin to check`, a.name);
      alert(j.clientId, `${a.name} found “${j.title}” different from your description. ${formatNaira(split.clientRefund)} came back to you. Allyfe holds ${formatNaira(split.artisan)} (10%) until an admin checks the job; it goes to ${a.name} only if the admin agrees. The materials stay with you.`, j.id);
      Object.values(s.users).filter((u) => u.role === 'admin').forEach((ad) => alert(ad.id, `“${j.title}” was marked not as described by ${a.name}. Check it and decide the ${formatNaira(split.artisan)} visit fee.`, j.id));
      break;
    }
    case 'decideMisdescribed': {
      const ad = meAs('admin');
      const j = job(action.jobId);
      const m = j.misdescribed || fail('This job was not marked not as described.');
      if (m.decided) fail('This visit fee has already been decided.');
      const note = action.note.trim().slice(0, 300);
      if (!note) fail('Write a short reason; both sides see it.');
      const a = name(j.artisanId!);
      if (action.release) {
        credit(j.artisanId!, m.fee, `Visit fee (10% of service fee) · ${j.title}`, j.id);
        txn(j.clientId, `10% of service fee to ${a} for the visit`, m.fee, 'out');
      } else credit(j.clientId, m.fee, `Visit fee returned · ${j.title}`, j.id);
      j.escrow -= m.fee;
      m.decided = { outcome: action.release ? 'artisan' : 'client', note, by: ad.name, at: now };
      if (j.status === 'disputed') {
        j.status = 'not_as_described';
        if (j.dispute && !j.dispute.decided) j.dispute.decided = { outcome: action.release ? 'artisan' : 'client', artisan: action.release ? m.fee : 0, clientRefund: action.release ? 0 : m.fee, note, by: ad.name, at: now };
      }
      log(j, action.release ? `Allyfe admin released the ${formatNaira(m.fee)} visit fee to ${a}: ${note}` : `Allyfe admin returned the ${formatNaira(m.fee)} visit fee to the client: ${note}`, ad.name);
      alert(j.artisanId!, action.release ? `An Allyfe admin released ${formatNaira(m.fee)} for your visit to “${j.title}”. Reason: ${note}` : `An Allyfe admin did not release the visit fee for “${j.title}”; it went back to the client. Reason: ${note}`, j.id);
      alert(j.clientId, action.release ? `An Allyfe admin paid ${a} the ${formatNaira(m.fee)} visit fee for “${j.title}”. Reason: ${note}` : `An Allyfe admin returned the ${formatNaira(m.fee)} visit fee for “${j.title}” to you. Reason: ${note}`, j.id);
      break;
    }
    case 'finishWork': {
      const j = job(action.jobId);
      const a = assignedArtisan(j);
      expect(j, 'in_progress');
      j.status = j.tier === 'Premium' ? 'supervisor_check' : 'awaiting_client';
      if (j.status === 'awaiting_client') j.awaitingSince = now;
      log(j, j.tier === 'Premium' ? 'Work finished · supervisor inspecting' : 'Work finished', a.name);
      alert(j.clientId, `${a.name} has finished “${j.title}”. ${j.tier === 'Premium' ? 'Your Allyfe supervisor is inspecting it.' : 'Check the work and tap Job done to pay them. If you don\'t respond within 3 days, Allyfe pays them automatically.'}`, j.id);
      if (j.tier === 'Premium') {
        const assigned = j.supervisorId ? s.users[j.supervisorId] : undefined;
        const who = assigned && !assigned.deletedAt ? [assigned] : supervisorsIn(s, j.city);
        who.forEach((u) => alert(u.id, `${a.name} finished “${j.title}” (${j.category}, ${s.users[j.clientId]?.area ?? j.city}). Inspect it before the client pays.`, j.id));
        if (!who.length) admins().forEach((ad) => alert(ad.id, `“${j.title}” is finished and needs a supervisor, but Allyfe has no supervisor in ${j.city}. Make someone a supervisor there, then assign them.`, j.id));
      }
      break;
    }
    case 'inspectWork': {
      const sv = meAs('supervisor');
      const j = job(action.jobId);
      if (j.city !== sv.city) fail(`This job is in ${j.city}. You inspect jobs in ${sv.city}.`);
      if (j.supervisorId && j.supervisorId !== sv.id) fail(`Allyfe gave this job to ${s.users[j.supervisorId]?.name ?? 'another supervisor'}.`);
      expect(j, 'supervisor_check');
      const note = action.note.trim().replace(/\s+/g, ' ').slice(0, 400);
      if (!action.approve && note.length < 10) fail('Tell the artisan what needs fixing (at least 10 characters). The client sees it too.');
      (j.inspections ??= []).push({ supervisorId: sv.id, outcome: action.approve ? 'approved' : 'fix', note, at: now });
      sv.inspections += 1;
      const a = name(j.artisanId!);
      if (action.approve) {
        j.status = 'awaiting_client';
        j.awaitingSince = now;
        log(j, `Supervisor approved the work${note ? `: ${note}` : ''}`, `${sv.name} (Allyfe supervisor)`);
        alert(j.clientId, `${sv.name}, your Allyfe supervisor, approved the work on “${j.title}”. Tap Job done to pay ${a}. If you don't respond within 3 days, Allyfe pays them automatically.`, j.id);
        alert(j.artisanId!, `${sv.name} (Allyfe supervisor) approved your work on “${j.title}”. The client can now pay you.`, j.id);
      } else {
        j.status = 'in_progress';
        log(j, `Supervisor sent the work back: ${note}`, `${sv.name} (Allyfe supervisor)`);
        alert(j.artisanId!, `${sv.name} (Allyfe supervisor) checked “${j.title}” and it needs fixing: ${note} Tap Work finished again when it is done.`, j.id);
        alert(j.clientId, `${sv.name}, your Allyfe supervisor, asked ${a} to fix part of “${j.title}”: ${note}`, j.id);
      }
      break;
    }
    case 'changeRole': {
      const ad = meAs('admin');
      const u = s.users[action.userId] || fail('Account not found.');
      if (u.role === action.to) fail(`${u.name} is already ${action.to === 'rep' ? 'a representative' : action.to === 'supervisor' ? 'a supervisor' : 'an artisan'}.`);
      if (u.role !== 'artisan' && u.role !== 'rep' && u.role !== 'supervisor') fail('Only artisans, representatives and supervisors can be switched. Clients, vendors and admins keep their accounts.');
      // The artisan profile to start from, or to go back to.
      const art: Artisan | undefined = u.role === 'artisan' ? u : u.role === 'rep' || u.role === 'supervisor' ? u.formerArtisan : undefined;
      if (!art) fail(`${u.name} never had an artisan profile, so there is nothing to switch from. Ask them to sign up as an artisan.`);
      if (u.role === 'artisan') {
        if (s.jobs.some((j) => j.artisanId === u.id && !CLOSED_STATUSES.includes(j.status)))
          fail(`${u.name} still has an artisan job in progress. Switch them once it is finished or handed over.`);
      }
      if (u.role === 'rep' && s.jobs.some((j) => j.supply?.repId === u.id && !['complete', 'cancelled'].includes(j.supply.status)))
        fail(`${u.name} is still coordinating materials for a job. Hand those requests to another representative first.`);
      // Keep what they were, minus the parts that belong to the old role.
      const base = { id: u.id, name: u.name, phone: u.phone, avatar: u.avatar, area: u.area, city: u.city, bank: u.bank };
      let next: User;
      if (action.to === 'rep') {
        const markets = [...new Set((action.markets ?? []).map((m) => m.trim().replace(/\s+/g, ' ')).filter(Boolean))].slice(0, 8);
        if (!markets.length) fail('Add at least one market this representative will cover, e.g. Mile 3 Market.');
        next = { ...base, role: 'rep', markets, rating: u.role === 'rep' ? u.rating : 0, ratingCount: u.role === 'rep' ? u.ratingCount : 0, formerArtisan: art } satisfies Rep;
      } else if (action.to === 'supervisor') {
        next = { ...base, role: 'supervisor', trade: art!.trade, categories: art!.categories, years: art!.years, inspections: 0, since: now, formerArtisan: art } satisfies Supervisor;
      } else next = { ...art!, ...base, role: 'artisan' } satisfies Artisan;
      if (u.role === 'artisan')
        // Quotations still waiting on open jobs are withdrawn: they can't take artisan work in their new role.
        for (const j of s.jobs) if (j.status === 'open') j.bids = j.bids.filter((b) => !(b.artisanId === u.id && b.status === 'pending'));
      s.users[u.id] = next;
      const what = action.to === 'rep' ? `an Allyfe representative for ${(next as Rep).markets.join(', ')}` : action.to === 'supervisor' ? `an Allyfe supervisor in ${u.city}` : 'an artisan again';
      alert(u.id, `${ad.name} switched your account: you are now ${what}. Your profile has changed to match.`);
      break;
    }
    case 'supervisorApprove': {
      const j = job(action.jobId);
      expect(j, 'supervisor_check');
      j.status = 'awaiting_client';
      j.awaitingSince = now;
      log(j, 'Supervisor approved the work', 'Allyfe supervisor');
      alert(j.clientId, `Your Allyfe supervisor approved the work on “${j.title}”. Tap Job done to pay the artisan.`, j.id);
      break;
    }
    case 'notFinished': {
      const j = job(action.jobId);
      const c = ownClient(j);
      expect(j, 'awaiting_client');
      j.status = 'in_progress';
      log(j, 'Client says the work is not finished', c.name);
      alert(j.artisanId!, `${c.name} says “${j.title}” is not finished yet.`, j.id);
      break;
    }
    case 'raiseConcern': {
      const j = job(action.jobId);
      const c = ownClient(j);
      expect(j, 'awaiting_client', 'not_as_described', 'in_progress', 'no_show');
      const reason = (action.reason ?? '').trim().replace(/\s+/g, ' ').slice(0, 500);
      if (reason.length < 10) fail('Tell Allyfe what went wrong (at least 10 characters).');
      j.dispute = { reason, from: j.status, at: now };
      j.status = 'disputed';
      log(j, `Concern raised · Allyfe is reviewing: “${reason}”`, c.name);
      if (j.artisanId) alert(j.artisanId, `${c.name} raised a concern on “${j.title}”: “${reason}” An Allyfe admin will contact you. The money stays held until then.`, j.id);
      admins().forEach((ad) => alert(ad.id, `${c.name} raised a concern on “${j.title}” (${j.city}): “${reason}” Speak to both people, then settle it.`, j.id));
      break;
    }
    case 'resolveDispute': {
      const ad = meAs('admin');
      const j = job(action.jobId);
      expect(j, 'disputed');
      const d = j.dispute || fail('This job has no concern to settle.');
      if (j.misdescribed && !j.misdescribed.decided) fail('Decide the visit fee first.');
      const note = action.note.trim().replace(/\s+/g, ' ').slice(0, 300);
      if (note.length < 10) fail('Write the reason (at least 10 characters). Both sides see it.');
      const a = j.artisanId ? name(j.artisanId) : 'the artisan';
      if (action.outcome === 'resume') {
        if (d.from === 'not_as_described' || d.from === 'no_show') fail('This job cannot simply continue. Pay, refund or split instead.');
        j.status = d.from;
        if (j.status === 'awaiting_client') j.awaitingSince = now;
        d.decided = { outcome: 'resume', artisan: 0, clientRefund: 0, note, by: ad.name, at: now };
        log(j, `Allyfe admin settled the concern · the job continues: ${note}`, ad.name);
        alert(j.clientId, `An Allyfe admin settled your concern on “${j.title}”: the job continues. ${note}`, j.id);
        if (j.artisanId) alert(j.artisanId, `An Allyfe admin settled the concern on “${j.title}”: the job continues. ${note}`, j.id);
        break;
      }
      if (!['artisan', 'client', 'split'].includes(action.outcome)) fail('Choose how to settle it.');
      if (action.outcome !== 'client' && !j.artisanId) fail('No artisan is on this job. Refund the client instead.');
      const sp = j.supply;
      if (sp?.orders.some((o) => o.status === 'dispatched')) fail('Materials are on the way. Wait until the client receives or refuses them.');
      const split = disputeSplit(j, action.outcome, action.artisanShare ?? 0);
      if (action.outcome === 'split' && !(split.gross > 0 && split.gross < split.serviceFee)) fail(`For a split, enter what the artisan earned: more than ₦0 and less than ${formatNaira(split.serviceFee)}.`);
      if (sp && !['complete', 'cancelled'].includes(sp.status)) {
        for (const o of sp.orders.filter((x) => ['issued', 'confirmed'].includes(x.status))) {
          o.status = 'cancelled';
          alert(o.vendorId, `“${j.title}” was closed by Allyfe. Purchase order ${o.ref} is cancelled; please don't send the materials.`, j.id);
        }
        sp.plan = undefined;
        sp.offers.forEach((o) => (o.status = 'withdrawn'));
        sp.status = 'cancelled';
        alertRep(j, `Allyfe closed “${j.title}” after a concern. Supply ${sp.ref} is closed.`);
      }
      if (split.gross > 0) {
        credit(j.artisanId!, split.artisan, `Service fee · ${j.title} (settled by Allyfe, after ${split.rate} fee)`, j.id);
        credit(ALLYFE_ACCOUNT, split.platform, `${split.rate} fee · ${j.tier} job ${j.ref} (dispute)`);
        txn(j.clientId, `Workmanship released · ${j.title}`, split.gross, 'out');
        const art = s.users[j.artisanId!];
        if (art?.role === 'artisan') art.jobsDone += 1;
      }
      if (split.keepFee) credit(ALLYFE_ACCOUNT, split.keepFee, `Client service fee · ${j.tier} job ${j.ref}`);
      credit(j.clientId, split.clientRefund, `Refund · ${j.title} (settled by Allyfe)`, j.id);
      j.escrow = 0;
      j.clientFee = 0;
      j.status = split.gross > 0 ? 'completed' : 'refunded';
      d.decided = { outcome: action.outcome, artisan: split.artisan, clientRefund: split.clientRefund, note, by: ad.name, at: now };
      const what =
        action.outcome === 'artisan' ? `${a} paid in full` : action.outcome === 'client' ? `${formatNaira(split.clientRefund)} refunded to the client` : `split · ${formatNaira(split.artisan)} to ${a}, ${formatNaira(split.clientRefund)} back to the client`;
      log(j, `Allyfe admin settled the concern · ${what}: ${note}`, ad.name);
      alert(
        j.clientId,
        `An Allyfe admin settled your concern on “${j.title}”. ${split.clientRefund ? `${formatNaira(split.clientRefund)} is being refunded to you` : `${a} has been paid`}${split.clientRefund && split.gross ? ` and ${a} was paid for the part done` : ''}. Reason: ${note}`,
        j.id,
      );
      if (j.artisanId)
        alert(j.artisanId, split.gross ? `An Allyfe admin settled the concern on “${j.title}”. ${formatNaira(split.artisan)} is on its way to ${bankOf(j.artisanId)}. Reason: ${note}` : `An Allyfe admin settled the concern on “${j.title}” with a full refund to the client. Reason: ${note}`, j.id);
      break;
    }
    case 'completeJob': {
      const j = job(action.jobId);
      const c = ownClient(j);
      expect(j, 'awaiting_client');
      releaseWork(j, c.name);
      break;
    }
    case 'rateJob': {
      const j = job(action.jobId);
      const c = ownClient(j);
      expect(j, 'completed');
      if (j.rating) fail('You have already rated this job.');
      const stars = jobStars(action.work, action.attitude);
      const a = s.users[j.artisanId!] as Artisan;
      [a.rating, a.ratingCount] = addRating(a.rating, a.ratingCount, stars);
      j.rating = { work: action.work, attitude: action.attitude, stars, text: action.text.trim(), at: now };
      log(j, `Rated ★ ${stars}`, c.name);
      alert(a.id, `${c.name} rated you ★ ${stars} for “${j.title}”${action.text.trim() ? `: “${action.text.trim()}”` : '.'}`, j.id);
      break;
    }

    /* ---------- no-shows, refunds and replacements ---------- */
    case 'reportNoShow': {
      const j = job(action.jobId);
      const c = ownClient(j);
      expect(j, 'ready');
      if (!isOnOrAfterDay(j.scheduledDay!, now)) fail(`The artisan is due on ${j.scheduledDay}. You can report a no-show from that day.`);
      const a = s.users[j.artisanId!] as Artisan;
      [a.rating, a.ratingCount] = addRating(a.rating, a.ratingCount, NO_SHOW_STARS);
      j.noShows.push({ artisanId: a.id, at: now });
      j.status = 'no_show';
      log(j, `${a.name} didn't show up · rated ★ ${NO_SHOW_STARS}`, c.name);
      alert(a.id, `${c.name} reported that you didn't show up for “${j.title}”. A 1★ rating was added to your profile.`, j.id);
      break;
    }
    case 'requestRefund': {
      const j = job(action.jobId);
      const c = ownClient(j);
      expect(j, 'no_show', 'awarded');
      const sp = j.supply;
      if (sp && j.status === 'awarded') {
        if (sp.orders.some((o) => o.status === 'dispatched')) fail('Some materials are already on the way. Receive or refuse them first.');
        for (const o of sp.orders.filter((x) => ['issued', 'confirmed'].includes(x.status))) {
          o.status = 'cancelled';
          alert(o.vendorId, `${c.name} cancelled “${j.title}”. Purchase order ${o.ref} is cancelled; please don't send the materials.`, j.id);
        }
        if (sp.plan?.clientOkAt) sp.plan = undefined;
        sp.plan = undefined;
        sp.offers.forEach((o) => (o.status = 'withdrawn'));
        sp.status = 'cancelled';
        alertRep(j, `${c.name} cancelled “${j.title}”. Supply ${sp.ref} is closed.`);
      }
      const amount = j.escrow;
      refundEscrow(j, `Refund · ${j.title}`);
      j.status = 'refunded';
      log(j, `Refund of ${formatNaira(amount)}${j.deliveredMaterials.length ? ' · delivered materials are not refundable' : ''}`, c.name, { artisan: 'Job cancelled by the client' });
      if (j.artisanId && j.noShows.every((x) => x.artisanId !== j.artisanId)) alert(j.artisanId, `${c.name} cancelled “${j.title}”.`, j.id);
      break;
    }
    case 'chooseAnotherArtisan': {
      const j = job(action.jobId);
      const c = ownClient(j);
      expect(j, 'no_show');
      j.status = 'open';
      j.artisanId = undefined;
      j.acceptedBidId = undefined;
      j.scheduledDay = undefined;
      j.serviceFee = undefined;
      j.supply = undefined;
      j.invitedArtisanId = undefined;
      const earliest = earliestWorkDay(now);
      j.preferredDays = j.preferredDays.filter((x) => x >= earliest);
      if (!j.preferredDays.length) j.preferredDays = [earliest];
      log(j, `Looking for another artisan · ${formatNaira(j.escrow)} still held`, c.name, { artisan: null });
      artisansFor(j).forEach((a) => alert(a.id, `A ${serviceName(j.category).toLowerCase()} job in ${j.city} needs a new artisan: “${j.title}”. Some materials are already on site.`, j.id));
      break;
    }
    case 'demoStartDay': {
      const j = job(action.jobId);
      if (!j.scheduledDay) fail('This job has no scheduled day yet.');
      j.scheduledDay = today;
      log(j, 'Demo: moved the scheduled day to today', 'Allyfe');
      break;
    }

    /* ---------- profile, team & apprentices ---------- */
    case 'deleteAccount': {
      const u = me();
      if (u.role === 'admin') fail('Admin accounts are closed by Allyfe, not from the app.');
      if (action.confirm.trim().toUpperCase() !== 'DELETE') fail('Type DELETE to confirm.');
      const blocking = accountBlockers(s, u.id);
      if (blocking.length) fail(blocking[0]);
      const wipe = u as User & Record<string, unknown>;
      wipe.name = 'Deleted user';
      wipe.phone = '';
      wipe.area = '';
      wipe.avatar = { ...u.avatar, photo: undefined };
      wipe.payoutTo = undefined;
      wipe.deletedAt = now;
      if ('bank' in wipe) wipe.bank = '';
      if ('verification' in wipe && wipe.verification) wipe.verification = { status: 'none', files: {} };
      if (u.role === 'artisan') Object.assign(wipe, { bio: '', work: [], apprentices: [], teamMembers: [], teamName: undefined, mentors: [] });
      if (u.role === 'vendor') Object.assign(wipe, { ownerName: '', market: '' });
      if ('formerArtisan' in wipe) wipe.formerArtisan = undefined;
      // Their posts and comments leave the feed; their likes and saves go too.
      s.posts = s.posts.filter((p) => p.authorId !== u.id);
      for (const p of s.posts) {
        p.comments = p.comments.filter((c) => c.authorId !== u.id);
        p.likes = p.likes.filter((id) => id !== u.id);
      }
      delete s.favourites[u.id];
      if (s.saved) delete s.saved[u.id];
      delete s.alerts[u.id];
      break;
    }
    case 'assignSupervisor': {
      meAs('admin');
      const j = job(action.jobId);
      if (j.tier !== 'Premium') fail('Only Premium jobs have a supervisor.');
      if (['completed', 'refunded', 'cancelled'].includes(j.status)) fail('This job is closed.');
      const sv = s.users[action.supervisorId];
      if (!sv || sv.role !== 'supervisor' || sv.deletedAt) fail('Pick an Allyfe supervisor.');
      if (sv.city !== j.city) fail(`${sv.name} works in ${sv.city}. This job is in ${j.city}.`);
      if (j.supervisorId === sv.id) fail(`${sv.name} is already the supervisor on this job.`);
      const before = j.supervisorId ? s.users[j.supervisorId] : undefined;
      j.supervisorId = sv.id;
      log(j, before ? `Supervisor changed from ${before.name} to ${sv.name}` : `${sv.name} assigned as supervisor`, 'Allyfe');
      alert(sv.id, `You are the Allyfe supervisor for “${j.title}” (${j.category}, ${s.users[j.clientId]?.area ?? j.city}).${j.status === 'supervisor_check' ? ' The work is finished and waiting for your inspection.' : ' You will be told when the work is finished.'}`, j.id);
      if (before) alert(before.id, `“${j.title}” has been given to another supervisor. You don't need to inspect it.`, j.id);
      alert(j.clientId, `${sv.name} is your Allyfe supervisor for “${j.title}”. They will inspect the work before you pay.`, j.id);
      break;
    }
    case 'updateProfile': {
      const a = meAs('artisan');
      a.kind = action.kind;
      if (action.kind === 'team') {
        if (!action.teamName.trim()) fail('Give your team a name.');
        const members = action.teamMembers.map((m) => m.trim()).filter(Boolean);
        if (members.length < 2) fail('A team needs at least 2 members.');
        a.teamName = action.teamName.trim();
        a.teamMembers = members;
      } else {
        a.teamName = undefined;
        a.teamMembers = [];
      }
      a.bio = action.bio.trim() || a.bio;
      if (action.specialisations) {
        const allowed = new Set(JOB_ROLES.filter((r) => a.categories.includes(r.role)).flatMap((r) => r.specialisations));
        a.specialisations = [...new Set(action.specialisations)].filter((x) => allowed.has(x));
      }
      break;
    }
    case 'setProfilePhoto': {
      const u = me();
      if (action.photo) {
        if (!/^(data:image\/|https:\/\/)/.test(action.photo)) fail('Upload a photo from your phone.');
        u.avatar.photo = action.photo;
      } else delete u.avatar.photo;
      break;
    }
    case 'addApprentice': {
      const a = meAs('artisan');
      if (!action.name.trim()) fail("Add your apprentice's name.");
      const phone = action.phone.replace(/\D/g, '');
      if (phone.length < 10) fail("Add your apprentice's phone number. It links your work to their profile later.");
      if (!action.photo) fail('Add a photo of your apprentice.');
      if (a.apprentices.some((x) => x.phone.replace(/\D/g, '') === phone)) fail('That apprentice is already on your list.');
      const ap: Apprentice = { id: id('ap'), name: action.name.trim(), phone: action.phone.trim(), photo: action.photo, addedAt: now };
      a.apprentices.push(ap);
      break;
    }
    case 'removeApprentice': {
      const a = meAs('artisan');
      a.apprentices = a.apprentices.filter((x) => x.id !== action.apprenticeId);
      break;
    }

    /* ---------- verification ---------- */
    case 'addVerificationFile': {
      const u = me();
      if (u.role === 'client' || u.role === 'rep' || u.role === 'supervisor' || u.role === 'admin') return fail('This account does not need verification.');
      if (u.verification.status === 'review' || u.verification.status === 'verified') fail('Your documents are already submitted.');
      u.verification.files[action.key] = action.image;
      u.verification.status = 'partial';
      break;
    }
    case 'submitVerification': {
      const u = me();
      if (u.role === 'client' || u.role === 'rep' || u.role === 'supervisor' || u.role === 'admin') return fail('This account does not need verification.');
      const needed = VERIFICATION_ITEMS[u.role].map((i) => i.key);
      if (!needed.every((k) => u.verification.files[k])) fail('Add every photo before submitting.');
      u.verification.status = 'review';
      u.verification.submittedAt = now;
      const again = u.verification.review?.outcome === 'rejected';
      admins().forEach((ad) => alert(ad.id, `${u.name} (${u.role === 'artisan' ? u.trade : 'vendor'}, ${u.city}) ${again ? 'sent their verification photos again' : 'sent verification photos'}. Check them under Verification to review.`));
      break;
    }
    case 'reviewVerification': {
      const ad = meAs('admin');
      const u = s.users[action.userId];
      if (!u || (u.role !== 'artisan' && u.role !== 'vendor')) return fail('Only artisans and vendors are verified.');
      const v = u.verification;
      if (v.status !== 'review') fail(v.status === 'verified' ? `${u.name} is already verified.` : `${u.name} has not sent their photos yet.`);
      const note = action.note.trim().replace(/\s+/g, ' ').slice(0, 300);
      const keys = VERIFICATION_ITEMS[u.role].map((i) => i.key);
      const redo = [...new Set(action.redo ?? [])].filter((k) => keys.includes(k));
      if (action.approve) {
        v.status = 'verified';
        v.review = { outcome: 'approved', note, by: ad.name, at: now };
        alert(u.id, u.role === 'artisan' ? 'Allyfe checked your photos. You are verified: clients can now find you and you can send quotations.' : `Allyfe checked your documents. ${u.name} is verified and will now receive materials requests.`);
      } else {
        if (note.length < 10) fail('Tell them what to fix (at least 10 characters). They see your reason.');
        redo.forEach((k) => delete v.files[k]);
        v.status = 'partial';
        v.review = { outcome: 'rejected', note, by: ad.name, at: now, ...(redo.length ? { redo } : {}) };
        const titles = VERIFICATION_ITEMS[u.role].filter((i) => redo.includes(i.key)).map((i) => i.title);
        alert(u.id, `Allyfe could not verify you yet. ${note}${titles.length ? ` Please add again: ${titles.join(', ')}.` : ''} Then submit again.`);
      }
      break;
    }
    case 'approveVerification': {
      const u = s.users[action.userId];
      if (!u || u.role === 'client' || u.role === 'rep' || u.role === 'supervisor' || u.role === 'admin') return fail('Nothing to approve.');
      if (u.verification.status !== 'review') fail('Submit the documents first.');
      u.verification.status = 'verified';
      u.verification.review = { outcome: 'approved', note: 'Approved (testing shortcut)', by: 'Allyfe', at: now };
      alert(u.id, u.role === 'artisan' ? 'You are verified. Clients can now find you and you can bid on jobs.' : `${u.name} is verified.`);
      break;
    }

    /* ---------- feed ---------- */
    case 'createPost': {
      const u = me();
      if (u.role !== 'artisan' && u.role !== 'vendor') fail('Only artisans and vendors can post to the feed.');
      const media = (Array.isArray(action.media) ? action.media : action.image ? [action.image] : []).filter((m): m is string => typeof m === 'string' && !!m);
      if (!media.length) fail('Add at least one photo.');
      if (media.length > MAX_POST_MEDIA) fail(`A post can have up to ${MAX_POST_MEDIA} photos.`);
      if (media.filter((m) => m.startsWith('data:video/') || /\.(mp4|webm|mov)(\?|$)/i.test(m)).length > 1) fail('A post can have one video.');
      if (action.beforeAfter && media.length !== 2) fail('A before & after post needs exactly two photos: before, then after.');
      if (!action.text.trim()) fail('Add a caption first.');
      let stock: StockItem | undefined;
      if (action.stock) {
        if (u.role !== 'vendor') fail('Only vendors can list materials for sale.');
        if (!action.stock.name.trim()) fail('Name the material.');
        if (!(action.stock.price > 0)) fail('Add a price.');
        stock = { name: action.stock.name.trim(), price: Math.round(action.stock.price), unit: action.stock.unit.trim() || 'piece' };
      }
      const place = (action.place ?? '').trim().slice(0, 60);
      s.posts.unshift({
        id: id('p'), authorId: u.id, image: media[0], media, text: action.text.trim().slice(0, 2200), likes: [], comments: [], at: now,
        ...(action.beforeAfter ? { beforeAfter: true } : {}), ...(place ? { place } : {}), ...(stock ? { stock } : {}),
      });
      break;
    }
    case 'toggleLike': {
      const u = me();
      const p = s.posts.find((x) => x.id === action.postId) || fail('Post not found.');
      const i = p.likes.indexOf(u.id);
      if (i >= 0) p.likes.splice(i, 1);
      else {
        p.likes.push(u.id);
        if (p.authorId !== u.id) alert(p.authorId, `${u.name} liked your post.`);
      }
      break;
    }
    case 'toggleSave': {
      const u = me();
      if (!s.posts.some((x) => x.id === action.postId)) fail('Post not found.');
      const list = ((s.saved ??= {})[u.id] ??= []);
      const i = list.indexOf(action.postId);
      if (i >= 0) list.splice(i, 1);
      else list.unshift(action.postId);
      break;
    }
    case 'deletePost': {
      const u = me();
      const p = s.posts.find((x) => x.id === action.postId) || fail('Post not found.');
      if (p.authorId !== u.id && u.role !== 'admin') fail('Only the person who posted this can delete it.');
      s.posts = s.posts.filter((x) => x.id !== p.id);
      for (const list of Object.values(s.saved ?? {})) {
        const i = list.indexOf(p.id);
        if (i >= 0) list.splice(i, 1);
      }
      break;
    }
    case 'addComment': {
      const u = me();
      const p = s.posts.find((x) => x.id === action.postId) || fail('Post not found.');
      if (!action.text.trim()) fail('Write a comment first.');
      p.comments.push({ id: id('cm'), authorId: u.id, text: action.text.trim(), at: now });
      if (p.authorId !== u.id) alert(p.authorId, `${first(u.id)} commented: “${action.text.trim()}”`);
      break;
    }
    case 'openTicket': {
      const u = me();
      if (u.role === 'admin') fail('Admins answer support chats; they do not open them.');
      if (!(action.topic in SUPPORT_TOPICS)) fail('Choose what your message is about.');
      const text = supportText(action.text, 10);
      let jobId: string | undefined;
      if (action.jobId) {
        const j = job(action.jobId);
        const mine = j.clientId === u.id || j.artisanId === u.id || j.supply?.repId === u.id || !!j.supply?.orders.some((o) => o.vendorId === u.id) || !!j.supply?.offers.some((o) => o.vendorId === u.id);
        if (!mine) fail('You can only link a job you are part of.');
        jobId = j.id;
      }
      if (tickets().filter((t) => t.userId === u.id && t.status === 'open').length >= 5) fail('You have 5 open conversations with Allyfe. Reply in one of them, or mark one as resolved.');
      const t: SupportTicket = { id: id('t'), ref: 'HELP-' + (1001 + tickets().length), userId: u.id, topic: action.topic, ...(jobId ? { jobId } : {}), status: 'open', messages: [], at: now };
      const j = jobId ? s.jobs.find((x) => x.id === jobId) : undefined;
      t.messages.push({ id: id('sm'), from: u.id, text, at: now });
      t.messages.push({
        id: id('sm'), from: 'bot', at: now,
        text: `Thanks, ${first(u.id)}. Your message ${t.ref} is with Allyfe${j ? ` (about “${j.title}”)` : ''}. An Allyfe admin will reply here, ${SUPPORT_HOURS}. You'll get an alert when they do. Add anything else below.`,
      });
      tickets().unshift(t);
      admins().forEach((ad) => alert(ad.id, `New support message ${t.ref} from ${u.name} (${u.role}) · ${SUPPORT_TOPICS[t.topic].label}: “${text.length > 80 ? text.slice(0, 77) + '…' : text}”`, undefined, t.id));
      break;
    }
    case 'supportMessage': {
      const t = ticket(action.ticketId);
      const u = me();
      const text = supportText(action.text);
      t.messages.push({ id: id('sm'), from: u.id, text, at: now });
      const short = `“${text.length > 80 ? text.slice(0, 77) + '…' : text}”`;
      if (u.role === 'admin') alert(t.userId, `Allyfe support replied on ${t.ref}: ${short}`, undefined, t.id);
      else {
        if (t.status === 'resolved') {
          t.status = 'open';
          t.resolvedAt = undefined;
        }
        admins().forEach((ad) => alert(ad.id, `${u.name} wrote on ${t.ref}: ${short}`, undefined, t.id));
      }
      break;
    }
    case 'resolveTicket': {
      const t = ticket(action.ticketId);
      const u = me();
      if (t.status === 'resolved') fail('This conversation is already resolved.');
      t.status = 'resolved';
      t.resolvedAt = now;
      t.messages.push({ id: id('sm'), from: 'bot', at: now, text: `${u.role === 'admin' ? 'Allyfe support' : first(u.id)} marked this as resolved. Write here again any time if you still need help.` });
      if (u.role === 'admin') alert(t.userId, `Allyfe support marked ${t.ref} as resolved. Reply in the chat if you still need help.`, undefined, t.id);
      else admins().forEach((ad) => alert(ad.id, `${u.name} marked ${t.ref} as resolved.`, undefined, t.id));
      break;
    }
    case 'markAlertsRead': {
      const u = me();
      (s.alerts[u.id] ?? []).forEach((a) => (a.read = true));
      break;
    }
    default:
      // Removed actions (such as the old wallet top-up) from an out-of-date app.
      fail('This app is out of date. Refresh to get the latest version.');
  }
  return s;
}

/** Wallet that collects Allyfe's company fees. */
/** Short city code at the start of job numbers, e.g. PH-4201, AB-4202. */
const CITY_CODE: Record<City, string> = { 'Port Harcourt': 'PH', Lagos: 'LA', Abuja: 'AB', Aba: 'AA' };

export const ALLYFE_ACCOUNT = 'allyfe';

/** A vendor gets a materials request only if verified, in the same city, and selling that kind of material. */
export const vendorServes = (v: Vendor, j: Pick<Job, 'city' | 'category' | 'materials'>) =>
  v.verification.status === 'verified' &&
  !v.deletedAt &&
  // Materials-only orders go to verified vendors anywhere in Nigeria (or only the vendor the client asked).
  (j.materials ? !j.materials.vendorId || j.materials.vendorId === v.id : !workmanshipOnly(j.category) && v.city === j.city && v.categories.includes(j.category));

export const VERIFICATION_ITEMS: Record<'artisan' | 'vendor', { key: string; title: string; hint: string }[]> = {
  artisan: [
    { key: 'id', title: 'Government ID', hint: "NIN slip, driver's licence or voter's card" },
    { key: 'selfie', title: 'Selfie holding your ID', hint: 'So we know the ID is yours' },
    { key: 'w1', title: 'Past work photo 1', hint: 'A job you did yourself' },
    { key: 'w2', title: 'Past work photo 2', hint: 'Another finished job' },
    { key: 'w3', title: 'Past work photo 3', hint: 'Before and after works well' },
  ],
  vendor: [
    { key: 'cac', title: 'CAC or market association certificate', hint: 'Photo or scan of the certificate' },
    { key: 'shop', title: 'Photo of your shop', hint: 'Showing your signboard and market' },
    { key: 'owner', title: 'Owner ID', hint: "NIN slip, driver's licence or passport" },
    { key: 'w1', title: 'Photo of your stock', hint: 'Materials you sell' },
  ],
};

/**
 * Work the server does on its own, outside anyone's request: release payments whose 3-day window has passed,
 * and (until Paystack is connected) complete payouts and refunds the way the payment provider would.
 * Returns the new state, or null when nothing was due.
 *
 * With Paystack: payouts are created as Transfers (recipient = the person's `payoutTo.recipient`) and refunds
 * through the Refunds API; Paystack's transfer.success / transfer.failed / refund.processed webhooks then
 * become `settlePayout` actions, and `simulatePayouts` is turned off.
 */
export function systemTick(state: AppState, now: number, opts: { simulatePayouts: boolean }): AppState | null {
  let s = state;
  let n = 0;
  const run = (a: Action) => {
    s = reduce({ ...s, sessionUserId: SYSTEM_USER }, a, now, 'sys' + now.toString(36) + (n++).toString(36));
  };
  const due = (since?: number) => !!since && now >= autoReleaseAt(since);
  if (s.jobs.some((j) => (j.status === 'awaiting_client' && due(j.awaitingSince)) || j.supply?.orders.some((o) => o.status === 'dispatched' && due(o.dispatchedAt)))) run({ type: 'autoRelease' });
  if (opts.simulatePayouts)
    for (const p of (s.payouts ?? []).filter((x) => x.status === 'processing')) {
      const ok = p.kind === 'refund' || !!s.users[p.userId]?.payoutTo;
      run({ type: 'settlePayout', payoutId: p.id, ok, ...(ok ? {} : { reason: 'No confirmed bank account. Add your bank account in Payments.' }) });
    }
  if (!n) return null;
  return { ...s, sessionUserId: state.sessionUserId };
}
