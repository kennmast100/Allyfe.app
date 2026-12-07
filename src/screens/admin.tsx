import { useState } from 'react';
import { Avatar } from '../components/art';
import { BackBar, Empty, Notice, PersonRow, StatusTag, TopBar, timeAgo } from '../components/ui';
import { CLOSED_STATUSES, formatNaira } from '../domain/rules';
import type { Job } from '../domain/types';
import { useApp } from '../store/store';
import { History, JobDetails } from './client';
import { PayoutRow } from './shared';

const pending = (j: Job) => !!j.misdescribed && !j.misdescribed.decided;

/** Allyfe admin: jobs marked "not as described" waiting for a decision on the 10% visit fee. */
export function AdminHome() {
  const { state, user, go } = useApp();
  const cases = state.jobs.filter((j) => j.misdescribed).sort((a, b) => Number(pending(b)) - Number(pending(a)) || b.misdescribed!.at - a.misdescribed!.at);
  const open = cases.filter(pending);
  const disputes = state.jobs.filter((j) => j.status === 'disputed' && !j.misdescribed);
  const failed = (state.payouts ?? []).filter((p) => p.status === 'failed');
  const processing = (state.payouts ?? []).filter((p) => p.status === 'processing').length;
  return (
    <>
      <TopBar />
      <div className="greet">
        <Avatar spec={user!.avatar} size={62} />
        <div>
          <div className="nm">{user!.name}</div>
          <div className="sl">Allyfe admin</div>
        </div>
        <span className="vbadge">Allyfe staff</span>
      </div>
      {failed.length > 0 && (
        <>
          <h3>Payouts that failed ({failed.length})</h3>
          <p className="small m0 mb8">The bank refused these. Ask the person to fix their bank account (it is sent again automatically when they do), or send it again here.</p>
          {failed.map((p) => (
            <PayoutRow key={p.id} p={p} admin />
          ))}
        </>
      )}
      {processing > 0 && (
        <p className="small">
          {processing} payout{processing > 1 ? 's' : ''} processing.
        </p>
      )}
      <h3>Visit fees to decide ({open.length})</h3>
      <p className="small m0 mb8">
        An artisan marked these jobs not as described. Allyfe holds 10% of the workmanship until you check the job against the client's description and photos. Only you can release it to the artisan.
      </p>
      {!cases.length && <Empty title="Nothing to decide">Jobs marked not as described appear here.</Empty>}
      <div className="list">
        {cases.map((j) => (
          <CaseRow key={j.id} job={j} onOpen={() => go({ name: 'job', jobId: j.id })} />
        ))}
      </div>
      {disputes.length > 0 && (
        <>
          <h3>Other concerns ({disputes.length})</h3>
          <div className="list">
            {disputes.map((j) => (
              <CaseRow key={j.id} job={j} onOpen={() => go({ name: 'job', jobId: j.id })} />
            ))}
          </div>
        </>
      )}
    </>
  );
}

function CaseRow({ job: j, onOpen }: { job: Job; onOpen: () => void }) {
  const { state } = useApp();
  const a = j.artisanId ? state.users[j.artisanId] : undefined;
  const c = state.users[j.clientId];
  const m = j.misdescribed;
  return (
    <button className="card proposal-row" onClick={onOpen}>
      {a && <Avatar spec={a.avatar} size={40} />}
      <div className="grow">
        <b className="t13">{j.title}</b>
        <div className="small">
          {a?.name ?? 'No artisan'} · client {c?.name} · {j.city}
        </div>
        <div className="small">{m ? (m.decided ? `Decided: ${m.decided.outcome === 'artisan' ? 'paid to artisan' : 'returned to client'}` : `Marked ${timeAgo(m.at)} ago`) : 'Concern raised by the client'}</div>
      </div>
      {m && (
        <span className="tr">
          <b className="t14">{formatNaira(m.fee)}</b>
          <div className="small">{m.decided ? 'settled' : 'held'}</div>
        </span>
      )}
    </button>
  );
}

/** One case: the job as the client described it, both people, the activity, and the decision. */
export function AdminCase({ job: j }: { job: Job }) {
  const { state, dispatch } = useApp();
  const [note, setNote] = useState('');
  const a = j.artisanId ? state.users[j.artisanId] : undefined;
  const c = state.users[j.clientId];
  const m = j.misdescribed;
  const decide = (release: boolean) =>
    confirm(release ? `Release ${formatNaira(m!.fee)} to ${a?.name}?` : `Return ${formatNaira(m!.fee)} to ${c.name}?`) &&
    dispatch({ type: 'decideMisdescribed', jobId: j.id, release, note }, release ? 'Visit fee released to the artisan.' : 'Visit fee returned to the client.');
  return (
    <>
      <BackBar label="Cases" />
      <h2>{j.title}</h2>
      <p className="sub">
        Job {j.ref} · {j.category} · {j.tier} <StatusTag job={j} />
      </p>
      {m && !m.decided && (
        <div className="focus warn">
          <h4>{formatNaira(m.fee)} visit fee is held</h4>
          <p>
            {a?.name} says the job was different from the description. Compare the description and photos below, call both people if needed, then decide. Both see your reason.
          </p>
          <textarea placeholder="Reason, e.g. The photos show only one bathroom; the client's flat has three." value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} />
          <button className="btn primary" onClick={() => decide(true)}>
            Release {formatNaira(m.fee)} to {a ? a.name.split(' ')[0] : 'the artisan'}
          </button>
          <button className="btn secondary mt8" onClick={() => decide(false)}>
            Return it to {c.name.split(' ')[0]}
          </button>
        </div>
      )}
      {m?.decided && (
        <Notice tone="info" icon="✓">
          {m.decided.outcome === 'artisan' ? `Released ${formatNaira(m.fee)} to ${a?.name}` : `Returned ${formatNaira(m.fee)} to ${c.name}`} · {m.decided.by}, {timeAgo(m.decided.at)} ago. “{m.decided.note}”
        </Notice>
      )}
      {!m && j.status === 'disputed' && <Notice>The client raised a concern on this job. Contact both people to settle it.</Notice>}
      {!m && j.status !== 'disputed' && (
        <Notice tone="info" icon="i">
          You can see this job because a support conversation is about it.
        </Notice>
      )}
      <h3>People</h3>
      <div className="list">
        <PersonRow user={c} sub={<>Client · {c.phone}</>} />
        {a && <PersonRow user={a} sub={<>Artisan · {a.phone}</>} />}
      </div>
      <h3>What the client described</h3>
      <JobDetails job={j} />
      <History job={j} />
    </>
  );
}

const ROLE_NAME: Record<string, string> = { artisan: 'Artisan', rep: 'Representative', supervisor: 'Supervisor' };
type PeopleTab = 'artisan' | 'rep' | 'supervisor';

/**
 * Admin: the artisans, representatives and supervisors. Representatives and supervisors sign up as artisans;
 * the admin switches their account here, and their profile changes to match.
 */
export function AdminPeople() {
  const { state, go } = useApp();
  const [tab, setTab] = useState<PeopleTab>('artisan');
  const [q, setQ] = useState('');
  const all = Object.values(state.users).filter((u) => u.role === tab);
  const list = all
    .filter((u) => !q || `${u.name} ${u.phone} ${u.area} ${'trade' in u ? u.trade : ''}`.toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => a.city.localeCompare(b.city) || a.name.localeCompare(b.name));
  return (
    <>
      <TopBar />
      <h2>People</h2>
      <p className="sub">Representatives and supervisors sign up as artisans. Open an artisan to make them a representative or a supervisor.</p>
      <div className="tabs" role="tablist">
        {(['artisan', 'rep', 'supervisor'] as const).map((k) => (
          <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>
            {ROLE_NAME[k]}s ({Object.values(state.users).filter((u) => u.role === k).length})
          </button>
        ))}
      </div>
      <label className="search">
        <span className="sr">Search people</span>
        <input type="search" placeholder="Name, phone, area or trade" value={q} onChange={(e) => setQ(e.target.value)} autoComplete="off" />
      </label>
      {!list.length && <Empty title="Nobody here">{q ? 'Try another search.' : `No ${ROLE_NAME[tab].toLowerCase()}s yet.`}</Empty>}
      <div className="list">
        {list.map((u) => (
          <PersonRow
            key={u.id}
            user={u}
            onClick={() => go({ name: 'person', userId: u.id })}
            sub={
              <>
                {u.role === 'artisan' ? `${u.trade} · ${u.verification.status === 'verified' ? 'verified' : 'not verified'}` : u.role === 'rep' ? u.markets.join(', ') : u.role === 'supervisor' ? `${u.trade} · ${u.inspections} inspections` : ''}
                <br />
                {u.area} · {u.phone}
              </>
            }
          />
        ))}
      </div>
    </>
  );
}

/** One person: their profile summary and the role switch. */
export function AdminPerson({ userId }: { userId: string }) {
  const { state, dispatch } = useApp();
  const [to, setTo] = useState<PeopleTab | null>(null);
  const [markets, setMarkets] = useState('');
  const u = state.users[userId];
  if (!u) return <BackBar label="People" />;
  const art = u.role === 'artisan' ? u : u.role === 'rep' || u.role === 'supervisor' ? u.formerArtisan : undefined;
  const busy = u.role === 'artisan' && state.jobs.some((j) => j.artisanId === u.id && !CLOSED_STATUSES.includes(j.status));
  const options: PeopleTab[] = u.role === 'artisan' || ((u.role === 'rep' || u.role === 'supervisor') && art) ? (['artisan', 'rep', 'supervisor'] as const).filter((r) => r !== u.role) : [];
  const save = () => {
    if (!to) return;
    const ok = dispatch(
      { type: 'changeRole', userId: u.id, to, ...(to === 'rep' ? { markets: markets.split(',') } : {}) },
      `${u.name} is now ${to === 'rep' ? 'a representative' : to === 'supervisor' ? 'a supervisor' : 'an artisan'}.`,
    );
    if (ok) setTo(null);
  };
  return (
    <>
      <BackBar label="People" />
      <div className="greet">
        <Avatar spec={u.avatar} size={62} />
        <div>
          <div className="nm">{u.name}</div>
          <div className="sl">
            {u.role === 'rep' ? 'Allyfe representative' : u.role === 'supervisor' ? 'Allyfe supervisor' : u.role === 'artisan' ? u.trade : u.role} · {u.city}
          </div>
        </div>
        <span />
      </div>
      <div className="card">
        <dl className="summary">
          <dt>Phone</dt>
          <dd>{u.phone || '—'}</dd>
          <dt>Area</dt>
          <dd>{u.area}</dd>
          {art && (
            <>
              <dt>{u.role === 'artisan' ? 'Job roles' : 'Trade before'}</dt>
              <dd>
                {art.categories.join(', ')} · {art.years} years
              </dd>
              <dt>Artisan record</dt>
              <dd>
                {art.ratingCount ? `★ ${art.rating.toFixed(1)} from ${art.ratingCount} ratings` : 'No ratings yet'} · {art.jobsDone} jobs · {art.verification.status === 'verified' ? 'verified' : 'not verified'}
              </dd>
            </>
          )}
          {u.role === 'rep' && (
            <>
              <dt>Markets</dt>
              <dd>{u.markets.join(', ')}</dd>
              <dt>Rating</dt>
              <dd>{u.ratingCount ? `★ ${u.rating.toFixed(1)} from ${u.ratingCount} clients` : 'No ratings yet'}</dd>
            </>
          )}
          {u.role === 'supervisor' && (
            <>
              <dt>Inspections</dt>
              <dd>
                {u.inspections} since {new Date(u.since).toLocaleDateString('en-NG', { day: 'numeric', month: 'short', year: 'numeric' })}
              </dd>
            </>
          )}
        </dl>
      </div>

      <h3>Role</h3>
      {!options.length && (
        <Notice tone="info" icon="i">
          {u.role === 'rep' || u.role === 'supervisor'
            ? `${u.name} was set up without an artisan profile, so this account can't be switched. They can sign up again as an artisan.`
            : 'Only artisans, representatives and supervisors can be switched.'}
        </Notice>
      )}
      {busy && <Notice>{u.name} has an artisan job in progress. You can switch them once it is finished or handed over.</Notice>}
      {options.length > 0 && (
        <div className="stack">
          {options.map((r) => (
            <button key={r} className={'card tier' + (to === r ? ' on' : '')} onClick={() => setTo(r)} aria-pressed={to === r}>
              <span className="rd" />
              <span>
                <b>{r === 'artisan' ? 'Switch back to artisan' : r === 'rep' ? 'Make representative' : 'Make supervisor'}</b>
                <ul>
                  {r === 'rep' && <li>Coordinates materials between clients, artisans and market vendors in {u.city}.</li>}
                  {r === 'supervisor' && <li>Inspects Premium jobs in {u.city} before the client pays the artisan.</li>}
                  {r === 'artisan' && <li>Gets their artisan profile back: trade, ratings, work photos and verification.</li>}
                  {r !== 'artisan' && <li>Stops getting artisan jobs. Quotations still waiting are withdrawn. Their artisan profile is kept, so you can switch them back.</li>}
                </ul>
              </span>
              <span />
            </button>
          ))}
        </div>
      )}
      {to === 'rep' && (
        <>
          <label className="f" htmlFor="markets">
            Markets they cover <em>(separate with commas)</em>
          </label>
          <input id="markets" type="text" placeholder="e.g. Mile 3 Market, Oil Mill Market" value={markets} onChange={(e) => setMarkets(e.target.value)} maxLength={200} />
        </>
      )}
      {to && (
        <button className="btn primary mt12" disabled={busy || (to === 'rep' && !markets.trim())} onClick={save}>
          {to === 'artisan' ? `Switch ${u.name.split(' ')[0]} back to artisan` : `Make ${u.name.split(' ')[0]} ${to === 'rep' ? 'a representative' : 'a supervisor'}`}
        </button>
      )}
    </>
  );
}
