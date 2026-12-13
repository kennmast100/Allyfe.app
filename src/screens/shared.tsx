import { useEffect, useState } from 'react';
import { Avatar, Icon, Logo, Picture, SCENE_KEYS } from '../components/art';
import { BackBar, Empty, Lightbox, MediaInput, Notice, Stars, TopBar, VTick, timeAgo } from '../components/ui';
import { BANKS, formatNaira, paidOut } from '../domain/rules';
import type { Artisan, BankDetails, Payout, User } from '../domain/types';
import { useApp } from '../store/store';

/* ---------------- Feed ---------------- */
export function Feed() {
  const { state, user, dispatch, go } = useApp();
  // The post picture opened full screen.
  const [full, setFull] = useState<string | null>(null);
  return (
    <>
      <TopBar />
      <div className="head-row">
        <div>
          <h2>Community</h2>
          <p className="sub m0">Finished work from artisans and materials in stock near you.</p>
        </div>
        {user?.role === 'artisan' && (
          <button className="btn orange sm" onClick={() => go({ name: 'composer' })}>
            Post
          </button>
        )}
      </div>
      <div className="list mt12">
        {state.posts.map((p) => {
          const a = state.users[p.authorId];
          if (!a || a.role === 'client') return null;
          const liked = !!user && p.likes.includes(user.id);
          return (
            <article className={'card post' + (p.stock ? ' stock-post' : '')} key={p.id}>
              <div className="post-hd">
                <Avatar spec={a.avatar} size={40} />
                <div>
                  <b>
                    {a.name} <VTick />
                  </b>
                  <div className="small">
                    {a.role === 'artisan' ? (
                      <>
                        {a.trade} · <Stars rating={a.rating} />
                      </>
                    ) : (
                      <>{a.role === 'vendor' ? `Market vendor · ${a.market}` : a.role === 'supervisor' ? 'Allyfe supervisor' : a.role === 'admin' ? 'Allyfe' : 'Allyfe representative'}</>
                    )}{' '}
                    · {timeAgo(p.at)}
                  </div>
                </div>
              </div>
              <button className="post-img" aria-label="Open the picture full screen" onClick={() => setFull(p.image)}>
                <Picture src={p.image} alt={p.text} />
                {p.stock && <span className="stock-badge">In stock</span>}
              </button>
              {p.stock && (
                <div className="stock-row">
                  <b>{p.stock.name}</b>
                  <span>
                    {formatNaira(p.stock.price)} / {p.stock.unit}
                  </span>
                </div>
              )}
              <p>{p.text}</p>
              <div className="acts">
                <button className={liked ? 'liked' : ''} aria-pressed={liked} onClick={() => dispatch({ type: 'toggleLike', postId: p.id })}>
                  <Icon name={liked ? 'heartF' : 'heart'} size={18} />
                  {p.likes.length}
                </button>
                <button onClick={() => go({ name: 'comments', postId: p.id })}>
                  <Icon name="comment" size={18} />
                  {p.comments.length}
                </button>
                {p.stock && <span className="small ml-auto">{a.area.split(',')[0]}</span>}
                {user?.role === 'client' && a.role === 'artisan' && (
                  <button className="ml-auto" onClick={() => go({ name: 'pro', id: a.id })}>
                    Book {a.name.split(' ')[0]} <Icon name="chev" size={14} />
                  </button>
                )}
              </div>
            </article>
          );
        })}
      </div>
      {full && <Lightbox media={[full]} onClose={() => setFull(null)} label="Community post" />}
    </>
  );
}

/* ---------------- Comments ---------------- */
export function Comments({ postId }: { postId: string }) {
  const { state, user, dispatch } = useApp();
  const [text, setText] = useState('');
  const [full, setFull] = useState(false);
  const p = state.posts.find((x) => x.id === postId);
  if (!p || !user) return <BackBar />;
  const a = state.users[p.authorId];
  return (
    <>
      <BackBar label="Community" />
      <div className="card post">
        <div className="post-hd">
          <Avatar spec={a.avatar} size={40} />
          <div>
            <b>{a.name}</b>
            <div className="small">{timeAgo(p.at)}</div>
          </div>
        </div>
        <button className="post-img" aria-label="Open the picture full screen" onClick={() => setFull(true)}>
          <Picture src={p.image} alt={p.text} />
        </button>
        {full && <Lightbox media={[p.image]} onClose={() => setFull(false)} label="Community post" />}
        <p>{p.text}</p>
        <div className="small">
          {p.likes.length} like{p.likes.length === 1 ? '' : 's'}
        </div>
      </div>
      <h3>
        {p.comments.length} comment{p.comments.length === 1 ? '' : 's'}
      </h3>
      {p.comments.length === 0 && <Empty title="No comments yet">Be the first to say something.</Empty>}
      <div className="comments">
        {p.comments.map((c) => {
          const u: User | undefined = state.users[c.authorId];
          return (
            <div className="comment" key={c.id}>
              {u && <Avatar spec={u.avatar} size={32} />}
              <div className="bubble">
                <b>{u?.name ?? 'Someone'}</b> <span className="small">{timeAgo(c.at)}</span>
                <div>{c.text}</div>
              </div>
            </div>
          );
        })}
      </div>
      <form
        className="inline sticky-bottom"
        onSubmit={(e) => {
          e.preventDefault();
          if (dispatch({ type: 'addComment', postId: p.id, text })) setText('');
        }}
      >
        <input type="text" placeholder={`Comment as ${user.name.split(' ')[0]}`} value={text} onChange={(e) => setText(e.target.value)} aria-label="Write a comment" />
        <button className="btn primary sm" type="submit">
          Send
        </button>
      </form>
    </>
  );
}

/* ---------------- Composer ---------------- */
export function Composer() {
  const { dispatch, go, user } = useApp();
  const vendor = user?.role === 'vendor';
  const [image, setImage] = useState<string>(vendor ? 'tiles' : 'cabinet');
  const [text, setText] = useState('');
  const [stock, setStock] = useState({ name: '', price: '', unit: '' });
  return (
    <>
      <BackBar label="Cancel" />
      <h2>{vendor ? 'Post your stock' : 'Post your work'}</h2>
      <p className="sub">{vendor ? 'Show materials you have in your shop. Artisans and clients in your city see them in the feed.' : 'Show finished jobs. Clients and other artisans can like and comment.'}</p>
      <div className="composer-preview">
        <Picture src={image} />
      </div>
      <label className="f">
        Choose a photo or video <em>(videos up to 20 s)</em>
      </label>
      <div className="pick">
        <MediaInput video label="Upload a photo or video" onMedia={setImage} className="pick-up">
          <Icon name="camera" size={22} />
          <span>Upload</span>
        </MediaInput>
        {SCENE_KEYS.slice(0, 3).map((k) => (
          <button key={k} className={image === k ? 'on' : ''} onClick={() => setImage(k)} aria-label={`Sample photo: ${k}`}>
            <Picture src={k} />
          </button>
        ))}
      </div>
      {vendor && (
        <>
          <label className="f" htmlFor="sname">
            Material
          </label>
          <input id="sname" type="text" placeholder="e.g. Floor tiles 60×60" value={stock.name} onChange={(e) => setStock({ ...stock, name: e.target.value })} />
          <div className="row">
            <div>
              <label className="f" htmlFor="sprice">
                Price (₦)
              </label>
              <input id="sprice" type="text" inputMode="numeric" placeholder="9500" value={stock.price} onChange={(e) => setStock({ ...stock, price: e.target.value })} />
            </div>
            <div>
              <label className="f" htmlFor="sunit">
                Per
              </label>
              <input id="sunit" type="text" placeholder="carton, bag, piece…" value={stock.unit} onChange={(e) => setStock({ ...stock, unit: e.target.value })} />
            </div>
          </div>
        </>
      )}
      <label className="f" htmlFor="ptext">
        {vendor ? 'Description' : 'Caption'}
      </label>
      <textarea id="ptext" placeholder={vendor ? 'Brand, colours, quantity available, delivery areas…' : 'What did you build? Where?'} value={text} onChange={(e) => setText(e.target.value)} maxLength={500} />
      <button
        className="btn primary mt14"
        onClick={() => {
          const post = vendor ? { type: 'createPost' as const, image, text, stock: { name: stock.name, price: Number(stock.price.replace(/\D/g, '')) || 0, unit: stock.unit } } : { type: 'createPost' as const, image, text };
          if (dispatch(post, 'Posted to Community.')) go({ name: 'feed' });
        }}
      >
        Post to Community
      </button>
    </>
  );
}

/* ---------------- Payments (clients) and payouts (artisans, vendors, staff) ---------------- */
const PAYOUT_STATUS: Record<Payout['status'], [string, string]> = { processing: ['Processing', 'warn'], sent: ['Sent', 'good'], failed: ['Failed', 'bad'] };

/** One payout or refund with its status. Admins see whose it is and can send a failed one again. */
export function PayoutRow({ p, admin }: { p: Payout; admin?: boolean }) {
  const { state, dispatch } = useApp();
  const [label, tone] = PAYOUT_STATUS[p.status];
  return (
    <div className="txn">
      <span className={'txn-ic ' + (p.status === 'failed' ? 'out' : 'in')}>{p.kind === 'refund' ? '↩' : '→'}</span>
      <div>
        <div className="t13 w600">{p.label}</div>
        <div className="small">
          {admin && <>{state.users[p.userId]?.name ?? 'Unknown'} · </>}
          {p.ref} · to {p.to} · {new Date(p.sentAt ?? p.at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}
        </div>
        {p.status === 'failed' && p.reason && <div className="small err-t">{p.reason}</div>}
        {admin && p.status === 'failed' && (
          <button className="btn sm secondary mt6" onClick={() => dispatch({ type: 'retryPayout', payoutId: p.id }, `${p.ref} is being sent again.`)}>
            Send again
          </button>
        )}
      </div>
      <div className="right">
        <span className="txn-a in">{formatNaira(p.amount)}</span>
        <span className={'tag ' + tone}>{label}</span>
      </div>
    </div>
  );
}

const NO_BANK: BankDetails = { bankName: '', accountNumber: '', accountName: '' };

/** The bank account payouts go to, and a form to change it (the name is checked against the bank). */
function PayoutAccount() {
  const { user, dispatch } = useApp();
  const [open, setOpen] = useState(false);
  const [b, setB] = useState<BankDetails>(NO_BANK);
  if (!user || user.role === 'client' || user.role === 'admin') return null;
  const to = user.payoutTo;
  const save = () => {
    if (dispatch({ type: 'setPayoutAccount', bank: b }, 'Bank account confirmed.')) {
      setOpen(false);
      setB(NO_BANK);
    }
  };
  return (
    <div className="card mt12">
      <div className="small">Payouts go to</div>
      <b className="t13">{user.bank || 'No bank account yet'}</b>
      {to && <div className="small">Account name confirmed: {to.accountName}</div>}
      {!open ? (
        <button className="btn sm secondary mt8" onClick={() => setOpen(true)}>
          {to ? 'Change bank account' : 'Add bank account'}
        </button>
      ) : (
        <>
          <label className="f" htmlFor="pbank">
            Bank
          </label>
          <select id="pbank" value={b.bankName} onChange={(e) => setB({ ...b, bankName: e.target.value })}>
            <option value="">Choose your bank…</option>
            {BANKS.map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
          <label className="f" htmlFor="pacct">
            Account number
          </label>
          <input id="pacct" type="text" inputMode="numeric" placeholder="10 digits" value={b.accountNumber} onChange={(e) => setB({ ...b, accountNumber: e.target.value.replace(/\D/g, '').slice(0, 10) })} />
          <label className="f" htmlFor="pname">
            Account name
          </label>
          <input id="pname" type="text" placeholder="As it appears at the bank" value={b.accountName} onChange={(e) => setB({ ...b, accountName: e.target.value })} />
          <p className="small mt6">
            It must be in your own name{user.role === 'vendor' ? ' or your shop’s name' : user.role === 'artisan' && user.kind === 'team' ? ' or your team’s name' : ''}. Allyfe checks the name with the bank.
          </p>
          <div className="row mt8">
            <button className="btn sm primary" onClick={save}>
              Save account
            </button>
            <button className="btn sm secondary" onClick={() => setOpen(false)}>
              Cancel
            </button>
          </div>
        </>
      )}
    </div>
  );
}

export function Wallet() {
  const { state, user, dispatch } = useApp();
  if (!user) return null;
  const client = user.role === 'client';
  // Only balances left from before Allyfe stopped keeping wallets.
  const legacy = state.wallets[user.id] ?? 0;
  const held = client
    ? state.jobs.filter((j) => j.clientId === user.id).reduce((s, j) => s + j.escrow, 0)
    : user.role === 'artisan'
      ? state.jobs.filter((j) => j.artisanId === user.id).reduce((s, j) => s + j.escrow, 0)
      : 0;
  const mine = (state.payouts ?? []).filter((p) => p.userId === user.id);
  const failed = mine.filter((p) => p.status === 'failed');
  const txns = state.txns[user.id] ?? [];
  return (
    <>
      <TopBar />
      <h2>{client ? 'Payments' : 'Payouts'}</h2>
      <div className="wallet">
        <small>{client ? 'Held by Allyfe for your active jobs' : 'Paid to your bank so far'}</small>
        <div className="bal">{formatNaira(client ? held : paidOut(state, user.id))}</div>
        {!client && held > 0 && <div className="esc">{formatNaira(held)} on the way when clients confirm</div>}
        {legacy > 0 && (
          <div className="row mt12">
            <button className="btn sm ghost-light" onClick={() => dispatch({ type: 'withdraw', amount: legacy }, `${formatNaira(legacy)} is on its way.`)}>
              Pay out my old balance of {formatNaira(legacy)}
            </button>
          </div>
        )}
      </div>
      <p className="small mt10">
        {client
          ? 'You pay for each job when you accept it, by card or bank transfer: exactly what is due. Allyfe holds it for that job only and pays the artisan when you tap Job done (or automatically 3 days after the work is finished, if you don’t reply). Refunds go straight back to the card or account you paid with. Allyfe keeps no wallet for you.'
          : user.role === 'vendor'
            ? 'When the client confirms delivery (or 3 days after pickup, if they don’t reply), Allyfe sends the materials payment straight to your bank. Allyfe keeps no wallet for you.'
            : 'When the client confirms the job (or 3 days after you finish, if they don’t reply), Allyfe sends your pay straight to your bank. Allyfe keeps no wallet for you.'}
      </p>
      {failed.length > 0 && (
        <Notice>
          {failed.length === 1 ? 'A payout' : `${failed.length} payouts`} could not be sent. {failed[0].reason} Add or change your bank account below and it will be sent again.
        </Notice>
      )}
      <PayoutAccount />
      <h3>{client ? 'Refunds' : 'Payouts'}</h3>
      {mine.length ? (
        mine.map((p) => <PayoutRow key={p.id} p={p} />)
      ) : (
        <Empty title={client ? 'No refunds' : 'No payouts yet'}>{client ? 'Refunds to your card or account show here.' : 'Each payment to your bank shows here with its status.'}</Empty>
      )}
      {client && (
        <>
          <h3>What you paid</h3>
          {txns.length ? (
            txns.map((x) => (
              <div className="txn" key={x.id}>
                <span className={'txn-ic ' + x.kind}>{x.kind === 'in' ? '+' : x.kind === 'hold' ? '⏸' : '−'}</span>
                <div>
                  <div className="t13 w600">{x.label}</div>
                  <div className="small">{new Date(x.at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}</div>
                </div>
                <span className={'txn-a ' + (x.kind === 'in' ? 'in' : '')}>
                  {x.kind === 'in' ? '+' : '−'}
                  {formatNaira(x.amount)}
                </span>
              </div>
            ))
          ) : (
            <Empty title="No payments yet">Payments will show here.</Empty>
          )}
        </>
      )}
    </>
  );
}

/* ---------------- Alerts ---------------- */
export function Alerts() {
  const { state, user, dispatch, go } = useApp();
  // Keep the unread dots visible while the screen is open, but mark everything read.
  const [snapshot] = useState(() => (user ? state.alerts[user.id] ?? [] : []));
  useEffect(() => {
    if (snapshot.some((a) => !a.read)) dispatch({ type: 'markAlertsRead' });
  }, [snapshot, dispatch]);
  return (
    <>
      <BackBar />
      <h2>Alerts</h2>
      {snapshot.length ? (
        snapshot.map((a) => {
          const job = a.jobId ? state.jobs.find((j) => j.id === a.jobId) : undefined;
          const ticket = a.ticketId ? (state.tickets ?? []).find((t) => t.id === a.ticketId) : undefined;
          const content = (
            <>
              <i />
              <div>
                <div className="t13">{a.text}</div>
                <div className="small">{timeAgo(a.at)}</div>
              </div>
            </>
          );
          return job || ticket ? (
            <button key={a.id} className={'alert' + (a.read ? ' read' : '')} onClick={() => (ticket ? go({ name: 'ticket', ticketId: ticket.id }) : go({ name: 'job', jobId: job!.id }))}>
              {content}
            </button>
          ) : (
            <div key={a.id} className={'alert' + (a.read ? ' read' : '')}>
              {content}
            </div>
          );
        })
      ) : (
        <Empty title="No alerts yet">Updates about your jobs and payments show here.</Empty>
      )}
    </>
  );
}

/* ---------------- Offline ---------------- */
export function Offline() {
  const { forcedOffline, setForcedOffline } = useApp();
  return (
    <div className="offline">
      <span className="offline-ic">
        <Icon name="wifiOff" size={40} />
      </span>
      <h2>You're offline</h2>
      <p className="sub">
        Allyfe needs a connection to post jobs, move money and send messages. Your payments and jobs are safe. Nothing is lost.
      </p>
      <div className="card offline-list">
        <div>
          <span className="tag good">Works offline</span> Browse your projects, feed and saved artisans
        </div>
        <div>
          <span className="tag grey">Needs internet</span> Payments, proposals, posts and comments
        </div>
      </div>
      <button className="btn primary mt14" onClick={() => (forcedOffline ? setForcedOffline(false) : location.reload())}>
        Try again
      </button>
    </div>
  );
}

export function OfflineBanner() {
  return (
    <div className="offline-banner" role="status">
      <Icon name="wifiOff" size={14} /> Offline. Showing saved data.
    </div>
  );
}

/* ---------------- Me / account ---------------- */
const ROLE_LABEL: Partial<Record<User['role'], string>> = { client: 'Client', vendor: 'Market vendor', rep: 'Allyfe representative', supervisor: 'Allyfe supervisor' };

export function Me() {
  const { user, dispatch, go, forcedOffline, setForcedOffline, env, auth } = useApp();
  const [full, setFull] = useState(false);
  if (!user) return null;
  const verified = user.role === 'client' || user.role === 'rep' || user.role === 'supervisor' || user.role === 'admin' ? null : user.verification.status;
  return (
    <>
      <TopBar />
      <div className="greet">
        <button className="av-btn" aria-label={user.avatar.photo ? 'View your profile picture' : 'Add a profile picture'} onClick={() => user.avatar.photo && setFull(true)}>
          <Avatar spec={user.avatar} size={62} />
        </button>
        <div>
          <div className="nm">{user.name}</div>
          <div className="sl">
            {ROLE_LABEL[user.role] ?? (user as Artisan).trade} · {user.area}
          </div>
          <div className="sl">{user.phone}</div>
        </div>
        <span />
      </div>
      <div className="row mb12 av-actions">
        <MediaInput className="btn secondary sm" label="Choose a profile picture" onMedia={(photo) => dispatch({ type: 'setProfilePhoto', photo }, 'Profile picture updated.')}>
          {user.avatar.photo ? 'Change picture' : 'Add a profile picture'}
        </MediaInput>
        {user.avatar.photo && (
          <button className="link small" onClick={() => confirm('Remove your profile picture?') && dispatch({ type: 'setProfilePhoto' }, 'Profile picture removed.')}>
            Remove
          </button>
        )}
      </div>
      {full && user.avatar.photo && <Lightbox media={[user.avatar.photo]} onClose={() => setFull(false)} label="Profile picture" />}
      {user.role === 'artisan' && (
        <div className="row tc mb12">
          <div className="card stat">
            <b>★ {(user as Artisan).rating.toFixed(2)}</b>
            <span className="small">{(user as Artisan).ratingCount} ratings</span>
          </div>
          <div className="card stat">
            <b>{(user as Artisan).jobsDone}</b>
            <span className="small">jobs on Allyfe</span>
          </div>
        </div>
      )}
      <div className="list">
        {user.role !== 'admin' && (
          <button className="card menu-row" onClick={() => go({ name: 'support' })}>
            <Icon name="help" size={20} />
            <span className="grow">Help & complaints</span>
            <Icon name="chev" size={14} />
          </button>
        )}
        <button className="card menu-row" onClick={() => go({ name: 'wallet' })}>
          <Icon name="wallet" size={20} />
          <span className="grow">{user.role === 'client' || user.role === 'admin' ? 'Payments' : 'Payouts & bank account'}</span>
          <Icon name="chev" size={14} />
        </button>
        {verified && (
          <button className="card menu-row" onClick={() => go({ name: 'verify' })}>
            <Icon name="shield" size={20} />
            <span className="grow">Verification</span>
            <span className={'tag ' + (verified === 'verified' ? 'good' : verified === 'review' ? 'warn' : 'grey')}>{verified === 'verified' ? 'Verified' : verified === 'review' ? 'In review' : 'Not finished'}</span>
          </button>
        )}
        {user.role === 'artisan' && (
          <button className="card menu-row" onClick={() => go({ name: 'profileEdit' })}>
            <Icon name="user" size={20} />
            <span className="grow">Profile, team & apprentices</span>
            <Icon name="chev" size={14} />
          </button>
        )}
        {user.role === 'client' && (
          <button className="card menu-row" onClick={() => go({ name: 'projects' })}>
            <Icon name="projects" size={20} />
            <span className="grow">My projects</span>
            <Icon name="chev" size={14} />
          </button>
        )}
        <button className="card menu-row" onClick={() => go({ name: 'terms' })}>
          <Icon name="shield" size={20} />
          <span className="grow">Terms & conditions</span>
          <Icon name="chev" size={14} />
        </button>
        <label className="card menu-row">
          <Icon name="wifiOff" size={20} />
          <span className="grow">Simulate offline</span>
          <input type="checkbox" checked={forcedOffline} onChange={(e) => setForcedOffline(e.target.checked)} />
        </label>
      </div>
      <div className="stack mt14">
        <button className="btn secondary" onClick={() => auth.signOut()}>
          Sign out / switch account
        </button>
        <button
          className="btn concern"
          onClick={() => {
            if (confirm(env === 'local' ? 'Reset all demo data on this device?' : `Reset the shared ${env} data for every tester?`)) dispatch({ type: 'reset' }, 'Demo data reset.');
          }}
        >
          Reset demo data
        </button>
      </div>
      <p className="small center mt14">
        {env === 'local' ? 'Data is saved on this device only.' : `Connected to Allyfe ${env}. Everyone testing sees the same data.`}
      </p>
      <p className="small center mt14">
        <Logo size={18} />
        <br />
        Skilled People • Real Work • Brighter Lives
      </p>
    </>
  );
}

/* ---------------- Terms ---------------- */
/** Opened from the job form, `onBack` returns to the form (with everything filled in kept) and `onAgree` ticks the box there. */
export function Terms({ onBack, onAgree }: { onBack?: () => void; onAgree?: () => void } = {}) {
  useEffect(() => {
    document.querySelector('.content')?.scrollTo(0, 0);
  }, []);
  return (
    <>
      <BackBar label={onBack ? 'Back to your job' : 'Back'} onBack={onBack} />
      <h2>Terms & conditions</h2>
      <p className="sub">The rules that keep Allyfe fair for clients, artisans and vendors. Summary for this test version; the full legal text follows before launch.</p>
      <div className="terms">
        <h4>1. Posting a job</h4>
        <p>Describe the job truthfully and in detail, with clear photos. Blurry photos are not accepted. Videos can be at most 20 seconds. Work can be booked no sooner than 24 hours after posting, so a vendor has time to buy and deliver materials.</p>
        <h4>2. Quotations</h4>
        <p>Artisans quote the materials (quantity and specification) and their workmanship fee. They do not price materials. Accepting a quotation costs nothing when materials have to be bought.</p>
        <h4>3. Materials and payment</h4>
        <p>The materials list goes to verified market vendors in your city, who add today’s prices for what they have in stock. Your Allyfe representative picks the best vendor (or a combination) and sends you one total: materials, delivery and workmanship. Allyfe’s service fee is added as its own line. You pay that into Allyfe, which holds it. Nobody is paid at that point.</p>
        <p>If a vendor offers a substitute for an item, the artisan is notified and can confirm it is suitable. You may also approve the substitute yourself without waiting for the artisan; you then accept responsibility for that choice.</p>
        <h4>4. Delivery and communication</h4>
        <p>You deal only with your Allyfe representative, never with vendors directly. Vendors confirm and reserve the stock; the representative arranges pickup and delivery to your address. Each vendor is paid only for the items you confirm you received. Check every item before you confirm.</p>
        <h4>Refusing materials</h4>
        <p>If the materials are wrong, damaged, short, substandard or not what was quoted, refuse the delivery and choose a reason. The vendor is not paid for it and, <b>under the Allyfe vendor contract, must take the goods back</b>. Your representative then sources the right materials; the money you already paid covers them.</p>
        <h4>5. The work</h4>
        <p>The artisan taps “Work started” on the agreed day and “Work finished” when done. The artisan is paid only when you tap “Job done”. Premium jobs are inspected by an Allyfe supervisor first.</p>
        <h4>Allyfe fee</h4>
        <p><b>Client service fee:</b> Allyfe adds a service fee to the client’s total: <b>5% on Basic and Pro jobs, 7% on Premium jobs</b>, shown as its own line before you pay. It is held with your payment; the part on materials is kept once they are delivered, and the part on workmanship when you tap “Job done”. If money is refunded to you, the fee on that money is refunded too.</p>
        <p><b>Artisan fee:</b> Allyfe also keeps a fee from the artisan’s workmanship when a job is done: 5% on Basic and Pro jobs, 10% on Premium jobs. This is between Allyfe and the artisan.</p>
        <h4>6. Not as described</h4>
        <p>If the artisan arrives and the job is not what you described, they may mark it “Not as described”. You then forfeit 10% of the service fee for their visit; the other 90% is refunded. Materials already delivered stay with you.</p>
        <h4>7. If the artisan doesn’t show up</h4>
        <p>From the scheduled day you can report a no-show. The artisan receives a 1★ rating for that job, which counts in their average. You then choose:</p>
        <ul>
          <li><b>Refund:</b> everything Allyfe still holds goes straight back to the card or account you paid with. <b>Money for materials already delivered is not refunded</b>; the materials stay with you.</li>
          <li><b>Another artisan:</b> new artisans bid. Materials already at your home are taken off the new quotation, and the money still held counts toward it. You pay any extra or get the difference back.</li>
        </ul>
        <h4>8. Cancelling before delivery</h4>
        <p>If no materials have been delivered yet, you can cancel and get a full refund of anything you have paid.</p>
        <h4>9. Ratings</h4>
        <p>After the job you answer two questions: how well the work was done, and the artisan’s attitude. Each answer is scored 1 to 5; the job’s rating is the average of the two. You also rate how smoothly your Allyfe representative handled the materials; this counts toward their appraisal.</p>
        <h4>10. Location</h4>
        <p>Jobs are only sent to artisans and vendors in the same city as the client.</p>
      </div>
      {onAgree && (
        <button className="btn primary mt16" onClick={onAgree}>
          I agree, back to my job
        </button>
      )}
    </>
  );
}
