import { AUTH_ONLY_ACTIONS, DEMO_ONLY_ACTIONS, DomainError, LOCAL_ONLY_ACTIONS, SYSTEM_ONLY_ACTIONS, SYSTEM_USER, reduce, systemTick, type Action, type SignupProfile } from '../src/domain/actions';
import { seedState } from '../src/domain/seed';
import type { AppState } from '../src/domain/types';

/** Where the shared state lives: Postgres on Railway, a JSON file locally. */
export interface Storage {
  load(): Promise<{ state: AppState; rev: number } | null>;
  /** `prev` is the state last saved, so storage can write only what changed. */
  save(state: AppState, rev: number, prev?: AppState): Promise<void>;
}

export type ActionRequest = { userId: string; action: Action; now: number; nonce: string };
export type ActionResult = { ok: true; rev: number; state: AppState } | { ok: false; status: number; error: string; rev: number; state: AppState };

const NONCE = /^[a-z0-9]{6,32}$/;

/** Holds the one shared copy of the app state and applies actions to it one at a time. */
export async function createCore(storage: Storage, opts: { allowDemoActions?: boolean; simulatePayouts?: boolean; seed?: () => AppState } = {}) {
  const loaded = await storage.load();
  let state: AppState = loaded?.state ?? (opts.seed ?? seedState)();
  let rev = loaded?.rev ?? 1;
  if (!loaded) await storage.save(state, rev);
  let queue: Promise<unknown> = Promise.resolve();

  const snapshot = () => ({ rev, state });

  /** Saves first, then makes the change live: if the save fails, nothing changes and the caller gets an error. */
  async function commit(next: AppState) {
    await storage.save(next, rev + 1, state);
    state = next;
    rev += 1;
  }

  function apply(req: ActionRequest): Promise<ActionResult> {
    const run = async (): Promise<ActionResult> => {
      const fail = (status: number, error: string): ActionResult => ({ ok: false, status, error, rev, state });
      if (!req || typeof req !== 'object' || !req.action || typeof req.action.type !== 'string') return fail(400, 'Bad request.');
      if (LOCAL_ONLY_ACTIONS.includes(req.action.type)) return fail(400, 'That action stays on the device.');
      if (AUTH_ONLY_ACTIONS.includes(req.action.type)) return fail(400, 'Use the sign-up screen to create an account.');
      if (SYSTEM_ONLY_ACTIONS.includes(req.action.type)) return fail(403, 'Only Allyfe can do that.');
      if (typeof req.nonce !== 'string' || !NONCE.test(req.nonce)) return fail(400, 'Bad request.');
      const isReset = req.action.type === 'reset';
      if (opts.allowDemoActions === false && DEMO_ONLY_ACTIONS.includes(req.action.type)) return fail(403, 'Testing shortcuts are turned off here.');
      if (!isReset && !state.users[req.userId]) return fail(401, 'Please sign in again.');
      // Trust the phone's clock only within a minute of the server's.
      const now = Number.isFinite(req.now) && Math.abs(req.now - Date.now()) < 60_000 ? req.now : Date.now();
      try {
        const next = reduce({ ...state, sessionUserId: isReset ? null : req.userId }, req.action, now, req.nonce);
        next.sessionUserId = null;
        // Payouts the action created, and anything else now due, are handled straight away.
        await commit(systemTick(next, now, { simulatePayouts: opts.simulatePayouts ?? true }) ?? next);
        return { ok: true, rev, state };
      } catch (e) {
        if (e instanceof DomainError) return fail(422, e.message);
        console.error('action failed', req.action.type, e);
        return fail(500, 'Something went wrong. Please try again.');
      }
    };
    const p = queue.then(run, run);
    queue = p;
    return p;
  }

  /** Creates an account for a phone number the auth layer has already verified. */
  function register(phone: string, profile: SignupProfile, nonce: string): Promise<({ userId: string } & ActionResult) | ActionResult> {
    const run = async () => {
      try {
        const next = reduce({ ...state, sessionUserId: null }, { type: 'registerUser', phone, profile }, Date.now(), nonce);
        const userId = next.sessionUserId!;
        next.sessionUserId = null;
        await commit(next);
        return { ok: true as const, rev, state, userId };
      } catch (e) {
        if (e instanceof DomainError) return { ok: false as const, status: 422, error: e.message, rev, state };
        console.error('register failed', e);
        return { ok: false as const, status: 500, error: 'Something went wrong. Please try again.', rev, state };
      }
    };
    const p = queue.then(run, run);
    queue = p;
    return p;
  }

  /** Runs the server's own work (auto-release deadlines, payout results). Call on a timer. */
  function tick(now = Date.now()): Promise<boolean> {
    const run = async () => {
      try {
        const next = systemTick(state, now, { simulatePayouts: opts.simulatePayouts ?? true });
        if (!next) return false;
        await commit(next);
        return true;
      } catch (e) {
        console.error('system tick failed', e);
        return false;
      }
    };
    const p = queue.then(run, run);
    queue = p;
    return p;
  }

  /** Changes the state directly (payment records). Return null to leave it as it was. */
  function mutate(fn: (draft: AppState) => AppState | null | void): Promise<boolean> {
    const run = async () => {
      const draft = structuredClone(state);
      const out = fn(draft);
      if (out === null) return false;
      await commit(out ?? draft);
      return true;
    };
    const p = queue.then(run, run);
    queue = p;
    return p;
  }

  /** Runs one of Allyfe's own actions (settlePayout…) as the system user. */
  function system(action: Action, now = Date.now()): Promise<ActionResult> {
    const run = async (): Promise<ActionResult> => {
      try {
        const next = reduce({ ...state, sessionUserId: SYSTEM_USER }, action, now, 'sys' + now.toString(36) + rev.toString(36));
        next.sessionUserId = null;
        await commit(next);
        return { ok: true, rev, state };
      } catch (e) {
        if (e instanceof DomainError) return { ok: false, status: 422, error: e.message, rev, state };
        console.error('system action failed', action.type, e);
        return { ok: false, status: 500, error: 'Something went wrong.', rev, state };
      }
    };
    const p = queue.then(run, run);
    queue = p;
    return p;
  }

  return { snapshot, apply, register, tick, mutate, system };
}

export function memoryStorage(): Storage {
  let saved: { state: AppState; rev: number } | null = null;
  return {
    async load() {
      return saved && structuredClone(saved);
    },
    async save(state, rev) {
      saved = structuredClone({ state, rev });
    },
  };
}
