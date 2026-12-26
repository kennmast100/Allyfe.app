import { useState } from 'react';
import { Avatar, Picture } from '../components/art';
import { BackBar, Empty, Notice, PersonRow, StatusTag, TopBar, ago } from '../components/ui';
import { VERIFICATION_ITEMS, supervisorsIn } from '../domain/actions';
import { CLOSED_STATUSES, disputeSplit, formatNaira, type DisputeOutcome } from '../domain/rules';
import type { Artisan, Job, Vendor } from '../domain/types';
import { useApp } from '../store/store';
import { History, JobDetails } from './client';
import { PayoutRow } from './shared';

/** Admin: choose who inspects a Premium job. */
function AssignSupervisor({ job: j }: { job: Job }) {
  const { state, dispatch, go } = useApp();
  const options = supervisorsIn(state, j.city);
  const current = j.supervisorId ? state.users[j.supervisorId] : undefined;
  const [pick, setPick] = useState(j.supervisorId ?? options[0]?.id ?? '');
  return (
    <div className={'focus ' + (current ? '' : 'warn')}>
      <h4>{current ? `Supervisor: ${current.name}` : 'Assign a supervisor'}</h4>
      {!options.length ? (
        <>
          <p>Allyfe has no supervisor in {j.city}. Make an experienced artisan there a supervisor in People, then come back.</p>
          <button className="btn secondary" onClick={() => go({ name: 'people' })}>
            Open People
          </button>
        </>
      ) : (
        <>
          <p>
            {current
              ? 'They inspect the work before the client pays. You can hand it to someone else.'
              : `Pick who inspects this job before the client pays. ${j.status === 'supervisor_check' ? 'The work is already finished.' : ''}`}
          </p>
          <label className="f" htmlFor="sv-pick">
            Supervisor in {j.city}
          </label>
          <select id="sv-pick" className="input" value={pick} onChange={(e) => setPick(e.target.value)}>
            {options.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name} · {u.area}
              </option>
            ))}
          </select>
          <button
            className="btn primary mt8"
            disabled={!pick || pick === j.supervisorId}
            onClick={() => dispatch({ type: 'assignSupervisor', jobId: j.id, supervisorId: pick }, `${state.users[pick]?.name} will inspect this job.`)}
          >
            {current ? 'Change supervisor' : 'Assign supervisor'}
          </button>
        </>
      )}
    </div>
  );
}

const pending = (j: Job) => !!j.misdescribed && !j.misdescribed.decided;

/** Allyfe admin: jobs marked "not as described" waiting for a decision on the 10% visit fee. */
export function AdminHome() {
  const { state, user, go } = useApp();
  const cases = state.jobs.filter((j) => j.misdescribed).sort((a, b) => Number(pending(b)) - Number(pending(a)) || b.misdescribed!.at - a.misdescribed!.at);
  const open = cases.filter(pending);
  const disputes = state.jobs.filter((j) => j.status === 'disputed' && (!j.misdescribed || j.misdescribed.decided)).sort((a, b) => (a.dispute?.at ?? 0) - (b.dispute?.at ?? 0));
  const settled = state.jobs.filter((j) => j.dispute?.decided && !j.misdescribed).sort((a, b) => b.dispute!.decided!.at - a.dispute!.decided!.at).slice(0, 5);
  const failed = (state.payouts ?? []).filter((p) => p.status === 'failed');
  const processing = (state.payouts ?? []).filter((p) => p.status === 'processing').length;
  const premium = state.jobs
    .filter((j) => j.tier === 'Premium' && !['completed', 'refunded', 'cancelled'].includes(j.status))
    .sort((a, b) => Number(!!a.supervisorId) - Number(!!b.supervisorId) || Number(b.status === 'supervisor_check') - Number(a.status === 'supervisor_check'));
  const unassigned = premium.filter((j) => !j.supervisorId).length;
  const toVerify = Object.values(state.users)
    .filter((u): u is Artisan | Vendor => (u.role === 'artisan' || u.role === 'vendor') && u.verification.status === 'review')
    .sort((a, b) => (a.verification.submittedAt ?? 0) - (b.verification.submittedAt ?? 0));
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
      <h3>Verification to review ({toVerify.length})</h3>
      <p className="small m0 mb8">Artisans can't send quotations and vendors get no materials requests until you approve their photos. Oldest first.</p>
      {!toVerify.length && <Empty title="Nothing to review">New artisans and vendors appear here when they send their photos.</Empty>}
      <div className="list">
        {toVerify.map((u) => (
          <PersonRow
            key={u.id}
            user={u}
            onClick={() => go({ name: 'person', userId: u.id })}
            sub={
              <>
                {u.role === 'artisan' ? u.trade : `Vendor · ${u.market}`} · {u.city}
                <br />
                {u.verification.review?.outcome === 'rejected' ? 'Sent again' : 'Sent'} {u.verification.submittedAt ? ago(u.verification.submittedAt) : ''}
              </>
            }
          />
        ))}
      </div>
      {premium.length > 0 && (
        <>
          <h3>Premium jobs · supervisors ({unassigned} to assign)</h3>
          <p className="small m0 mb8">Pick the supervisor who inspects each Premium job. Until you do, every supervisor in the city is told when the work is finished.</p>
          <div className="list">
            {premium.map((j) => {
              const sv = j.supervisorId ? state.users[j.supervisorId] : undefined;
              const none = !supervisorsIn(state, j.city).length;
              return (
                <button key={j.id} className="card proposal-row" onClick={() => go({ name: 'job', jobId: j.id })}>
                  <div className="grow">
                    <b className="t13">{j.title}</b>
                    <div className="small">
                      {j.category} · {state.users[j.clientId]?.area || j.city} · <StatusTag job={j} />
                    </div>
                    <div className={'small ' + (sv ? 'good-ink' : none ? 'bad-ink' : 'warn-ink')}>
                      {sv ? `Supervisor: ${sv.name}` : none ? `No supervisor in ${j.city} yet` : 'No supervisor assigned'}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </>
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
          <h3>Concerns to settle ({disputes.length})</h3>
          <p className="small m0 mb8">A client raised a concern. The money stays held until you call both people and decide. Oldest first.</p>
          <div className="list">
            {disputes.map((j) => (
              <CaseRow key={j.id} job={j} onOpen={() => go({ name: 'job', jobId: j.id })} />
            ))}
          </div>
        </>
      )}
      {settled.length > 0 && (
        <>
          <h3>Recently settled</h3>
          <div className="list">
            {settled.map((j) => (
              <CaseRow key={j.id} job={j} onOpen={() => go({ name: 'job', jobId: j.id })} />
            ))}
          </div>
        </>
      )}
      <SystemTools />
    </>
  );
}

/** Admin: back up now and test problem emails. */
function SystemTools() {
  const { auth, toast, env } = useApp();
  const [busy, setBusy] = useState<'' | 'backup' | 'alert'>('');
  const [last, setLast] = useState('');
  if (env === 'local') return null;
  const run = async (kind: 'backup' | 'alert') => {
    setBusy(kind);
    const r = await auth.call(kind === 'backup' ? '/api/backups/run' : '/api/ops/test');
    setBusy('');
    if (r.error) return toast(r.error);
    if (kind === 'backup') setLast(`Saved ${String(r.key).split('/').pop()} (${Math.max(1, Math.round(Number(r.bytes) / 1024))} KB).`);
    else setLast(`Test email sent to ${String(r.to)}. Check the inbox and spam folder.`);
  };
  return (
    <>
      <h3>System</h3>
      <p className="small m0 mb8">The database is backed up every night at about 2 am. Back up now before a big change. Problems on the server are emailed to Allyfe.</p>
      <div className="row">
        <button className="btn secondary grow" disabled={!!busy} aria-busy={busy === 'backup'} onClick={() => run('backup')}>
          {busy === 'backup' ? 'Backing up…' : 'Back up now'}
        </button>
        <button className="btn secondary grow" disabled={!!busy} aria-busy={busy === 'alert'} onClick={() => run('alert')}>
          {busy === 'alert' ? 'Sending…' : 'Send test alert'}
        </button>
      </div>
      {last && <p className="small good-ink mt8">{last}</p>}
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
        <div className="small">
          {j.status === 'disputed' && j.dispute && (!m || m.decided)
            ? `Concern ${ago(j.dispute.at)}: “${j.dispute.reason.length > 70 ? j.dispute.reason.slice(0, 70) + '…' : j.dispute.reason}”`
            : j.dispute?.decided && !m
              ? `Settled ${ago(j.dispute.decided.at)}: ${j.dispute.decided.outcome === 'resume' ? 'job continued' : `${formatNaira(j.dispute.decided.artisan)} to artisan, ${formatNaira(j.dispute.decided.clientRefund)} refunded`}`
              : m
              ? m.decided
                ? `Decided: ${m.decided.outcome === 'artisan' ? 'paid to artisan' : 'returned to client'}`
                : `Marked ${ago(m.at)}`
              : 'Concern raised by the client'}
        </div>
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
          {m.decided.outcome === 'artisan' ? `Released ${formatNaira(m.fee)} to ${a?.name}` : `Returned ${formatNaira(m.fee)} to ${c.name}`} · {m.decided.by}, {ago(m.decided.at)}. “{m.decided.note}”
        </Notice>
      )}
      {j.tier === 'Premium' && !['completed', 'refunded', 'cancelled'].includes(j.status) && <AssignSupervisor job={j} />}
      {j.status === 'disputed' && (!m || m.decided) && <SettleDispute job={j} />}
      {j.dispute?.decided && (
        <Notice tone="info" icon="✓">
          Concern settled by {j.dispute.decided.by}, {ago(j.dispute.decided.at)}:{' '}
          {j.dispute.decided.outcome === 'resume' ? 'the job continued' : `${formatNaira(j.dispute.decided.artisan)} to the artisan, ${formatNaira(j.dispute.decided.clientRefund)} refunded to the client`}. “{j.dispute.decided.note}”
        </Notice>
      )}
      {!m && j.status !== 'disputed' && !j.dispute && (
        <Notice tone="info" icon="i">
          {(state.tickets ?? []).some((t) => t.jobId === j.id)
            ? 'You can see this job because a support conversation is about it.'
            : 'You can see this Premium job to assign its supervisor. Phone numbers appear only if a concern is raised.'}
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

const OUTCOMES: { key: DisputeOutcome; title: string; hint: string }[] = [
  { key: 'artisan', title: 'Pay the artisan in full', hint: 'The work was done as agreed.' },
  { key: 'client', title: 'Refund the client in full', hint: 'The work was not done, or must be redone by someone else.' },
  { key: 'split', title: 'Split it', hint: 'Part of the work was done. Pay the artisan for that part and refund the rest.' },
  { key: 'resume', title: 'Let the job continue', hint: 'Both agreed how to go on. Nobody is paid yet.' },
];

/** Admin: settle a client's concern. Shows exactly where the held money goes before anything is sent. */
function SettleDispute({ job: j }: { job: Job }) {
  const { state, dispatch } = useApp();
  const [outcome, setOutcome] = useState<DisputeOutcome | null>(null);
  const [share, setShare] = useState('');
  const [note, setNote] = useState('');
  const a = j.artisanId ? state.users[j.artisanId] : undefined;
  const c = state.users[j.clientId];
  const d = j.dispute;
  const canResume = !!d && d.from !== 'not_as_described' && d.from !== 'no_show';
  const options = OUTCOMES.filter((o) => (o.key === 'resume' ? canResume : o.key === 'client' || !!a));
  const shareN = Number(share.replace(/[^0-9]/g, '')) || 0;
  const sp = outcome && outcome !== 'resume' ? disputeSplit(j, outcome, shareN) : null;
  const onTheWay = j.supply?.orders.some((o) => o.status === 'dispatched');
  const first = (n?: string) => (n ? n.split(' ')[0] : '');
  const settle = () => {
    if (!outcome) return;
    const parts = sp ? [sp.artisan ? `pay ${formatNaira(sp.artisan)} to ${a?.name}` : '', sp.clientRefund ? `refund ${formatNaira(sp.clientRefund)} to ${c.name}` : ''].filter(Boolean) : [];
    const msg = sp ? `Settle: ${parts.join(' and ')}? This can't be undone.` : 'Let the job continue?';
    if (confirm(msg)) dispatch({ type: 'resolveDispute', jobId: j.id, outcome, artisanShare: shareN, note }, 'Settled. Both sides have been told.');
  };
  return (
    <div className="focus bad">
      <h4>{c.name.split(' ')[0]} raised a concern{d ? ` ${ago(d.at)}` : ''}</h4>
      {d ? <p>“{d.reason}”</p> : <p>Raised before reasons were asked for. Call the client to hear what went wrong.</p>}
      <p className="small m0">Call both people first: {c.name} {c.phone || ''}{a ? ` · ${a.name} ${a.phone || ''}` : ''}. Allyfe holds {formatNaira(j.escrow)} for this job.</p>
      {onTheWay && <Notice>Materials are on the way. Wait until the client receives or refuses them, then settle.</Notice>}
      <div className="stack">
        {options.map((o) => (
          <button key={o.key} className={'card tier' + (outcome === o.key ? ' on' : '')} onClick={() => setOutcome(o.key)} aria-pressed={outcome === o.key}>
            <span className="rd" />
            <span>
              <b>{o.title}</b>
              <ul>
                <li>{o.hint}</li>
              </ul>
            </span>
            <span />
          </button>
        ))}
      </div>
      {outcome === 'split' && sp && (
        <>
          <label className="f" htmlFor="share">
            What {first(a?.name)} earned, out of the {formatNaira(sp.serviceFee)} service fee
          </label>
          <input id="share" inputMode="numeric" placeholder="e.g. 30000" value={share} onChange={(e) => setShare(e.target.value)} />
        </>
      )}
      {sp && (
        <div className="money">
          <div>
            <span>To {a?.name ?? 'the artisan'}{sp.gross ? ` (after ${sp.rate} Allyfe fee)` : ''}</span>
            <b>{formatNaira(sp.artisan)}</b>
          </div>
          <div>
            <span>Refund to {c.name}</span>
            <b>{formatNaira(sp.clientRefund)}</b>
          </div>
          <div className="small">
            {sp.unspent > 0 && `Includes ${formatNaira(sp.unspent)} materials money not spent. `}
            {sp.clientFee > 0 && (sp.keepFee ? `Allyfe keeps the ${formatNaira(sp.clientFee)} client service fee.` : `The ${formatNaira(sp.clientFee)} client service fee is refunded.`)}
          </div>
        </div>
      )}
      {outcome && (
        <>
          <textarea placeholder="Reason both sides will see, e.g. Spoke to both: two rows of tiles must be redone, so half the fee is paid." value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} />
          <button className="btn primary" disabled={note.trim().length < 10 || !!onTheWay || (outcome === 'split' && !(shareN > 0 && sp && shareN < sp.serviceFee))} onClick={settle}>
            {outcome === 'resume' ? 'Let the job continue' : 'Settle and send the money'}
          </button>
        </>
      )}
    </div>
  );
}

const ROLE_NAME: Record<string, string> = { artisan: 'Artisan', rep: 'Representative', supervisor: 'Supervisor', vendor: 'Vendor' };
type PeopleTab = 'artisan' | 'rep' | 'supervisor';

/**
 * Admin: the artisans, representatives and supervisors. Representatives and supervisors sign up as artisans;
 * the admin switches their account here, and their profile changes to match.
 */
export function AdminPeople() {
  const { state, go } = useApp();
  const [tab, setTab] = useState<PeopleTab | 'vendor'>('artisan');
  const [q, setQ] = useState('');
  const all = Object.values(state.users).filter((u) => u.role === tab);
  const list = all
    .filter((u) => !q || `${u.name} ${u.phone} ${u.area} ${'trade' in u ? u.trade : ''} ${'market' in u ? u.market : ''}`.toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => a.city.localeCompare(b.city) || a.name.localeCompare(b.name));
  return (
    <>
      <TopBar />
      <h2>People</h2>
      <p className="sub">Representatives and supervisors sign up as artisans. Open an artisan to make them a representative or a supervisor.</p>
      <div className="tabs" role="tablist">
        {(['artisan', 'rep', 'supervisor', 'vendor'] as const).map((k) => (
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
                {u.role === 'artisan' || u.role === 'vendor' ? `${u.role === 'artisan' ? u.trade : u.market} · ${VSTATUS[u.verification.status]}` : u.role === 'rep' ? u.markets.join(', ') : u.role === 'supervisor' ? `${u.trade} · ${u.inspections} inspections` : ''}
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

const VSTATUS = { none: 'not verified', partial: 'adding photos', review: 'waiting for your review', verified: 'verified' } as const;

/** The photos an artisan or vendor sent, with approve or send back when they are waiting for review. */
function VerificationReview({ user: u }: { user: Artisan | Vendor }) {
  const { dispatch } = useApp();
  const [note, setNote] = useState('');
  const [redo, setRedo] = useState<string[]>([]);
  const v = u.verification;
  const items = VERIFICATION_ITEMS[u.role];
  const first = u.name.split(' ')[0];
  const send = (approve: boolean) => {
    const ok =
      (approve ? confirm(`Approve ${u.name}? ${u.role === 'artisan' ? 'They can send quotations straight away.' : 'They will start receiving materials requests.'}`) : true) &&
      dispatch({ type: 'reviewVerification', userId: u.id, approve, note, redo }, approve ? `${u.name} is verified.` : `Sent back to ${first} with your reason.`);
    if (ok) {
      setNote('');
      setRedo([]);
    }
  };
  return (
    <>
      <h3>Verification · {VSTATUS[v.status]}</h3>
      {v.review && (
        <Notice tone="info" icon={v.review.outcome === 'approved' ? '✓' : 'i'}>
          {v.review.outcome === 'approved' ? 'Approved' : 'Sent back'} by {v.review.by}, {ago(v.review.at)}
          {v.review.note ? `: “${v.review.note}”` : '.'}
        </Notice>
      )}
      <div className="vphotos">
        {items.map((it) => {
          const f = v.files[it.key];
          const on = redo.includes(it.key);
          return (
            <figure key={it.key} className={'card vphoto' + (on ? ' redo' : '')}>
              {f ? (
                <a href={f.startsWith('http') || f.startsWith('data:') ? f : undefined} target="_blank" rel="noreferrer" aria-label={`Open ${it.title}`}>
                  <Picture src={f} alt={it.title} />
                </a>
              ) : (
                <span className="vmissing">Not added</span>
              )}
              <figcaption>
                <b className="t13">{it.title}</b>
                <div className="small">{it.hint}</div>
                {v.status === 'review' && f && (
                  <label className="check m0">
                    <input type="checkbox" checked={on} onChange={(e) => setRedo((r) => (e.target.checked ? [...r, it.key] : r.filter((k) => k !== it.key)))} />
                    <span>Ask for this again</span>
                  </label>
                )}
              </figcaption>
            </figure>
          );
        })}
      </div>
      {v.status === 'review' && (
        <div className="focus">
          <h4>Check before approving</h4>
          <ul className="small">
            {u.role === 'artisan' ? (
              <>
                <li>The ID is clear and the name matches “{u.name}”.</li>
                <li>The face in the selfie matches the ID photo.</li>
                <li>The work photos look like real {u.trade.toLowerCase()} jobs, not pictures from the internet.</li>
              </>
            ) : (
              <>
                <li>The certificate names “{u.name}” or “{u.ownerName}”.</li>
                <li>The shop photo shows a real shop in {u.market}.</li>
                <li>The owner ID is clear and matches {u.ownerName}.</li>
              </>
            )}
            <li>Call {u.phone || 'them'} if anything is unclear.</li>
          </ul>
          <textarea
            placeholder={redo.length ? 'What is wrong, e.g. The ID photo is blurry; the name is hard to read.' : 'Note (needed if you send it back), e.g. Selfie does not show the ID.'}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={300}
          />
          <button className="btn primary" onClick={() => send(true)} disabled={redo.length > 0}>
            Approve {first}
          </button>
          <button className="btn secondary mt8" onClick={() => send(false)}>
            Send back{redo.length ? ` · ${redo.length} photo${redo.length > 1 ? 's' : ''} to take again` : ''}
          </button>
        </div>
      )}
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
            {u.role === 'rep' ? 'Allyfe representative' : u.role === 'supervisor' ? 'Allyfe supervisor' : u.role === 'artisan' ? u.trade : u.role === 'vendor' ? `Vendor · ${u.market}` : u.role} · {u.city}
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

      {(u.role === 'artisan' || u.role === 'vendor') && <VerificationReview user={u} />}
      {u.role !== 'vendor' && <h3>Role</h3>}
      {!options.length && u.role !== 'vendor' && (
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
