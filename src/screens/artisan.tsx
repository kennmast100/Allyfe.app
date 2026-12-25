import { useState } from 'react';
import { Avatar, Icon, Picture } from '../components/art';
import { BackBar, Calendar, Empty, Journey, MapLink, MediaInput, Notice, PersonRow, SimButton, StatusTag, TopBar, dayLabel, ago, timeAgo } from '../components/ui';
import { VERIFICATION_ITEMS } from '../domain/actions';
import { VoiceNote } from '../components/voice';
import {
  CLOSED_STATUSES,
  MATERIALS,
  artisanQualifies,
  billableMaterials,
  completionSplit,
  feePercent,
  platformFee,
  customKey,
  formatNaira,
  isOnOrAfterDay,
  misdescribedSplit,
  workmanshipOnly,
  rankArtisans,
  serviceName,
  paidOut,
  autoReleaseAt,
  earliestWorkDay,
  busyWith,
  MAX_WORK_DAYS,
  workEndDay,
} from '../domain/rules';
import type { Artisan, Bid, Job, QuoteLine } from '../domain/types';
import { useApp } from '../store/store';
import { History, JobDetails, JobHeader, QuoteTable, SplitBox } from './client';
import { SupplyPanel } from './supply';

const firstName = (n: string) => n.split(' ')[0];

function useArtisanJobs() {
  const { state, user } = useApp();
  const me = user as Artisan;
  const current = busyWith(state.jobs, me.id);
  const open = state.jobs.filter(
    (j) =>
      j.status === 'open' &&
      (!current || j.invitedArtisanId === me.id) &&
      j.city === me.city &&
      (j.invitedArtisanId ? j.invitedArtisanId === me.id : me.categories.includes(j.category)) &&
      !j.noShows.some((x) => x.artisanId === me.id) &&
      !j.bids.some((b) => b.artisanId === me.id && b.status === 'pending'),
  );
  const bids = state.jobs.filter((j) => j.bids.some((b) => b.artisanId === me.id) && j.artisanId !== me.id);
  const mine = state.jobs.filter((j) => j.artisanId === me.id);
  return { me, open, bids, mine, current };
}

/** Jobs where today is the start day and the artisan hasn't started yet. */
export function useStartDayJobs() {
  const { state, user } = useApp();
  if (!user || user.role !== 'artisan') return [];
  return state.jobs.filter((j) => j.artisanId === user.id && j.status === 'ready' && j.scheduledDay && isOnOrAfterDay(j.scheduledDay, Date.now()));
}

/* ---------------- Artisan home ---------------- */
export function ArtisanHome() {
  const { state, go } = useApp();
  const { me, open, bids, mine } = useArtisanJobs();
  const v = me.verification;
  const ongoing = mine.filter((j) => !CLOSED_STATUSES.includes(j.status));
  const sameTrade = rankArtisans(Object.values(state.users).filter((u): u is Artisan => u.role === 'artisan' && u.trade === me.trade && u.city === me.city));
  const rank = sameTrade.findIndex((a) => a.id === me.id) + 1;
  const pct = v.status === 'verified' ? 100 : v.status === 'review' ? 90 : Math.round((Object.keys(v.files).length / VERIFICATION_ITEMS.artisan.length) * 80);
  const startToday = useStartDayJobs();
  const hour = new Date().getHours();
  return (
    <>
      <TopBar />
      <div className="greet">
        <Avatar spec={me.avatar} size={62} />
        <div>
          <div className="hi">{hour < 12 ? 'Good morning,' : hour < 17 ? 'Good afternoon,' : 'Good evening,'}</div>
          <div className="nm">{firstName(me.name)}!</div>
          <div className="sl">{me.kind === 'team' ? `${me.teamName} · team of ${me.teamMembers.length}` : 'More work. Greater opportunities.'}</div>
        </div>
        {v.status === 'verified' ? <span className="vbadge">✓ Verified</span> : <span className="vbadge pending">Not verified</span>}
      </div>
      {startToday.map((j) => (
        <button key={j.id} className="startday" onClick={() => go({ name: 'job', jobId: j.id })}>
          <span className="ic">
            <Icon name="cal" size={22} />
          </span>
          <span>
            <b>Today: {j.title}</b>
            <small>{j.supply || j.deliveredMaterials.length ? "Materials are at the client's home. " : ''}Tap to start work.</small>
          </span>
          <Icon name="chev" size={14} />
        </button>
      ))}
      {v.status !== 'verified' && (
        <button className="progcard" onClick={() => go({ name: 'verify' })}>
          <span className="ic">
            <Icon name="user" size={24} />
          </span>
          <span>
            <b>{v.status === 'review' ? 'Profile in review' : v.review?.outcome === 'rejected' ? 'Allyfe sent your photos back' : 'Complete your verification'}</b>
            <span className="bar">
              <i style={{ width: pct + '%' }} />
            </span>
            <small>{v.status === 'review' ? 'Allyfe is checking your photos' : v.review?.outcome === 'rejected' ? 'Tap to see what to fix' : 'Only verified artisans can bid'} · {pct}%</small>
          </span>
          <span className="go">
            <Icon name="chev" size={14} />
          </span>
        </button>
      )}
      <div className="tiles">
        {(
          [
            ['New Jobs', `${open.length} in ${me.city === 'Port Harcourt' ? 'PH' : me.city}`, '#16A34A', 'brief', () => go({ name: 'jobs', tab: 'new' })],
            ['My Bids', `${bids.filter((j) => j.status === 'open').length} waiting`, '#F97316', 'chart', () => go({ name: 'jobs', tab: 'bids' })],
            ['Projects', `${ongoing.length} ongoing`, '#7C6CF0', 'cal', () => go({ name: 'jobs', tab: 'mine' })],
            ['Paid out', formatNaira(paidOut(state, me.id)), '#F59E0B', 'wallet', () => go({ name: 'wallet' })],
          ] as const
        ).map(([t, s, c, ic, fn]) => (
          <button key={t} className="tile" onClick={fn}>
            <span style={{ background: c }}>
              <Icon name={ic} size={26} />
            </span>
            {t}
            <small>{s}</small>
          </button>
        ))}
      </div>
      {ongoing.length > 0 && (
        <>
          <h3>Your projects</h3>
          <div className="list">{ongoing.map((j) => <MyJobCard key={j.id} job={j} />)}</div>
        </>
      )}
      <button className="rep mt14" onClick={() => go({ name: 'profileEdit' })}>
        <span className="ic">
          <Icon name="trophy" size={20} />
        </span>
        <span>
          <b>Your reputation</b>
          <small>
            {me.ratingCount
              ? `★ ${me.rating.toFixed(2)} from ${me.ratingCount} ratings · #${rank} ${me.trade.toLowerCase()} in ${me.city}.`
              : 'New on Allyfe. Your stars build up as clients rate your jobs.'}{' '}
            Manage your team and apprentices.
          </small>
        </span>
        <span className="go">
          <Icon name="chev" size={14} />
        </span>
      </button>
      <h3>
        New jobs near you
        <button onClick={() => go({ name: 'jobs', tab: 'new' })}>See all</button>
      </h3>
      <div className="list">
        {open.slice(0, 3).map((j) => (
          <JobRec key={j.id} job={j} />
        ))}
        {!open.length && <Empty title="No new jobs right now">We'll alert you when a client in {me.city} posts a job in your trade.</Empty>}
      </div>
    </>
  );
}

function JobRec({ job: j }: { job: Job }) {
  const { go, state } = useApp();
  const client = state.users[j.clientId];
  return (
    <button className="card jobrec" onClick={() => go({ name: 'job', jobId: j.id })}>
      <div className="ph">
        <Picture src={j.media.find((m) => !m.startsWith('data:video/')) ?? 'room'} />
      </div>
      <div className="grow">
        <div className="tt">
          <b>{j.title}</b>
          <span className="small">{timeAgo(j.createdAt)}</span>
        </div>
        <div className="pin">
          <Icon name="pin" size={12} className="orange" />
          {client.area.split(',')[0]} · {j.tier}
        </div>
        {j.voiceNote && <p className="small m0 orange">🎙 Voice note from the client</p>}
        {j.desc && <p className="small m0 clamp2">{j.desc}</p>}
        <div className="chips mt4">
          <span className="chip">{j.category}</span>
          {j.invitedArtisanId && <span className="chip hot">Requested you</span>}
          {j.deliveredMaterials.length > 0 && <span className="chip hot">Replacement · materials on site</span>}
          <span className="chip">
            {j.bids.filter((b) => b.status === 'pending').length} bid{j.bids.filter((b) => b.status === 'pending').length === 1 ? '' : 's'}
          </span>
        </div>
      </div>
    </button>
  );
}

function MyJobCard({ job: j }: { job: Job }) {
  const { state, go } = useApp();
  const c = state.users[j.clientId];
  return (
    <button className="card job-card" onClick={() => go({ name: 'job', jobId: j.id })}>
      <div className="ph">
        <Avatar spec={c.avatar} size={44} />
      </div>
      <div className="grow">
        <b className="t14">{j.title}</b>
        <div className="small">
          {firstName(c.name)} · {j.scheduledDay ? dayLabel(j.scheduledDay) : ''} · fee {formatNaira(j.serviceFee ?? 0)}
        </div>
        <StatusTag job={j} artisanView />
      </div>
      <Icon name="chev" size={14} />
    </button>
  );
}

/* ---------------- Jobs board ---------------- */
export function ArtisanJobs({ tab = 'new' }: { tab?: 'new' | 'bids' | 'mine' }) {
  const { go } = useApp();
  const { me, open, bids, mine, current } = useArtisanJobs();
  const [t, setT] = useState(tab);
  return (
    <>
      <TopBar />
      <h2>Jobs</h2>
      <div className="tabs" role="tablist">
        {(
          [
            ['new', 'New jobs'],
            ['bids', 'My bids'],
            ['mine', 'My projects'],
          ] as const
        ).map(([k, l]) => (
          <button key={k} role="tab" aria-selected={t === k} className={t === k ? 'on' : ''} onClick={() => setT(k)}>
            {l}
          </button>
        ))}
      </div>
      {t === 'new' && (
        <>
          <p className="sub">
            {me.trade} jobs in {me.city}. Read each one carefully, then send your quotation.
          </p>
          {current && (
            <Notice tone="info" icon="i">
              You're working on{' '}
              <button className="link" onClick={() => go({ name: 'job', jobId: current.id })}>
                “{current.title}”
              </button>
              . New jobs show again when it's done, so you can concentrate. Clients who ask for you personally can still get a quotation.
            </Notice>
          )}
          {me.verification.status !== 'verified' && (
            <Notice>
              Finish{' '}
              <button className="link" onClick={() => go({ name: 'verify' })}>
                verification
              </button>{' '}
              to bid on jobs.
            </Notice>
          )}
          <div className="list">
            {open.map((j) => (
              <JobRec key={j.id} job={j} />
            ))}
            {!open.length && <Empty title="No new jobs">{current ? 'Finish your current job to see new ones.' : "We'll alert you when a client posts in your trade."}</Empty>}
          </div>
        </>
      )}
      {t === 'bids' && (
        <div className="list">
          {bids.map((j) => {
            const b = j.bids.filter((x) => x.artisanId === me.id).slice(-1)[0];
            const waiting = b.status === 'pending' && j.status === 'open';
            return (
              <button key={j.id} className="card jobrec" onClick={() => go({ name: 'applied', jobId: j.id })}>
                <div className="ph">
                  <Picture src={j.media[0] ?? 'room'} />
                </div>
                <div className="grow">
                  <b className="t13">{j.title}</b>
                  <div className="small">
                    Your workmanship {formatNaira(b.serviceFee)} · {timeAgo(b.at)}
                  </div>
                  <span className={'tag mt6 ' + (waiting && b.askedDay ? 'warn' : waiting ? 'blue' : 'grey')}>{waiting && b.askedDay ? `Client asks for ${dayLabel(b.askedDay)}` : waiting ? 'Waiting for client' : j.status === 'cancelled' ? 'Job cancelled' : 'Client chose someone else'}</span>
                </div>
              </button>
            );
          })}
          {!bids.length && <Empty title="No bids yet">Open a job and send your quotation.</Empty>}
        </div>
      )}
      {t === 'mine' && (
        <div className="list">
          {mine.map((j) => (
            <MyJobCard key={j.id} job={j} />
          ))}
          {!mine.length && <Empty title="No projects yet">When a client accepts your bid, the job appears here.</Empty>}
        </div>
      )}
    </>
  );
}

/* ---------------- Job detail (artisan) ---------------- */
export function ArtisanJob({ job: j }: { job: Job }) {
  const { state, user, dispatch, go } = useApp();
  const me = user as Artisan;
  const client = state.users[j.clientId];
  const cf = firstName(client.name);
  const mine = j.artisanId === me.id;
  const myBid = j.bids.filter((b) => b.artisanId === me.id).slice(-1)[0];

  if (!mine) {
    const missed = j.noShows.some((x) => x.artisanId === me.id);
    const can = artisanQualifies(me, j) && !missed;
    return (
      <>
        <BackBar label="Jobs" />
        <JobHeader job={j} />
        <PersonRow user={client} sub={`Client · ${client.area.split(',')[0]} · posted ${ago(j.createdAt)}`} />
        <JobDetails job={j} hideAddress />
        {j.deliveredMaterials.length > 0 && (
          <>
            <h3>Already at the client's home</h3>
            <p className="small m0 mb8">The previous artisan didn't finish. These materials are on site and are taken off your quotation automatically.</p>
            <div className="card">
              <QuoteTable lines={j.deliveredMaterials} showTotal={false} />
            </div>
          </>
        )}
        {j.invitedArtisanId === me.id && (
          <Notice tone="info" icon="i">
            {cf} picked you from your profile.
          </Notice>
        )}
        {myBid?.status === 'pending' ? (
          <button className={'btn mt14 ' + (myBid.askedDay ? 'primary' : 'secondary')} onClick={() => go({ name: 'applied', jobId: j.id })}>
            {myBid.askedDay ? `${cf} asks for ${dayLabel(myBid.askedDay)}: answer` : 'View your bid'}
          </button>
        ) : j.status !== 'open' ? (
          <Notice>This job is no longer taking bids.</Notice>
        ) : !can ? (
          <Notice>{missed ? 'You missed this job before, so you cannot bid on it again.' : me.verification.status !== 'verified' ? 'Finish verification to bid.' : `${j.tier} jobs need a rating of 4.7★ or more.`}</Notice>
        ) : (
          <button className="btn primary mt14" onClick={() => go({ name: 'quote', jobId: j.id })}>
            Make a quotation
          </button>
        )}
      </>
    );
  }

  const dayCame = j.scheduledDay ? isOnOrAfterDay(j.scheduledDay, Date.now()) : false;
  const half = misdescribedSplit(j.serviceFee ?? 0).artisan;
  let focus: React.ReactNode = null;
  switch (j.status) {
    case 'awarded':
    case 'materials_on_the_way':
      focus = (
        <div className="focus">
          <h4>{j.supply?.plan?.needsArtisan && !j.supply.plan.artisanOkAt ? 'Please check the substitute below' : 'Allyfe Supply is getting your materials'}</h4>
          <p>You start on {dayLabel(j.scheduledDay!)}. We'll tell you when every item has reached the client.</p>
        </div>
      );
      break;
    case 'ready':
      focus = dayCame ? (
        <div className="focus warn">
          <h4>Today is the start day</h4>
          <p>
            Go to {j.addr}. Check the job against {cf}'s description and photos, then tap <b>Work started</b>.
          </p>
          <MapLink geo={j.geo} />
          <button className="btn primary" onClick={() => dispatch({ type: 'startWork', jobId: j.id }, `${cf} has been told you started.`)}>
            Work started
          </button>
          <button className="btn concern" onClick={() => confirm(`Mark this job not as described? The job ends. Allyfe holds ${formatNaira(half)} for your visit until an admin checks it.`) && dispatch({ type: 'flagMisdescribed', jobId: j.id })}>
            Job is not as described
          </button>
          <p className="small">Not as described: an Allyfe admin checks the job, then releases {formatNaira(half)} (10% of your fee) to you for the visit.</p>
        </div>
      ) : (
        <div className="focus">
          <h4>{j.supply || j.deliveredMaterials.length ? "Materials are at the client's home" : 'Ready to start: no materials to buy'}</h4>
          <p>
            Your start day is <b>{dayLabel(j.scheduledDay!)}</b>. The Work started button appears that day. Address: {j.addr}.
          </p>
          <SimButton onClick={() => dispatch({ type: 'demoStartDay', jobId: j.id })}>it's the scheduled day</SimButton>
        </div>
      );
      break;
    case 'in_progress':
      focus = (
        <div className="focus">
          <h4>Work in progress</h4>
          <p>Tap Work finished when everything is done. {cf} then checks the work{j.tier === 'Premium' ? ' after the Allyfe supervisor' : ''} and taps Job done to pay you.</p>
          <button className="btn primary" onClick={() => dispatch({ type: 'finishWork', jobId: j.id }, `${cf} has been asked to check the work.`)}>
            Work finished
          </button>
        </div>
      );
      break;
    case 'supervisor_check':
    case 'awaiting_client':
      focus = (
        <div className="focus warn">
          <h4>Waiting for {j.status === 'supervisor_check' ? 'the supervisor' : `${cf} to tap Job done`}</h4>
          <p>
            Allyfe sends your pay to your bank when {cf} confirms
            {j.status === 'awaiting_client' && j.awaitingSince ? (
              <>
                , or automatically on <b>{new Date(autoReleaseAt(j.awaitingSince)).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}</b> if {cf} doesn't reply
              </>
            ) : (
              ''
            )}
            :
          </p>
          <SplitBox split={completionSplit(j)} job={j} />
          {j.status === 'supervisor_check' && <SimButton onClick={() => dispatch({ type: 'supervisorApprove', jobId: j.id })}>supervisor approves the work</SimButton>}
        </div>
      );
      break;
    case 'completed':
      focus = (
        <div className="focus good">
          <h4>Paid to your bank</h4>
          <p>{j.rating ? `${cf} rated you ★ ${j.rating.stars}.` : `${cf} can now rate you.`}</p>
          <button className="btn secondary" onClick={() => go({ name: 'wallet' })}>
            See payouts
          </button>
        </div>
      );
      break;
    case 'not_as_described':
      focus = (
        <div className="focus bad">
          {j.misdescribed?.decided ? (
            <>
              <h4>{j.misdescribed.decided.outcome === 'artisan' ? 'Visit paid' : 'Visit fee not released'}</h4>
              <p>
                {j.misdescribed.decided.outcome === 'artisan'
                  ? `An Allyfe admin released ${formatNaira(j.misdescribed.fee)} (10% of your fee) to your bank for the visit.`
                  : `An Allyfe admin returned the ${formatNaira(j.misdescribed.fee)} visit fee to the client.`}{' '}
                Reason: “{j.misdescribed.decided.note}”
              </p>
            </>
          ) : (
            <>
              <h4>Waiting for an Allyfe admin</h4>
              <p>Allyfe holds {formatNaira(j.misdescribed?.fee ?? half)} (10% of your fee) for your visit. An admin checks the job against the client's description and photos, then releases it to you.</p>
            </>
          )}
        </div>
      );
      break;
    default:
      focus = (
        <div className="focus bad">
          <h4>{j.status === 'disputed' ? 'Allyfe is reviewing' : 'This job is closed'}</h4>
          {j.status === 'disputed' && j.dispute && <p>The client's concern: “{j.dispute.reason}”</p>}
          {j.status !== 'disputed' && j.dispute?.decided && <p>Allyfe's decision: “{j.dispute.decided.note}”</p>}
          <p>{j.status === 'disputed' ? 'An Allyfe admin will call you and the client, then decide. The money stays held until then.' : 'Contact Allyfe support if you have questions.'}</p>
        </div>
      );
  }
  return (
    <>
      <BackBar label="Jobs" />
      <JobHeader job={j} artisanView />
      <Journey job={j} />
      <PersonRow user={client} sub={`Client · ${client.phone}`} />
      <div className="mt14">{focus}</div>
      <SupplyPanel job={j} viewer="artisan" />
      {myBid && (
        <>
          <h3>Your accepted quotation</h3>
          <div className="card">
            <QuoteTable lines={myBid.lines} serviceFee={myBid.serviceFee} tier={j.tier} />
          </div>
        </>
      )}
      <JobDetails job={j} />
      <History job={j} />
    </>
  );
}

/* ---------------- Quotation ---------------- */
export function QuoteForm({ jobId }: { jobId: string }) {
  const { state, dispatch, go } = useApp();
  const j = state.jobs.find((x) => x.id === jobId);
  const [lines, setLines] = useState<QuoteLine[]>([]);
  const [pick, setPick] = useState('');
  const [pickQty, setPickQty] = useState('1');
  const [custom, setCustom] = useState({ name: '', price: '', qty: '1' });
  const [fee, setFee] = useState('');
  const [day, setDay] = useState<string[]>(j?.preferredDays.slice(0, 1) ?? []);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [days, setDays] = useState('1');
  if (!j) return <BackBar />;
  const catalog = MATERIALS[j.category];
  const workDays = Math.round(Number(days.replace(/[^\d]/g, ''))) || 0;
  const num = (v: string) => Number(v.replace(/[^\d]/g, '')) || 0;
  const add = (l: QuoteLine) => {
    const i = lines.findIndex((x) => x.key === l.key);
    if (i >= 0) setLines(lines.map((x, k) => (k === i ? { ...x, qty: x.qty + l.qty } : x)));
    else setLines([...lines, l]);
  };
  const setQty = (i: number, qty: number) => setLines(qty <= 0 ? lines.filter((_, k) => k !== i) : lines.map((x, k) => (k === i ? { ...x, qty } : x)));
  const { billable, covered } = billableMaterials(lines, j.deliveredMaterials);
  const serviceFee = num(fee);
  const noMaterials = workmanshipOnly(j.category);

  return (
    <>
      <BackBar label="Job" />
      <h2>Your quotation</h2>
      <p className="sub">
        {noMaterials
          ? `${j.title}. Set your workmanship for the whole job, including your cleaning supplies.`
          : `${j.title}. List the materials and quantities you need with their spec, then set your workmanship. Market vendors add today's prices for the materials, so you don't price them.`}
      </p>
      {j.voiceNote && <VoiceNote src={j.voiceNote} from={state.users[j.clientId]?.name.split(' ')[0]} />}

      {noMaterials ? (
        <Notice tone="info" icon="i">
          <b>Workmanship only.</b> {serviceName(j.category)} jobs have no materials list: you bring your own supplies and include them in your fee. No vendors or representative are involved.
        </Notice>
      ) : (
      <>
      <h3>Materials</h3>
      <div className="card">
        <label className="f mt0" htmlFor="mpick">
          From the {serviceName(j.category).toLowerCase()} materials list
        </label>
        <select id="mpick" value={pick} onChange={(e) => setPick(e.target.value)}>
          <option value="">Choose a material…</option>
          {catalog.map((c) => (
            <option key={c.key} value={c.key}>
              {c.name} ({c.unit})
            </option>
          ))}
        </select>
        <div className="row mt8">
          <input type="text" inputMode="numeric" aria-label="Quantity" value={pickQty} onChange={(e) => setPickQty(e.target.value)} />
          <button
            className="btn secondary"
            disabled={!pick}
            onClick={() => {
              const c = catalog.find((x) => x.key === pick)!;
              add({ key: c.key, name: c.name, unit: c.unit, unitPrice: 0, qty: Math.max(1, num(pickQty)) });
              setPick('');
              setPickQty('1');
            }}
          >
            Add
          </button>
        </div>
        <details className="mt10">
          <summary className="small w600">Material not on the list?</summary>
          <label className="f" htmlFor="cname">
            Material name
          </label>
          <input id="cname" type="text" placeholder="e.g. Silicone sealant" value={custom.name} onChange={(e) => setCustom({ ...custom, name: e.target.value })} />
          <label className="f" htmlFor="cqty">
            Quantity
          </label>
          <input id="cqty" type="text" inputMode="numeric" value={custom.qty} onChange={(e) => setCustom({ ...custom, qty: e.target.value })} />
          <button
            className="btn secondary mt8"
            disabled={!custom.name.trim()}
            onClick={() => {
              add({ key: customKey(custom.name), name: custom.name.trim(), unit: 'item', unitPrice: 0, qty: Math.max(1, num(custom.qty)) });
              setCustom({ name: '', price: '', qty: '1' });
            }}
          >
            Add this material
          </button>
        </details>
      </div>

      {lines.length > 0 && (
        <div className="card mt10 qlines">
          {lines.map((l, i) => (
            <div className="qline" key={l.key}>
              <div className="grow">
                <b className="t13">{l.name}</b>
                <div className="small">
                  {l.unit}
                  {l.key.startsWith('custom:') ? ' · added by you' : ''}
                </div>
              </div>
              <div className="stepper">
                <button onClick={() => setQty(i, l.qty - 1)} aria-label={`Less ${l.name}`}>
                  −
                </button>
                <span>{l.qty}</span>
                <button onClick={() => setQty(i, l.qty + 1)} aria-label={`More ${l.name}`}>
                  +
                </button>
              </div>
              <input
                className="spec-in"
                type="text"
                aria-label={`Specification for ${l.name}`}
                placeholder="Spec: brand, size, colour…"
                value={l.spec ?? ''}
                onChange={(e) => setLines(lines.map((x, k) => (k === i ? { ...x, spec: e.target.value } : x)))}
                maxLength={120}
              />
            </div>
          ))}
        </div>
      )}
      {covered.length > 0 && (
        <Notice tone="info" icon="i">
          {covered.map((c) => `${c.qty} × ${c.name}`).join(', ')} {covered.length === 1 ? 'is' : 'are'} already at the client's home, so {covered.length === 1 ? "it isn't" : "they aren't"} bought again.
        </Notice>
      )}

      </>
      )}

      <h3>
        Workmanship (your service fee)
        <span className={'tag xs tier-' + j.tier.toLowerCase()}>
          {j.tier} job · {feePercent(j.tier)} Allyfe fee
        </span>
      </h3>
      <input type="text" inputMode="numeric" aria-label="Service fee" placeholder="₦ your labour for the whole job" value={fee} onChange={(e) => setFee(e.target.value)} />
      {serviceFee > 0 && (
        <p className="small mt6">
          This is a <b className="ink">{j.tier}</b> job, so Allyfe keeps {feePercent(j.tier)} of your service fee ({formatNaira(platformFee(serviceFee, j.tier))}). You receive{' '}
          <b className="ink">{formatNaira(serviceFee - platformFee(serviceFee, j.tier))}</b> when the client taps Job done. Materials carry no fee.
        </p>
      )}

      {!busy ? (
        <>
          <label className="f">Which of the client's days?</label>
          <Calendar key="client-days" selected={day} onChange={setDay} max={1} allowed={j.preferredDays} />
          <button
            className="link small mt8"
            onClick={() => {
              setBusy(true);
              setDay([]);
            }}
          >
            Busy on these days? Suggest a new day
          </button>
        </>
      ) : (
        <>
          <label className="f">Suggest a new day</label>
          <Notice tone="info" icon="i">
            {firstName(state.users[j.clientId]?.name ?? 'The client')} picked {j.preferredDays.map(dayLabel).join(', ')}. Your quotation will show your day as a new date. They can accept it or choose another artisan.
          </Notice>
          <Calendar key="new-day" selected={day} onChange={setDay} max={1} minDay={earliestWorkDay(Date.now())} />
          {day[0] && <p className="small mt8">You suggest: <b className="ink">{dayLabel(day[0])}</b></p>}
          <button
            className="link small mt8"
            onClick={() => {
              setBusy(false);
              setDay(j.preferredDays.slice(0, 1));
            }}
          >
            Use one of the client's days instead
          </button>
        </>
      )}

      <label className="f" htmlFor="qdays">
        How many days will the work take?
      </label>
      <div className="days-input">
        <button className="btn secondary sm" onClick={() => setDays(String(Math.max(1, workDays - 1)))} aria-label="One day less" disabled={workDays <= 1}>
          −
        </button>
        <input id="qdays" inputMode="numeric" value={days} onChange={(e) => setDays(e.target.value.replace(/[^\d]/g, '').slice(0, 2))} aria-describedby="qdays-hint" />
        <button className="btn secondary sm" onClick={() => setDays(String(Math.min(MAX_WORK_DAYS, workDays + 1)))} aria-label="One day more" disabled={workDays >= MAX_WORK_DAYS}>
          +
        </button>
        <span>day{workDays === 1 ? '' : 's'}</span>
      </div>
      <p className="small mt6" id="qdays-hint">
        {day[0] && workDays >= 1
          ? workDays === 1
            ? `Start and finish on ${dayLabel(day[0])}.`
            : `From ${dayLabel(day[0])} to about ${dayLabel(workEndDay(day[0], workDays))}. The client sees this before accepting.`
          : 'Counted from the start day. The client sees this before accepting.'}
      </p>

      <label className="f" htmlFor="qmsg">
        Message to the client <em>(optional)</em>
      </label>
      <textarea id="qmsg" placeholder="What's included, anything the client should prepare…" value={message} onChange={(e) => setMessage(e.target.value)} maxLength={600} />

      <div className="card money mt14">
        {!noMaterials && <div>
          <span>Materials</span>
          <span className="small">{billable.length ? `${billable.length} item${billable.length > 1 ? 's' : ''} · priced by market vendors` : 'none to buy'}</span>
        </div>}
        <div className="tot">
          <span>Workmanship ({j.tier} job)</span>
          <span>{formatNaira(serviceFee)}</span>
        </div>
        <div className="small">
          You take home {formatNaira(serviceFee - platformFee(serviceFee, j.tier))} after the {feePercent(j.tier)} Allyfe fee.
        </div>
      </div>
      <button
        className="btn primary mt14"
        onClick={() => {
          if (dispatch({ type: 'submitBid', jobId: j.id, bid: { lines, serviceFee, day: day[0] ?? '', message, days: workDays } }, 'Bid sent.')) go({ name: 'applied', jobId: j.id });
        }}
      >
        Send quotation · {formatNaira(serviceFee)} · {workDays || '?'} day{workDays === 1 ? '' : 's'}
      </button>
    </>
  );
}

/* ---------------- Bid sent ---------------- */
export function Applied({ jobId }: { jobId: string }) {
  const { state, user, go } = useApp();
  const j = state.jobs.find((x) => x.id === jobId);
  const b = j?.bids.filter((x) => x.artisanId === user!.id).slice(-1)[0];
  if (!j || !b) return <BackBar />;
  const client = state.users[j.clientId];
  const accepted = j.artisanId === user!.id;
  if (b.askedDay && b.status === 'pending' && j.status === 'open') return <AnswerDay job={j} bid={b} />;
  return (
    <div className="success">
      <span className={'success-ic' + (b.status === 'declined' ? ' grey' : '')}>
        <Icon name="check" size={40} />
      </span>
      <h2>{accepted ? 'You got the job!' : b.status === 'declined' ? 'Not this time' : 'Bid sent'}</h2>
      <p className="sub">
        {accepted
          ? `${firstName(client.name)} accepted your bid and paid into Allyfe. ${j.supply ? 'Allyfe Supply is getting the materials.' : `No materials to buy: you start on ${dayLabel(j.scheduledDay!)}.`}`
          : b.status === 'declined'
            ? `${firstName(client.name)} chose another artisan. Keep your rating high and keep bidding.`
            : `${firstName(client.name)} will compare your quotation, rating and day with other bids. We'll alert you when they decide.`}
      </p>
      <div className="card">
        <b>{j.title}</b>
        <div className="small mb8">Start day: {dayLabel(b.day)}{b.newDay ? ' · new day you suggested' : ''}{b.days ? ` · ${b.days} day${b.days > 1 ? 's' : ''} of work` : ''}</div>
        <QuoteTable lines={b.lines} serviceFee={b.serviceFee} tier={j.tier} />
        {b.message && <p className="t13 m6">“{b.message}”</p>}
      </div>
      {accepted ? (
        <button className="btn primary mt14" onClick={() => go({ name: 'job', jobId: j.id })}>
          Open project
        </button>
      ) : (
        <button className="btn primary mt14" onClick={() => go({ name: 'jobs', tab: 'new' })}>
          Find more jobs
        </button>
      )}
      <button className="btn secondary mt8" onClick={() => go({ name: 'home' })}>
        Back to home
      </button>
    </div>
  );
}

/** The client asked for a different day: agree, suggest another, or keep the quotation's day. */
function AnswerDay({ job: j, bid: b }: { job: Job; bid: Bid }) {
  const { state, dispatch } = useApp();
  const [other, setOther] = useState(false);
  const [day, setDay] = useState<string[]>([]);
  const cf = firstName(state.users[j.clientId]?.name ?? 'The client');
  const asked = b.askedDay!;
  const answer = (a: 'agree' | 'other' | 'keep', d?: string) =>
    dispatch({ type: 'answerDay', jobId: j.id, bidId: b.id, answer: a, day: d }, `Sent to ${cf}.`);
  return (
    <>
      <BackBar label="Jobs" />
      <h2>{cf} asks for another day</h2>
      <p className="sub">{j.title}</p>
      <div className="card">
        <div className="small">
          Your quotation: <b className="ink">{dayLabel(b.day)}</b>
        </div>
        <div className="small mt6">
          {cf} asks for: <b className="ink">{dayLabel(asked)}</b>
        </div>
      </div>
      {!other ? (
        <>
          <button className="btn primary mt14" onClick={() => answer('agree')}>
            I can come on {dayLabel(asked)}
          </button>
          <button className="btn secondary mt8" onClick={() => setOther(true)}>
            Suggest another day
          </button>
          <button className="btn secondary mt8" onClick={() => answer('keep')}>
            Keep {dayLabel(b.day)}
          </button>
          <p className="small center mt8">{cf} can still accept your quotation or choose another artisan.</p>
        </>
      ) : (
        <>
          <label className="f">Pick the day you can come</label>
          <Calendar selected={day} onChange={setDay} max={1} minDay={earliestWorkDay(Date.now())} />
          <button className="btn primary mt14" disabled={!day[0]} onClick={() => answer('other', day[0])}>
            {day[0] ? `Suggest ${dayLabel(day[0])}` : 'Pick a day'}
          </button>
          <button className="btn secondary mt8" onClick={() => (setOther(false), setDay([]))}>
            Back
          </button>
        </>
      )}
    </>
  );
}

/* ---------------- Profile, team & apprentices ---------------- */
export function ProfileEdit() {
  const { user, dispatch, go } = useApp();
  const a = user as Artisan;
  const [kind, setKind] = useState(a.kind);
  const [teamName, setTeamName] = useState(a.teamName ?? '');
  const [members, setMembers] = useState<string[]>(a.teamMembers.length ? a.teamMembers : [a.name, '']);
  const [bio, setBio] = useState(a.bio);
  const [ap, setAp] = useState({ name: '', phone: '', photo: '' });
  return (
    <>
      <BackBar />
      <h2>Profile & team</h2>
      <p className="sub">How clients see you.</p>
      <label className="f">I work as</label>
      <div className="seg two">
        <button className={kind === 'individual' ? 'on' : ''} onClick={() => setKind('individual')}>
          An individual
        </button>
        <button className={kind === 'team' ? 'on' : ''} onClick={() => setKind('team')}>
          A construction team
        </button>
      </div>
      {kind === 'team' && (
        <div className="card mt12">
          <label className="f mt0" htmlFor="tname">
            Team name
          </label>
          <input id="tname" type="text" placeholder="e.g. Uche Woodworks" value={teamName} onChange={(e) => setTeamName(e.target.value)} />
          <label className="f">Team members</label>
          <div className="stack">
            {members.map((m, i) => (
              <div className="row" key={i}>
                <input type="text" aria-label={`Member ${i + 1}`} placeholder={`Member ${i + 1}`} value={m} onChange={(e) => setMembers(members.map((x, k) => (k === i ? e.target.value : x)))} />
                {members.length > 2 && (
                  <button className="btn secondary sm flex0" onClick={() => setMembers(members.filter((_, k) => k !== i))} aria-label="Remove member">
                    ×
                  </button>
                )}
              </div>
            ))}
          </div>
          <button className="btn secondary sm mt8" onClick={() => setMembers([...members, ''])}>
            + Add member
          </button>
        </div>
      )}
      <label className="f" htmlFor="bio">
        About you
      </label>
      <textarea id="bio" value={bio} onChange={(e) => setBio(e.target.value)} maxLength={300} />
      <button className="btn primary mt12" onClick={() => dispatch({ type: 'updateProfile', kind, teamName, teamMembers: members, bio }, 'Profile saved.')}>
        Save profile
      </button>

      <h3>Apprentices</h3>
      <p className="small m0 mb8">When an apprentice later joins Allyfe as an artisan with the same phone number, your work shows on their profile as collaborated projects.</p>
      <div className="list">
        {a.apprentices.map((x) => (
          <div className="card up" key={x.id}>
            <span className="th done">
              <Picture src={x.photo} alt={x.name} />
            </span>
            <div>
              <b>{x.name}</b>
              <div className="small">
                {x.phone} · since {new Date(x.addedAt).toLocaleDateString('en-GB', { month: 'short', year: 'numeric' })}
              </div>
            </div>
            <button className="btn secondary sm" onClick={() => confirm(`Remove ${x.name}?`) && dispatch({ type: 'removeApprentice', apprenticeId: x.id })}>
              Remove
            </button>
          </div>
        ))}
        {!a.apprentices.length && <Empty title="No apprentices yet">Add the people learning the trade under you.</Empty>}
      </div>
      <div className="card mt12">
        <b className="t14">Add an apprentice</b>
        <div className="ap-add mt8">
          <MediaInput label="Apprentice photo" onMedia={(photo) => setAp({ ...ap, photo })} className={'th' + (ap.photo ? ' done' : '')}>
            {ap.photo ? <Picture src={ap.photo} /> : <Icon name="camera" size={20} />}
          </MediaInput>
          <div className="grow stack">
            <input type="text" aria-label="Apprentice name" placeholder="Full name" value={ap.name} onChange={(e) => setAp({ ...ap, name: e.target.value })} />
            <input type="tel" aria-label="Apprentice phone" placeholder="Phone number" value={ap.phone} onChange={(e) => setAp({ ...ap, phone: e.target.value })} />
          </div>
        </div>
        <button
          className="btn primary mt10"
          onClick={() => {
            if (dispatch({ type: 'addApprentice', name: ap.name, phone: ap.phone, photo: ap.photo }, `${ap.name.trim()} added.`)) setAp({ name: '', phone: '', photo: '' });
          }}
        >
          Add apprentice
        </button>
      </div>
      <button className="btn secondary mt14" onClick={() => go({ name: 'pro', id: a.id })}>
        See my public profile
      </button>
    </>
  );
}

/* ---------------- Verification (artisan, vendor) ---------------- */
export function Verify() {
  const { user, dispatch } = useApp();
  if (!user || user.role === 'client' || user.role === 'rep' || user.role === 'supervisor' || user.role === 'admin') return null;
  const v = user.verification;
  const items = VERIFICATION_ITEMS[user.role];
  const locked = v.status === 'review' || v.status === 'verified';
  const SAMPLE = ['room', 'room', 'cabinet', 'wardrobe', 'ceiling'];
  return (
    <>
      <BackBar />
      <h2>{user.role === 'artisan' ? 'Photo verification' : `Verify ${user.name}`}</h2>
      <p className="sub">
        {user.role === 'artisan'
          ? 'Only verified artisans can bid. Upload clear photos; blurry ones are rejected. Allyfe checks them within 24 hours.'
          : user.role === 'vendor'
            ? 'Only verified vendors receive materials requests. Upload clear pictures of each document.'
            : ''}
      </p>
      {v.status !== 'verified' && v.status !== 'review' && v.review?.outcome === 'rejected' && (
        <Notice icon="!">
          Allyfe could not verify you yet: “{v.review.note}”
          {v.review.redo?.length ? ' Add the photos marked “Take again”, then submit again.' : ' Fix this, then submit again.'}
        </Notice>
      )}
      <div className="uploads">
        {items.map((it) => {
          const f = v.files[it.key];
          const again = !f && v.status !== 'review' && v.review?.outcome === 'rejected' && v.review.redo?.includes(it.key);
          const thumb = f ? <Picture src={f} /> : <span>+</span>;
          return (
            <div className="card up" key={it.key}>
              {locked ? (
                <span className={'th' + (f ? ' done' : '')}>{thumb}</span>
              ) : (
                <MediaInput label={`Upload ${it.title}`} onMedia={(img) => dispatch({ type: 'addVerificationFile', key: it.key, image: img }, 'Photo added.')} className={'th' + (f ? ' done' : '')}>
                  {thumb}
                </MediaInput>
              )}
              <div>
                <b>{it.title}</b>
                <div className="small">{it.hint}</div>
              </div>
              <span className={'tag ' + (f ? 'good' : again ? 'bad' : 'grey')}>{f ? (v.status === 'verified' ? 'Approved' : 'Added') : again ? 'Take again' : 'Needed'}</span>
            </div>
          );
        })}
      </div>
      {v.status === 'verified' ? (
        <Notice tone="info" icon="✓">
          You are verified.
        </Notice>
      ) : v.status === 'review' ? (
        <>
          <Notice tone="info" icon="i">
            Submitted. An Allyfe admin is checking your photos, usually within 24 hours. You'll get an alert when it's done.
          </Notice>
          <SimButton onClick={() => dispatch({ type: 'approveVerification', userId: user.id }, 'Approved. You are verified.')}>Allyfe approves</SimButton>
        </>
      ) : (
        <>
          <button className="btn primary mt14" disabled={!items.every((i) => v.files[i.key])} onClick={() => dispatch({ type: 'submitVerification' }, 'Submitted for review.')}>
            Submit for review
          </button>
          <button className="btn sim mt8" onClick={() => items.forEach((it, i) => !v.files[it.key] && dispatch({ type: 'addVerificationFile', key: it.key, image: SAMPLE[i] ?? 'room' }))}>
            Fill with sample photos
          </button>
        </>
      )}
    </>
  );
}
