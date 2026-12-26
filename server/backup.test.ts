import { describe, expect, it } from 'vitest';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { backupKey, createBackups, decodeBackup, encodeBackup, memoryBucket, r2Bucket, toPrune } from './backup';
import { accepted, fileStorage } from './storage';
import { STATE_VERSION, emptyState, seedState, adminsFromEnv } from '../src/domain/seed';
import { normalizePhone } from '../src/domain/rules';

const DAY = 86_400_000;
const at = (d: string) => Date.parse(d + 'T01:00:00Z');

describe('backups', () => {
  it('writes a backup that opens again, with the whole state', async () => {
    const bucket = memoryBucket();
    const state = seedState(at('2027-01-10'));
    const b = createBackups({ bucket, env: 'production', snapshot: () => ({ rev: 42, state }), now: () => at('2027-01-10') });
    const r = await b.backup();
    expect(r.key).toBe('backups/production/allyfe-production-2027-01-10-rev42.json.gz');
    const file = decodeBackup(bucket.files.get(r.key)!);
    expect(file).toMatchObject({ format: 'allyfe-backup', env: 'production', rev: 42 });
    expect(file.state).toEqual(state);
    expect(r.bytes).toBeLessThan(JSON.stringify(state).length / 3); // compressed
  });

  it('keeps 30 days of backups plus the first of each month for a year', () => {
    const now = at('2027-12-31');
    const keys: string[] = [];
    for (let t = at('2026-11-01'); t <= now; t += DAY) keys.push(backupKey('production', t, 1));
    const gone = new Set(toPrune(keys, now));
    const kept = keys.filter((k) => !gone.has(k));
    expect(kept.filter((k) => k.includes('2027-12'))).toHaveLength(31 - 0); // the last 30 days (and 1 Dec)
    expect(kept).toContain(backupKey('production', at('2027-03-01'), 1));
    expect(kept).not.toContain(backupKey('production', at('2027-03-02'), 1));
    expect(kept).not.toContain(backupKey('production', at('2026-11-01'), 1)); // over a year old
    expect(kept.length).toBeLessThan(45);
  });

  it('refuses a file that is not an Allyfe backup', () => {
    expect(() => decodeBackup(encodeBackup('x', 0, 1, {} as never))).toThrow(/not an Allyfe backup/);
  });

  it('signs R2 requests and reads a bucket listing', async () => {
    const calls: { url: string; method: string; auth: string }[] = [];
    const fake = (async (url: string, init: RequestInit) => {
      calls.push({ url, method: String(init.method), auth: String((init.headers as Record<string, string>).authorization) });
      if (init.method === 'GET' && url.includes('list-type=2'))
        return new Response('<ListBucketResult><Contents><Key>backups/production/a.json.gz</Key><Size>12</Size></Contents><IsTruncated>false</IsTruncated></ListBucketResult>');
      return new Response('', { status: 200 });
    }) as unknown as typeof fetch;
    const b = r2Bucket({ accountId: 'acc', accessKeyId: 'AK', secretAccessKey: 'SK', bucket: 'allyfe-backups', fetch: fake });
    await b.put('backups/production/a.json.gz', Buffer.from('x'));
    expect(await b.list('backups/production/')).toEqual([{ key: 'backups/production/a.json.gz', size: 12 }]);
    expect(calls[0].url).toBe('https://acc.r2.cloudflarestorage.com/allyfe-backups/backups/production/a.json.gz');
    expect(calls[1].url).toBe('https://acc.r2.cloudflarestorage.com/allyfe-backups?list-type=2&prefix=backups%2Fproduction%2F');
    expect(calls[1].auth).toMatch(/^AWS4-HMAC-SHA256 Credential=AK\//);
  });
});

describe('production data', () => {
  it('starts empty apart from the staff in ADMIN_ACCOUNTS', () => {
    const { admins, problems } = adminsFromEnv('Ada Obi|0803 000 0000|Aba; Bad entry', normalizePhone);
    expect(problems).toHaveLength(1);
    const s = emptyState(admins);
    expect(Object.values(s.users)).toEqual([expect.objectContaining({ role: 'admin', name: 'Ada Obi', city: 'Aba', id: 'admin-8030000000' })]);
    expect(s.posts).toEqual([]);
  });

  it('keeps older data in production and refuses data from a newer build', () => {
    const old = { state: { ...emptyState(), version: STATE_VERSION - 1 }, rev: 5 };
    expect(accepted(structuredClone(old), false)).toBeNull(); // staging: start again
    expect(accepted(structuredClone(old), true)!.state.version).toBe(STATE_VERSION);
    expect(() => accepted({ state: { ...emptyState(), version: STATE_VERSION + 1 } }, true)).toThrow(/newer Allyfe/);
  });

  it('restores a backup into storage', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'allyfe-restore-'));
    const store = fileStorage(join(dir, 'state.json'), { keepOnVersionChange: true });
    const before = seedState(1);
    const file = decodeBackup(encodeBackup('production', 1, 7, before));
    await store.save(emptyState(), 99);
    await store.save({ ...file.state, restoredFrom: 'k' }, 100);
    const back = await store.load();
    expect(back!.rev).toBe(100);
    expect(Object.keys(back!.state.users)).toEqual(Object.keys(before.users));
    expect(back!.state.restoredFrom).toBe('k');
  });
});
