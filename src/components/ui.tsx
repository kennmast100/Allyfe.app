import { useState } from 'react';
import { Avatar, Icon, Logo, Picture, type IconName } from './art';
import { useApp, type Route } from '../store/store';
import type { GeoPoint, User } from '../domain/types';
import { repQueue, vendorQueue } from '../domain/view';
import { JOB_STATUS_LABEL, JOB_STATUS_TONE, dayKey, journeyIndex, journeySteps, mapLink, validGeo, awaitingAllyfe } from '../domain/rules';
import { MediaError, readPhoto, readVideo } from './media';
import type { Job } from '../domain/types';

export function TopBar() {
  const { user, state, go } = useApp();
  if (!user) return null;
  const unread = (state.alerts[user.id] ?? []).filter((a) => !a.read).length;
  return (
    <div className="topbar">
      <Logo />
      <span className="topbar-r">
        <span className="loc">
          <Icon name="pin" size={15} className="orange" />
          {user.city}
        </span>
        <button className="bell" onClick={() => go({ name: 'alerts' })} aria-label={unread ? `Alerts, ${unread} unread` : 'Alerts'}>
          <Icon name="bell" size={21} />
          {unread > 0 && <i />}
        </button>
        <button className="me-btn" onClick={() => go({ name: 'me' })} aria-label="Your account">
          <Avatar spec={user.avatar} size={30} />
        </button>
      </span>
    </div>
  );
}

export function BackBar({ label = 'Back', right, onBack }: { label?: string; right?: React.ReactNode; onBack?: () => void }) {
  const { back } = useApp();
  return (
    <div className="topbar">
      <button className="back" onClick={onBack ?? back}>
        <Icon name="back" size={18} />
        {label}
      </button>
      {right}
    </div>
  );
}

export const Stars = ({ rating, count }: { rating: number; count?: number }) =>
  count === 0 ? (
    <span className="stars">
      <b>★</b> New
    </span>
  ) : (
  <span className="stars">
    <b>★</b>
    {Math.abs(rating * 10 - Math.round(rating * 10)) < 1e-6 ? rating.toFixed(1) : rating.toFixed(2)}
    {count != null && <span> ({count})</span>}
  </span>
);

export const VTick = () => (
  <span className="vtick" title="Verified by Allyfe" aria-label="Verified">
    ✓
  </span>
);

export const StatusTag = ({ job, artisanView }: { job: Job; artisanView?: boolean }) => (
  <span className={'tag ' + JOB_STATUS_TONE[job.status]}>
    {job.materials && job.status === 'awarded' ? (job.supply?.orders.some((o) => ['issued', 'confirmed'].includes(o.status)) ? 'Paid · being prepared' : job.supply?.plan ? 'Offer ready to pay' : 'Vendors pricing') : job.materials && job.status === 'completed' ? 'Delivered' : artisanView && job.status === 'awaiting_client' ? 'Waiting for client' : job.status === 'ready' && !job.supply && !job.deliveredMaterials.length ? 'Ready to start' : JOB_STATUS_LABEL[job.status]}
  </span>
);

/** Plays another party's part (supervisor, admin). Dashed so it never looks like a real control. */
export const SimButton = ({ children, onClick }: { children: React.ReactNode; onClick: () => void }) => (
  <button className="btn sim" onClick={onClick}>
    Simulate: {children}
  </button>
);

export function Empty({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="card empty">
      <b>{title}</b>
      {children}
    </div>
  );
}

export function Notice({ tone = 'warn', icon = '!', children }: { tone?: 'warn' | 'info'; icon?: string; children: React.ReactNode }) {
  return (
    <div className={'notice ' + tone}>
      <b className="i">{icon}</b>
      <span>{children}</span>
    </div>
  );
}

export function PersonRow({ user, sub, onClick, right }: { user: User; sub?: React.ReactNode; onClick?: () => void; right?: React.ReactNode }) {
  const inner = (
    <>
      <Avatar spec={user.avatar} size={44} />
      <div className="grow">
        <b className="t14">
          {user.name} {user.role !== 'client' && 'verification' in user && user.verification.status === 'verified' && <VTick />}
        </b>
        {sub && <div className="small">{sub}</div>}
      </div>
      {right ?? (onClick ? <Icon name="chev" size={14} /> : null)}
    </>
  );
  return onClick ? (
    <button className="card person-row" onClick={onClick}>
      {inner}
    </button>
  ) : (
    <div className="card person-row">{inner}</div>
  );
}

type NavItem = { label: string; icon: IconName | 'fab'; route: Route; badge?: number };

export function BottomNav() {
  const { user, route, go, state } = useApp();
  if (!user) return null;
  const items: NavItem[] =
    user.role === 'client'
      ? [
          { label: 'Home', icon: 'home', route: { name: 'home' } },
          { label: 'Discover', icon: 'discover', route: { name: 'discover' } },
          { label: 'Post Job', icon: 'fab', route: { name: 'postJob' } },
          { label: 'Projects', icon: 'projects', route: { name: 'projects' } },
          { label: 'Feed', icon: 'feed', route: { name: 'feed' } },
        ]
      : user.role === 'artisan'
        ? [
            { label: 'Home', icon: 'home', route: { name: 'home' } },
            { label: 'Jobs', icon: 'jobs', route: { name: 'jobs' } },
            { label: 'Post Work', icon: 'fab', route: { name: 'composer' } },
            { label: 'Feed', icon: 'feed', route: { name: 'feed' } },
            { label: 'Payouts', icon: 'wallet', route: { name: 'wallet' } },
          ]
        : user.role === 'admin'
          ? [
              { label: 'Cases', icon: 'shield', route: { name: 'home' }, badge: state.jobs.filter((j) => j.misdescribed && !j.misdescribed.decided).length },
              { label: 'Support', icon: 'help', route: { name: 'support' }, badge: (state.tickets ?? []).filter(awaitingAllyfe).length },
              { label: 'People', icon: 'user', route: { name: 'people' } },
              { label: 'Feed', icon: 'feed', route: { name: 'feed' } },
            ]
          : user.role === 'supervisor'
          ? [
              { label: 'Inspections', icon: 'shield', route: { name: 'home' }, badge: state.jobs.filter((j) => j.status === 'supervisor_check' && j.tier === 'Premium' && j.city === user.city).length },
              { label: 'Feed', icon: 'feed', route: { name: 'feed' } },
              { label: 'Payouts', icon: 'wallet', route: { name: 'wallet' } },
            ]
          : user.role === 'rep'
          ? [
              { label: 'Home', icon: 'home', route: { name: 'home' } },
              { label: 'Requests', icon: 'requests', route: { name: 'supply' }, badge: repQueue(state, user.id).action.length },
              { label: 'Vendors', icon: 'shield', route: { name: 'vendors' } },
              { label: 'Feed', icon: 'feed', route: { name: 'feed' } },
            ]
          : [
              { label: 'Home', icon: 'home', route: { name: 'home' } },
              { label: 'Supply', icon: 'requests', route: { name: 'orders' }, badge: ((q) => q.requests.length + q.toConfirm.length + q.toSend.length + q.toCollect.length)(vendorQueue(state, user.id)) },
              { label: 'Post Stock', icon: 'fab', route: { name: 'composer' } },
              { label: 'Feed', icon: 'feed', route: { name: 'feed' } },
              { label: 'Payouts', icon: 'wallet', route: { name: 'wallet' } },
            ];
  return (
    <nav className="nav" aria-label="Main" style={{ gridTemplateColumns: `repeat(${items.length}, 1fr)` }}>
      {items.map((n) => {
        const on = route.name === n.route.name;
        return (
          <button key={n.label} className={(on ? 'on ' : '') + (n.icon === 'fab' ? 'fab' : '')} onClick={() => go(n.route)} aria-current={on ? 'page' : undefined}>
            {n.icon === 'fab' ? (
              <span className="c">
                <Icon name="plus" size={22} />
              </span>
            ) : (
              <Icon name={n.icon} size={21} />
            )}
            {n.badge ? <span className="dot">{n.badge}</span> : null}
            {n.label}
          </button>
        );
      })}
    </nav>
  );
}

/* ---------- calendar ---------- */
export { dayKey };
export const dayLabel = (k: string) => {
  const [y, m, d] = k.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
};

/** Month calendar. Past days are disabled; up to `max` days can be picked (1 = single choice). */
export function Calendar({ selected, onChange, max = 5, allowed, minDay }: { selected: string[]; onChange: (days: string[]) => void; max?: number; allowed?: string[]; minDay?: string }) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  // Open on the month of the first picked or allowed day, so the client's dates are in view.
  const [view, setView] = useState(() => {
    const start = selected[0] ?? allowed?.[0] ?? minDay;
    if (start) {
      const [y, m] = start.split('-').map(Number);
      return { y, m: m - 1 };
    }
    return { y: today.getFullYear(), m: today.getMonth() };
  });
  const first = new Date(view.y, view.m, 1);
  const days = new Date(view.y, view.m + 1, 0).getDate();
  const offset = (first.getDay() + 6) % 7;
  const canPrev = view.y > today.getFullYear() || view.m > today.getMonth();
  const canNext = new Date(view.y, view.m + 1, 1) <= new Date(today.getFullYear(), today.getMonth() + 3, 0);
  const shift = (n: number) => {
    let m = view.m + n,
      y = view.y;
    if (m < 0) (m = 11), y--;
    if (m > 11) (m = 0), y++;
    setView({ y, m });
  };
  const toggle = (k: string) => {
    if (max === 1) return onChange([k]);
    if (selected.includes(k)) return onChange(selected.filter((x) => x !== k));
    if (selected.length >= max) return;
    onChange([...selected, k].sort());
  };
  return (
    <div className="card calendar">
      <div className="cal-h">
        <button disabled={!canPrev} onClick={() => shift(-1)} aria-label="Previous month">
          <Icon name="back" size={16} />
        </button>
        <span>{first.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })}</span>
        <button disabled={!canNext} onClick={() => shift(1)} aria-label="Next month" className="flip">
          <Icon name="back" size={16} />
        </button>
      </div>
      <div className="cal-g">
        {['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'].map((d) => (
          <span className="dw" key={d}>
            {d}
          </span>
        ))}
        {Array.from({ length: offset }, (_, i) => (
          <span key={'o' + i} />
        ))}
        {Array.from({ length: days }, (_, i) => {
          const dt = new Date(view.y, view.m, i + 1);
          const k = dayKey(dt);
          const disabled = dt < today || (minDay ? k < minDay : false) || (allowed ? !allowed.includes(k) : false);
          const cls = [selected.includes(k) ? 'sel' : '', +dt === +today ? 'today' : '', allowed?.includes(k) ? 'avail' : ''].join(' ');
          return (
            <button key={k} disabled={disabled} className={cls} onClick={() => toggle(k)} aria-pressed={selected.includes(k)} aria-label={dt.toDateString()}>
              {i + 1}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/* ---------- photo & video input ---------- */
/**
 * File picker for photos (blur-checked and compressed) and, when `video` is set,
 * videos of up to 20 seconds. Problems show as a toast and nothing is added.
 */
export function MediaInput({ onMedia, label, children, className, video }: { onMedia: (dataUrl: string) => void; label: string; children: React.ReactNode; className?: string; video?: boolean }) {
  const { toast } = useApp();
  const [busy, setBusy] = useState(false);
  return (
    <label className={'photo-in ' + (className ?? '') + (busy ? ' busy' : '')}>
      {children}
      <input
        type="file"
        accept={video ? 'image/*,video/*' : 'image/*'}
        aria-label={label}
        disabled={busy}
        onChange={async (e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (!f) return;
          setBusy(true);
          try {
            onMedia(f.type.startsWith('video/') && video ? await readVideo(f) : await readPhoto(f));
          } catch (err) {
            toast(err instanceof MediaError ? err.message : 'That file could not be added.');
          } finally {
            setBusy(false);
          }
        }}
      />
    </label>
  );
}
/** Photo-only picker, kept for existing screens. */
export const PhotoInput = ({ onPhoto, ...rest }: { onPhoto: (dataUrl: string) => void; label: string; children: React.ReactNode; className?: string }) => <MediaInput onMedia={onPhoto} {...rest} />;

/* ---------- project journey ---------- */
export function Journey({ job }: { job: Job }) {
  const steps = journeySteps(job);
  const current = journeyIndex(job);
  if (current < 0) return null;
  return (
    <ol className="journey" aria-label="Project journey">
      {steps.map((st, i) => (
        <li key={st.key} className={i < current ? 'done' : i === current ? 'now' : ''} aria-current={i === current ? 'step' : undefined}>
          <i>{i < current ? '✓' : i + 1}</i>
          <span>{st.label}</span>
        </li>
      ))}
    </ol>
  );
}

export function timeAgo(at: number, now = Date.now()) {
  const m = Math.round((now - at) / 60000);
  if (m < 1) return 'Just now';
  if (m < 60) return `${m}m`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h}h`;
  const d = Math.round(h / 24);
  if (d < 30) return `${d}d`;
  return new Date(at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}

/** “5m ago”, “just now”, or “on 5 Nov” for older dates: for use inside a sentence. */
export function ago(at: number, now = Date.now()) {
  const t = timeAgo(at, now);
  return t === 'Just now' ? 'just now' : /^\d+[mhd]$/.test(t) ? `${t} ago` : `on ${t}`;
}

/** Full-screen photo viewer: job photos, community posts, profile pictures. */
export function Lightbox({ media, start = 0, onClose, label = 'Photo', watermark }: { media: string[]; start?: number; onClose: () => void; label?: string; watermark?: boolean }) {
  const [i, setI] = useState(start);
  const [fit, setFit] = useState(false);
  const many = media.length > 1;
  return (
    <div className={'lightbox' + (fit ? ' fit' : '')} role="dialog" aria-modal="true" aria-label={many ? `${label} ${i + 1} of ${media.length}` : label}>
      <button className="lb-close" aria-label="Close" onClick={onClose}>
        ✕
      </button>
      <button className="lb-fit" onClick={() => setFit(!fit)}>
        {fit ? 'Fill screen' : 'Show whole photo'}
      </button>
      <div className="lb-pic">
        <Picture src={media[i]} alt={`${label} ${i + 1}`} />
        {watermark && (
          <span className="lb-mark" aria-hidden="true">
            <Logo size={22} />
          </span>
        )}
      </div>
      {many && (
        <div className="lb-nav" onClick={(e) => e.stopPropagation()}>
          <button aria-label="Previous photo" onClick={() => setI((i + media.length - 1) % media.length)}>
            ‹
          </button>
          <span>
            {i + 1} / {media.length}
          </span>
          <button aria-label="Next photo" onClick={() => setI((i + 1) % media.length)}>
            ›
          </button>
        </div>
      )}
    </div>
  );
}

/* ---------- exact location from the phone's GPS ---------- */
/** Asks the phone for its GPS position (the person must allow it). Accuracy is in metres. */
export function LocationButton({ value, onChange }: { value?: GeoPoint; onChange: (g: GeoPoint | undefined) => void }) {
  const { toast } = useApp();
  const [busy, setBusy] = useState(false);
  const locate = () => {
    if (!('geolocation' in navigator)) return toast("This phone can't share its location. Type the address and a landmark instead.");
    setBusy(true);
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setBusy(false);
        const g: GeoPoint = { lat: p.coords.latitude, lng: p.coords.longitude, accuracy: Math.max(1, Math.round(p.coords.accuracy)), at: Date.now() };
        const rough = g.accuracy > 5000;
        if (!validGeo(g)) return toast(rough ? 'The location is too rough. Go outside or turn on GPS, then try again.' : 'That location is outside Nigeria. Use it at the job site.');
        onChange(g);
      },
      (e) => {
        setBusy(false);
        toast(e.code === e.PERMISSION_DENIED ? 'Location is blocked. Allow location for Allyfe in your phone settings, or type the address.' : "Couldn't get your location. Turn on GPS and try again.");
      },
      { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 },
    );
  };
  return (
    <div className="geo-box">
      {value ? (
        <>
          <span className="small">
            📍 Exact location saved · accurate to about {value.accuracy} m ·{' '}
            <a href={mapLink(value)} target="_blank" rel="noreferrer">
              check on map
            </a>
          </span>
          <div className="row mt6">
            <button className="btn secondary sm" disabled={busy} onClick={locate}>
              {busy ? 'Locating…' : 'Update'}
            </button>
            <button className="link small" onClick={() => onChange(undefined)}>
              Remove
            </button>
          </div>
          {value.accuracy > 100 && <span className="small warn-ink">Not very precise. Step outside and tap Update for a better fix.</span>}
        </>
      ) : (
        <>
          <button className="btn secondary sm" disabled={busy} onClick={locate}>
            {busy ? 'Getting your location…' : "📍 Use my phone's location"}
          </button>
          <span className="small block mt6">Are you at the job site? Share the exact spot so the artisan and Allyfe's delivery team find it easily.</span>
        </>
      )}
    </div>
  );
}

/** "Open in Maps" for a job's exact location. */
export function MapLink({ geo }: { geo?: GeoPoint }) {
  if (!geo) return null;
  return (
    <a className="map-link" href={mapLink(geo)} target="_blank" rel="noreferrer">
      📍 Open exact location in Maps <span className="small">(±{geo.accuracy} m)</span>
    </a>
  );
}
