import { describe, expect, it } from 'vitest';
import { createOps } from './ops';

describe('problem emails', () => {
  it('collects a burst into one email, then waits 10 minutes before the next', async () => {
    let t = 0;
    const timers: { fn: () => void; at: number }[] = [];
    const sent: { subject: string; text: string }[] = [];
    const ops = createOps({ env: 'production', now: () => t, timer: (fn, ms) => timers.push({ fn, at: t + ms }), send: async (subject, text) => void sent.push({ subject, text }) });
    ops.report('payout failed', 'Payout ALF-1 refused');
    ops.report('payout failed', 'Payout ALF-2 refused');
    ops.report('server crashed', 'boom');
    expect(timers).toHaveLength(1);
    expect(timers[0].at).toBe(30_000);
    t = 30_000;
    await (timers.shift()!.fn(), ops.flush());
    expect(sent).toHaveLength(1);
    expect(sent[0].subject).toBe('[Allyfe production] 3 problems: payout failed, server crashed');
    expect(sent[0].text).toContain('Payout ALF-2 refused');
    ops.report('save failed', 'db down');
    expect(timers[0].at).toBe(30_000 + 10 * 60_000);
  });

  it('only logs when email is not set up', async () => {
    const ops = createOps({ env: 'staging', timer: () => 0 });
    ops.report('x', 'y');
    await ops.flush();
    expect(ops.pending).toBe(1);
  });
});
