import { describe, expect, it } from 'vitest';
import { DEMO_ACCOUNTS, seedState } from './seed';
import { CATEGORIES, workmanshipOnly } from './rules';
import type { Artisan, Rep, Vendor } from './types';

describe('demo data', () => {
  const s = seedState(Date.UTC(2026, 11, 10, 9));
  const users = Object.values(s.users);

  it('starts with no jobs, a few sample posts, and everyone in Port Harcourt', () => {
    expect(s.jobs).toEqual([]);
    for (const p of s.posts) expect(s.users[p.authorId], p.id).toBeDefined();
    for (const u of users) expect(u.city, u.id).toBe('Port Harcourt');
  });

  it('has exactly one client', () => {
    expect(users.filter((u) => u.role === 'client')).toHaveLength(1);
  });

  it('has a verified artisan for every service', () => {
    const artisans = users.filter((u): u is Artisan => u.role === 'artisan');
    for (const c of CATEGORIES) expect(artisans.some((a) => a.categories.includes(c) && a.verification.status === 'verified'), c).toBe(true);
  });

  it('has two vendors in the representative’s markets for every service that uses materials', () => {
    const rep = users.find((u): u is Rep => u.role === 'rep')!;
    const vendors = users.filter((u): u is Vendor => u.role === 'vendor');
    for (const v of vendors) expect(rep.markets).toContain(v.market);
    for (const c of CATEGORIES.filter((c) => !workmanshipOnly(c))) expect(vendors.filter((v) => v.categories.includes(c)).length, c).toBeGreaterThanOrEqual(2);
    for (const v of vendors) for (const c of v.categories) expect(workmanshipOnly(c), `${v.id} ${c}`).toBe(false);
  });

  it('offers every demo account and nothing else', () => {
    for (const d of DEMO_ACCOUNTS) expect(s.users[d.id], d.id).toBeDefined();
    expect(new Set(DEMO_ACCOUNTS.map((d) => d.id))).toEqual(new Set(Object.keys(s.users)));
  });

  it('gives everyone Allyfe pays a confirmed payout account', () => {
    for (const u of users) if (u.role !== 'client' && u.role !== 'admin') expect(u.payoutTo?.recipient, u.id).toBeTruthy();
  });
});
