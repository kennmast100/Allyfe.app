import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import pg from 'pg';
import type { Storage } from './core';
import type { AuthStore } from './auth';
import type { AppState } from '../src/domain/types';
import { STATE_VERSION } from '../src/domain/seed';

/** Lists of records stored one row each, in the order the app keeps them, with the field that identifies each record. */
const LISTS: Record<string, string> = { jobs: 'id', posts: 'id', tickets: 'id', payouts: 'id', charges: 'ref' };
/** Records keyed by an id (people) or by a person's id (their wallet, transactions, alerts…), stored one row each. */
const MAPS = ['users', 'wallets', 'txns', 'alerts', 'favourites', 'saved'] as const;
type Row = { kind: string; id: string; json: string };

/** Splits the state into rows (one per person, job, post…) plus a few small settings. */
export function toRows(state: AppState): { rows: Row[]; meta: Record<string, unknown> } {
  const rows: Row[] = [];
  const meta: Record<string, unknown> = {};
  const st = state as unknown as Record<string, unknown>;
  for (const [key, value] of Object.entries(st)) {
    if (key in LISTS) {
      const list = value as Record<string, unknown>[] | undefined;
      const idOf = (x: Record<string, unknown>) => {
        const id = x[LISTS[key]];
        if (typeof id !== 'string' || !id) throw new Error(`A ${key} record has no ${LISTS[key]}; refusing to save.`);
        return id;
      };
      meta['order:' + key] = list ? list.map(idOf) : null;
      for (const x of list ?? []) rows.push({ kind: key, id: idOf(x), json: JSON.stringify(x) });
    } else if ((MAPS as readonly string[]).includes(key)) {
      const rec = value as Record<string, unknown> | undefined;
      meta['has:' + key] = rec !== undefined;
      for (const [id, x] of Object.entries(rec ?? {})) rows.push({ kind: key, id, json: JSON.stringify(x) });
    } else if (key !== 'sessionUserId') meta[key] = value;
  }
  return { rows, meta };
}

/** Puts the rows back together into the state the app works with. */
export function fromRows(rows: { kind: string; id: string; data: unknown }[], meta: Record<string, unknown>): AppState {
  const st: Record<string, unknown> = { sessionUserId: null };
  const byKind = new Map<string, Map<string, unknown>>();
  for (const r of rows) {
    if (!byKind.has(r.kind)) byKind.set(r.kind, new Map());
    byKind.get(r.kind)!.set(r.id, r.data);
  }
  for (const [key, value] of Object.entries(meta)) {
    if (key.startsWith('order:')) {
      const kind = key.slice(6);
      const found = byKind.get(kind) ?? new Map();
      st[kind] = value === null ? undefined : (value as string[]).map((id) => found.get(id)).filter((x) => x !== undefined);
    } else if (key.startsWith('has:')) {
      const kind = key.slice(4);
      st[kind] = value ? Object.fromEntries(byKind.get(kind) ?? []) : undefined;
    } else st[key] = value;
  }
  for (const k of Object.keys(st)) if (st[k] === undefined) delete st[k];
  return st as unknown as AppState;
}

/**
 * Postgres storage. Each person, job, post, payout, wallet… is its own row in `allyfe_records`,
 * and each save writes only the rows that changed, in one transaction with the new revision number.
 * Data saved by the older one-row layout (`allyfe_state`) is moved across on first start; that row is left as a backup.
 */
/**
 * Whether stored data saved by another version of the app can be used.
 * Test servers start again from the demo data. With `keep` (production) older data is kept and carried
 * forward (new fields are optional), and data from a newer version stops the server so nothing is overwritten.
 */
export function accepted<T extends { state: AppState }>(saved: T | null | undefined, keep: boolean): T | null {
  if (!saved?.state) return null;
  const v = saved.state.version;
  if (v === STATE_VERSION) return saved;
  if (!keep) return null;
  if (typeof v === 'number' && v > STATE_VERSION) throw new Error(`The database was saved by a newer Allyfe (data version ${v}; this build is ${STATE_VERSION}). Deploy the newer build. Nothing was changed.`);
  console.warn(`Carrying data version ${v} forward to ${STATE_VERSION}.`);
  saved.state.version = STATE_VERSION;
  return saved;
}

export async function postgresStorage(url: string, opts: { keepOnVersionChange?: boolean } = {}): Promise<Storage & { auth: AuthStore }> {
  const pool = new pg.Pool({ connectionString: url, max: 3, ssl: /localhost|127\.0\.0\.1|\.railway\.internal/.test(url) ? false : { rejectUnauthorized: false } });
  await pool.query('create table if not exists allyfe_auth (id int primary key, data jsonb not null, updated_at timestamptz not null default now())');
  await pool.query(`create table if not exists allyfe_records (
    kind text not null, id text not null, data jsonb not null, updated_at timestamptz not null default now(), primary key (kind, id))`);
  await pool.query('create table if not exists allyfe_meta (key text primary key, value jsonb, updated_at timestamptz not null default now())');
  const auth: AuthStore = {
    async load() {
      const r = await pool.query('select data from allyfe_auth where id = 1');
      return r.rowCount ? r.rows[0].data : null;
    },
    async save(d) {
      await pool.query('insert into allyfe_auth (id, data, updated_at) values (1, $1, now()) on conflict (id) do update set data = excluded.data, updated_at = now()', [JSON.stringify(d)]);
    },
  };

  // What the database holds now, so a save can send only the differences.
  let saved: { rows: Map<string, string>; meta: Map<string, string> } | null = null;
  const remember = (rows: Row[], meta: Record<string, unknown>) => {
    saved = { rows: new Map(rows.map((r) => [r.kind + '\u0000' + r.id, r.json])), meta: new Map(Object.entries(meta).map(([k, v]) => [k, JSON.stringify(v ?? null)])) };
  };

  return {
    auth,
    async load() {
      const m = await pool.query('select key, value from allyfe_meta');
      if (m.rowCount) {
        const meta = Object.fromEntries(m.rows.map((r) => [r.key, r.value]));
        const rev = Number(meta.rev);
        delete meta.rev;
        const r = await pool.query('select kind, id, data from allyfe_records');
        const state = fromRows(r.rows, meta);
        if (!accepted({ state }, !!opts.keepOnVersionChange)) return null;
        const split = toRows(state);
        remember(split.rows, split.meta);
        return { state, rev };
      }
      // Older layout: one row with everything. Its first save here writes every row.
      const old = await pool.query("select to_regclass('allyfe_state') as t");
      if (!old.rows[0].t) return null;
      const r = await pool.query('select rev, data from allyfe_state where id = 1');
      if (!r.rowCount) return null;
      const state = r.rows[0].data as AppState;
      return accepted({ state, rev: r.rows[0].rev as number }, !!opts.keepOnVersionChange);
    },
    async save(state, rev) {
      const { rows, meta } = toRows(state);
      const prev = saved;
      const changed = rows.filter((r) => prev?.rows.get(r.kind + '\u0000' + r.id) !== r.json);
      const live = new Set(rows.map((r) => r.kind + '\u0000' + r.id));
      const gone = prev ? [...prev.rows.keys()].filter((k) => !live.has(k)).map((k) => k.split('\u0000')) : [];
      const metaChanged = Object.entries({ ...meta, rev }).filter(([k, v]) => k === 'rev' || prev?.meta.get(k) !== JSON.stringify(v ?? null));
      const client = await pool.connect();
      try {
        await client.query('begin');
        if (!prev) {
          // Nothing known about what's stored (first start or a reset): replace everything.
          await client.query('delete from allyfe_records');
          await client.query('delete from allyfe_meta');
        }
        for (let i = 0; i < changed.length; i += 500) {
          const part = changed.slice(i, i + 500);
          await client.query(
            `insert into allyfe_records (kind, id, data, updated_at)
             select k, i, d::jsonb, now() from unnest($1::text[], $2::text[], $3::text[]) as t(k, i, d)
             on conflict (kind, id) do update set data = excluded.data, updated_at = now()`,
            [part.map((r) => r.kind), part.map((r) => r.id), part.map((r) => r.json)],
          );
        }
        if (gone.length)
          await client.query('delete from allyfe_records r using unnest($1::text[], $2::text[]) as t(k, i) where r.kind = t.k and r.id = t.i', [gone.map((g) => g[0]), gone.map((g) => g[1])]);
        await client.query(
          `insert into allyfe_meta (key, value, updated_at)
           select k, v::jsonb, now() from unnest($1::text[], $2::text[]) as t(k, v)
           on conflict (key) do update set value = excluded.value, updated_at = now()`,
          [metaChanged.map(([k]) => k), metaChanged.map(([, v]) => JSON.stringify(v ?? null))],
        );
        await client.query('commit');
      } catch (e) {
        await client.query('rollback').catch(() => {});
        saved = null; // unsure what the database holds now: the next save rewrites everything
        throw e;
      } finally {
        client.release();
      }
      remember(rows, meta);
    },
  };
}

/** File storage for local runs. Writes to a temp file first so a crash can't leave half a file. */
export function fileStorage(path: string, opts: { keepOnVersionChange?: boolean } = {}): Storage & { auth: AuthStore } {
  const authPath = path.replace(/\.json$/, '') + '.auth.json';
  return {
    auth: {
      async load() {
        try {
          return JSON.parse(await readFile(authPath, 'utf8'));
        } catch {
          return null;
        }
      },
      async save(d) {
        await mkdir(dirname(authPath), { recursive: true });
        await writeFile(authPath + '.tmp', JSON.stringify(d));
        await rename(authPath + '.tmp', authPath);
      },
    },
    async load() {
      try {
        const saved = JSON.parse(await readFile(path, 'utf8')) as { state: AppState; rev: number };
        return accepted(saved, !!opts.keepOnVersionChange);
      } catch (e) {
        if (e instanceof Error && /newer Allyfe/.test(e.message)) throw e;
        return null;
      }
    },
    async save(state, rev) {
      await mkdir(dirname(path), { recursive: true });
      await writeFile(path + '.tmp', JSON.stringify({ state, rev }));
      await rename(path + '.tmp', path);
    },
  };
}
