/**
 * Daily database backups to a private R2 bucket, and restoring one.
 *
 * Every night (about 02:00 in Nigeria) the whole app state is written as one gzipped JSON file:
 *   backups/<env>/allyfe-<env>-<YYYY-MM-DD>-rev<rev>.json.gz
 * Kept: every backup from the last 30 days, plus the first backup of each month for a year.
 * A failed backup is logged with console.error, which also emails the team (server/ops.ts).
 *
 * Railway variables: the R2 keys already used for photos (R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY),
 * plus R2_BACKUP_BUCKET (e.g. allyfe-backups). The bucket must stay private.
 *
 * To restore: set RESTORE_FROM to a backup's key (as listed by an admin at /api/backups) and restart.
 * The server loads it before starting, marks it as restored so a later restart doesn't load it again,
 * and the variable can then be removed.
 */
import { gunzipSync, gzipSync } from 'node:zlib';
import { encodePath, enc, sha256, signHeaders } from './r2';
import type { AppState } from '../src/domain/types';

export type BackupFile = { format: 'allyfe-backup'; version: 1; env: string; at: number; rev: number; state: AppState };
export type Bucket = {
  put(key: string, body: Buffer): Promise<void>;
  get(key: string): Promise<Buffer | null>;
  list(prefix: string): Promise<{ key: string; size: number }[]>;
  remove(key: string): Promise<void>;
};

const DAY = 86_400_000;
/** 02:00 in Nigeria (UTC+1) is 01:00 UTC. */
const RUN_HOUR_UTC = 1;

export const backupKey = (env: string, at: number, rev: number) => `backups/${env}/allyfe-${env}-${new Date(at).toISOString().slice(0, 10)}-rev${rev}.json.gz`;
const dayOf = (key: string) => /(\d{4}-\d{2}-\d{2})-rev\d+\.json\.gz$/.exec(key)?.[1];

export function encodeBackup(env: string, at: number, rev: number, state: AppState): Buffer {
  const file: BackupFile = { format: 'allyfe-backup', version: 1, env, at, rev, state };
  return gzipSync(Buffer.from(JSON.stringify(file)), { level: 9 });
}

export function decodeBackup(bytes: Buffer): BackupFile {
  const file = JSON.parse(gunzipSync(bytes).toString('utf8')) as BackupFile;
  if (file?.format !== 'allyfe-backup' || !file.state?.users || !Array.isArray(file.state.jobs)) throw new Error('That file is not an Allyfe backup.');
  return file;
}

/** Which backups to delete: older than 30 days, unless it's the first of its month and under a year old. */
export function toPrune(keys: string[], now: number): string[] {
  const dated = keys.map((key) => ({ key, day: dayOf(key) })).filter((x): x is { key: string; day: string } => !!x.day).sort((a, b) => a.key.localeCompare(b.key));
  const firstOfMonth = new Set<string>();
  const seen = new Set<string>();
  for (const x of dated) {
    const m = x.day.slice(0, 7);
    if (!seen.has(m)) {
      seen.add(m);
      firstOfMonth.add(x.key);
    }
  }
  return dated
    .filter((x) => {
      const age = now - Date.parse(x.day + 'T00:00:00Z');
      if (age <= 30 * DAY) return false;
      if (firstOfMonth.has(x.key) && age <= 366 * DAY) return false;
      return true;
    })
    .map((x) => x.key);
}

export function createBackups(o: { bucket: Bucket; env: string; snapshot: () => { rev: number; state: AppState }; now?: () => number }) {
  const now = o.now ?? Date.now;
  const prefix = `backups/${o.env}/`;
  let running: Promise<{ key: string; bytes: number }> | null = null;
  let last: { key: string; at: number; bytes: number } | null = null;

  async function run() {
    const { rev, state } = o.snapshot();
    const at = now();
    const key = backupKey(o.env, at, rev);
    const body = encodeBackup(o.env, at, rev, state);
    await o.bucket.put(key, body);
    // Read it back: a backup that can't be opened is no backup.
    const check = await o.bucket.get(key);
    if (!check || decodeBackup(check).rev !== rev) throw new Error(`backup ${key} could not be read back`);
    last = { key, at, bytes: body.length };
    const all = await o.bucket.list(prefix);
    for (const k of toPrune(all.map((x) => x.key), at)) await o.bucket.remove(k);
    console.log(`backup saved: ${key} (${Math.round(body.length / 1024)} KB)`);
    return { key, bytes: body.length };
  }

  return {
    /** Back up now (one at a time). */
    backup() {
      running ??= run().finally(() => (running = null));
      return running;
    },
    async list() {
      return (await o.bucket.list(prefix)).sort((a, b) => b.key.localeCompare(a.key));
    },
    get last() {
      return last;
    },
    /** Runs daily at about 02:00 Nigeria time, and once soon after start if today's backup is missing. */
    start() {
      const safe = () =>
        void this.backup().catch((e) => console.error('backup failed', e instanceof Error ? e.message : e));
      const msToNext = () => {
        const d = new Date(now());
        const next = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), RUN_HOUR_UTC);
        return (next > now() ? next : next + DAY) - now();
      };
      const schedule = () => setTimeout(() => (safe(), schedule()), msToNext()).unref();
      schedule();
      setTimeout(async () => {
        try {
          const today = new Date(now()).toISOString().slice(0, 10);
          if (!(await o.bucket.list(prefix)).some((x) => dayOf(x.key) === today)) safe();
        } catch (e) {
          console.error('backup failed', e instanceof Error ? e.message : e);
        }
      }, 60_000).unref();
    },
  };
}
export type Backups = ReturnType<typeof createBackups>;

/** A private R2 (S3-compatible) bucket. */
export function r2Bucket(o: { accountId: string; accessKeyId: string; secretAccessKey: string; bucket: string; endpoint?: string; fetch?: typeof fetch }): Bucket {
  const base = o.endpoint ?? `https://${o.accountId}.r2.cloudflarestorage.com`;
  const host = new URL(base).host;
  const creds = { accessKeyId: o.accessKeyId, secretAccessKey: o.secretAccessKey, region: 'auto' };
  const doFetch = o.fetch ?? fetch;
  async function call(method: string, key: string, opts: { body?: Buffer; query?: Record<string, string> } = {}) {
    const path = `/${o.bucket}${key ? '/' + key : ''}`;
    const query = Object.keys(opts.query ?? {})
      .sort()
      .map((k) => `${enc(k)}=${enc(opts.query![k])}`)
      .join('&');
    const extra: Record<string, string> = opts.body ? { 'content-type': 'application/gzip', 'content-length': String(opts.body.length) } : {};
    const headers = signHeaders({ ...creds, method, path, query, headers: { host, ...extra }, payloadHash: sha256(opts.body ?? ''), now: new Date() });
    delete (headers as Record<string, string>).host;
    return doFetch(`${base}${encodePath(path)}${query ? '?' + query : ''}`, { method, headers, body: opts.body ? new Uint8Array(opts.body) : undefined });
  }
  const failed = async (what: string, r: Response) => new Error(`R2 ${what} failed: ${r.status} ${(await r.text().catch(() => '')).slice(0, 200)}`);
  return {
    async put(key, body) {
      const r = await call('PUT', key, { body });
      if (!r.ok) throw await failed('upload', r);
    },
    async get(key) {
      const r = await call('GET', key);
      if (r.status === 404) return null;
      if (!r.ok) throw await failed('download', r);
      return Buffer.from(await r.arrayBuffer());
    },
    async list(prefix) {
      const out: { key: string; size: number }[] = [];
      let token: string | undefined;
      do {
        const r = await call('GET', '', { query: { 'list-type': '2', prefix, ...(token ? { 'continuation-token': token } : {}) } });
        if (!r.ok) throw await failed('list', r);
        const xml = await r.text();
        for (const m of xml.matchAll(/<Contents>([\s\S]*?)<\/Contents>/g)) {
          const key = /<Key>([\s\S]*?)<\/Key>/.exec(m[1])?.[1];
          const size = Number(/<Size>(\d+)<\/Size>/.exec(m[1])?.[1] ?? 0);
          if (key) out.push({ key: key.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>'), size });
        }
        token = /<IsTruncated>true<\/IsTruncated>/.test(xml) ? /<NextContinuationToken>([\s\S]*?)<\/NextContinuationToken>/.exec(xml)?.[1] : undefined;
      } while (token);
      return out;
    },
    async remove(key) {
      const r = await call('DELETE', key);
      if (!r.ok && r.status !== 404) throw await failed('delete', r);
    },
  };
}

/** Bucket kept in memory (tests). */
export function memoryBucket(): Bucket & { files: Map<string, Buffer> } {
  const files = new Map<string, Buffer>();
  return {
    files,
    async put(k, b) {
      files.set(k, Buffer.from(b));
    },
    async get(k) {
      return files.get(k) ?? null;
    },
    async list(p) {
      return [...files].filter(([k]) => k.startsWith(p)).map(([key, b]) => ({ key, size: b.length }));
    },
    async remove(k) {
      files.delete(k);
    },
  };
}
