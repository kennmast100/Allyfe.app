import { useState } from 'react';
import { Avatar } from '../components/art';
import { BackBar, Empty, Notice, PersonRow, StatusTag, TopBar, timeAgo } from '../components/ui';
import { formatNaira } from '../domain/rules';
import type { Job } from '../domain/types';
import { useApp } from '../store/store';
import { History, JobDetails } from './client';

const pending = (j: Job) => !!j.misdescribed && !j.misdescribed.decided;

/** Allyfe admin: jobs marked "not as described" waiting for a decision on the 10% visit fee. */
export function AdminHome() {
  const { state, user, go } = useApp();
  const cases = state.jobs.filter((j) => j.misdescribed).sort((a, b) => Number(pending(b)) - Number(pending(a)) || b.misdescribed!.at - a.misdescribed!.at);
  const open = cases.filter(pending);
  const disputes = state.jobs.filter((j) => j.status === 'disputed' && !j.misdescribed);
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
