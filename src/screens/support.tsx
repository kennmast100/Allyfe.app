import { useEffect, useRef, useState } from 'react';
import { Avatar, Icon } from '../components/art';
import { BackBar, Empty, TopBar, timeAgo } from '../components/ui';
import { SUPPORT_TOPICS, awaitingAllyfe } from '../domain/rules';
import type { Job, SupportTicket, SupportTopic, User } from '../domain/types';
import { useApp } from '../store/store';

const first = (n: string) => n.split(' ')[0];
const TOPICS = Object.keys(SUPPORT_TOPICS) as SupportTopic[];

/** Jobs a person can link to a complaint: ones they are part of. */
function myJobs(jobs: Job[], u: User) {
  return jobs.filter(
    (j) =>
      j.clientId === u.id || j.artisanId === u.id || j.supply?.repId === u.id || j.supply?.orders.some((o) => o.vendorId === u.id) || j.supply?.offers.some((o) => o.vendorId === u.id),
  );
}

/**
 * Help & complaints. Everyone except admins talks to Allyfe's help bot: it answers common questions at once,
 * and anything it can't solve goes to an Allyfe admin as a complaint, in a chat. Admins see every chat here.
 */
export function SupportHome() {
  const { user } = useApp();
  return user?.role === 'admin' ? <SupportInbox /> : <HelpBot />;
}

function HelpBot() {
  const { state, user, dispatch, go } = useApp();
  const [topic, setTopic] = useState<SupportTopic | null>(null);
  const [writing, setWriting] = useState(false);
  const [jobId, setJobId] = useState('');
  const [text, setText] = useState('');
  const u = user!;
  const mine = (state.tickets ?? []).filter((t) => t.userId === u.id);
  const jobs = myJobs(state.jobs, u).filter((j) => j.title);
  const reset = () => {
    setTopic(null);
    setWriting(false);
    setText('');
    setJobId('');
  };
  const send = () => {
    if (!topic) return;
    const next = dispatch({ type: 'openTicket', topic, text, ...(jobId ? { jobId } : {}) }, 'Sent to Allyfe. An admin will reply in this chat.');
    // The new chat is the newest one of this person's.
    const t = next?.tickets?.find((x) => x.userId === u.id);
    if (!t) return;
    reset();
    go({ name: 'ticket', ticketId: t.id });
  };

  return (
    <>
      <BackBar />
      <h2>Help & complaints</h2>
      <p className="sub">Tell Allyfe about anything: a payment, a job, an artisan, a vendor or your account.</p>
      <div className="card thread">
        <div className="msgs bot-msgs">
          <BotLine>
            Hi {first(u.name)}! I'm Allyfe's help assistant. What is it about?
          </BotLine>
          {!topic && (
            <div className="chips-col">
              {TOPICS.map((k) => (
                <button key={k} className="chip-btn" onClick={() => (setTopic(k), setWriting(k === 'other'))}>
                  {SUPPORT_TOPICS[k].label}
                </button>
              ))}
            </div>
          )}
          {topic && (
            <>
              <div className="msg me">{SUPPORT_TOPICS[topic].label}</div>
              <BotLine>{SUPPORT_TOPICS[topic].answer}</BotLine>
              {!writing && (
                <>
                  <BotLine>Did that help?</BotLine>
                  <div className="chips-col">
                    <button className="chip-btn" onClick={() => setWriting(true)}>
                      No, I want to complain to Allyfe
                    </button>
                    <button className="chip-btn" onClick={reset}>
                      Yes, thanks
                    </button>
                    <button className="chip-btn" onClick={reset}>
                      Something else
                    </button>
                  </div>
                </>
              )}
              {writing && <BotLine>Tell me what happened. An Allyfe admin reads it and replies here.</BotLine>}
            </>
          )}
        </div>
        {topic && writing && (
          <div className="help-form">
            {jobs.length > 0 && (
              <>
                <label className="f mt0" htmlFor="hjob">
                  Which job? <em>(optional)</em>
                </label>
                <select id="hjob" value={jobId} onChange={(e) => setJobId(e.target.value)}>
                  <option value="">Not about a job</option>
                  {jobs.map((j) => (
                    <option key={j.id} value={j.id}>
                      {j.title} · {j.ref}
                    </option>
                  ))}
                </select>
              </>
            )}
            <label className="f" htmlFor="htext">
              Your message
            </label>
            <textarea id="htext" placeholder="What happened, when, and what you would like Allyfe to do." value={text} onChange={(e) => setText(e.target.value)} maxLength={1000} />
            <button className="btn primary mt8" disabled={text.trim().length < 10} onClick={send}>
              Send to Allyfe
            </button>
            <button className="link small mt8" onClick={reset}>
              Start again
            </button>
          </div>
        )}
      </div>
      <h3>Your conversations with Allyfe ({mine.length})</h3>
      {!mine.length && <Empty title="No conversations yet">Anything you send to Allyfe appears here with the replies.</Empty>}
      <div className="list">
        {mine.map((t) => (
          <TicketRow key={t.id} t={t} />
        ))}
      </div>
    </>
  );
}

const BotLine = ({ children }: { children: React.ReactNode }) => (
  <div className="msg bot">
    <span className="who">Allyfe help</span>
    {children}
  </div>
);

function TicketRow({ t, showUser }: { t: SupportTicket; showUser?: boolean }) {
  const { state, go } = useApp();
  const last = t.messages[t.messages.length - 1];
  const u = state.users[t.userId];
  const waiting = awaitingAllyfe(t);
  return (
    <button className="card proposal-row" onClick={() => go({ name: 'ticket', ticketId: t.id })}>
      {showUser && u ? (
        <Avatar spec={u.avatar} size={40} />
      ) : (
        <span className="help-ic">
          <Icon name="help" size={22} />
        </span>
      )}
      <div className="grow">
        <b className="t13">
          {t.ref} · {SUPPORT_TOPICS[t.topic].label}
        </b>
        {showUser && u && (
          <div className="small">
            {u.name} · {u.role === 'rep' ? 'representative' : u.role}
          </div>
        )}
        <div className="small">{last ? `${last.text.length > 70 ? last.text.slice(0, 67) + '…' : last.text}` : ''}</div>
      </div>
      <span className="tr">
        <span className={'tag xs ' + (t.status === 'resolved' ? 'good' : waiting ? 'warn' : 'blue')}>{t.status === 'resolved' ? 'Resolved' : waiting ? (showUser ? 'Needs reply' : 'Waiting for Allyfe') : 'Replied'}</span>
        <div className="small">{last ? timeAgo(last.at) : ''}</div>
      </span>
    </button>
  );
}

/** Admin: every support chat, the ones waiting for a reply first. */
function SupportInbox() {
  const { state } = useApp();
  const [tab, setTab] = useState<'open' | 'resolved'>('open');
  const all = (state.tickets ?? []).slice().sort((a, b) => b.messages[b.messages.length - 1].at - a.messages[a.messages.length - 1].at);
  const list = all.filter((t) => t.status === tab);
  return (
    <>
      <TopBar />
      <h2>Support</h2>
      <p className="sub">Complaints and questions from clients, artisans, vendors and representatives.</p>
      <div className="tabs" role="tablist">
        {(['open', 'resolved'] as const).map((k) => (
          <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>
            {k === 'open' ? 'Open' : 'Resolved'} ({all.filter((t) => t.status === k).length})
          </button>
        ))}
      </div>
      {!list.length && <Empty title={tab === 'open' ? 'All caught up' : 'Nothing resolved yet'}>New messages to Allyfe appear here.</Empty>}
      <div className="list">
        {list.map((t) => (
          <TicketRow key={t.id} t={t} showUser />
        ))}
      </div>
    </>
  );
}

/** One support chat: the person and Allyfe (the bot's automatic lines and the admins' replies). */
export function TicketChat({ ticketId }: { ticketId: string }) {
  const { state, user, dispatch, go } = useApp();
  const [text, setText] = useState('');
  const end = useRef<HTMLDivElement>(null);
  const t = (state.tickets ?? []).find((x) => x.id === ticketId);
  useEffect(() => end.current?.scrollIntoView({ block: 'end' }), [t?.messages.length]);
  if (!t) return <BackBar label="Help" />;
  const admin = user!.role === 'admin';
  const owner = state.users[t.userId];
  const job = t.jobId ? state.jobs.find((j) => j.id === t.jobId) : undefined;
  const send = () => dispatch({ type: 'supportMessage', ticketId: t.id, text }) && setText('');
  return (
    <>
      <BackBar label={admin ? 'Support' : 'Help'} />
      <h2>{t.ref}</h2>
      <p className="sub">
        {SUPPORT_TOPICS[t.topic].label} · {t.status === 'resolved' ? 'Resolved' : 'Open'} · started {timeAgo(t.at)} ago
      </p>
      {admin && owner && (
        <div className="card mb8">
          <div className="between">
            <span className="t13">
              <b>{owner.name}</b> · {owner.role === 'rep' ? 'representative' : owner.role} · {owner.city}
            </span>
          </div>
          <div className="small">{owner.phone || 'No phone number shared'}</div>
        </div>
      )}
      {job && (
        <button className="card menu-row mb8" onClick={() => go({ name: 'job', jobId: job.id })}>
          <Icon name="brief" size={18} />
          <span className="grow small">
            About <b className="ink">{job.title}</b> · {job.ref}
          </span>
        </button>
      )}
      <div className="card thread">
        <div className="msgs support-msgs">
          {t.messages.map((m) => {
            const mine = m.from === user!.id;
            const who = state.users[m.from];
            const label = m.from === 'bot' ? 'Allyfe help' : who?.role === 'admin' ? (admin ? `${first(who.name)} · Allyfe admin` : 'Allyfe support') : who ? first(who.name) : '';
            return (
              <div key={m.id} className={'msg' + (mine ? ' me' : '') + (m.from === 'bot' ? ' bot' : '')}>
                {!mine && <span className="who">{label}</span>}
                {m.text}
                <span className="when">{timeAgo(m.at)}</span>
              </div>
            );
          })}
          <div ref={end} />
        </div>
        <div className="msg-in">
          <input type="text" aria-label="Message to Allyfe" placeholder={admin ? `Reply to ${owner ? first(owner.name) : 'them'}…` : 'Write to Allyfe…'} value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && text.trim() && send()} maxLength={1000} />
          <button className="btn primary send-btn" disabled={!text.trim()} aria-label="Send message" onClick={send}>
            <Icon name="arrow" size={18} /> Send
          </button>
        </div>
      </div>
      {t.status === 'open' ? (
        <button className="btn secondary mt10" onClick={() => dispatch({ type: 'resolveTicket', ticketId: t.id }, 'Marked as resolved.')}>
          {admin ? 'Mark as resolved' : 'My problem is solved'}
        </button>
      ) : (
        <p className="small mt10">This conversation is resolved. Writing again reopens it.</p>
      )}
    </>
  );
}

/** The chat button that floats above the menu on the main screens, so help is always one tap away. */
export function HelpButton() {
  const { user, route, go } = useApp();
  if (!user || user.role === 'admin' || ['support', 'ticket', 'postJob', 'quote', 'composer', 'comments'].includes(route.name)) return null;
  return (
    <button className="help-fab" aria-label="Help and complaints" onClick={() => go({ name: 'support' })}>
      <Icon name="help" size={24} />
    </button>
  );
}
