/**
 * Tells the Allyfe team by email when something goes wrong on the server: a crash, a failed save, a payment
 * provider error, a payout the bank refused.
 *
 * Problems are collected and sent together: the first one goes out after a short wait (so a burst becomes one
 * email), then at most one email every 10 minutes. Without SMTP settings, problems only go to the log.
 *
 * Railway variables (Zoho Mail: create an app password under Security → App passwords):
 *   SMTP_USER   the mailbox that sends, e.g. admin@allyfe.app
 *   SMTP_PASS   its app password (secret)
 *   SMTP_HOST   default smtp.zoho.com     SMTP_PORT  default 465
 *   ALERT_EMAIL who receives alerts, default SMTP_USER (comma-separated for several)
 */
import nodemailer from 'nodemailer';

export type Problem = { kind: string; text: string; at: number };
export type SendMail = (subject: string, text: string) => Promise<void>;

const FIRST_WAIT = 30_000;
const GAP = 10 * 60_000;
const MAX_HELD = 50;

export function createOps(o: { send?: SendMail; env: string; now?: () => number; timer?: (fn: () => void, ms: number) => unknown }) {
  const now = o.now ?? Date.now;
  const timer = o.timer ?? ((fn, ms) => setTimeout(fn, ms).unref());
  let held: Problem[] = [];
  let dropped = 0;
  let lastSent = -Infinity;
  let scheduled = false;
  let sending = false;

  async function flush() {
    scheduled = false;
    if (!o.send || !held.length || sending) return;
    const batch = held;
    const extra = dropped;
    held = [];
    dropped = 0;
    sending = true;
    lastSent = now();
    const kinds = [...new Set(batch.map((p) => p.kind))];
    const subject = `[Allyfe ${o.env}] ${batch.length + extra} problem${batch.length + extra > 1 ? 's' : ''}: ${kinds.join(', ')}`.slice(0, 160);
    const text =
      batch.map((p) => `${new Date(p.at).toISOString()}  ${p.kind}\n${p.text}`).join('\n\n') +
      (extra ? `\n\n…and ${extra} more (see the Railway logs).` : '') +
      `\n\nSent by the Allyfe server (${o.env}). Details are in the Railway logs.`;
    try {
      await o.send(subject, text);
    } catch (e) {
      // Never report a mail failure by email; just log it.
      process.stderr.write(`ops email failed: ${e instanceof Error ? e.message : String(e)}\n`);
    } finally {
      sending = false;
      if (held.length) schedule();
    }
  }

  function schedule() {
    if (scheduled || !o.send) return;
    scheduled = true;
    const wait = Math.max(FIRST_WAIT, lastSent + GAP - now());
    timer(() => void flush(), wait);
  }

  return {
    report(kind: string, text: string) {
      if (held.length >= MAX_HELD) dropped++;
      else held.push({ kind, text: text.slice(0, 2000), at: now() });
      schedule();
    },
    flush,
    get pending() {
      return held.length;
    },
  };
}
export type Ops = ReturnType<typeof createOps>;

/** Email through SMTP (Zoho by default), or nothing if SMTP isn't set up. */
export function smtpSender(env: NodeJS.ProcessEnv = process.env): SendMail | undefined {
  const user = env.SMTP_USER;
  const pass = env.SMTP_PASS;
  if (!user || !pass) return undefined;
  const port = Number(env.SMTP_PORT || 465);
  const t = nodemailer.createTransport({ host: env.SMTP_HOST || 'smtp.zoho.com', port, secure: port === 465, auth: { user, pass } });
  const to = env.ALERT_EMAIL || user;
  return async (subject, text) => {
    await t.sendMail({ from: `Allyfe alerts <${user}>`, to, subject, text });
  };
}

/** Text of whatever was logged or thrown. */
export const describe = (parts: unknown[]) =>
  parts.map((p) => (p instanceof Error ? `${p.message}${p.stack ? `\n${p.stack.split('\n').slice(1, 6).join('\n')}` : ''}` : typeof p === 'string' ? p : JSON.stringify(p))).join(' ');
