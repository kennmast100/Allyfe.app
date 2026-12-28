import { vendorServes } from './actions';
import { busyWith, normalizePhone, supplyNeed } from './rules';
import type { AppState, Artisan, Bid, Job, JobStatus, Supply, User } from './types';

/**
 * Artisans an artisan trained under (matched by the apprentice's phone number).
 * Computed on the server so apprentices' phone numbers never leave it.
 */
export function mentorsOf(state: AppState, artisan: Artisan): string[] {
  const me = normalizePhone(artisan.phone);
  if (!me) return [];
  return Object.values(state.users)
    .filter((u): u is Artisan => u.role === 'artisan' && u.id !== artisan.id && u.apprentices.some((a) => normalizePhone(a.phone) === me))
    .map((u) => u.id);
}

/** The kept artisan profile of a representative or supervisor, without its private details. */
const publicArtisan = (a: Artisan): Artisan => ({ ...a, phone: '', bank: '', verification: { status: a.verification.status, files: {} }, apprentices: [], payoutTo: undefined });

const hiddenBid = (b: Bid): Bid => ({ id: b.id, artisanId: '', lines: [], serviceFee: 0, day: '', message: '', status: b.status, at: b.at });

/** A finished, rated job reduced to what a public review needs. */
const reviewStub = (j: Job): Job => ({
  id: j.id, ref: j.ref, clientId: j.clientId, city: j.city, title: j.title, desc: '', addr: '', geo: undefined, category: j.category, tier: j.tier,
  preferredDays: [], media: [], status: j.status, bids: [], artisanId: j.artisanId, escrow: 0, deliveredMaterials: [], noShows: [],
  history: [], rating: j.rating, createdAt: j.createdAt,
});

/**
 * Clients and artisans see the representative's quotation and the orders, not every vendor's offer.
 * Clients see only their own conversation with the representative; artisans see none.
 */
const withoutOffers = (sp: Supply | undefined, thread?: string): Supply | undefined =>
  sp && {
    ...sp,
    // Only what the quotation already shows: the chosen items of the offers in the representative's plan
    // (so the client's phone can check and pay it), never other offers or unchosen items.
    offers: sp.plan
      ? sp.offers
          .filter((o) => sp.plan!.allocations.some((a) => a.offerId === o.id))
          .map((o) => ({ ...o, note: '', items: o.items.filter((i) => sp.plan!.allocations.some((a) => a.offerId === o.id && a.lineId === i.lineId)) }))
      : [],
    messages: thread ? sp.messages.filter((m) => m.thread === thread) : [],
  };

/** The job's activity as the client or artisan should see it: their own wording, no lines that don't concern them. */
const historyFor = (j: Job, role: 'client' | 'artisan') =>
  j.history.flatMap((h) => {
    const v = h.views?.[role];
    if (v === null) return [];
    return [{ label: v ?? h.label, by: h.by, at: h.at }];
  });

/** A live supply request a vendor could still offer on. */
const openForOffers = (j: Job) => {
  const sp = j.supply;
  return !!sp && ['awarded', 'materials_on_the_way'].includes(j.status) && !['complete', 'cancelled'].includes(sp.status) && Object.values(supplyNeed(sp)).some((q) => q > 0);
};

/**
 * What one signed-in person is allowed to see. Everything else stays on the server:
 * other people's phone numbers, bank details, verification documents, wallets,
 * transactions, alerts, addresses of jobs they aren't part of, competitors' bids
 * and competitors' supply offers.
 * `userId` null is the signed-out welcome screen: public profiles and posts only.
 * `alwaysShow` lists accounts everyone may see anyway (the demo accounts on test builds, for the sign-in picker).
 */
const CLOSED: JobStatus[] = ['completed', 'refunded', 'cancelled'];

export function viewFor(state: AppState, userId: string | null, alwaysShow: readonly string[] = []): AppState {
  const me: User | undefined = userId ? state.users[userId] : undefined;
  const phoneOk = new Set<string>(me ? [me.id] : []);
  const jobs: Job[] = [];
  const supplyPeople = (sp?: Supply) => {
    if (!sp) return;
    // Clients and artisans reach the representative, never the vendors directly.
    if (sp.repId) phoneOk.add(sp.repId);
  };

  // Admins answer support chats: they see who wrote (with their number) and any job a chat is about.
  const ticketJobs = new Set<string>();
  if (me?.role === 'admin')
    for (const t of state.tickets ?? []) {
      phoneOk.add(t.userId);
      if (t.jobId) ticketJobs.add(t.jobId);
    }

  const meBusy = me?.role === 'artisan' && !!busyWith(state.jobs, me.id);
  for (const j of state.jobs) {
    const sp = j.supply;
    if (me?.role === 'client' && j.clientId === me.id) {
      // Buying materials directly (no representative): the client compares every vendor's offer themselves.
      const direct = j.materials && !j.materials.withRep && sp;
      jobs.push({ ...j, history: historyFor(j, 'client'), supply: direct ? { ...sp, offers: sp.offers.filter((o) => o.status === 'active'), messages: sp.messages.filter((m) => m.thread === 'client') } : withoutOffers(sp, 'client') });
      if (j.artisanId) phoneOk.add(j.artisanId);
      supplyPeople(sp);
      // On a materials order the vendor delivers, so the client can call the vendors they bought from.
      if (j.materials) sp?.orders.forEach((o) => o.status !== 'cancelled' && phoneOk.add(o.vendorId));
      continue;
    }
    if (me?.role === 'artisan') {
      if (j.artisanId === me.id) {
        // The artisan doesn't see money paid to vendors or Allyfe's client fee.
        jobs.push({ ...j, escrow: j.escrow - (j.clientFee ?? 0), clientFee: undefined, history: historyFor(j, 'artisan'), bids: j.bids.map((b) => (b.artisanId === me.id ? b : hiddenBid(b))), supply: withoutOffers(sp) });
        phoneOk.add(j.clientId);
        supplyPeople(sp);
        continue;
      }
      const bidOn = j.bids.some((b) => b.artisanId === me.id);
      // While they are working on a job they see only jobs a client sent to them personally.
      const canSee = j.status === 'open' && j.city === me.city && (j.invitedArtisanId ? j.invitedArtisanId === me.id : !meBusy && me.categories.includes(j.category));
      if (bidOn || canSee) {
        // A job they might take or have bid on: the work, but not the address, other bids or the money trail.
        jobs.push({ ...j, addr: '', geo: undefined, bids: j.bids.map((b) => (b.artisanId === me.id ? b : hiddenBid(b))), history: j.history.slice(0, 1), escrow: 0, supply: undefined });
        continue;
      }
    }
    if (me?.role === 'vendor' && sp) {
      const myOrders = sp.orders.filter((o) => o.vendorId === me.id);
      const myOffer = sp.offers.some((o) => o.vendorId === me.id && o.status === 'active');
      const canOffer = openForOffers(j) && vendorServes(me, j);
      if (j.materials && (myOrders.length || myOffer || canOffer)) {
        // A materials order: the vendor needs the description, photos and area to price it (delivery included),
        // and the address and the client's number only once they have an order to deliver.
        const delivering = myOrders.some((o) => !['declined', 'cancelled'].includes(o.status));
        jobs.push({
          ...j, bids: [], history: [], escrow: 0, deliveredMaterials: [], serviceFee: undefined, clientFee: undefined,
          addr: delivering ? j.addr : '', geo: delivering ? j.geo : undefined,
          supply: {
            ...sp,
            offers: sp.offers.filter((o) => o.vendorId === me.id),
            messages: sp.messages.filter((m) => m.thread === me.id),
            repRating: undefined,
            orders: sp.orders.map((o) => (o.vendorId === me.id ? o : { id: o.id, ref: '', vendorId: '', status: o.status, at: o.at, deliveryFee: 0, lines: o.lines.map((l) => ({ ...l, name: '', unitPrice: 0, substitute: undefined })) })),
            plan: undefined,
          },
        });
        if (delivering) phoneOk.add(j.clientId);
        if (sp.repId) phoneOk.add(sp.repId);
        continue;
      }
      if (myOrders.length || myOffer || canOffer) {
        jobs.push({
          ...j, desc: '', media: [], bids: [], history: [], escrow: 0, deliveredMaterials: [], serviceFee: undefined,
          // Allyfe collects from the vendor and delivers, so vendors never get the client's address.
          addr: '', geo: undefined,
          // Other vendors' orders stay in (so quantities already ordered aren't shown as still needed) but without who, prices or delivery details.
          supply: {
            ...sp,
            offers: sp.offers.filter((o) => o.vendorId === me.id),
            messages: sp.messages.filter((m) => m.thread === me.id),
            repRating: undefined,
            orders: sp.orders.map((o) => (o.vendorId === me.id ? o : { id: o.id, ref: '', vendorId: '', status: o.status, at: o.at, deliveryFee: 0, lines: o.lines.map((l) => ({ ...l, name: '', unitPrice: 0, substitute: undefined })) })),
            plan: undefined,
          },
        });
        // Vendors deal only with the representative: no client phone number, ever.
        if (sp.repId) phoneOk.add(sp.repId);
        continue;
      }
    }
    if (
      me?.role === 'supervisor' &&
      j.tier === 'Premium' &&
      j.city === me.city &&
      ((['ready', 'in_progress', 'supervisor_check'].includes(j.status) && (!j.supervisorId || j.supervisorId === me.id)) ||
        j.inspections?.some((i) => i.supervisorId === me.id))
    ) {
      // Supervisors inspect the work on site: the address, the description and both people's numbers, but no money.
      jobs.push({
        ...j, escrow: 0, clientFee: undefined, serviceFee: undefined, bids: [], history: historyFor(j, 'client'),
        supply: withoutOffers(sp), misdescribed: undefined,
      });
      phoneOk.add(j.clientId);
      if (j.artisanId) phoneOk.add(j.artisanId);
      continue;
    }
    if (me?.role === 'admin' && !(j.misdescribed || j.dispute || j.status === 'disputed' || ticketJobs.has(j.id)) && j.tier === 'Premium' && !CLOSED.includes(j.status)) {
      // Admins assign the supervisor on Premium jobs: they see the job, but no phone numbers unless there is a case.
      jobs.push(j);
      continue;
    }
    if (me?.role === 'admin' && (j.misdescribed || j.dispute || j.status === 'disputed' || ticketJobs.has(j.id))) {
      // Allyfe admins settle disputes, so they see the whole job: description, photos, activity and both people's numbers.
      jobs.push(j);
      phoneOk.add(j.clientId);
      if (j.artisanId) phoneOk.add(j.artisanId);
      continue;
    }
    if (me?.role === 'rep' && sp && !(j.materials && !j.materials.withRep) && (sp.repId === me.id || (!sp.repId && j.city === me.city))) {
      // The representative coordinates sourcing, so sees every offer and order for their requests.
      jobs.push({ ...j, bids: j.bids.filter((b) => b.id === j.acceptedBidId) });
      phoneOk.add(j.clientId);
      if (j.artisanId) phoneOk.add(j.artisanId);
      sp.offers.forEach((o) => phoneOk.add(o.vendorId));
      sp.orders.forEach((o) => phoneOk.add(o.vendorId));
      continue;
    }
    if (j.status === 'completed' && j.rating) jobs.push(reviewStub(j));
  }

  // Clients are private people: others only get the clients they deal with or who appear in something they can see
  // (a job, a post, a comment, a like, a review, a support chat). Admins see everyone; pros and vendors are public.
  const tickets = me ? (state.tickets ?? []).filter((t) => me.role === 'admin' || t.userId === me.id) : [];
  const payouts = me ? (state.payouts ?? []).filter((p) => me.role === 'admin' || p.userId === me.id) : [];
  const seen = new Set<string>([...phoneOk, ...alwaysShow]);
  for (const j of jobs) {
    seen.add(j.clientId);
    for (const m of j.supply?.messages ?? []) seen.add(m.from);
  }
  for (const p of state.posts) {
    seen.add(p.authorId);
    p.likes.forEach((id) => seen.add(id));
    p.comments.forEach((c) => seen.add(c.authorId));
  }
  tickets.forEach((t) => seen.add(t.userId));
  payouts.forEach((p) => seen.add(p.userId));

  const users: AppState['users'] = {};
  for (const raw of Object.values(state.users)) {
    if (raw.role === 'client' && raw.id !== me?.id && me?.role !== 'admin' && !seen.has(raw.id)) continue;
    // Where someone is paid is private: admins see the confirmed account name (to sort out failed payouts), nobody else sees anything.
    const u = raw.id === me?.id || !raw.payoutTo ? raw : ({ ...raw, payoutTo: me?.role === 'admin' ? { recipient: '', accountName: raw.payoutTo.accountName } : undefined } as typeof raw);
    if (u.id === me?.id) {
      users[u.id] = u.role === 'artisan' ? { ...u, mentors: mentorsOf(state, u) } : u;
      continue;
    }
    // Admins manage artisans, representatives and supervisors (People), so they see their numbers. Clients' numbers only when a case or chat involves them.
    const staffView = me?.role === 'admin' && (u.role === 'artisan' || u.role === 'rep' || u.role === 'supervisor');
    const phone = phoneOk.has(u.id) || staffView ? u.phone : '';
    if (u.role === 'rep' || u.role === 'supervisor') users[u.id] = { ...u, phone, bank: '', formerArtisan: u.formerArtisan && publicArtisan(u.formerArtisan) };
    else if (u.role === 'client' || u.role === 'admin') users[u.id] = { ...u, phone, bank: '' };
    else {
      // Verification photos (IDs, selfies) are only for the person and Allyfe admins, who review them.
      const verification = me?.role === 'admin' ? u.verification : { status: u.verification.status, files: {} };
      if (u.role === 'artisan') users[u.id] = { ...u, phone: me?.role === 'admin' ? u.phone : phone, bank: '', verification, apprentices: u.apprentices.map((a) => ({ ...a, phone: '' })), mentors: mentorsOf(state, u) };
      else users[u.id] = { ...u, phone: me?.role === 'admin' ? u.phone : phone, bank: '', verification };
    }
  }

  const own = <T,>(rec: Record<string, T>): Record<string, T> => (me && rec[me.id] !== undefined ? { [me.id]: rec[me.id] } : {});
  return {
    ...state,
    sessionUserId: null,
    users,
    jobs,
    wallets: own(state.wallets),
    txns: own(state.txns),
    alerts: own(state.alerts),
    favourites: own(state.favourites),
    saved: own(state.saved ?? {}),
    // Support chats: your own; Allyfe admins see every one.
    tickets,
    // Payouts and refunds: your own; admins see all, to retry failed ones.
    payouts,
    // Payments as Paystack records them (with the action each pays for) stay on the server; admins see them for support.
    charges: me?.role === 'admin' ? state.charges ?? [] : undefined,
  };
}

/** How reliable a vendor has been on Allyfe Supply, from their purchase orders and offers. */
export function vendorRecord(state: AppState, vendorId: string) {
  let offers = 0;
  let orders = 0;
  let confirmed = 0;
  let declined = 0;
  let received = 0;
  let refused = 0;
  let short = 0;
  const prices: { name: string; unitPrice: number; at: number }[] = [];
  for (const j of state.jobs) {
    const sp = j.supply;
    if (!sp) continue;
    for (const o of sp.offers.filter((x) => x.vendorId === vendorId)) {
      offers++;
      for (const it of o.items) {
        const l = sp.lines.find((x) => x.id === it.lineId);
        if (l) prices.push({ name: it.substitute || l.name, unitPrice: it.unitPrice, at: o.at });
      }
    }
    for (const o of sp.orders.filter((x) => x.vendorId === vendorId && x.status !== 'cancelled')) {
      orders++;
      if (['confirmed', 'dispatched', 'received', 'refused'].includes(o.status)) confirmed++;
      if (o.status === 'declined') declined++;
      if (o.status === 'received') received++;
      if (o.status === 'refused') refused++;
      if (o.status === 'received' && o.lines.some((l) => (l.received ?? 0) < (l.confirmed ?? l.qty))) short++;
    }
  }
  const finished = received + refused + declined;
  return {
    offers, orders, confirmed, declined, received, refused, short,
    /** Share of finished purchase orders delivered and accepted; null until there is history. */
    fulfilment: finished ? Math.round((received / finished) * 100) : null,
    prices: prices.sort((a, b) => b.at - a.at).slice(0, 8),
  };
}

/** A vendor's Allyfe Supply work, grouped by what they need to do next. */
export function vendorQueue(state: AppState, vendorId: string) {
  const v = state.users[vendorId];
  const requests: Job[] = [];
  const offered: Job[] = [];
  const toConfirm: Job[] = [];
  const toSend: Job[] = [];
  const awaiting: Job[] = [];
  const done: Job[] = [];
  const toCollect: Job[] = [];
  if (!v || v.role !== 'vendor') return { requests, offered, toConfirm, toSend, awaiting, done, toCollect };
  for (const j of state.jobs) {
    const sp = j.supply;
    if (!sp) continue;
    const mine = sp.orders.filter((o) => o.vendorId === vendorId);
    if (mine.some((o) => o.status === 'issued')) toConfirm.push(j);
    if (mine.some((o) => o.status === 'confirmed')) toSend.push(j);
    if (mine.some((o) => o.status === 'dispatched')) awaiting.push(j);
    if (mine.some((o) => o.status === 'received')) done.push(j);
    if (mine.some((o) => o.status === 'refused' && !o.refusal?.pickedUpAt)) toCollect.push(j);
    const hasOffer = sp.offers.some((o) => o.vendorId === vendorId && o.status === 'active');
    if (hasOffer) offered.push(j);
    else if (openForOffers(j) && vendorServes(v, j)) requests.push(j);
  }
  return { requests, offered, toConfirm, toSend, awaiting, done, toCollect };
}

/** A representative's supply requests, and which need them to act now. */
export function repQueue(state: AppState, repId: string) {
  const r = state.users[repId];
  const all = state.jobs.filter((j) => j.supply && r && !(j.materials && !j.materials.withRep) && (j.supply.repId === repId || (!j.supply.repId && j.city === r.city)));
  const needsRep = (j: Job) => {
    const sp = j.supply!;
    if (sp.status === 'cancelled' || sp.status === 'complete') return false;
    const pending = Object.values(supplyNeed(sp)).some((q) => q > 0);
    const threads = new Map<string, string>();
    for (const m of sp.messages) threads.set(m.thread, m.from);
    const unanswered = [...threads.values()].some((from) => from !== sp.repId);
    const toPickUp = sp.orders.some((o) => o.status === 'confirmed');
    return unanswered || toPickUp || (!sp.plan && pending && sp.offers.some((o) => o.status === 'active'));
  };
  const active = all.filter((j) => !['complete', 'cancelled'].includes(j.supply!.status));
  return { all, active, action: active.filter(needsRep), done: all.filter((j) => j.supply!.status === 'complete') };
}
