import { useState } from 'react';
import { BottomNav, dayLabel } from './components/ui';
import { Icon } from './components/art';
import { useApp, type Route } from './store/store';
import type { User } from './domain/types';
import { Applied, ArtisanHome, ArtisanJob, ArtisanJobs, ProfileEdit, QuoteForm, Verify, useStartDayJobs } from './screens/artisan';
import { BidReview, ClientHome, ClientJob, Discover, JobPosted, PostJob, ProProfile, Projects, RateJob } from './screens/client';
import { OrderDetail, Orders, RepHome, RepRequest, RepRequests, VendorHome, VendorProfile, VendorRecords } from './screens/supply';
import { ShareLink } from './components/share';
import { BuyMaterials, MaterialsOrder } from './screens/materials';
import { Alerts, Me, Offline, OfflineBanner, DeleteAccount, Terms, Wallet } from './screens/shared';
import { Comments, Composer, Feed } from './screens/feed';
import { AuthFlow } from './screens/auth';
import { AdminCase, AdminHome, AdminPeople, AdminPerson } from './screens/admin';
import { SupervisorHome, SupervisorJob } from './screens/supervisor';
import { HelpButton, SupportHome, TicketChat } from './screens/support';

/** Screens that cannot work without a connection show the Offline screen instead. */
const NEEDS_NETWORK: Route['name'][] = ['postJob', 'buyMaterials', 'bid', 'quote', 'composer', 'verify', 'rate', 'order', 'profileEdit'];

function Screen({ route, user }: { route: Route; user: User }) {
  const { state } = useApp();
  switch (route.name) {
    case 'home':
      return user.role === 'client' ? <ClientHome /> : user.role === 'artisan' ? <ArtisanHome /> : user.role === 'rep' ? <RepHome /> : user.role === 'admin' ? <AdminHome /> : user.role === 'supervisor' ? <SupervisorHome /> : <VendorHome />;
    case 'people':
      return <AdminPeople />;
    case 'person':
      return <AdminPerson userId={route.userId} />;
    case 'discover':
      return <Discover category={route.category} />;
    case 'pro':
      return <ProProfile id={route.id} />;
    case 'postJob':
      return <PostJob artisanId={route.artisanId} category={route.category} key={(route.artisanId ?? '') + (route.category ?? '')} />;
    case 'jobPosted':
      return <JobPosted jobId={route.jobId} />;
    case 'projects':
      return <Projects />;
    case 'job': {
      const job = state.jobs.find((j) => j.id === route.jobId);
      if (!job) return <Projects />;
      if (user.role === 'vendor') return <OrderDetail jobId={job.id} />;
      if (user.role === 'admin') return <AdminCase job={job} />;
      if (user.role === 'supervisor') return <SupervisorJob job={job} />;
      if (user.role === 'rep') return job.supply ? <RepRequest job={job} /> : <RepRequests />;
      if (user.role === 'client') return job.materials && job.supply ? <MaterialsOrder job={job} /> : <ClientJob job={job} />;
      return <ArtisanJob job={job} />;
    }
    case 'bid':
      return <BidReview jobId={route.jobId} bidId={route.bidId} />;
    case 'rate':
      return <RateJob jobId={route.jobId} />;
    case 'jobs':
      return <ArtisanJobs tab={route.tab} key={route.tab} />;
    case 'quote':
      return <QuoteForm jobId={route.jobId} />;
    case 'applied':
      return <Applied jobId={route.jobId} />;
    case 'verify':
      return <Verify />;
    case 'profileEdit':
      return <ProfileEdit />;
    case 'orders':
      return <Orders tab={route.tab} key={route.tab} />;
    case 'order':
      return <OrderDetail jobId={route.jobId} />;
    case 'supply':
      return <RepRequests tab={route.tab} key={route.tab} />;
    case 'vendors':
      return <VendorRecords />;
    case 'vendor':
      return <VendorProfile id={route.id} />;
    case 'feed':
      return <Feed />;
    case 'composer':
      return <Composer />;
    case 'comments':
      return <Comments postId={route.postId} />;
    case 'wallet':
      return <Wallet />;
    case 'alerts':
      return <Alerts />;
    case 'terms':
      return <Terms />;
    case 'deleteAccount':
      return <DeleteAccount />;
    case 'shareLink':
      return <ShareLink />;
    case 'buyMaterials':
      return user.role === 'client' ? <BuyMaterials vendorId={route.vendorId} postId={route.postId} item={route.item} /> : <Projects />;
    case 'me':
      return <Me />;
    case 'support':
      return <SupportHome />;
    case 'ticket':
      return <TicketChat ticketId={route.ticketId} key={route.ticketId} />;
  }
}

/** On the scheduled day the app pops up the job so the artisan can tap Work started. */
function StartDayPopup() {
  const { go, dispatch, route } = useApp();
  const jobs = useStartDayJobs();
  const [dismissed, setDismissed] = useState<string[]>([]);
  const j = jobs.find((x) => !dismissed.includes(x.id));
  if (!j || (route.name === 'job' && route.jobId === j.id)) return null;
  const close = () => setDismissed([...dismissed, j.id]);
  return (
    <div className="modal-back" role="dialog" aria-modal="true" aria-labelledby="sd-title">
      <div className="modal">
        <span className="success-ic sm">
          <Icon name="cal" size={30} />
        </span>
        <h2 id="sd-title">Today is your start day</h2>
        <p className="sub">
          <b>{j.title}</b>
          <br />
          {dayLabel(j.scheduledDay!)} · {j.addr}
          <br />
          {j.supply || j.deliveredMaterials.length ? "The materials are at the client's home." : 'No materials needed.'}
        </p>
        <button
          className="btn primary"
          onClick={() => {
            if (dispatch({ type: 'startWork', jobId: j.id }, 'The client has been told you started.')) go({ name: 'job', jobId: j.id });
            close();
          }}
        >
          Work started
        </button>
        <button
          className="btn secondary mt8"
          onClick={() => {
            close();
            go({ name: 'job', jobId: j.id });
          }}
        >
          View job
        </button>
        <button className="link small mt10" onClick={close}>
          Not yet
        </button>
      </div>
    </div>
  );
}

export function App() {
  const { user, route, toastMsg, online, env } = useApp();
  return (
    <div className="shell">
      <div className="app">
        {!online && <OfflineBanner />}
        {env !== 'local' && env !== 'production' && <div className="env-badge">{env.toUpperCase()}</div>}
        <main className="content" key={user?.id ?? 'out'}>
          {!user ? <AuthFlow /> : !online && NEEDS_NETWORK.includes(route.name) ? <Offline /> : <Screen route={route} user={user} />}
        </main>
        {user && online && <HelpButton />}
        {user && <BottomNav />}
        {user?.role === 'artisan' && online && <StartDayPopup />}
        <div className={'toast' + (toastMsg ? ' show' : '')} role="status" aria-live="polite">
          {toastMsg}
        </div>
      </div>
    </div>
  );
}
