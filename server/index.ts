import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { randomBytes } from 'node:crypto';
import { createCore } from './core';
import { createAuth, termiiSender } from './auth';
import { fileStorage, postgresStorage } from './storage';
import { DEMO_ACCOUNTS, adminsFromEnv, emptyState, seedState } from '../src/domain/seed';
import { normalizePhone } from '../src/domain/rules';
import type { SignupProfile } from '../src/domain/actions';
import { viewFor as viewForUser } from '../src/domain/view';
import { MediaError, createMediaStore, r2ConfigFromEnv } from './r2';
import { BANK_CODES, paystackApi } from './paystack';
import { BankLookupError, createPayments, stripVerified } from './payments';
import { PAYING_ACTIONS, type Action } from '../src/domain/actions';
import type { BankDetails } from '../src/domain/types';
import { createOps, describe, smtpSender } from './ops';
import { createBackups, decodeBackup, r2Bucket } from './backup';

const PORT = Number(process.env.PORT) || 3000;
const APP_ENV = process.env.APP_ENV || 'local';
const DIST = resolve(process.env.STATIC_DIR || 'dist');
// The public company website (website/ in the repo). Served on the domains listed in WEBSITE_HOSTS
// (e.g. "allyfe.app,www.allyfe.app"), and under /website/ on any domain so it can be previewed on staging.
const WEBSITE = resolve(process.env.WEBSITE_DIR || 'website');
const WEBSITE_HOSTS = new Set((process.env.WEBSITE_HOSTS || '').split(',').map((h) => h.trim().toLowerCase()).filter(Boolean));
// Problems go to the log and, with SMTP set up, to the Allyfe team by email (see server/ops.ts).
const mailer = smtpSender();
const ops = createOps({ send: mailer, env: APP_ENV });
const logError = console.error.bind(console);
console.error = (...parts: unknown[]) => {
  logError(...parts);
  ops.report(typeof parts[0] === 'string' ? parts[0].split(' ').slice(0, 4).join(' ') : 'error', describe(parts));
};
process.on('unhandledRejection', (e) => console.error('unhandled rejection', e));
process.on('uncaughtException', (e) => {
  console.error('server crashed', e);
  // Give the email a moment, then exit so Railway restarts the server.
  void ops.flush().finally(() => setTimeout(() => process.exit(1), 2000).unref());
});
const MAX_BODY = 10 * 1024 * 1024; // photos travel as data URLs until the server moves them to R2

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
};

// Production never throws stored data away when the app's data format changes; test servers start again from the demo data.
const KEEP = APP_ENV === 'production';
const storage = process.env.DATABASE_URL ? await postgresStorage(process.env.DATABASE_URL, { keepOnVersionChange: KEEP }) : fileStorage(process.env.DATA_FILE || 'data/state.json', { keepOnVersionChange: KEEP });
// Testing shortcuts (reset, demo approvals, moving dates) are never allowed in production.
const DEMO = APP_ENV !== 'production';
// Real payments when a Paystack secret key is set. Payouts become real bank transfers only with PAYSTACK_TRANSFERS=on
// (Paystack allows transfers on Registered Business accounts only).
const PAYSTACK_KEY = process.env.PAYSTACK_SECRET_KEY?.trim() || '';
if (APP_ENV === 'production' && PAYSTACK_KEY.startsWith('sk_test_')) console.warn('WARNING: production is using a Paystack TEST key.');
// Test builds list the demo accounts on the sign-in screen, so they stay visible even to signed-out visitors.
const DEMO_IDS = APP_ENV !== 'production' ? DEMO_ACCOUNTS.map((d) => d.id) : [];
const viewFor = (state: Parameters<typeof viewForUser>[0], userId: string | null) => viewForUser(state, userId, DEMO_IDS);
// Daily backups go to a private R2 bucket (server/backup.ts).
const backupBucket =
  process.env.R2_BACKUP_BUCKET && process.env.R2_ACCOUNT_ID && process.env.R2_ACCESS_KEY_ID && process.env.R2_SECRET_ACCESS_KEY
    ? r2Bucket({ accountId: process.env.R2_ACCOUNT_ID, accessKeyId: process.env.R2_ACCESS_KEY_ID, secretAccessKey: process.env.R2_SECRET_ACCESS_KEY, bucket: process.env.R2_BACKUP_BUCKET, endpoint: process.env.R2_ENDPOINT || undefined })
    : undefined;
if (APP_ENV === 'production' && !backupBucket) console.warn('WARNING: production has no backups. Set R2_BACKUP_BUCKET and the R2 keys in Railway.');
// Restore: RESTORE_FROM names a backup; it is loaded once, before the server starts.
if (process.env.RESTORE_FROM) {
  const key = process.env.RESTORE_FROM.trim();
  const current = await storage.load().catch(() => null);
  if (current?.state.restoredFrom === key) console.warn(`RESTORE_FROM: ${key} was already restored. Remove RESTORE_FROM in Railway.`);
  else if (!backupBucket) throw new Error('RESTORE_FROM is set but the backup bucket is not. Nothing was changed.');
  else {
    const bytes = await backupBucket.get(key);
    if (!bytes) throw new Error(`RESTORE_FROM: no backup called ${key}. Nothing was changed.`);
    const file = decodeBackup(bytes);
    // A safety copy of what is there now, in case the wrong backup was picked.
    if (current) await backupBucket.put(`backups/${APP_ENV}/before-restore-${new Date().toISOString().replace(/[:.]/g, '-')}.json.gz`, (await import('./backup')).encodeBackup(APP_ENV, Date.now(), current.rev, current.state));
    file.state.restoredFrom = key;
    await storage.save(file.state, Math.max(file.rev, current?.rev ?? 0) + 1);
    console.warn(`RESTORED ${key} (saved ${new Date(file.at).toISOString()}, ${Object.keys(file.state.users).length} people, ${file.state.jobs.length} jobs). Remove RESTORE_FROM in Railway.`);
  }
}
// Allyfe staff who sign in to the admin screens (production has no demo admin).
const staff = adminsFromEnv(process.env.ADMIN_ACCOUNTS, normalizePhone);
staff.problems.forEach((p) => console.warn(p));
// A new production database starts empty, apart from the staff accounts. Staging starts with the demo people.
const core = await createCore(storage, { allowDemoActions: DEMO, simulatePayouts: DEMO && !PAYSTACK_KEY, seed: DEMO ? () => seedState() : () => emptyState(staff.admins) });
{
  // Staff added to ADMIN_ACCOUNTS later are created on the next start.
  const users = core.snapshot().state.users;
  const missing = staff.admins.filter((a) => !Object.values(users).some((u) => normalizePhone(u.phone) === normalizePhone(a.phone)));
  if (missing.length) await core.mutate((d) => void missing.forEach((a) => (d.users[a.id] = a)));
  for (const a of staff.admins) {
    const u = Object.values(core.snapshot().state.users).find((x) => normalizePhone(x.phone) === normalizePhone(a.phone));
    if (u && u.role !== 'admin') console.warn(`ADMIN_ACCOUNTS: ${a.phone} already has a ${u.role} account, so it was not made an admin.`);
  }
}
if (APP_ENV === 'production' && !Object.values(core.snapshot().state.users).some((u) => u.role === 'admin')) console.warn('WARNING: production has no admin. Set ADMIN_ACCOUNTS in Railway.');
const paystack = PAYSTACK_KEY ? paystackApi(PAYSTACK_KEY) : undefined;
const payments = paystack ? createPayments({ core, api: paystack, secretKey: PAYSTACK_KEY, transfers: process.env.PAYSTACK_TRANSFERS === 'on', demo: DEMO }) : undefined;
const PAYMENTS = !payments ? 'simulated' : PAYSTACK_KEY.startsWith('sk_live_') ? 'paystack-live' : 'paystack-test';
let paystackStatus = paystack ? 'checking' : 'not set up';
if (paystack)
  paystack
    .banks()
    .then((banks) => {
      paystackStatus = 'connected';
      const known = new Set(banks.map((b) => b.code));
      const missing = Object.entries(BANK_CODES).filter(([, c]) => !known.has(c));
      if (missing.length) console.warn('Paystack does not list these bank codes:', missing.map(([n, c]) => `${n} ${c}`).join(', '));
    })
    .catch((e: Error) => {
      paystackStatus = /invalid key|unauthori[sz]ed/i.test(e.message) ? 'key rejected' : 'unreachable';
      console.error('Paystack check failed:', e.message);
    });
// Releases payments clients didn't respond to within 3 days. Without Paystack, payouts are simulated here;
// with it, each payout and refund goes to Paystack and its webhook reports the result.
setInterval(() => {
  void core.tick().then(() => payments?.process());
}, 60_000).unref();
// BACKUPS=off: a restore-test copy reads backups but never writes or deletes any.
const backups = backupBucket && process.env.BACKUPS !== 'off' ? createBackups({ bucket: backupBucket, env: APP_ENV, snapshot: () => core.snapshot() }) : undefined;
backups?.start();
// Real texts when Termii is configured; otherwise staging shows the code on screen and production refuses.
const sms = process.env.TERMII_API_KEY ? termiiSender(process.env.TERMII_API_KEY, process.env.TERMII_SENDER_ID || 'Allyfe', process.env.TERMII_BASE_URL || undefined, process.env.TERMII_CHANNEL || 'dnd') : undefined;
const auth = await createAuth({ store: storage.auth, sms, showCodes: DEMO });

const media = createMediaStore(r2ConfigFromEnv());
if (APP_ENV === 'production' && !media.enabled) console.warn('WARNING: production has no photo storage. Set the R2 variables in Railway, or photos and ID cards are kept inside the database.');
if (APP_ENV === 'production' && !process.env.TERMII_API_KEY) console.warn('WARNING: production cannot send sign-in codes. Set TERMII_API_KEY in Railway.');
console.log(media.enabled ? 'Media: Cloudflare R2' : 'Media: inline (R2 not configured)');

/** Moves any uploaded photos in an action to R2; turns problems into a clear message for the person. */
async function withMedia<A extends { type: string }>(action: A, userId: string): Promise<{ action: A } | { status: number; error: string }> {
  try {
    return { action: await media.ingest(action, userId) };
  } catch (e) {
    if (e instanceof MediaError) return { status: 400, error: e.message };
    console.error(e);
    return { status: 502, error: "We couldn't save your photo just now. Check your connection and try again." };
  }
}

const userIdForPhone = (phone: string) => Object.values(core.snapshot().state.users).find((u) => normalizePhone(u.phone) === phone)?.id;
/** The signed-in person, unless their account was deleted. */
const liveUser = (req: IncomingMessage) => {
  const id = auth.userFor(bearer(req));
  const u = id ? core.snapshot().state.users[id] : undefined;
  return u && !u.deletedAt ? id : null;
};
const bearer = (req: IncomingMessage) => /^Bearer (.+)$/.exec(req.headers.authorization ?? '')?.[1];
/** The address people reach this server on, for Paystack to send them back to after paying. */
const originOf = (req: IncomingMessage) => process.env.PUBLIC_URL?.replace(/\/$/, '') || `${String(req.headers['x-forwarded-proto'] ?? 'http').split(',')[0]}://${req.headers.host}`;
/** Bank details as the bank has them (server-checked), or a message for the person. */
async function checkedBank(bank: BankDetails): Promise<{ bank: BankDetails } | { status: number; error: string }> {
  const plain = stripVerified({ bank }).bank!;
  if (!payments) return { bank: plain };
  try {
    return { bank: await payments.verifyBank(plain) };
  } catch (e) {
    if (e instanceof BankLookupError) return { status: e.status, error: e.message };
    throw e;
  }
}
const nonce = () => randomBytes(9).toString('base64url').toLowerCase().replace(/[^a-z0-9]/g, '').padEnd(8, 'x').slice(0, 16);

function send(res: ServerResponse, status: number, body?: unknown) {
  res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' });
  res.end(body === undefined ? undefined : JSON.stringify(body));
}

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((ok, fail) => {
    let size = 0;
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => {
      size += c.length;
      if (size > MAX_BODY) {
        fail(new Error('too large'));
        req.destroy();
      } else chunks.push(c);
    });
    req.on('end', () => ok(Buffer.concat(chunks).toString('utf8')));
    req.on('error', fail);
  });
}

const isFile = (file: string) => stat(file).then((s) => s.isFile(), () => false);

async function serveStatic(pathname: string, res: ServerResponse, root = DIST) {
  const safe = normalize(decodeURIComponent(pathname)).replace(/^(\.\.[/\\])+/, '');
  let file = join(root, safe);
  if (!file.startsWith(root + sep) && file !== root) return send(res, 404, { error: 'Not found' });
  if (root === WEBSITE) {
    // Plain pages: "/" is index.html, and "/privacy" works as well as "/privacy.html".
    if (!(await isFile(file))) file = (await isFile(file + '.html')) ? file + '.html' : join(file, 'index.html');
    if (!(await isFile(file))) {
      res.writeHead(404, { 'content-type': 'text/html; charset=utf-8' });
      return res.end('<!doctype html><title>Not found</title><p style="font-family:sans-serif">Page not found. <a href="/">Go to the Allyfe home page</a>.</p>');
    }
  } else if (!(await isFile(file))) {
    file = join(DIST, 'index.html'); // single-page app: unknown paths load the app
  }
  const ext = extname(file);
  const headers: Record<string, string> = { 'content-type': MIME[ext] || 'application/octet-stream' };
  headers['cache-control'] = file.includes(`${join(DIST, 'assets')}`) ? 'public, max-age=31536000, immutable' : 'no-cache';
  res.writeHead(200, headers);
  res.end(await readFile(file));
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url || '/', 'http://x');
  try {
    if (url.pathname === '/api/health')
      return send(res, 200, { ok: true, env: APP_ENV, rev: core.snapshot().rev, media: media.enabled ? 'r2' : 'inline', payments: PAYMENTS, alerts: mailer ? 'email' : 'log', backups: backups ? (backups.last ? `last ${new Date(backups.last.at).toISOString()}` : 'on') : 'off', paystack: paystackStatus, transfers: process.env.PAYSTACK_TRANSFERS === 'on' ? 'on' : 'off' });
    if (url.pathname === '/api/state' && req.method === 'GET') {
      const { rev, state } = core.snapshot();
      if (url.searchParams.get('since') === String(rev)) {
        res.writeHead(204, { 'cache-control': 'no-store' });
        return res.end();
      }
      // Each person gets only what they're allowed to see.
      const userId = liveUser(req);
      return send(res, 200, { rev, env: APP_ENV, payments: PAYMENTS, state: viewFor(state, userId && state.users[userId] ? userId : null) });
    }
    if (req.method === 'POST' && url.pathname.startsWith('/api/')) {
      let raw: string;
      let body: Record<string, unknown>;
      try {
        raw = await readBody(req);
      } catch {
        return send(res, 413, { error: 'That upload is too large. Try a smaller photo.' });
      }
      try {
        body = JSON.parse(raw || '{}');
      } catch {
        return send(res, 400, { error: 'Bad request.' });
      }
      const users = () => core.snapshot().state.users;
      switch (url.pathname) {
        case '/api/action': {
          // Who is acting comes from the session, never from the request body.
          const userId = liveUser(req);
          const isReset = (body.action as { type?: string })?.type === 'reset';
          if (!isReset && (!userId || !users()[userId])) return send(res, 401, { error: 'Please sign in again.', signedOut: true });
          const req0 = body as Parameters<typeof core.apply>[0];
          const m = req0.action ? await withMedia(req0.action, userId ?? '') : { action: req0.action };
          if ('error' in m) return send(res, m.status, { error: m.error });
          let action: Action = m.action;
          const viewNow = () => viewFor(core.snapshot().state, userId && core.snapshot().state.users[userId] ? userId : null);
          // A new bank account is looked up with the bank before the name check.
          if (action?.type === 'setPayoutAccount') {
            const b = await checkedBank(action.bank);
            if ('error' in b) return send(res, b.status, { error: b.error, rev: core.snapshot().rev, state: viewNow() });
            action = { ...action, bank: b.bank };
          }
          // Production never pretends a payment happened: without Paystack, paying is switched off.
          if (!payments && !DEMO && PAYING_ACTIONS.includes(action?.type))
            return send(res, 503, { error: 'Payments are not open yet. Please try again soon.', rev: core.snapshot().rev, state: viewNow() });
          // With Paystack, an action that takes the client's money waits for the payment at checkout.
          if (payments && userId && PAYING_ACTIONS.includes(action?.type)) {
            const now = Number.isFinite(req0.now) && Math.abs(req0.now - Date.now()) < 60_000 ? req0.now : Date.now();
            const p = await payments.start(userId, action, now, String(req0.nonce ?? ''), originOf(req));
            if (p.kind === 'pay') return send(res, 402, { pay: { url: p.url, ref: p.ref, amount: p.amount }, rev: core.snapshot().rev, state: viewNow() });
            if (p.kind === 'error') return send(res, p.status, { error: p.error, rev: core.snapshot().rev, state: viewNow() });
          }
          const r = await core.apply({ ...req0, action, userId: userId ?? '' });
          if (r.ok) void payments?.process();
          if (r.ok && action?.type === 'deleteAccount') {
            await auth.revoke(bearer(req));
            return send(res, 200, { deleted: true, rev: r.rev, state: viewFor(r.state, null) });
          }
          const view = viewFor(r.state, userId && r.state.users[userId] ? userId : null);
          return r.ok ? send(res, 200, { rev: r.rev, state: view }) : send(res, r.status, { error: r.error, rev: r.rev, state: view });
        }
        case '/api/pay/confirm': {
          // The client is back from Paystack's checkout: confirm the payment and apply what it paid for.
          const userId = liveUser(req);
          if (!userId || !users()[userId]) return send(res, 401, { error: 'Please sign in again.', signedOut: true });
          if (!payments) return send(res, 404, { error: 'Payments are not set up here.' });
          const r = await payments.complete(String(body.reference ?? ''), userId);
          void payments.process();
          const { rev, state } = core.snapshot();
          return send(res, r.ok ? 200 : r.status, { ...r, rev, state: viewFor(state, userId) });
        }
        case '/api/paystack/webhook': {
          if (!payments) return send(res, 404, { error: 'Not found' });
          const ok = await payments.webhook(raw, req.headers['x-paystack-signature'] as string | undefined);
          if (ok) void payments.process();
          return send(res, ok ? 200 : 401, { ok });
        }
        case '/api/auth/start': {
          const r = await auth.start(String(body.phone ?? ''), body.purpose === 'signup' ? 'signup' : 'signin', (p) => !!userIdForPhone(p));
          return r.ok ? send(res, 200, r) : send(res, r.status, { error: r.error });
        }
        case '/api/auth/verify': {
          const r = await auth.verify(String(body.phone ?? ''), String(body.code ?? ''), userIdForPhone);
          return r.ok ? send(res, 200, r) : send(res, r.status, { error: r.error });
        }
        case '/api/auth/register': {
          const phone = auth.takeTicket(String(body.ticket ?? ''));
          if (!phone) return send(res, 400, { error: 'Your phone check has expired. Start again.' });
          let profile = body.profile as SignupProfile;
          if (profile && typeof profile === 'object' && 'bank' in profile && profile.bank) {
            const b = await checkedBank(profile.bank);
            if ('error' in b) return send(res, b.status, { error: b.error });
            profile = { ...profile, bank: b.bank };
          }
          const m = await withMedia({ type: 'registerUser', profile }, '');
          if ('error' in m) return send(res, m.status, { error: m.error });
          const r = await core.register(phone, m.action.profile, nonce());
          if (!r.ok) return send(res, r.status, { error: r.error });
          const userId = (r as { userId: string }).userId;
          return send(res, 200, { token: await auth.issue(userId), userId, rev: r.rev, state: viewFor(r.state, userId) });
        }
        case '/api/media/signed': {
          // A 5-minute link to a private document (ID, CAC…), for its owner or Allyfe staff only.
          const userId = liveUser(req);
          const u = userId ? users()[userId] : undefined;
          if (!u) return send(res, 401, { error: 'Please sign in again.', signedOut: true });
          const link = media.signedUrl(String(body.ref ?? ''), u);
          return link ? send(res, 200, { url: link }) : send(res, 403, { error: 'You cannot open this document.' });
        }
        case '/api/backups/run': {
          // Admin: back up now (e.g. before a risky change).
          const userId = liveUser(req);
          if (!userId || users()[userId]?.role !== 'admin') return send(res, 403, { error: 'Admins only.' });
          if (!backups) return send(res, 400, { error: 'Backups are not set up. Add R2_BACKUP_BUCKET and the R2 keys in Railway.' });
          try {
            return send(res, 200, { ok: true, ...(await backups.backup()) });
          } catch (e) {
            console.error('backup failed', e instanceof Error ? e.message : e);
            return send(res, 500, { error: 'The backup failed. Allyfe has been emailed the details.' });
          }
        }
        case '/api/ops/test': {
          // Admin: check that problem emails arrive.
          const userId = liveUser(req);
          if (!userId || users()[userId]?.role !== 'admin') return send(res, 403, { error: 'Admins only.' });
          if (!mailer) return send(res, 400, { error: 'Email alerts are not set up. Add SMTP_USER and SMTP_PASS in Railway.' });
          ops.report('test', `A test alert sent by ${users()[userId].name}.`);
          await ops.flush();
          return send(res, 200, { ok: true, to: process.env.ALERT_EMAIL || process.env.SMTP_USER });
        }
        case '/api/auth/signout':
          await auth.revoke(bearer(req));
          return send(res, 200, { ok: true });
        case '/api/auth/demo': {
          // Staging only: one tap into a demo account.
          if (!DEMO) return send(res, 403, { error: 'Demo accounts are turned off here.' });
          const id = String(body.userId ?? '');
          if (!DEMO_ACCOUNTS.some((d) => d.id === id) || !users()[id]) return send(res, 404, { error: 'Demo account not found.' });
          return send(res, 200, { token: await auth.issue(id), userId: id });
        }
      }
    }
    if (url.pathname === '/api/backups' && req.method === 'GET') {
      const userId = liveUser(req);
      if (!userId || core.snapshot().state.users[userId]?.role !== 'admin') return send(res, 403, { error: 'Admins only.' });
      if (!backups) return send(res, 400, { error: 'Backups are not set up.' });
      return send(res, 200, { backups: await backups.list() });
    }
    if (url.pathname === '/api/auth/me' && req.method === 'GET') {
      const userId = liveUser(req);
      return userId && core.snapshot().state.users[userId] ? send(res, 200, { userId }) : send(res, 401, { error: 'Signed out' });
    }
    if (url.pathname.startsWith('/api/')) return send(res, 404, { error: 'Not found' });
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, { error: 'Method not allowed' });
    const host = String(req.headers.host ?? '').split(':')[0].toLowerCase();
    if (WEBSITE_HOSTS.has(host)) return await serveStatic(url.pathname, res, WEBSITE);
    if (url.pathname === '/website') {
      res.writeHead(301, { location: '/website/' });
      return res.end();
    }
    if (url.pathname.startsWith('/website/')) return await serveStatic(url.pathname.slice('/website'.length), res, WEBSITE);
    return await serveStatic(url.pathname, res);
  } catch (e) {
    console.error(e);
    if (!res.headersSent) send(res, 500, { error: 'Server error' });
  }
});

server.listen(PORT, () => console.log(`Allyfe (${APP_ENV}) on :${PORT} · storage: ${process.env.DATABASE_URL ? 'postgres' : 'file'} · sms: ${sms ? 'termii' : DEMO ? 'codes shown on screen' : 'NOT SET UP'} · alerts: ${mailer ? 'email' : 'log only'} · backups: ${backups ? 'daily to R2' : 'OFF'}`));
for (const sig of ['SIGTERM', 'SIGINT'] as const) process.on(sig, () => server.close(() => process.exit(0)));
