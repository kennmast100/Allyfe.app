export type Role = 'client' | 'artisan' | 'vendor' | 'rep' | 'supervisor' | 'admin';
export type Tier = 'Basic' | 'Pro' | 'Premium';
/** The job roles: home services, then lifestyle essentials. A job's category is the role it needs. */
export type Category =
  | 'Plumber'
  | 'Woodworker'
  | 'Electrician'
  | 'Painter'
  | 'Tiler'
  | 'POP Installer'
  | 'Welder'
  | 'Aluminium Fabricator'
  | 'Glass Installer'
  | 'Cleaner'
  | 'AC Technician'
  | 'Builder'
  // Lifestyle essentials
  | 'Dry Cleaner'
  | 'Barber'
  | 'Hairdresser'
  | 'Nail Technician'
  | 'Makeup Artist'
  | 'Tailor'
  | 'Massage Therapist';
export type City = 'Port Harcourt' | 'Lagos' | 'Abuja' | 'Aba';

export type AvatarSpec = {
  bg: string;
  skin: string;
  hair: 'short' | 'long' | 'wrap' | 'hat';
  shirt: string;
  vest?: boolean;
  /** A real profile photo (data URL). When set it replaces the illustration. */
  photo?: ImageRef;
};

/** A built-in illustration key, or a data: URL from a real upload (photo or video). */
export type ImageRef = string;

export type VerificationStatus = 'none' | 'partial' | 'review' | 'verified';
export type Verification = {
  status: VerificationStatus;
  files: Record<string, ImageRef>;
  /** When the documents were last sent for review. */
  submittedAt?: number;
  /** The last review, by an Allyfe admin. `redo`: the photos they asked to be taken again. */
  review?: { outcome: 'approved' | 'rejected'; note: string; by: string; at: number; redo?: string[] };
};

export type BaseUser = {
  id: string;
  role: Role;
  name: string;
  phone: string;
  avatar: AvatarSpec;
  area: string;
  city: City;
  /**
   * Where Allyfe sends this person's money: the payment provider's transfer recipient (Paystack
   * `recipient_code`), created at sign-up after the bank confirmed the account name. Never sent to anyone else.
   * People without one can't be paid until an admin sorts out their bank details.
   */
  /** Where payouts go. `provider: 'paystack'` means the bank confirmed the account and Paystack holds a real transfer recipient. */
  payoutTo?: { recipient: string; accountName: string; provider?: 'paystack' };
  /** When the person deleted their account. Their personal details are wiped; job and payment records stay for the law. */
  deletedAt?: number;
};
export type Client = BaseUser & { role: 'client'; bank: string };

export type Apprentice = { id: string; name: string; phone: string; photo: ImageRef; addedAt: number };
export type Artisan = BaseUser & {
  role: 'artisan';
  trade: string;
  categories: Category[];
  /** Average of per-job stars (each job is the mean of two 1–5 answers, so halves are possible). */
  rating: number;
  ratingCount: number;
  jobsDone: number;
  years: number;
  bio: string;
  work: ImageRef[];
  bank: string;
  verification: Verification;
  /** An individual, or a construction team working under one account. */
  kind: 'individual' | 'team';
  teamName?: string;
  teamMembers: string[];
  apprentices: Apprentice[];
  /** Specialisations within their main job role, e.g. "Kitchen cabinets". */
  specialisations: string[];
  /** Artisans this one trained under. Filled in by the server, which keeps apprentices' numbers private. */
  mentors?: string[];
};
/** Market vendor: supplies the materials in an accepted quotation and delivers them to the client. */
export type Vendor = BaseUser & { role: 'vendor'; bank: string; verification: Verification; market: string; ownerName: string; categories: Category[] };

/** Bank details collected at sign-up. Only the masked form is kept on the profile. */
export type BankDetails = {
  bankName: string;
  accountNumber: string;
  accountName: string;
  /** Set only by the server, from the bank's own records (Paystack account lookup). Anything a phone sends here is removed. */
  verified?: { accountName: string; recipient?: string };
};
/**
 * Allyfe market representative: the only link between clients and vendors. Rated by clients after each job.
 * Representatives sign up as artisans; an admin then switches the account. `formerArtisan` keeps the artisan
 * profile so the admin can switch it back.
 */
export type Rep = BaseUser & { role: 'rep'; bank: string; markets: string[]; rating: number; ratingCount: number; formerArtisan?: Artisan };
/**
 * Allyfe supervisor: an experienced artisan an admin promoted to inspect Premium jobs in their city before the
 * client pays. Keeps their trade and experience on the profile; `formerArtisan` lets the admin switch them back.
 */
export type Supervisor = BaseUser & {
  role: 'supervisor';
  bank: string;
  trade: string;
  categories: Category[];
  years: number;
  /** Inspections finished: approved or sent back for fixing. */
  inspections: number;
  since: number;
  formerArtisan?: Artisan;
};
/** Allyfe staff who settle disputes, such as the visit fee on a job marked not as described. Created by Allyfe, never by sign-up. */
export type Admin = BaseUser & { role: 'admin'; bank: string };
export type User = Client | Artisan | Vendor | Rep | Supervisor | Admin;

/**
 * One line of an artisan's quotation: a catalogue item or a custom item.
 * Artisans give the quantity and spec only; market vendors price materials, so `unitPrice` is 0 on a quote
 * and only filled in on delivered materials (what was actually paid).
 */
export type QuoteLine = { key: string; name: string; unit: string; unitPrice: number; qty: number; spec?: string };

export type BidStatus = 'pending' | 'accepted' | 'declined';
export type Bid = {
  id: string;
  artisanId: string;
  lines: QuoteLine[];
  serviceFee: number;
  day: string;
  /** The artisan is busy on all the client's days and suggests `day` instead. Accepting the bid books that day. */
  newDay?: boolean;
  /** The client asks for this day instead. The artisan agrees, suggests another day, or keeps theirs. */
  askedDay?: string;
  message: string;
  /** How many days the work takes from the start day (older quotations may not have it). */
  days?: number;
  status: BidStatus;
  at: number;
};

/* ---------------- Allyfe Supply: procurement ---------------- */

/** One material line of a procurement request, tracked independently from sourcing to delivery. */
export type SupplyLine = {
  id: string;
  key: string;
  name: string;
  unit: string;
  /** What the artisan specified (brand, size, colour, finish…). */
  spec: string;
  qty: number;
  /** Quantity received and accepted by the client so far. */
  delivered: number;
};

/** A vendor's offer for some or all lines. `substitute` is set when they offer something other than the spec. */
export type OfferItem = { lineId: string; qty: number; unitPrice: number; substitute?: string };
export type SupplyOffer = {
  id: string;
  vendorId: string;
  items: OfferItem[];
  /** Materials-only orders: the vendor delivers and prices it. On job supply Allyfe delivers, so it is 0. */
  deliveryFee: number;
  deliveryDays: number;
  note: string;
  status: 'active' | 'withdrawn';
  at: number;
};

export type Allocation = { lineId: string; vendorId: string; offerId: string; qty: number; unitPrice: number; substitute?: string };

/** The representative's recommended allocation, waiting for approvals. */
export type SupplyPlan = {
  kind: 'single' | 'combined';
  allocations: Allocation[];
  materials: number;
  delivery: number;
  total: number;
  /** What the client pays now: plan total plus any service fee not yet held, minus money Allyfe already holds for this job. */
  due: number;
  substitutions: number;
  /** Allyfe's service fee on this payment (5% Basic/Pro, 7% Premium); included in `due`. */
  allyfeFee: number;
  /** Substitutes need the artisan to confirm they are technically suitable before the client is asked to pay. */
  needsArtisan: boolean;
  recommendedAt: number;
  artisanOkAt?: number;
  /** When the client approved and paid; purchase orders go out at the same moment. */
  clientOkAt?: number;
  /** The client approved a substitute themselves instead of waiting for the artisan. */
  clientOverrode?: boolean;
};

export type POLine = { lineId: string; name: string; unit: string; qty: number; unitPrice: number; substitute?: string; confirmed?: number; received?: number };
export type POStatus = 'issued' | 'confirmed' | 'declined' | 'dispatched' | 'received' | 'refused' | 'cancelled';
export type PurchaseOrder = {
  id: string;
  ref: string;
  vendorId: string;
  lines: POLine[];
  deliveryFee: number;
  status: POStatus;
  waybill?: string;
  paid?: number;
  /** When Allyfe's rider picked it up: the client has AUTO_RELEASE_HOURS from here to confirm or refuse. */
  dispatchedAt?: number;
  /** Set when the client refuses the delivery; Allyfe returns the goods to the vendor, who confirms receipt. */
  refusal?: { reason: string; note: string; at: number; pickedUpAt?: number };
  at: number;
};

export type SupplyStatus = 'sourcing' | 'approval' | 'ordering' | 'delivering' | 'complete' | 'cancelled';
/** The procurement request: the central record of Allyfe Supply for one job. */
export type Supply = {
  id: string;
  ref: string;
  repId?: string;
  lines: SupplyLine[];
  offers: SupplyOffer[];
  plan?: SupplyPlan;
  orders: PurchaseOrder[];
  status: SupplyStatus;
  /** Savings returned to the client when every line is delivered. */
  refunded?: number;
  /** Delivery the client has paid for: Allyfe's representative arranges pickup from vendors and delivery to site. */
  deliveryHeld?: number;
  /** Two lines of communication: client ↔ representative ('client') and representative ↔ each vendor (thread = vendor id). Clients and vendors never message each other. */
  messages: SupplyMessage[];
  /** The client's review of how smoothly the representative handled the supply; used for the rep's appraisal. */
  repRating?: { stars: number; text: string; at: number };
  at: number;
};

export type SupplyMessage = { id: string; thread: string; from: string; text: string; at: number };

export type JobStatus =
  | 'open' // collecting bids
  | 'awarded' // bid accepted and paid; waiting for a vendor
  | 'materials_on_the_way'
  | 'ready' // materials at the client's home; artisan starts on the scheduled day
  | 'in_progress'
  | 'supervisor_check' // Premium only
  | 'awaiting_client' // artisan finished; client must confirm
  | 'completed'
  | 'not_as_described'
  | 'no_show' // artisan didn't come; client chooses refund or another artisan
  | 'refunded'
  | 'disputed'
  | 'cancelled';

/**
 * One line of a job's activity. `views` gives the client or the artisan a different wording
 * (or null to hide the line from them), so each person only sees what concerns them.
 */
export type HistoryEntry = { label: string; by: string; at: number; views?: { client?: string | null; artisan?: string | null } };
export type JobRating = { work: number; attitude: number; stars: number; text: string; at: number };

export type Job = {
  id: string;
  ref: string;
  clientId: string;
  city: City;
  title: string;
  desc: string;
  addr: string;
  category: Category;
  tier: Tier;
  /** Days the client can host the work. Each is at least 24 hours after posting. */
  preferredDays: string[];
  media: ImageRef[];
  /** The client explains the job in a voice note (recorded on the phone). */
  voiceNote?: string;
  status: JobStatus;
  bids: Bid[];
  invitedArtisanId?: string;
  artisanId?: string;
  acceptedBidId?: string;
  scheduledDay?: string;
  serviceFee?: number;
  /** Money Allyfe is holding for this job right now. */
  /** When the job last reached "awaiting client" (work finished or supervisor approved): starts the auto-release clock. */
  awaitingSince?: number;
  escrow: number;
  /** Allyfe Supply procurement request, created when the client accepts a quotation with materials. */
  supply?: Supply;
  /**
   * A materials-only order: the client buys materials with no artisan. Vendors anywhere in Nigeria price it,
   * delivery included. `withRep`: an Allyfe representative compares the offers and sends the best one;
   * otherwise the client compares and buys directly. `vendorId`: asked of one vendor only (from their post).
   */
  materials?: { withRep: boolean; vendorId?: string; postId?: string };
  /** Optional specialisation within the job role, e.g. "Kitchen cabinets". */
  specialisation?: string;
  /** Everything vendors have already delivered to the client for this job. */
  deliveredMaterials: QuoteLine[];
  /** Artisans who didn't show up; they can't bid on this job again. */
  noShows: { artisanId: string; at: number }[];
  /** Allyfe's service fee the client has paid on this job, held until Job done (refunded with any refund). */
  clientFee?: number;
  /**
   * Set when the artisan marks the job not as described. The 10% visit fee stays held by Allyfe
   * until an admin decides: release it to the artisan, or return it to the client.
   */
  /** A concern the client raised, and the admin's decision on it. `from`: the status the job was in. */
  dispute?: {
    reason: string;
    from: JobStatus;
    at: number;
    decided?: { outcome: 'artisan' | 'client' | 'split' | 'resume'; artisan: number; clientRefund: number; note: string; by: string; at: number };
  };
  misdescribed?: { fee: number; at: number; decided?: { outcome: 'artisan' | 'client'; note: string; by: string; at: number } };
  /** The job's exact location from the client's phone (GPS), shared with the hired artisan and the representative. */
  geo?: GeoPoint;
  /**
   * Premium jobs: the Allyfe supervisor's inspections, newest last. `fix` sends the work back to the artisan
   * with the supervisor's note; `approved` lets the client pay.
   */
  /** The Allyfe supervisor an admin assigned to inspect this Premium job. Without one, every supervisor in the city is alerted. */
  supervisorId?: string;
  inspections?: { supervisorId: string; outcome: 'approved' | 'fix'; note: string; at: number }[];
  history: HistoryEntry[];
  rating?: JobRating;
  createdAt: number;
};

/** A point from the phone's GPS. `accuracy` is in metres. */
export type GeoPoint = { lat: number; lng: number; accuracy: number; at: number };

export type Comment = { id: string; authorId: string; text: string; at: number };
/** A vendor's post can advertise an item in stock. */
export type StockItem = { name: string; price: number; unit: string };
export type Post = {
  id: string;
  authorId: string;
  /** The first photo or video (kept for older posts and previews). */
  image: ImageRef;
  /** Every photo or video in the post, in order (up to 10). Older posts have only `image`. */
  media?: ImageRef[];
  /** Two photos shown with a slider: `media[0]` before the work, `media[1]` after. */
  beforeAfter?: boolean;
  /** Where the work was done or the shop is, e.g. "GRA Phase 2". */
  place?: string;
  text: string;
  likes: string[];
  comments: Comment[];
  at: number;
  stock?: StockItem;
};

export type TxnKind = 'in' | 'out' | 'hold';

/**
 * Money leaving Allyfe: a payout to a provider's bank account (vendor, artisan, representative, supervisor)
 * or a refund to the card or account the client paid with. Allyfe keeps no balances for anyone: money is
 * held only for a job, then sent out through the payment provider (Paystack Transfers / Refunds).
 */
export type PayoutStatus = 'processing' | 'sent' | 'failed';
export type Payout = {
  id: string;
  ref: string;
  kind: 'payout' | 'refund';
  userId: string;
  amount: number;
  label: string;
  jobId?: string;
  /** Where it goes, as the person sees it: "GTBank •••• 4471", or "the card or account you paid with". */
  to: string;
  status: PayoutStatus;
  /** Tries so far; failed payouts are retried by an admin once the problem is fixed. */
  attempts: number;
  reason?: string;
  at: number;
  sentAt?: number;
  /** The provider's reference for this attempt (Paystack transfer or refund), once it has been sent to them. */
  providerRef?: string;
};

/**
 * A payment a client made through Paystack. The action it pays for (accepting a quotation, approving materials)
 * is applied only once Paystack confirms the exact amount was paid.
 */
export type Charge = {
  ref: string;
  userId: string;
  jobId?: string;
  /** Naira. */
  amount: number;
  /** The paying action, kept until the payment is confirmed. */
  action: { type: string; [k: string]: unknown };
  nonce: string;
  status: 'pending' | 'paid' | 'refunded';
  at: number;
  paidAt?: number;
  /** Naira refunded so far (full refund when the action could no longer be applied, or refunds later). */
  refunded?: number;
  note?: string;
};
export type Txn = { id: string; label: string; amount: number; kind: TxnKind; at: number };

export type Alert = { id: string; text: string; at: number; read: boolean; jobId?: string; ticketId?: string };

/** What a support conversation is about. */
export type SupportTopic = 'payment' | 'job' | 'artisan' | 'materials' | 'account' | 'other';
/** One message in a support chat. `from` is the user's id, an admin's id, or 'bot' for Allyfe's automatic replies. */
export type SupportMessage = { id: string; from: string; text: string; at: number };
/** A complaint or question to Allyfe: a chat between one user and Allyfe's admins. */
export type SupportTicket = {
  id: string;
  ref: string;
  userId: string;
  topic: SupportTopic;
  /** The job it is about, if any. */
  jobId?: string;
  status: 'open' | 'resolved';
  messages: SupportMessage[];
  at: number;
  resolvedAt?: number;
};

export type AppState = {
  version: number;
  sessionUserId: string | null;
  users: Record<string, User>;
  jobs: Job[];
  posts: Post[];
  /**
   * Only Allyfe's own revenue account ('allyfe'). People have no balances: they are paid out to their bank
   * (see `payouts`). Older saved data may still hold small balances, which can be paid out from the Payments screen.
   */
  wallets: Record<string, number>;
  txns: Record<string, Txn[]>;
  alerts: Record<string, Alert[]>;
  favourites: Record<string, string[]>;
  /** Posts each person saved for later. Private: everyone sees only their own. */
  saved?: Record<string, string[]>;
  /** Support chats. Optional so data saved before support existed still loads. */
  tickets?: SupportTicket[];
  /** Every payout and refund, newest first. Optional so older saved data still loads. */
  payouts?: Payout[];
  /** Card and bank-transfer payments taken through Paystack. Server and admins only. */
  charges?: Charge[];
  /** The backup this data was restored from (so a restart doesn't restore it again). Server only. */
  restoredFrom?: string;
  seq: number;
};
