import { useState } from 'react';
import { Avatar, CategoryIcon } from '../components/art';
import { BackBar, Empty, Notice, PersonRow, StatusTag, TopBar, dayLabel, timeAgo } from '../components/ui';
import type { Job, Supervisor } from '../domain/types';
import { useApp } from '../store/store';
import { History, JobDetails } from './client';

const first = (n: string) => n.split(' ')[0];

/**
 * Allyfe supervisor: an experienced artisan Allyfe promoted to inspect Premium jobs in their city.
 * The client can only pay the artisan once the supervisor approves the finished work.
 */
export function SupervisorHome() {
  const { state, user } = useApp();
  const sv = user as Supervisor;
  const premium = state.jobs.filter((j) => j.tier === 'Premium' && j.city === sv.city);
  const toInspect = premium.filter((j) => j.status === 'supervisor_check');
  const upcoming = premium.filter((j) => j.status === 'ready' || j.status === 'in_progress');
  const done = premium.filter((j) => j.status !== 'supervisor_check' && j.inspections?.some((i) => i.supervisorId === sv.id));
  return (
    <>
      <TopBar />
      <div className="greet">
        <Avatar spec={sv.avatar} size={62} />
        <div>
          <div className="nm">{sv.name}</div>
          <div className="sl">
            Allyfe supervisor · {sv.city}
          </div>
        </div>
        <span className="vbadge">Allyfe staff</span>
      </div>
      <div className="grid3 mb8">
        {[
          [String(toInspect.length), 'to inspect'],
          [String(upcoming.length), 'in progress'],
          [String(sv.inspections), 'inspections done'],
        ].map(([a, b]) => (
          <div className="card stat" key={b}>
            <b>{a}</b>
            <span className="small">{b}</span>
          </div>
        ))}
      </div>
      <p className="small m0">
        {sv.trade} · {sv.years} years' experience. You check Premium jobs in {sv.city} when the artisan taps Work finished. The client can pay only after you approve.
      </p>
      <h3>Waiting for your inspection ({toInspect.length})</h3>
      {!toInspect.length && <Empty title="Nothing to inspect">Premium jobs appear here when the artisan finishes.</Empty>}
      <div className="list">
        {toInspect.map((j) => (
          <InspectRow key={j.id} job={j} />
        ))}
      </div>
      {upcoming.length > 0 && (
        <>
          <h3>Premium jobs in progress ({upcoming.length})</h3>
          <p className="small m0 mb8">You may visit while the work is going on. You'll get an alert when each one is finished.</p>
          <div className="list">
            {upcoming.map((j) => (
              <InspectRow key={j.id} job={j} />
            ))}
          </div>
        </>
      )}
      {done.length > 0 && (
        <>
          <h3>You inspected ({done.length})</h3>
          <div className="list">
            {done.map((j) => (
              <InspectRow key={j.id} job={j} />
            ))}
          </div>
        </>
      )}
    </>
  );
}

function InspectRow({ job: j }: { job: Job }) {
  const { state, go } = useApp();
  const a = j.artisanId ? state.users[j.artisanId] : undefined;
  const c = state.users[j.clientId];
  return (
    <button className="card proposal-row" onClick={() => go({ name: 'job', jobId: j.id })}>
      <CategoryIcon cat={j.category} />
      <div className="grow">
        <b className="t13">{j.title}</b>
        <div className="small">
          {a ? (a.role === 'artisan' && a.kind === 'team' ? a.teamName : a.name) : 'No artisan'} · {c?.area ?? j.city}
        </div>
        <div className="small">{j.scheduledDay ? `Work day ${dayLabel(j.scheduledDay)}` : j.ref}</div>
      </div>
      <StatusTag job={j} />
    </button>
  );
}

/** One Premium job: where it is, who to call, the client's description, and the inspection. */
export function SupervisorJob({ job: j }: { job: Job }) {
  const { state, user, dispatch } = useApp();
  const [note, setNote] = useState('');
  const sv = user as Supervisor;
  const a = j.artisanId ? state.users[j.artisanId] : undefined;
  const c = state.users[j.clientId];
  const inspect = (approve: boolean) =>
    dispatch({ type: 'inspectWork', jobId: j.id, approve, note }, approve ? 'Approved. The client can now pay the artisan.' : 'Sent back to the artisan with your note.') && setNote('');
  return (
    <>
      <BackBar label="Inspections" />
      <h2>{j.title}</h2>
      <p className="sub">
        Job {j.ref} · {j.category} · Premium <StatusTag job={j} />
      </p>
      {j.status === 'supervisor_check' && j.city === sv.city && (
        <div className="focus warn">
          <h4>Inspect the finished work</h4>
          <p>
            Visit the site and compare the work with the client's description and photos below. If it is good, approve it so {first(c.name)} can pay. If something must be redone,
            say exactly what: {a ? first(a.name) : 'the artisan'} and the client both see your note.
          </p>
          <label className="sr" htmlFor="insp-note">
            Inspection note
          </label>
          <textarea id="insp-note" placeholder="e.g. Grout lines are even and the shower drains well. / Two tiles near the door are hollow: lift and re-lay them." value={note} onChange={(e) => setNote(e.target.value)} maxLength={400} />
          <button className="btn primary" onClick={() => inspect(true)}>
            Approve the work
          </button>
          <button className="btn secondary mt8" disabled={note.trim().length < 10} onClick={() => inspect(false)}>
            Needs fixing: send back to {a ? first(a.name) : 'the artisan'}
          </button>
          {note.trim().length < 10 && <p className="small mt6">To send it back, write what needs fixing first.</p>}
        </div>
      )}
      {(j.status === 'ready' || j.status === 'in_progress') && (
        <Notice tone="info" icon="i">
          {j.status === 'ready' ? 'Work has not started yet.' : 'Work is in progress.'} You'll get an alert when {a ? first(a.name) : 'the artisan'} taps Work finished.
        </Notice>
      )}
      {(j.inspections ?? []).length > 0 && (
        <>
          <h3>Inspections</h3>
          <div className="list">
            {j.inspections!.map((i, k) => (
              <div key={k} className="card">
                <b className="t13">{i.outcome === 'approved' ? '✓ Approved' : '↺ Sent back for fixing'}</b>
                <div className="small">
                  {state.users[i.supervisorId]?.name ?? 'Allyfe supervisor'} · {timeAgo(i.at)} ago
                </div>
                {i.note && <p className="t13 m0 mt6">“{i.note}”</p>}
              </div>
            ))}
          </div>
        </>
      )}
      <h3>People</h3>
      <div className="list">
        <PersonRow user={c} sub={<>Client · {c.phone || 'number shared when you inspect'}</>} />
        {a && <PersonRow user={a} sub={<>Artisan · {a.phone || 'number not shared'}</>} />}
      </div>
      <JobDetails job={j} />
      <History job={j} />
    </>
  );
}
