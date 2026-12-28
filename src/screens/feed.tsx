import { useEffect, useRef, useState } from 'react';
import { Avatar, Icon, Picture, SCENE_KEYS } from '../components/art';
import { BackBar, Empty, Lightbox, Notice, TopBar, VTick, ago } from '../components/ui';
import { MediaError, readPhoto, readVideo } from '../components/media';
import { MAX_POST_MEDIA } from '../domain/actions';
import { formatNaira } from '../domain/rules';
import type { Post, User } from '../domain/types';
import { useApp } from '../store/store';

const first = (name: string) => name.split(' ')[0];
const mediaOf = (p: Post) => (p.media?.length ? p.media : [p.image]);
const isVideoRef = (m: string) => m.startsWith('data:video/') || /\.(mp4|webm|mov)(\?|$)/i.test(m);

/** What a poster does, under their name. */
function roleLine(u: User) {
  if (u.role === 'artisan') return u.kind === 'team' && u.teamName ? `${u.teamName} · ${u.trade}` : u.trade;
  if (u.role === 'vendor') return `Vendor · ${u.market}`;
  if (u.role === 'supervisor') return 'Allyfe supervisor';
  if (u.role === 'admin') return 'Allyfe';
  if (u.role === 'rep') return 'Allyfe representative';
  return '';
}

/* ---------------- Feed ---------------- */
type Filter = 'all' | 'near' | 'ba' | 'stock' | 'saved';
const FILTERS: [Filter, string][] = [
  ['all', 'For you'],
  ['near', 'Near me'],
  ['ba', 'Before & after'],
  ['stock', 'Materials'],
  ['saved', 'Saved'],
];

export function Feed() {
  const { state, user, go } = useApp();
  const [filter, setFilter] = useState<Filter>('all');
  const [author, setAuthor] = useState<string | null>(null);
  const canPost = user?.role === 'artisan' || user?.role === 'vendor';
  const saved = (user && state.saved?.[user.id]) || [];
  const posts = state.posts.filter((p) => {
    const a = state.users[p.authorId];
    if (!a || a.role === 'client') return false;
    if (author) return p.authorId === author;
    if (filter === 'near') return !!user && a.city === user.city;
    if (filter === 'ba') return !!p.beforeAfter;
    if (filter === 'stock') return !!p.stock;
    if (filter === 'saved') return saved.includes(p.id);
    return true;
  });
  // Pros who posted in the last two weeks, newest first: the row of rings at the top.
  const recent: string[] = [];
  for (const p of state.posts) {
    const a = state.users[p.authorId];
    if (a && a.role !== 'client' && p.at > Date.now() - 14 * 864e5 && !recent.includes(a.id)) recent.push(a.id);
  }
  const by = author ? state.users[author] : undefined;
  const pick = (id: string | null) => {
    setAuthor(id);
    document.querySelector('.content')?.scrollTo(0, 0);
  };

  return (
    <>
      <TopBar />
      <div className="head-row">
        <div>
          <h2>Community</h2>
          <p className="sub m0">Real work by verified pros, and materials in stock.</p>
        </div>
        {canPost && (
          <button className="btn orange sm" onClick={() => go({ name: 'composer' })}>
            <Icon name="plus" size={14} /> Post
          </button>
        )}
      </div>

      {(recent.length > 0 || canPost) && (
        <div className="rings" role="list" aria-label="Pros who posted recently">
          {canPost && user && (
            <button className="ring-item" role="listitem" onClick={() => go({ name: 'composer' })}>
              <span className="ring add">
                <Avatar spec={user.avatar} size={58} />
                <i>+</i>
              </span>
              <span>Your post</span>
            </button>
          )}
          {recent.map((id) => {
            const u = state.users[id];
            return (
              <button key={id} className={'ring-item' + (author === id ? ' on' : '')} role="listitem" onClick={() => pick(author === id ? null : id)}>
                <span className={'ring' + (u.role === 'vendor' ? ' vendor' : '')}>
                  <Avatar spec={u.avatar} size={58} />
                </span>
                <span>{u.role === 'vendor' ? u.name.split(' ').slice(0, 2).join(' ') : first(u.name)}</span>
              </button>
            );
          })}
        </div>
      )}

      {by ? (
        <div className="author-bar">
          <Avatar spec={by.avatar} size={36} />
          <div className="grow">
            <b className="t14">
              {by.name} <VTick />
            </b>
            <div className="small">{roleLine(by)}</div>
          </div>
          {by.role === 'artisan' && (
            <button className="btn sm secondary" onClick={() => go({ name: 'pro', id: by.id })}>
              Profile
            </button>
          )}
          <button className="btn sm secondary" onClick={() => pick(null)} aria-label="Show everyone's posts">
            ✕
          </button>
        </div>
      ) : (
        <div className="chips feed-chips" role="tablist">
          {FILTERS.filter(([f]) => f !== 'saved' || user).map(([f, label]) => (
            <button key={f} role="tab" aria-selected={filter === f} className={'chip-btn' + (filter === f ? ' on' : '')} onClick={() => setFilter(f)}>
              {label}
            </button>
          ))}
        </div>
      )}

      <div className="feed">
        {posts.map((p) => (
          <PostCard key={p.id} post={p} onAuthor={pick} />
        ))}
        {!posts.length && (
          <Empty title={filter === 'saved' ? 'Nothing saved yet' : 'No posts here yet'}>
            {filter === 'saved' ? 'Tap the bookmark on a post to keep it for later.' : canPost ? 'Be the first: share a job you finished.' : 'Check back soon for new work.'}
          </Empty>
        )}
      </div>
    </>
  );
}

/* ---------------- One post ---------------- */
export function PostCard({ post: p, onAuthor, full = false }: { post: Post; onAuthor?: (id: string) => void; full?: boolean }) {
  const { state, user, dispatch, go, toast } = useApp();
  const a = state.users[p.authorId];
  const [more, setMore] = useState(false);
  const [menu, setMenu] = useState(false);
  const [pop, setPop] = useState(0);
  if (!a) return null;
  const liked = !!user && p.likes.includes(user.id);
  const saved = !!user && (state.saved?.[user.id] ?? []).includes(p.id);
  const mine = user?.id === p.authorId || user?.role === 'admin';
  const like = (only?: boolean) => {
    if (!user) return toast('Sign in to like posts.');
    if (only && liked) return setPop((n) => n + 1);
    if (!liked) setPop((n) => n + 1);
    dispatch({ type: 'toggleLike', postId: p.id });
  };
  const share = async () => {
    const text = `${a.name} on Allyfe: ${p.text}`;
    try {
      if (navigator.share) await navigator.share({ title: 'Allyfe', text, url: location.origin });
      else {
        await navigator.clipboard.writeText(`${text}\n${location.origin}`);
        toast('Copied. Paste it anywhere to share.');
      }
    } catch {
      /* cancelled */
    }
  };
  const others = p.likes.filter((id) => id !== user?.id);
  const named = others.map((id) => state.users[id]).find(Boolean);
  const long = p.text.length > 140;
  const shown = full ? p.comments : p.comments.slice(-2);

  return (
    <article className={'ig-post' + (p.stock ? ' stock-post' : '')}>
      <header className="ig-hd">
        <button className="ig-who" onClick={() => (onAuthor ? onAuthor(a.id) : a.role === 'artisan' && go({ name: 'pro', id: a.id }))}>
          <span className={'ring sm' + (a.role === 'vendor' ? ' vendor' : '')}>
            <Avatar spec={a.avatar} size={36} />
          </span>
          <span className="grow">
            <b>
              {a.name} <VTick />
            </b>
            <span className="small">
              {roleLine(a)}
              {p.place && !roleLine(a).includes(p.place) ? ` · ${p.place}` : ''}
            </span>
          </span>
        </button>
        {user?.role === 'client' && a.role === 'artisan' && (
          <button className="btn sm orange" onClick={() => go({ name: 'pro', id: a.id })}>
            Book
          </button>
        )}
        {mine && (
          <button className="icon-btn" aria-label="Post options" aria-expanded={menu} onClick={() => setMenu(!menu)}>
            <Icon name="more" size={20} />
          </button>
        )}
        {menu && (
          <div className="ig-menu" role="menu">
            <button
              role="menuitem"
              className="danger"
              onClick={() => {
                setMenu(false);
                if (confirm('Delete this post? This cannot be undone.') && dispatch({ type: 'deletePost', postId: p.id }, 'Post deleted.') && full) go({ name: 'feed' });
              }}
            >
              <Icon name="trash" size={16} /> Delete post
            </button>
          </div>
        )}
      </header>

      {p.beforeAfter && mediaOf(p).length === 2 ? <BeforeAfter before={mediaOf(p)[0]} after={mediaOf(p)[1]} alt={p.text} /> : <Carousel media={mediaOf(p)} alt={p.text} onDoubleTap={() => like(true)} pop={pop} badge={p.stock ? 'In stock' : undefined} />}

      {p.stock && (
        <div className="stock-row">
          <b>{p.stock.name}</b>
          <span>
            {formatNaira(p.stock.price)} / {p.stock.unit}
          </span>
        </div>
      )}
      {p.stock && user?.role === 'client' && a.role === 'vendor' && !a.deletedAt && (
        <button className="btn orange sm stock-buy" onClick={() => go({ name: 'buyMaterials', vendorId: a.id, postId: p.id, item: { name: p.stock!.name, unit: p.stock!.unit } })}>
          Buy this · ask {a.name} for a price
        </button>
      )}

      <div className="ig-acts">
        <button className={'ig-act' + (liked ? ' liked' : '')} aria-pressed={liked} aria-label={liked ? 'Unlike' : 'Like'} onClick={() => like()}>
          <Icon name={liked ? 'heartF' : 'heart'} size={24} />
        </button>
        <button className="ig-act" aria-label="Comments" onClick={() => go({ name: 'comments', postId: p.id })}>
          <Icon name="comment" size={24} />
        </button>
        <button className="ig-act" aria-label="Share" onClick={share}>
          <Icon name="share" size={23} />
        </button>
        {user && (
          <button className={'ig-act ml-auto' + (saved ? ' saved' : '')} aria-pressed={saved} aria-label={saved ? 'Remove from saved' : 'Save'} onClick={() => dispatch({ type: 'toggleSave', postId: p.id }, saved ? undefined : 'Saved. Find it under Saved.')}>
            <Icon name={saved ? 'saveF' : 'save'} size={23} />
          </button>
        )}
      </div>

      <div className="ig-body">
        {p.likes.length > 0 && (
          <div className="ig-likes">
            {liked && !others.length ? 'You like this' : named ? <>Liked by <b>{liked ? 'you' : first(named.name)}</b>{(liked ? others.length : others.length - 1) > 0 && <> and <b>{liked ? others.length : others.length - 1} other{(liked ? others.length : others.length - 1) === 1 ? '' : 's'}</b></>}</> : <b>{p.likes.length} like{p.likes.length === 1 ? '' : 's'}</b>}
          </div>
        )}
        <p className={'ig-cap' + (long && !more && !full ? ' clamp' : '')}>
          <b>{a.role === 'vendor' ? a.name : first(a.name)}</b> {p.text}
        </p>
        {long && !more && !full && (
          <button className="link small" onClick={() => setMore(true)}>
            more
          </button>
        )}
        {!full && p.comments.length > 2 && (
          <button className="ig-viewall" onClick={() => go({ name: 'comments', postId: p.id })}>
            View all {p.comments.length} comments
          </button>
        )}
        {!full &&
          shown.map((c) => (
            <p className="ig-c" key={c.id}>
              <b>{first(state.users[c.authorId]?.name ?? 'Someone')}</b> {c.text}
            </p>
          ))}
        <div className="ig-time">{ago(p.at)}</div>
      </div>
    </article>
  );
}

/** Swipe through a post's photos. Double-tap likes; a single tap opens the photo full screen. */
function Carousel({ media, alt, onDoubleTap, pop, badge }: { media: string[]; alt: string; onDoubleTap: () => void; pop: number; badge?: string }) {
  const [i, setI] = useState(0);
  const [full, setFull] = useState<number | null>(null);
  const [burst, setBurst] = useState(false);
  const track = useRef<HTMLDivElement>(null);
  const tap = useRef<{ at: number; timer?: number }>({ at: 0 });
  useEffect(() => {
    if (!pop) return;
    setBurst(true);
    const t = window.setTimeout(() => setBurst(false), 750);
    return () => window.clearTimeout(t);
  }, [pop]);
  const onTap = (k: number) => {
    const now = Date.now();
    if (now - tap.current.at < 280) {
      window.clearTimeout(tap.current.timer);
      tap.current.at = 0;
      onDoubleTap();
      return;
    }
    tap.current.at = now;
    tap.current.timer = window.setTimeout(() => setFull(k), 280);
  };
  const goTo = (k: number) => track.current?.scrollTo({ left: k * track.current.clientWidth, behavior: 'smooth' });
  return (
    <div className="ig-media">
      <div
        className="ig-track"
        ref={track}
        onScroll={(e) => {
          const el = e.currentTarget;
          setI(Math.round(el.scrollLeft / Math.max(1, el.clientWidth)));
        }}
      >
        {media.map((m, k) =>
          isVideoRef(m) ? (
            <div className="ig-slide" key={k}>
              <Picture src={m} alt={`${alt} (video)`} />
            </div>
          ) : (
            <button className="ig-slide" key={k} aria-label={`Photo ${k + 1} of ${media.length}. Double-tap to like, tap to open.`} onClick={() => onTap(k)}>
              <Picture src={m} alt={alt} />
            </button>
          ),
        )}
      </div>
      {badge && <span className="stock-badge">{badge}</span>}
      {media.length > 1 && (
        <>
          <span className="ig-count">
            {i + 1}/{media.length}
          </span>
          {i > 0 && (
            <button className="ig-arrow l" aria-label="Previous photo" onClick={() => goTo(i - 1)}>
              ‹
            </button>
          )}
          {i < media.length - 1 && (
            <button className="ig-arrow r" aria-label="Next photo" onClick={() => goTo(i + 1)}>
              ›
            </button>
          )}
          <div className="ig-dots" aria-hidden="true">
            {media.map((_, k) => (
              <i key={k} className={k === i ? 'on' : ''} />
            ))}
          </div>
        </>
      )}
      {burst && (
        <span className="ig-burst" aria-hidden="true">
          <Icon name="heartF" size={96} />
        </span>
      )}
      {full !== null && <Lightbox media={media.filter((m) => !isVideoRef(m))} start={Math.max(0, media.filter((m) => !isVideoRef(m)).indexOf(media[full]))} onClose={() => setFull(null)} label="Community post" />}
    </div>
  );
}

/** Before & after: drag the handle to compare. */
export function BeforeAfter({ before, after, alt }: { before: string; after: string; alt: string }) {
  const [x, setX] = useState(50);
  return (
    <div className="ig-media ba">
      <div className="ba-layer">
        <Picture src={after} alt={`After: ${alt}`} />
      </div>
      <div className="ba-layer" style={{ clipPath: `inset(0 ${100 - x}% 0 0)` }}>
        <Picture src={before} alt={`Before: ${alt}`} />
      </div>
      <span className="ba-tag l">Before</span>
      <span className="ba-tag r">After</span>
      <span className="ba-line" style={{ left: `${x}%` }}>
        <i>‹ ›</i>
      </span>
      <input type="range" min={0} max={100} value={x} onChange={(e) => setX(Number(e.target.value))} aria-label="Slide to compare before and after" />
    </div>
  );
}

/* ---------------- Comments ---------------- */
export function Comments({ postId }: { postId: string }) {
  const { state, user, dispatch } = useApp();
  const [text, setText] = useState('');
  const p = state.posts.find((x) => x.id === postId);
  if (!p) return <BackBar label="Community" />;
  return (
    <>
      <BackBar label="Community" />
      <PostCard post={p} full />
      <h3>
        {p.comments.length} comment{p.comments.length === 1 ? '' : 's'}
      </h3>
      {p.comments.length === 0 && <Empty title="No comments yet">Start the conversation.</Empty>}
      <div className="comments">
        {p.comments.map((c) => {
          const u: User | undefined = state.users[c.authorId];
          return (
            <div className="comment" key={c.id}>
              {u && <Avatar spec={u.avatar} size={32} />}
              <div className="bubble">
                <b>{u?.name ?? 'Someone'}</b>
                {c.authorId === p.authorId && <span className="tag xs blue" style={{ marginLeft: 6 }}>Author</span>} <span className="small">{ago(c.at)}</span>
                <div>{c.text}</div>
              </div>
            </div>
          );
        })}
      </div>
      {user ? (
        <form
          className="inline sticky-bottom ig-reply"
          onSubmit={(e) => {
            e.preventDefault();
            if (dispatch({ type: 'addComment', postId: p.id, text })) setText('');
          }}
        >
          <Avatar spec={user.avatar} size={32} />
          <input type="text" placeholder={`Add a comment as ${first(user.name)}…`} value={text} onChange={(e) => setText(e.target.value)} aria-label="Write a comment" maxLength={500} />
          <button className="link" type="submit" disabled={!text.trim()}>
            Post
          </button>
        </form>
      ) : (
        <Notice tone="info" icon="i">
          Sign in to comment.
        </Notice>
      )}
    </>
  );
}

/* ---------------- Composer ---------------- */
export function Composer() {
  const { dispatch, go, user, toast } = useApp();
  const vendor = user?.role === 'vendor';
  const [media, setMedia] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [ba, setBa] = useState(false);
  const [text, setText] = useState('');
  const [place, setPlace] = useState(user?.area.split(',')[0] ?? '');
  const [stock, setStock] = useState({ name: '', price: '', unit: '' });
  const room = MAX_POST_MEDIA - media.length;
  const baOk = media.length === 2 && !media.some(isVideoRef);

  const addFiles = async (files: File[]) => {
    if (!files.length) return;
    if (files.length > room) toast(`Up to ${MAX_POST_MEDIA} photos per post. Only the first ${room} were added.`);
    setBusy(true);
    const added: string[] = [];
    let video = media.some(isVideoRef);
    for (const f of files.slice(0, room)) {
      try {
        if (f.type.startsWith('video/')) {
          if (video) {
            toast('A post can have one video.');
            continue;
          }
          added.push(await readVideo(f));
          video = true;
        } else added.push(await readPhoto(f));
      } catch (err) {
        toast(err instanceof MediaError ? err.message : `${f.name} could not be added.`);
      }
    }
    setMedia((m) => [...m, ...added].slice(0, MAX_POST_MEDIA));
    setBusy(false);
  };
  const move = (k: number, d: -1 | 1) =>
    setMedia((m) => {
      const n = m.slice();
      [n[k], n[k + d]] = [n[k + d], n[k]];
      return n;
    });

  return (
    <>
      <BackBar label="Cancel" />
      <h2>{vendor ? 'Post your stock' : 'Share your work'}</h2>
      <p className="sub">{vendor ? 'Show materials in your shop. Artisans and clients see them in the feed.' : 'Show finished jobs. Good photos win you clients.'}</p>

      {media.length > 0 ? (
        ba && baOk ? (
          <BeforeAfter before={media[0]} after={media[1]} alt="Preview" />
        ) : (
          <Carousel media={media} alt="Preview" onDoubleTap={() => {}} pop={0} />
        )
      ) : (
        <label className={'ig-drop' + (busy ? ' busy' : '')}>
          <Icon name="camera" size={34} />
          <b>Add photos</b>
          <span className="small">Pick up to {MAX_POST_MEDIA} at once. One video of up to 20 seconds.</span>
          <input type="file" multiple accept="image/*,video/*" aria-label="Add photos or a video" disabled={busy} onChange={(e) => (addFiles(Array.from(e.target.files ?? [])), (e.target.value = ''))} />
        </label>
      )}

      {media.length > 0 && (
        <div className="thumbs" aria-label="Photos in this post">
          {media.map((m, k) => (
            <div className="thumb" key={k}>
              <Picture src={m} />
              {k === 0 && <span className="cover">{ba && baOk ? 'Before' : 'Cover'}</span>}
              {k === 1 && ba && baOk && <span className="cover">After</span>}
              <button className="x" aria-label={`Remove photo ${k + 1}`} onClick={() => setMedia(media.filter((_, j) => j !== k))}>
                ✕
              </button>
              {k > 0 && (
                <button className="mv" aria-label={`Move photo ${k + 1} earlier`} onClick={() => move(k, -1)}>
                  ‹
                </button>
              )}
            </div>
          ))}
          {room > 0 && (
            <label className={'thumb add' + (busy ? ' busy' : '')}>
              <span>+</span>
              <input type="file" multiple accept="image/*,video/*" aria-label="Add more photos" disabled={busy} onChange={(e) => (addFiles(Array.from(e.target.files ?? [])), (e.target.value = ''))} />
            </label>
          )}
        </div>
      )}
      {busy && <p className="small">Preparing photos…</p>}

      <div className="small mt8">Or try a sample picture:</div>
      <div className="pick">
        {SCENE_KEYS.slice(0, 4).map((k) => (
          <button key={k} onClick={() => room > 0 && setMedia([...media, k])} aria-label={`Add sample photo: ${k}`} disabled={room <= 0}>
            <Picture src={k} />
          </button>
        ))}
      </div>

      {!vendor && (
        <label className={'check mt14' + (media.length && !baOk ? ' muted' : '')}>
          <input type="checkbox" checked={ba} onChange={(e) => setBa(e.target.checked)} />
          <span>
            <b>Before & after</b>: show two photos with a slider. Add the <i>before</i> photo first, then the <i>after</i>.
            {ba && !baOk && <span className="err-t"> Needs exactly two photos.</span>}
          </span>
        </label>
      )}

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
        {vendor ? 'Description' : 'Caption'} <em className="ml-auto">{text.length}/2200</em>
      </label>
      <textarea id="ptext" placeholder={vendor ? 'Brand, colours, quantity available, delivery areas…' : 'What did you do? How long did it take? Any tips for clients?'} value={text} onChange={(e) => setText(e.target.value)} maxLength={2200} />
      <label className="f" htmlFor="pplace">
        Location <em>(optional)</em>
      </label>
      <input id="pplace" type="text" placeholder="e.g. GRA Phase 2" value={place} onChange={(e) => setPlace(e.target.value)} maxLength={60} />

      <button
        className="btn primary mt14"
        disabled={busy || !media.length || !text.trim() || (ba && !baOk)}
        onClick={() => {
          const base = { type: 'createPost' as const, media, text, place, ...(ba && baOk ? { beforeAfter: true } : {}) };
          const post = vendor ? { ...base, stock: { name: stock.name, price: Number(stock.price.replace(/\D/g, '')) || 0, unit: stock.unit } } : base;
          if (dispatch(post, 'Shared to Community.')) go({ name: 'feed' });
        }}
      >
        Share{media.length > 1 ? ` ${media.length} photos` : ''}
      </button>
    </>
  );
}

