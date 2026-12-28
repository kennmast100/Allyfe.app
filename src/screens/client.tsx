import { useState } from 'react';
import { VoiceNote, VoiceNoteInput } from '../components/voice';
import { Avatar, CategoryIcon, HouseArt, Icon, Picture } from '../components/art';
import { BackBar, Calendar, Empty, Journey, Lightbox, LocationButton, MapLink, MediaInput, Notice, PersonRow, SimButton, Stars, StatusTag, TopBar, VTick, dayLabel, timeAgo } from '../components/ui';
import { isVideo } from '../components/media';
import type { JobDraft } from '../domain/actions';
import { mentorsOf } from '../domain/view';
import { SupplyPanel } from './supply';
import { Terms } from './shared';
import {
  ATTITUDE_OPTIONS,
  CATEGORIES,
  CLOSED_STATUSES,
  MIN_DESCRIPTION,
  SERVICE_GROUPS,
  categoriesIn,
  tiersFor,
  workmanshipOnly,
  TIER_FEATURES,
  WORK_OPTIONS,
  bidCharge,
  clientFeePercent,
  completionSplit,
  earliestWorkDay,
  formatNaira,
  fullAddress,
  isOnOrAfterDay,
  lineTotal,
  linesTotal,
  misdescribedSplit,
  optionStars,
  rankArtisans,
  roleInfo,
  serviceName,
  autoReleaseAt,
  workEndDay,
} from '../domain/rules';
import type { Artisan, Bid, Category, Job, QuoteLine, Tier } from '../domain/types';
import { useApp } from '../store/store';

const useArtisans = () => {
  const { state, user } = useApp();
  return rankArtisans(Object.values(state.users).filter((u): u is Artisan => u.role === 'artisan' && u.verification.status === 'verified' && u.city === user!.city));
};
const firstName = (n: string) => n.split(' ')[0];

/* ---------------- Home ---------------- */
export function ClientHome() {
  const { user, state, go } = useApp();
  const ranked = useArtisans();
  const active = state.jobs.filter((j) => j.clientId === user!.id && !CLOSED_STATUSES.includes(j.status));
  const hour = new Date().getHours();
  return (
    <>
      <TopBar />
      <div className="greet">
        <Avatar spec={user!.avatar} size={62} />
        <div>
          <div className="hi">{hour < 12 ? 'Good morning,' : hour < 17 ? 'Good afternoon,' : 'Good evening,'}</div>
          <div className="nm">{firstName(user!.name)}!</div>
          <div className="sl">Let's bring your ideas to life.</div>
        </div>
        <span />
      </div>
      <button className="search" onClick={() => go({ name: 'discover' })}>
        <Icon name="search" size={19} />
        <span className="grow placeholder">What service do you need?</span>
        <Icon name="filter" size={19} />
      </button>
      {SERVICE_GROUPS.map((g) => (
        <section key={g} aria-label={g}>
          <h3 className="cats-h">{g}</h3>
          <div className="cats">
            {categoriesIn(g).map((c) => (
              <button key={c} className="cat" onClick={() => go({ name: 'postJob', category: c })}>
                <CategoryIcon cat={c} />
                {c}
              </button>
            ))}
          </div>
        </section>
      ))}
      <div className="promo">
        <div className="art">
          <HouseArt />
        </div>
        <div className="txt">
          <h4>Get quotes from trusted artisans</h4>
          <p>Describe the job. Artisans send their price. Vendors deliver the materials.</p>
          <button className="btn orange" onClick={() => go({ name: 'postJob' })}>
            Post a Job <Icon name="arrow" size={15} />
          </button>
        </div>
        <div className="promo-stack">
          {ranked.slice(0, 3).map((p) => (
            <Avatar key={p.id} spec={p.avatar} size={24} />
          ))}
          <span>
            {ranked.length} verified pros in {user!.city}
          </span>
        </div>
      </div>
      <button className="card buy-mat" onClick={() => go({ name: 'buyMaterials' })}>
        <span className="buy-mat-ic">
          <Icon name="requests" size={24} />
        </span>
        <span className="grow">
          <b className="t15">Buy materials</b>
          <span className="small block">No artisan needed. Vendors across Nigeria send their prices with delivery.</span>
        </span>
        <Icon name="chev" size={14} />
      </button>
      {active.length > 0 && (
        <>
          <h3>Your projects</h3>
          <div className="list">{active.slice(0, 3).map((j) => <JobCard key={j.id} job={j} />)}</div>
        </>
      )}
      <h3>
        Top rated professionals
        <button onClick={() => go({ name: 'discover' })}>See all</button>
      </h3>
      <div className="hscroll">
        {ranked.map((p, i) => (
          <ProCard key={p.id} pro={p} rank={i} />
        ))}
      </div>
      <p className="small mt4">Ranked by client ratings on completed Allyfe jobs. Artisans who keep their work on Allyfe stay at the top.</p>
    </>
  );
}

function ProCard({ pro, rank }: { pro: Artisan; rank: number }) {
  const { go, state, user } = useApp();
  const fav = (state.favourites[user!.id] ?? []).includes(pro.id);
  return (
    <button className="pro" onClick={() => go({ name: 'pro', id: pro.id })}>
      <div className="ph">
        <Avatar spec={pro.avatar} size={132} />
        <span className="tk">
          <VTick />
        </span>
        <span className={'hrt' + (fav ? ' on' : '')}>
          <Icon name={fav ? 'heartF' : 'heart'} size={13} />
        </span>
        {rank === 0 && <span className="rk">#1 in {pro.city === 'Port Harcourt' ? 'PH' : pro.city}</span>}
        {pro.kind === 'team' && <span className="team-chip">Team of {pro.teamMembers.length}</span>}
      </div>
      <div className="bd">
        <Stars rating={pro.rating} count={pro.ratingCount} />
        <span className="n">{pro.kind === 'team' ? pro.teamName : pro.name}</span>
        <span className="t">{pro.trade}</span>
      </div>
    </button>
  );
}

/* ---------------- Discover ---------------- */
export function Discover({ category }: { category?: string }) {
  const { go, state, user } = useApp();
  const [q, setQ] = useState('');
  const [cat, setCat] = useState<Category | null>((category as Category) ?? null);
  const [savedOnly, setSavedOnly] = useState(false);
  const ranked = useArtisans();
  const favs = state.favourites[user!.id] ?? [];
  const list = ranked.filter(
    (p) =>
      (!cat || p.categories.includes(cat)) &&
      (!q || `${p.name} ${p.teamName ?? ''} ${p.trade} ${p.bio} ${p.area}`.toLowerCase().includes(q.toLowerCase())) &&
      (!savedOnly || favs.includes(p.id)),
  );
  return (
    <>
      <TopBar />
      <h2>Discover</h2>
      <label className="search">
        <Icon name="search" size={19} />
        <span className="sr">Search artisans</span>
        <input type="search" placeholder="Search trade, name or area" value={q} onChange={(e) => setQ(e.target.value)} autoComplete="off" />
      </label>
      <div className="chip-row">
        <button className={'chip-btn' + (!cat ? ' on' : '')} onClick={() => setCat(null)}>
          All
        </button>
        {CATEGORIES.map((c) => (
          <button key={c} className={'chip-btn' + (cat === c ? ' on' : '')} onClick={() => setCat(c)} aria-pressed={cat === c}>
            {c}
          </button>
        ))}
        <button className={'chip-btn' + (savedOnly ? ' on' : '')} onClick={() => setSavedOnly(!savedOnly)} aria-pressed={savedOnly}>
          ♥ Saved
        </button>
      </div>
      <p className="small">
        {list.length} verified artisan{list.length === 1 ? '' : 's'} in {user!.city} · ranked by rating and loyalty
      </p>
      <div className="list">
        {list.map((p) => (
          <PersonRow
            key={p.id}
            user={p}
            onClick={() => go({ name: 'pro', id: p.id })}
            sub={
              <>
                <Stars rating={p.rating} count={p.ratingCount} /> · {p.trade}
                {p.kind === 'team' ? ` · Team of ${p.teamMembers.length}` : ''} · #{ranked.indexOf(p) + 1}
                <br />
                {p.area}
              </>
            }
          />
        ))}
        {!list.length && <Empty title="No artisans match">Try another service or clear your search.</Empty>}
      </div>
    </>
  );
}

/* ---------------- Artisan profile ---------------- */
export function ProProfile({ id }: { id: string }) {
  const { state, user, go, dispatch } = useApp();
  const ranked = useArtisans();
  const p = state.users[id] as Artisan;
  const fav = (state.favourites[user!.id] ?? []).includes(id);
  const reviews = state.jobs.filter((j) => j.artisanId === id && j.rating).slice(0, 3);
  const gallery = [...new Set([...state.posts.filter((x) => x.authorId === id).map((x) => x.image), ...p.work])].slice(0, 6);
  // If this artisan trained under someone on Allyfe, show that master's work as collaborated projects.
  const masters = (p.mentors ?? mentorsOf(state, p)).map((id) => state.users[id] as Artisan).filter(Boolean);
  return (
    <>
      <BackBar />
      <div className="profile-hd">
        <Avatar spec={p.avatar} size={76} />
        <div>
          <div className="t19 w800">
            {p.kind === 'team' ? p.teamName : p.name} <VTick />
          </div>
          <div className="t13">
            {p.trade} · {p.years} year{p.years === 1 ? '' : 's'}
            {p.kind === 'team' ? ` · led by ${p.name}` : ''}
          </div>
          <div className="pin">
            <Icon name="pin" size={12} className="orange" />
            {p.area}
          </div>
        </div>
      </div>
      <div className="row tc mt14">
        {[
          ['★ ' + p.rating.toFixed(2), p.ratingCount + ' ratings'],
          [String(p.jobsDone), 'jobs on Allyfe'],
          ['#' + (ranked.indexOf(p) + 1 || '–'), `in ${p.city}`],
        ].map(([a, b]) => (
          <div className="card stat" key={b}>
            <b>{a}</b>
            <span className="small">{b}</span>
          </div>
        ))}
      </div>
      {user!.role === 'client' && (
        <div className="row mt12">
          <button className="btn primary grow2" onClick={() => go({ name: 'postJob', artisanId: p.id, category: p.categories[0] })}>
            Request a quote
          </button>
          <button className="btn secondary" onClick={() => dispatch({ type: 'toggleFavourite', artisanId: p.id }, fav ? 'Removed from saved.' : 'Saved.')}>
            {fav ? '♥ Saved' : 'Save'}
          </button>
        </div>
      )}
      <h3>About</h3>
      <p className="t13 m0">{p.bio}</p>
      {p.specialisations.length > 0 && (
        <div className="chips mt8">
          {p.specialisations.map((x) => (
            <span className="chip lg" key={x}>
              {x}
            </span>
          ))}
        </div>
      )}
      {p.kind === 'team' && (
        <>
          <h3>The team ({p.teamMembers.length})</h3>
          <div className="chips">
            {p.teamMembers.map((m) => (
              <span className="chip lg" key={m}>
                {m}
              </span>
            ))}
          </div>
        </>
      )}
      <div className="card verified-box mt12">
        <div className="row-c">
          <VTick />
          <b className="t13">Verified by Allyfe</b>
        </div>
        <div className="small">ID, selfie and past-work photos checked. Pays and gets paid only through Allyfe.</div>
      </div>
      <h3>Recent work</h3>
      <div className="grid3">
        {gallery.map((w, i) => (
          <div className="sq" key={i}>
            <Picture src={w} />
          </div>
        ))}
      </div>
      {masters.map((m) => (
        <div key={m.id}>
          <h3>Collaborated projects with {m.name}</h3>
          <p className="small m0 mb8">
            {firstName(p.name)} trained under {m.name}. These are jobs from that time.
          </p>
          <div className="grid3">
            {[...new Set([...state.posts.filter((x) => x.authorId === m.id).map((x) => x.image), ...m.work])].slice(0, 6).map((w, i) => (
              <div className="sq" key={i}>
                <Picture src={w} />
              </div>
            ))}
          </div>
        </div>
      ))}
      {p.apprentices.length > 0 && (
        <>
          <h3>Apprentices</h3>
          <div className="apprentices">
            {p.apprentices.map((a) => (
              <div className="apprentice" key={a.id}>
                <div className="ap-photo">
                  <Picture src={a.photo} alt={a.name} />
                </div>
                <span>{a.name}</span>
              </div>
            ))}
          </div>
        </>
      )}
      <h3>Reviews</h3>
      {reviews.length ? (
        <div className="list">
          {reviews.map((j) => (
            <div className="card" key={j.id}>
              <div className="between">
                <b className="t13">{firstName(state.users[j.clientId].name)}</b>
                <span className="orange w800">★ {j.rating!.stars}</span>
              </div>
              <div className="small">
                Work: {WORK_OPTIONS[5 - j.rating!.work]} · Attitude: {ATTITUDE_OPTIONS[5 - j.rating!.attitude]}
              </div>
              {j.rating!.text && <p className="t13 m6">“{j.rating!.text}”</p>}
              <div className="small">
                {j.title} · {timeAgo(j.rating!.at)}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <Empty title="No written reviews yet">Ratings from earlier jobs count in the stars above.</Empty>
      )}
    </>
  );
}

/* ---------------- Post a job ---------------- */
const PROMPTS: Record<Category, string> = {
  Plumber: 'What is leaking or broken, where it is (kitchen, upstairs bathroom…), pipe size if you know it, and how long it has been happening.',
  Woodworker: 'What you want made or fixed, sizes (length × height × depth), the wood or board you prefer, and the finish.',
  Electrician: 'What stopped working, how many sockets or lights, whether the breaker trips, and if you have a generator or inverter.',
  Painter: 'Number of rooms, wall height, inside or outside, colours you want, and whether old paint is peeling.',
  Tiler: 'Floor or wall, the area in m² (length × width), the tile size and colour you want, and whether old tiles must be removed.',
  'POP Installer': 'Room size, ceiling height, the design you want, number of lights, and anything that must be removed first.',
  Welder: 'What you want made (gate, burglary proof, railing…), sizes, the pipe or bar you prefer, and the paint colour.',
  'Aluminium Fabricator': 'How many windows, doors or partitions, their sizes, sliding or casement, and the frame and glass colour.',
  'Glass Installer': 'What you need (shower cubicle, mirror, glass door…), sizes, glass thickness or type, and the hardware finish.',
  Cleaner: 'The type of cleaning, number of rooms or m², and any after-building dust or paint. The cleaner brings their own supplies.',
  'AC Technician': 'Installation, servicing or repair, how many units, their horsepower and brand, and what is wrong.',
  Builder: 'What you want built or renovated, sizes, the stage it is at now, and whether you have drawings.',
  'Dry Cleaner': 'What needs cleaning (suits, native wear, duvets, curtains…), how many pieces, any stains, and whether you want pick-up and delivery.',
  Barber: 'The haircut or style you want, how many people (adults or children), and whether the barber should come to your home.',
  Hairdresser: 'The style (braids, weave, wig install, natural hair…), length, whether you have the hair extensions already, and home or salon.',
  'Nail Technician': 'Manicure, pedicure or both, gel or acrylic, nail art you like, and how many people.',
  'Makeup Artist': 'The occasion (wedding, birthday, photoshoot…), how many faces, the time you must be ready, and if you need gele tying.',
  Tailor: 'What you want sewn or altered, how many pieces, whether you have the fabric, and the date you need it.',
  'Massage Therapist': 'The type of massage, how long (60 or 90 minutes), any injuries or pain, and whether the therapist comes to you.',
};

export function PostJob({ artisanId, category }: { artisanId?: string; category?: string }) {
  const { state, user, dispatch, go, back } = useApp();
  const invited = artisanId ? (state.users[artisanId] as Artisan) : undefined;
  const [step, setStep] = useState(category ? 2 : 1);
  const [err, setErr] = useState('');
  const [showTerms, setShowTerms] = useState(false);
  const [d, setD] = useState<JobDraft>({
    title: '',
    desc: '',
    addr: user!.area,
    category: (category as Category) || 'Plumbing',
    tier: 'Basic',
    preferredDays: [],
    media: [],
    honest: false,
    invitedArtisanId: artisanId,
  });
  const set = (p: Partial<JobDraft>) => (setD({ ...d, ...p }), setErr(''));
  const earliest = earliestWorkDay(Date.now());
  const invitedOk = !invited || (invited.categories.includes(d.category) && (d.tier === 'Basic' || invited.rating >= 4.7));
  const descLen = d.desc.trim().length;

  const next = () => {
    if (step === 2 && !d.title.trim()) return setErr('Add a short job title so artisans know what you need.');
    if (step === 2 && !d.voiceNote && descLen < MIN_DESCRIPTION) return setErr(`Add more detail (at least ${MIN_DESCRIPTION} characters), or record a voice note, so artisans can quote accurately.`);
    if (step === 2 && !d.addr.trim()) return setErr('Add the address where the work will happen.');
    if (step === 3 && !d.preferredDays.length) return setErr('Pick at least one day.');
    setStep(step + 1);
    document.querySelector('.content')?.scrollTo(0, 0);
  };

  const closeTerms = () => {
    setShowTerms(false);
    // Back where the box to tick is.
    requestAnimationFrame(() => document.querySelector('.content')?.scrollTo(0, document.querySelector('.content')!.scrollHeight));
  };
  if (showTerms) return <Terms onBack={closeTerms} onAgree={() => (set({ honest: true }), closeTerms())} />;

  return (
    <>
      <div className="topbar">
        <button className="back" onClick={() => (step === 1 ? back() : setStep(step - 1))}>
          <Icon name="back" size={18} />
          {step === 1 ? 'Cancel' : 'Back'}
        </button>
        <span className="small">Step {step} of 4</span>
      </div>
      <div className="progress">
        <i style={{ width: `${step * 25}%` }} />
      </div>

      {step === 1 && (
        <>
          <h2>What kind of job is it?</h2>
          <p className="sub">We'll send it to verified artisans in {user!.city} who do this work.</p>
          {SERVICE_GROUPS.map((g) => (
            <section key={g} aria-label={g}>
              <h3 className="cats-h">{g}</h3>
              <div className="cat-grid">
                {categoriesIn(g).map((c) => (
                  <button
                    key={c}
                    className={'card cat-card' + (d.category === c ? ' on' : '')}
                    onClick={() => {
                      // Lifestyle essentials have no Premium level.
                      set({ category: c, ...(tiersFor(c).includes(d.tier) ? {} : { tier: 'Basic' as Tier }) });
                      setStep(2);
                    }}
                  >
                    <CategoryIcon cat={c} />
                    <b>{c}</b>
                    <span className="small">{roleInfo(c).specialisations.slice(0, 2).join(', ')}</span>
                  </button>
                ))}
              </div>
            </section>
          ))}
        </>
      )}

      {step === 2 && (
        <>
          <h2>Describe the job</h2>
          <p className="sub">
            {invited && (
              <>
                For <b>{invited.name}</b>.{' '}
              </>
            )}
            Be specific. Artisans list the materials and set their workmanship from what you write or say here; market vendors then price the materials.
          </p>
          <div className="chosen-cat">
            <CategoryIcon cat={d.category} /> <b>{d.category}</b>
            <button className="link ml-auto" onClick={() => setStep(1)}>
              Change
            </button>
          </div>
          <label className="f">
            What kind of {serviceName(d.category).toLowerCase()} work? <em>(optional)</em>
          </label>
          <div className="chip-wrap">
            {roleInfo(d.category).specialisations.map((sp) => (
              <button key={sp} className={'chip-btn' + (d.specialisation === sp ? ' on' : '')} aria-pressed={d.specialisation === sp} onClick={() => set({ specialisation: d.specialisation === sp ? undefined : sp })}>
                {sp}
              </button>
            ))}
          </div>
          <label className="f" htmlFor="ftitle">
            Job title
          </label>
          <input id="ftitle" type="text" placeholder="e.g. Fix leaking shower upstairs" value={d.title} onChange={(e) => set({ title: e.target.value })} maxLength={80} />
          <label className="f" htmlFor="fdesc">
            Details <em>(be very specific)</em>
          </label>
          <div className="hint-box">Include: {PROMPTS[d.category]}</div>
          <textarea id="fdesc" className="tall" value={d.desc} onChange={(e) => set({ desc: e.target.value })} maxLength={1500} placeholder={d.voiceNote ? 'Optional with a voice note: add sizes or anything easier to write…' : 'Write the details here…'} />
          <div className={'small tr ' + (descLen >= MIN_DESCRIPTION || d.voiceNote ? 'good-ink' : '')}>
            {descLen >= MIN_DESCRIPTION ? '✓ Good detail' : d.voiceNote ? '✓ Voice note added' : `${MIN_DESCRIPTION - descLen} more characters needed, or record a voice note`}
          </div>
          <label className="f">
            Prefer talking? <em>(optional)</em>
          </label>
          <VoiceNoteInput value={d.voiceNote} onChange={(voiceNote) => (setD((x) => ({ ...x, voiceNote })), setErr(''))} />
          <label className="f" htmlFor="faddr">
            Address <em>(shared only with the artisan you accept and Allyfe's delivery team)</em>
          </label>
          <input id="faddr" type="text" value={d.addr} placeholder="House number, street, area and a landmark" onChange={(e) => set({ addr: e.target.value })} />
          <LocationButton value={d.geo} onChange={(geo) => set({ geo })} />
          <label className="f">
            Photos or a short video <em>(clear photos only · videos up to 20 s)</em>
          </label>
          <div className="thumbs">
            {d.media.map((m, i) => (
              <div key={i} className="thumb">
                <Picture src={m} />
                {isVideo(m) && <span className="vid-tag">▶</span>}
                <button className="x" onClick={() => set({ media: d.media.filter((_, j) => j !== i) })} aria-label="Remove">
                  ×
                </button>
              </div>
            ))}
            {d.media.length < 5 && (
              <MediaInput video label="Add a photo or video of the job" onMedia={(m) => set({ media: [...d.media, m] })} className="thumb add">
                <Icon name="camera" size={20} />
              </MediaInput>
            )}
          </div>
          <p className="small mt6">Blurry photos are rejected automatically. Photos are compressed before upload.</p>
        </>
      )}

      {step === 3 && (
        <>
          <h2>When can the work happen?</h2>
          <p className="sub">Pick up to 3 days that suit you. Each artisan chooses one of them in their bid.</p>
          <Notice tone="info" icon="i">
            <b>Why can't I pick sooner?</b> Work can start at least 24 hours after you post, so a market vendor has time to buy your materials and deliver them to your home.
            The earliest day for this job is <b>{dayLabel(earliest)}</b>.
          </Notice>
          <Calendar selected={d.preferredDays} onChange={(days) => set({ preferredDays: days })} max={3} minDay={earliest} />
          <p className="small mt8">{d.preferredDays.length ? `Picked: ${d.preferredDays.map(dayLabel).join(', ')}` : 'No days picked yet.'}</p>
        </>
      )}

      {step === 4 && (
        <>
          <h2>Choose your service level</h2>
          <p className="sub">Artisans send their own price. The level decides who can bid.</p>
          <div className="stack">
            {tiersFor(d.category).map((t: Tier) => (
              <button key={t} className={'card tier' + (d.tier === t ? ' on' : '')} onClick={() => set({ tier: t })} aria-pressed={d.tier === t}>
                <span className="rd" />
                <span>
                  <b>{t}</b> {t === 'Premium' && <span className="tag orange xs">Supervisor</span>}
                  <ul>
                    {TIER_FEATURES[t].map((x) => (
                      <li key={x}>{x}</li>
                    ))}
                  </ul>
                </span>
                <span />
              </button>
            ))}
          </div>
          {!invitedOk && invited && <Notice>{invited.name} can't take a {d.tier} {serviceName(d.category).toLowerCase()} job. Your job will go to every qualifying artisan instead.</Notice>}
          <div className="card how-pay mt14">
            <b className="t14">How payment works</b>
            {workmanshipOnly(d.category) ? (
              <ol className="steps mt8">
                <li>{serviceName(d.category)} quotations are workmanship only: the professional brings their own supplies and includes them in the price.</li>
                <li>You accept one and pay into Allyfe. Nobody is paid yet.</li>
                <li>They are paid when you tap “Job done”.</li>
                <li>Your phone number is shared only with the professional you accept.</li>
              </ol>
            ) : (
              <ol className="steps mt8">
                <li>Artisans send a quotation: materials plus their service fee.</li>
                <li>You accept one and pay into Allyfe. Nobody is paid yet.</li>
                <li>A market vendor delivers the materials. They're paid when you tap “I've received the materials”.</li>
                <li>The artisan is paid when you tap “Job done”.</li>
                <li>Your phone number is shared only with the artisan you accept and the vendor who takes your materials order, so they can confirm delivery and the exact materials with you.</li>
              </ol>
            )}
          </div>
          <Notice>
            <b>Describe the job honestly.</b> If the artisan arrives and the work is not what you described, they can mark it <b>Not as described</b>. You would lose <b>10% of the service fee</b> to pay for their visit. The materials stay with you.
          </Notice>
          <label className="check">
            <input type="checkbox" checked={d.honest} onChange={(e) => set({ honest: e.target.checked })} />
            <span>
              I have described the job truthfully and agree to the{' '}
              <button className="link" onClick={() => setShowTerms(true)}>
                terms and conditions
              </button>
              .
            </span>
          </label>
          <button
            className="btn primary mt14"
            disabled={!d.honest}
            onClick={() => {
              const next = dispatch({ type: 'postJob', draft: { ...d, invitedArtisanId: invitedOk ? d.invitedArtisanId : undefined } });
              if (next) go({ name: 'jobPosted', jobId: next.jobs[0].id });
            }}
          >
            Post job
          </button>
          <p className="small center mt8">You don't pay anything until you accept a bid.</p>
        </>
      )}
      {err && <div className="err">{err}</div>}
      {(step === 2 || step === 3) && (
        <button className="btn primary mt16" onClick={next}>
          Continue
        </button>
      )}
    </>
  );
}

/* ---------------- Job posted ---------------- */
export function JobPosted({ jobId }: { jobId: string }) {
  const { state, go } = useApp();
  const j = state.jobs.find((x) => x.id === jobId);
  if (!j) return null;
  const invited = j.invitedArtisanId ? state.users[j.invitedArtisanId] : null;
  return (
    <div className="success">
      <span className="success-ic">
        <Icon name="check" size={40} />
      </span>
      <h2>Job posted</h2>
      <p className="sub">{invited ? `We've asked ${invited.name} for a quotation.` : `Verified ${j.category.toLowerCase()}s in ${j.city} have been notified.`}</p>
      <div className="card summary-lite">
        <b>{j.title}</b>
        <div className="small">
          Job {j.ref} · {j.category} · {j.tier} · {j.preferredDays.map(dayLabel).join(', ')}
        </div>
      </div>
      <h3>What happens next</h3>
      <ol className="steps">
        <li>Artisans read your job and send a quotation: materials plus their service fee.</li>
        <li>You compare bids and ratings, then accept one and pay into Allyfe.</li>
        <li>A vendor in {j.city} buys the materials and delivers them to your home.</li>
        <li>The artisan comes on the agreed day and does the work.</li>
        <li>
          You tap <b>Job done</b> and Allyfe pays the artisan.
        </li>
      </ol>
      <button className="btn primary mt14" onClick={() => go({ name: 'job', jobId: j.id })}>
        View job
      </button>
      <button className="btn secondary mt8" onClick={() => go({ name: 'home' })}>
        Back to home
      </button>
    </div>
  );
}

/* ---------------- Projects ---------------- */
function JobCard({ job }: { job: Job }) {
  const { state, go } = useApp();
  const a = job.artisanId ? (state.users[job.artisanId] as Artisan) : null;
  const pending = job.bids.filter((b) => b.status === 'pending').length;
  return (
    <button className="card job-card" onClick={() => go({ name: 'job', jobId: job.id })}>
      <div className="ph">{a ? <Avatar spec={a.avatar} size={44} /> : job.materials && !job.media.length ? <span className="m-ph"><Icon name="requests" size={22} /></span> : <Picture src={job.media[0] ?? 'room'} />}</div>
      <div className="grow">
        <b className="t14">{job.title}</b>
        <div className="small">
          {job.materials ? `Materials · ${job.supply?.lines.length ?? 0} item${job.supply?.lines.length === 1 ? '' : 's'}` : a ? a.name : job.status === 'open' ? (pending ? `${pending} bid${pending > 1 ? 's' : ''} to review` : 'Waiting for bids') : job.category}
          {job.scheduledDay ? ` · ${dayLabel(job.scheduledDay)}` : ''}
        </div>
        <StatusTag job={job} />
      </div>
      <Icon name="chev" size={14} />
    </button>
  );
}

export function Projects() {
  const { state, user, go } = useApp();
  const mine = state.jobs.filter((j) => j.clientId === user!.id);
  const active = mine.filter((j) => !CLOSED_STATUSES.includes(j.status));
  const past = mine.filter((j) => !active.includes(j));
  return (
    <>
      <TopBar />
      <h2>My projects</h2>
      <p className="sub">Every job you've posted, with its journey.</p>
      {active.length ? (
        <div className="list">{active.map((j) => <JobCard key={j.id} job={j} />)}</div>
      ) : (
        <Empty title="No active projects">
          Post a job to get quotations from artisans.
          <br />
          <br />
          <button className="btn orange" onClick={() => go({ name: 'postJob' })}>
            Post a Job
          </button>
        </Empty>
      )}
      {past.length > 0 && (
        <>
          <h3>Past</h3>
          <div className="list">{past.map((j) => <JobCard key={j.id} job={j} />)}</div>
        </>
      )}
    </>
  );
}

/* ---------------- Shared job parts ---------------- */
/**
 * An artisan's quotation: the materials list (quantity and spec, no prices: market vendors price them)
 * and the workmanship. Delivered materials carry the price that was actually paid.
 */
export function QuoteTable({ lines, serviceFee, covered, showTotal = true, tier }: { lines: QuoteLine[]; serviceFee?: number; covered?: QuoteLine[]; showTotal?: boolean; tier?: Tier }) {
  const priced = lines.some((l) => l.unitPrice > 0);
  const mat = linesTotal(lines);
  return (
    <div className="quote">
      {lines.length === 0 && !covered?.length && <div className="small">No materials needed.</div>}
      {lines.map((l, i) => (
        <div className="q-row" key={i}>
          <span>
            {l.name}
            {l.key.startsWith('custom:') && <span className="tag grey xs ml4">added</span>}
            <small>
              {priced ? `${l.qty} × ${formatNaira(l.unitPrice)}` : `${l.qty} ${l.unit}${l.qty > 1 ? 's' : ''}`}
              {l.spec ? ` · ${l.spec}` : ''}
            </small>
          </span>
          {priced ? <b>{formatNaira(lineTotal(l))}</b> : <span className="small">vendor price</span>}
        </div>
      ))}
      {covered?.map((l, i) => (
        <div className="q-row covered" key={'c' + i}>
          <span>
            {l.name}
            <small>{l.qty} already at your home</small>
          </span>
          <b>₦0</b>
        </div>
      ))}
      {priced ? (
        <div className="q-row sub">
          <span>Materials</span>
          <b>{formatNaira(mat)}</b>
        </div>
      ) : (
        lines.length > 0 && (
          <div className="q-row sub">
            <span>Materials</span>
            <span className="small">priced by market vendors</span>
          </div>
        )
      )}
      {serviceFee != null && (
        <div className="q-row sub">
          <span>Workmanship{tier ? ` (${tier} job)` : ''}</span>
          <b>{formatNaira(serviceFee)}</b>
        </div>
      )}
      {showTotal && serviceFee != null && (
        <div className="q-row tot">
          <span>{priced || !lines.length ? 'Total' : 'Workmanship total'}</span>
          <b>{formatNaira((priced ? mat : 0) + serviceFee)}</b>
        </div>
      )}
    </div>
  );
}

export function JobHeader({ job: j, artisanView }: { job: Job; artisanView?: boolean }) {
  return (
    <>
      <h2>{j.title}</h2>
      <p className="sub mb8">
        Job {j.ref} · {j.category} · {j.tier}
        {j.tier === 'Premium' ? ' · supervised' : ''}
      </p>
      <StatusTag job={j} artisanView={artisanView} />
      <div className="mb14" />
    </>
  );
}

/** Full-screen view of a job's photos and videos, with next/previous when there are several. */
export function JobDetails({ job: j, hideAddress }: { job: Job; hideAddress?: boolean }) {
  const [open, setOpen] = useState<number | null>(null);
  const { state, user } = useApp();
  const workDays = j.bids.find((b) => b.id === j.acceptedBidId)?.days ?? 0;
  return (
    <>
      <h3>Job details</h3>
      <div className="card">
        {j.desc && <p className="t13 m0 pre">{j.desc}</p>}
        {j.voiceNote && <VoiceNote src={j.voiceNote} from={state.users[j.clientId]?.name.split(' ')[0]} mine={user?.id === j.clientId} />}
        {j.media.length > 0 && (
          <>
            <div className="grid3 mt10">
              {j.media.map((p, i) => (
                <button className="sq zoomable" key={i} onClick={() => setOpen(i)} aria-label={`Open photo ${i + 1} full screen`}>
                  <Picture src={p} />
                  <span className="zoom-ic" aria-hidden="true">
                    ⤢
                  </span>
                </button>
              ))}
            </div>
            <div className="small mt6">Tap a photo to see it full screen.</div>
          </>
        )}
        {open != null && <Lightbox media={j.media} start={open} onClose={() => setOpen(null)} label="Job photo" />}
        <dl className="summary">
          <dt>{j.scheduledDay ? 'Scheduled' : "Client's days"}</dt>
          <dd>{j.scheduledDay ? dayLabel(j.scheduledDay) : j.preferredDays.map(dayLabel).join(', ')}</dd>
          {j.scheduledDay && workDays > 1 && (
            <>
              <dt>Work takes</dt>
              <dd>
                {workDays} days · until about {dayLabel(workEndDay(j.scheduledDay, workDays))}
              </dd>
            </>
          )}
          <dt>Address</dt>
          <dd>
            {hideAddress ? `${j.city} · shared once your bid is accepted` : fullAddress(j)}
            {!hideAddress && j.geo && (
              <>
                <br />
                <MapLink geo={j.geo} />
              </>
            )}
          </dd>
        </dl>
      </div>
    </>
  );
}

export function History({ job: j }: { job: Job }) {
  return (
    <>
      <h3>Activity</h3>
      <ol className="timeline">
        {j.history
          .slice()
          .reverse()
          .map((e, i) => (
            <li key={i}>
              <i />
              <div>
                <div className="t1">{e.label}</div>
                <div className="small">
                  {e.by} · {timeAgo(e.at)}
                </div>
              </div>
            </li>
          ))}
      </ol>
    </>
  );
}

export function SplitBox({ split, job }: { split: ReturnType<typeof completionSplit>; job: Job }) {
  const { state } = useApp();
  return (
    <div className="card money sand">
      <div>
        <span>{state.users[job.artisanId!].name} receives</span>
        <b>{formatNaira(split.artisan)}</b>
      </div>
      <div>
        <span>
          Allyfe fee ({split.rate} · {job.tier} job)
        </span>
        <b>{formatNaira(split.platform)}</b>
      </div>
      <div className="tot">
        <span>Service fee released at Job done</span>
        <span>{formatNaira(job.escrow)}</span>
      </div>
    </div>
  );
}

/* ---------------- Client job detail ---------------- */
export function ClientJob({ job: j }: { job: Job }) {
  const { state, dispatch, go } = useApp();
  const a = j.artisanId ? (state.users[j.artisanId] as Artisan) : null;
  const af = a ? firstName(a.name) : '';
  const pending = j.bids.filter((b) => b.status === 'pending');
  const accepted = j.bids.find((b) => b.id === j.acceptedBidId);
  const dayCame = j.scheduledDay ? isOnOrAfterDay(j.scheduledDay, Date.now()) : false;

  let focus: React.ReactNode = null;
  switch (j.status) {
    case 'open':
      focus = (
        <div className="focus">
          <h4>{pending.length ? `${pending.length} quotation${pending.length > 1 ? 's' : ''} to compare` : 'Waiting for quotations'}</h4>
          <p>
            {pending.length
              ? 'Compare the materials, service fees and ratings. You pay only when you accept one.'
              : j.invitedArtisanId
                ? `${state.users[j.invitedArtisanId].name} has been asked for a quotation.`
                : `Verified ${j.category.toLowerCase()}s in ${j.city} have been notified.`}
            {j.escrow > 0 && ` ${formatNaira(j.escrow)} from your earlier booking is still held and counts toward the new bid.`}
          </p>
          {pending.map((b) => (
            <BidRow key={b.id} bid={b} job={j} />
          ))}
          {/* Once quotations are in, Cancel sits inside each quotation the client opens. */}
          {j.escrow === 0 && !pending.length && (
            <button className="btn secondary" onClick={() => confirm('Cancel this job?') && dispatch({ type: 'cancelJob', jobId: j.id }, 'Job cancelled.')}>
              Cancel job
            </button>
          )}
        </div>
      );
      break;
    case 'awarded':
    case 'materials_on_the_way': {
      const anyPaid = j.supply?.orders.some((o) => o.status === 'received');
      focus = (
        <div className={'focus' + (j.status === 'materials_on_the_way' ? ' warn' : '')}>
          <h4>
            {j.status === 'materials_on_the_way'
              ? 'Materials are on the way'
              : j.supply?.plan && !j.supply.plan.clientOkAt
                ? 'Your materials quotation is ready'
                : j.supply?.orders.some((o) => ['issued', 'confirmed'].includes(o.status))
                  ? 'Paid · vendors are preparing your materials'
                  : 'Market vendors are pricing your materials'}
          </h4>
          <p>
            {j.status === 'materials_on_the_way'
              ? 'Check every item when it arrives, then confirm what you received below. Vendors are paid only for what you accept.'
              : `Your Allyfe representative deals with the vendors for you. Everything arrives before ${af} comes on `}
            {j.status !== 'materials_on_the_way' && <b>{dayLabel(j.scheduledDay!)}</b>}
          </p>
          {j.status === 'awarded' && (
            <button className="btn secondary" onClick={() => confirm(anyPaid ? 'Cancel and refund everything not yet delivered?' : j.escrow ? 'Cancel and get a full refund? Nothing has been delivered yet.' : 'Cancel this job? You have not paid anything yet.') && dispatch({ type: 'requestRefund', jobId: j.id }, 'Cancelled. Your refund is on its way back to the card or account you paid with.')}>
              {anyPaid ? 'Cancel and refund the rest' : j.escrow ? 'Cancel and get a full refund' : 'Cancel this job'}
            </button>
          )}
        </div>
      );
      break;
    }
    case 'ready':
      focus = (
        <div className="focus">
          <h4>{dayCame ? `${af} is due today` : `${af} comes on ${dayLabel(j.scheduledDay!)}`}</h4>
          <p>
            {j.supply || j.deliveredMaterials.length ? 'The materials are at your home. ' : 'No materials to buy, so the job is ready. '}
            You'll get an alert when {af} taps Work started.
          </p>
          {dayCame ? (
            <button className="btn concern" onClick={() => confirm(`Report that ${af} didn't show up? They will get a 1★ rating for this job.`) && dispatch({ type: 'reportNoShow', jobId: j.id })}>
              {af} didn't show up
            </button>
          ) : (
            <SimButton onClick={() => dispatch({ type: 'demoStartDay', jobId: j.id })}>it's the scheduled day</SimButton>
          )}
        </div>
      );
      break;
    case 'in_progress':
      focus = (
        <div className="focus">
          <h4>Work in progress</h4>
          <p>
            {af} started work.
            {j.tier === 'Premium' ? ' An Allyfe supervisor will inspect it when it is finished.' : ` You'll be asked to check it when ${af} taps Work finished.`}
          </p>
        </div>
      );
      break;
    case 'supervisor_check':
      focus = (
        <div className="focus warn">
          <h4>Supervisor is inspecting</h4>
          <p>Engr. Nnamdi Eze is checking the work against your description before you pay.</p>
          <SimButton onClick={() => dispatch({ type: 'supervisorApprove', jobId: j.id })}>supervisor approves the work</SimButton>
        </div>
      );
      break;
    case 'awaiting_client':
      focus = (
        <div className="focus warn">
          <h4>{af} says the work is finished</h4>
          <p>Check the work{j.tier === 'Premium' ? ' (the supervisor has approved it)' : ''}. When you tap Job done, Allyfe releases the workmanship to {af}:</p>
          {j.awaitingSince && (
            <p className="small">
              If you don't reply by <b>{new Date(autoReleaseAt(j.awaitingSince)).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}</b>, Allyfe pays {af} automatically. Tap Not finished yet or Raise a concern before then if something is wrong.
            </p>
          )}
          <div className="card money sand">
            <div className="tot">
              <span>Workmanship released to {af}</span>
              <span>{formatNaira(j.escrow - (j.clientFee ?? 0))}</span>
            </div>
          </div>
          <button
            className="btn primary"
            onClick={() => {
              if (dispatch({ type: 'completeJob', jobId: j.id }, `${af} has been paid.`)) go({ name: 'rate', jobId: j.id });
            }}
          >
            Job done
          </button>
          <div className="row">
            <button className="btn secondary" onClick={() => dispatch({ type: 'notFinished', jobId: j.id }, `${af} has been told the work isn't finished.`)}>
              Not finished yet
            </button>
            <ConcernButton job={j} label="Raise a concern" />
          </div>
        </div>
      );
      break;
    case 'completed':
      focus = (
        <div className="focus good">
          <h4>Job done and paid</h4>
          {j.rating ? (
            <p className="small">
              You rated this job ★ {j.rating.stars}: work “{WORK_OPTIONS[5 - j.rating.work]}”, attitude “{ATTITUDE_OPTIONS[5 - j.rating.attitude]}”.
            </p>
          ) : (
            <button className="btn orange" onClick={() => go({ name: 'rate', jobId: j.id })}>
              Rate {af}
            </button>
          )}
        </div>
      );
      break;
    case 'no_show': {
      const delivered = linesTotal(j.deliveredMaterials);
      focus = (
        <div className="focus bad">
          <h4>{af} didn't show up</h4>
          <p>
            {af} got a 1★ rating for this job. Allyfe still holds <b>{formatNaira(j.escrow)}</b> (the workmanship and Allyfe's fee on it). What would you like to do?
          </p>
          <div className="card option">
            <b className="t14">Choose another artisan</b>
            <p className="small m0">
              Get new bids. {delivered ? `The ${formatNaira(delivered)} of materials already at your home is taken off the new materials list, ` : ''}and the money still held counts toward what you pay next. You pay any extra, or get the difference back.
            </p>
            <button className="btn primary mt8" onClick={() => dispatch({ type: 'chooseAnotherArtisan', jobId: j.id }, 'Artisans have been notified.')}>
              Find another artisan
            </button>
          </div>
          <div className="card option">
            <b className="t14">Request a refund</b>
            <p className="small m0">
              Get {formatNaira(j.escrow)} back.
              {delivered ? ` The ${formatNaira(delivered)} of delivered materials is not refundable; they stay with you.` : ''}
            </p>
            <button className="btn secondary mt8" onClick={() => confirm(`Refund ${formatNaira(j.escrow)} and close this job?`) && dispatch({ type: 'requestRefund', jobId: j.id }, 'Refunded back to the card or account you paid with.')}>
              Refund {formatNaira(j.escrow)}
            </button>
          </div>
          <button className="link small" onClick={() => go({ name: 'terms' })}>
            Read the refund terms
          </button>
        </div>
      );
      break;
    }
    case 'not_as_described': {
      const ms = misdescribedSplit(j.serviceFee ?? 0);
      focus = (
        <div className="focus bad">
          <h4>Marked “not as described”</h4>
          <p>
            {af} found the job different from your description. {formatNaira(ms.clientRefund)} came back to you and the materials stay with you.{' '}
            {j.misdescribed?.decided
              ? j.misdescribed.decided.outcome === 'artisan'
                ? `An Allyfe admin paid ${af} the ${formatNaira(j.misdescribed.fee)} visit fee (10%). Reason: “${j.misdescribed.decided.note}”`
                : `An Allyfe admin returned the ${formatNaira(j.misdescribed.fee)} visit fee to you. Reason: “${j.misdescribed.decided.note}”`
              : `Allyfe holds ${formatNaira(ms.artisan)} (10%) until an admin checks the job; it goes to ${af} only if the admin agrees.`}
          </p>
          <button className="btn secondary" onClick={() => go({ name: 'postJob', category: j.category })}>
            Post the job again with the right details
          </button>
          {!j.misdescribed?.decided && (
            <ConcernButton job={j} label="I disagree, ask Allyfe to review" />
          )}
        </div>
      );
      break;
    }
    case 'refunded':
      focus = (
        <div className="focus">
          <h4>Refunded</h4>
          <p>The money held for this job was refunded to you{j.deliveredMaterials.length ? ', except the delivered materials, which stay with you' : ''}.</p>
        </div>
      );
      break;
    case 'disputed':
      focus = (
        <div className="focus bad">
          <h4>Allyfe is reviewing</h4>
          {j.dispute && <p>Your concern: “{j.dispute.reason}”</p>}
          <p>An Allyfe admin will call you and {af || 'the artisan'}. The money stays held until they decide; you'll get an alert with the outcome.</p>
        </div>
      );
      break;
    case 'cancelled':
      focus = (
        <div className="focus">
          <h4>Cancelled</h4>
          <p>This job is closed.</p>
        </div>
      );
      break;
  }

  return (
    <>
      <BackBar label="My projects" />
      <JobHeader job={j} />
      <Journey job={j} />
      {a && <PersonRow user={a} sub={<><Stars rating={a.rating} count={a.ratingCount} /> · {a.trade}</>} onClick={() => go({ name: 'pro', id: a.id })} />}
      <div className="mt14">{focus}</div>
      <SupplyPanel job={j} viewer="client" />
      {accepted && j.status !== 'open' && (
        <>
          <h3>Accepted quotation</h3>
          <div className="card">
            <QuoteTable lines={accepted.lines} serviceFee={accepted.serviceFee} tier={j.tier} />
          </div>
        </>
      )}
      <JobDetails job={j} />
      <History job={j} />
    </>
  );
}

function BidRow({ bid: b, job }: { bid: Bid; job: Job }) {
  const { state, go } = useApp();
  const a = state.users[b.artisanId] as Artisan;
  const c = bidCharge(job, b);
  return (
    <button className="card proposal-row" onClick={() => go({ name: 'bid', jobId: job.id, bidId: b.id })}>
      <Avatar spec={a.avatar} size={40} />
      <div className="grow">
        <b className="t13">
          {a.kind === 'team' ? a.teamName : a.name} <VTick />
        </b>
        <div className="small">
          <Stars rating={a.rating} count={a.ratingCount} /> · {dayLabel(b.day)}
          {b.days ? ` · ${b.days} day${b.days > 1 ? 's' : ''}` : ''}
          {b.newDay && <span className="tag warn xs" style={{ marginLeft: 6 }}>New day</span>}
          {b.askedDay && <span className="tag grey xs" style={{ marginLeft: 6 }}>You asked for {dayLabel(b.askedDay)}</span>}
        </div>
        <div className="small">
          {c.billable.length ? `${c.billable.length} material${c.billable.length > 1 ? 's' : ''} · priced by vendors` : 'No materials to buy'}
        </div>
      </div>
      <span className="tr">
        <b className="t14">{formatNaira(b.serviceFee)}</b>
        <div className="small">workmanship</div>
      </span>
    </button>
  );
}

/* ---------------- Bid review (client confirm) ---------------- */
export function BidReview({ jobId, bidId }: { jobId: string; bidId: string }) {
  const { state, dispatch, go } = useApp();
  const [asking, setAsking] = useState(false);
  const [askDay, setAskDay] = useState<string[]>([]);
  const j = state.jobs.find((x) => x.id === jobId);
  const b = j?.bids.find((x) => x.id === bidId);
  if (!j || !b) return <BackBar />;
  const a = state.users[b.artisanId] as Artisan;
  const c = bidCharge(j, b);
  const af = firstName(a.name);
  return (
    <>
      <BackBar label="Back to job" />
      <h2>{af}'s quotation</h2>
      <p className="sub">{j.title}</p>
      <PersonRow user={a} sub={<><Stars rating={a.rating} count={a.ratingCount} /> · {a.trade} · {a.jobsDone} jobs{a.kind === 'team' ? ` · team of ${a.teamMembers.length}` : ''}</>} onClick={() => go({ name: 'pro', id: a.id })} />
      <div className="card mt12">
        <div className="small">
          Comes on <b className="ink">{dayLabel(b.day)}</b>
          {b.newDay && <span className="tag warn xs" style={{ marginLeft: 6 }}>New day</span>}
        </div>
        {b.days ? (
          <div className="small mt4">
            Takes <b className="ink">{b.days} day{b.days > 1 ? 's' : ''}</b>
            {b.days > 1 ? (
              <>
                {' '}
                · finishes about <b className="ink">{dayLabel(workEndDay(b.day, b.days))}</b>
              </>
            ) : ' · done the same day'}
          </div>
        ) : null}
        {b.message && <p className="t13 m6">“{b.message}”</p>}
      </div>
      {b.newDay && (
        <Notice tone="info" icon="i">
          {af} is busy on the days you picked ({j.preferredDays.map(dayLabel).join(', ')}) and suggests <b>{dayLabel(b.day)}</b> instead. If you accept this quotation, the work is booked for {dayLabel(b.day)}. If that day doesn't suit you, ask {af} for a different day or choose another artisan.
        </Notice>
      )}
      {j.status === 'open' && b.status === 'pending' &&
        (b.askedDay ? (
          <Notice tone="info" icon="i">
            You asked {af} for <b>{dayLabel(b.askedDay)}</b>. We'll alert you when {af} answers. Accepting the quotation now books <b>{dayLabel(b.day)}</b>.
          </Notice>
        ) : !asking ? (
          <button className="link small mt8" onClick={() => setAsking(true)}>
            {dayLabel(b.day)} doesn't suit you? Ask for a different day
          </button>
        ) : (
          <div className="card mt12">
            <b className="t14">Ask {af} for a different day</b>
            <p className="small m6">{af} can agree, suggest another day, or keep {dayLabel(b.day)}.</p>
            <Calendar selected={askDay} onChange={setAskDay} max={1} minDay={earliestWorkDay(Date.now())} />
            <button
              className="btn primary mt8"
              disabled={!askDay[0]}
              onClick={() => {
                if (dispatch({ type: 'askDay', jobId: j.id, bidId: b.id, day: askDay[0] }, `Sent. We'll alert you when ${af} answers.`)) {
                  setAsking(false);
                  setAskDay([]);
                }
              }}
            >
              {askDay[0] ? `Ask for ${dayLabel(askDay[0])}` : 'Pick a day'}
            </button>
            <button className="btn secondary mt8" onClick={() => (setAsking(false), setAskDay([]))}>
              Cancel
            </button>
          </div>
        ))}
      <h3>Quotation</h3>
      <div className="card">
        <QuoteTable lines={c.billable} covered={c.covered} serviceFee={b.serviceFee} tier={j.tier} />
      </div>
      {!c.payNow ? (
        <Notice tone="info" icon="i">
          <b>Nothing to pay yet.</b> When you accept, the materials list goes to market vendors in {j.city}, who add today's prices. Your Allyfe representative picks the best vendor and sends you one total (materials, delivery, {af}'s workmanship and Allyfe's {clientFeePercent(j.tier)} service fee) to pay. Delivery starts once you pay. {af} is paid only when you tap <b>Job done</b>.
        </Notice>
      ) : (
      <div className="card money mt10">
        <div>
          <span>Workmanship</span>
          <b>{formatNaira(b.serviceFee)}</b>
        </div>
        {c.alreadyHeld > 0 && (
          <div>
            <span>Already held by Allyfe</span>
            <span>−{formatNaira(c.alreadyHeld)}</span>
          </div>
        )}
        {c.fee > 0 && (
          <div>
            <span>Allyfe service fee ({clientFeePercent(j.tier)} · {j.tier} job)</span>
            <span>{formatNaira(c.fee)}</span>
          </div>
        )}
        <div className="tot">
          <span>{c.due >= 0 ? 'To pay now' : 'Refunded to you'}</span>
          <span>{formatNaira(Math.abs(c.due))}</span>
        </div>
        {c.due > 0 && <PayHow due={c.due} />}
      </div>
      )}
      {c.payNow && (
        <Notice tone="info" icon="i">
          Allyfe holds the money. {af} is paid only when you tap <b>Job done</b>.
        </Notice>
      )}
      {(
        <button
          className="btn primary"
          onClick={() => {
            if (dispatch({ type: 'acceptBid', jobId: j.id, bidId: b.id }, `You accepted ${af}'s bid.`)) go({ name: 'job', jobId: j.id });
          }}
        >
          {c.payNow ? `Accept and pay ${formatNaira(Math.max(0, c.due))}` : `Accept ${af}'s quotation`}
        </button>
      )}
      {j.status === 'open' && j.escrow === 0 && (
        <button
          className="btn secondary mt8"
          onClick={() => {
            if (confirm('Cancel this job? Every artisan who sent a quotation will be told.') && dispatch({ type: 'cancelJob', jobId: j.id }, 'Job cancelled.')) go({ name: 'job', jobId: j.id });
          }}
        >
          Cancel job
        </button>
      )}
    </>
  );
}

/* ---------------- Rating ---------------- */
export function RateJob({ jobId }: { jobId: string }) {
  const { state, dispatch, go } = useApp();
  const [work, setWork] = useState(0);
  const [attitude, setAttitude] = useState(0);
  const [text, setText] = useState('');
  const j = state.jobs.find((x) => x.id === jobId);
  if (!j || !j.artisanId) return null;
  const a = state.users[j.artisanId] as Artisan;
  const af = firstName(a.name);
  if (j.rating) {
    return (
      <div className="success">
        <span className="success-ic">
          <Icon name="star" size={40} />
        </span>
        <h2>Thanks for rating {af}</h2>
        <p className="sub">
          This job: ★ {j.rating.stars}. {af} is now ★ {a.rating.toFixed(2)} from {a.ratingCount} ratings.
        </p>
        <button className="btn primary mt14" onClick={() => go({ name: 'home' })}>
          Back to home
        </button>
      </div>
    );
  }
  const stars = work && attitude ? (work + attitude) / 2 : 0;
  const Q = ({ label, options, value, onPick }: { label: string; options: readonly string[]; value: number; onPick: (v: number) => void }) => (
    <fieldset className="rate-q">
      <legend>{label}</legend>
      {options.map((o, i) => {
        const v = optionStars(i);
        return (
          <label key={o} className={'rate-opt' + (value === v ? ' on' : '')}>
            <input type="radio" name={label} checked={value === v} onChange={() => onPick(v)} />
            <span>{o}</span>
          </label>
        );
      })}
    </fieldset>
  );
  return (
    <>
      <div className="center mt10">
        <Avatar spec={a.avatar} size={64} />
        <h2 className="mt10">Rate {af}</h2>
        <p className="sub">
          {j.title} · {formatNaira(j.serviceFee ?? 0)} paid
        </p>
      </div>
      <Q label="How well was the work done?" options={WORK_OPTIONS} value={work} onPick={setWork} />
      <Q label={`How was ${af}'s attitude?`} options={ATTITUDE_OPTIONS} value={attitude} onPick={setAttitude} />
      <label className="f" htmlFor="rtext">
        Anything else? <em>(optional)</em>
      </label>
      <textarea id="rtext" placeholder="What went well, or what could be better?" value={text} onChange={(e) => setText(e.target.value)} maxLength={500} />
      <div className="card center mt12 stars-preview">
        {stars ? (
          <>
            <b>★ {stars}</b> for this job
            <div className="small">
              ({work} + {attitude}) ÷ 2
            </div>
          </>
        ) : (
          <span className="small">Answer both questions to see the rating.</span>
        )}
      </div>
      <button className="btn primary mt14" disabled={!stars} onClick={() => dispatch({ type: 'rateJob', jobId: j.id, work, attitude, text })}>
        Submit rating
      </button>
      <button className="btn secondary mt8" onClick={() => go({ name: 'job', jobId: j.id })}>
        Later
      </button>
    </>
  );
}

/** How a payment is made: the exact amount by card or bank transfer, held by Allyfe for this job only. */
export function PayHow({ due }: { due: number }) {
  return <div className="small mt6">{formatNaira(due)} by card or bank transfer. Allyfe holds it for this job only and pays it out when you confirm. Nothing is stored in a wallet.</div>;
}

/** Opens a short form: the client says what went wrong before Allyfe reviews the job. */
function ConcernButton({ job: j, label }: { job: Job; label: string }) {
  const { dispatch } = useApp();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  if (!open)
    return (
      <button className="btn concern" onClick={() => setOpen(true)}>
        {label}
      </button>
    );
  return (
    <div className="concern-form">
      <label className="f" htmlFor={'concern-' + j.id}>
        What went wrong?
      </label>
      <textarea id={'concern-' + j.id} placeholder="e.g. The tiles are uneven in two places and he stopped answering calls." value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} autoFocus />
      <p className="small m0">An Allyfe admin reads this, calls you both, then decides. The money stays held until then.</p>
      <button className="btn concern" disabled={reason.trim().length < 10} onClick={() => dispatch({ type: 'raiseConcern', jobId: j.id, reason }, 'Sent. Allyfe will review and contact you both.') && setOpen(false)}>
        Send to Allyfe
      </button>
      <button className="btn secondary" onClick={() => setOpen(false)}>
        Cancel
      </button>
    </div>
  );
}
