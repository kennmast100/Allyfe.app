/**
 * The few Paystack endpoints Allyfe uses. Amounts here are in kobo (₦1 = 100 kobo), as Paystack expects.
 * https://paystack.com/docs/api/
 */
export class PaystackError extends Error {
  constructor(
    message: string,
    /** HTTP status from Paystack, or 0 when Paystack could not be reached. */
    readonly status: number,
  ) {
    super(message);
  }
}

export type PaystackTransaction = { status: string; reference: string; amount: number; currency: string; paid_at?: string | null };
export type PaystackTransfer = { status: string; reference: string; transfer_code?: string };
export type PaystackBank = { name: string; code: string; active?: boolean };

export interface PaystackApi {
  /** Starts a checkout. Returns the page the client pays on. */
  initialize(p: { email: string; amountKobo: number; reference: string; callbackUrl: string; metadata: Record<string, unknown> }): Promise<{ authorizationUrl: string }>;
  verify(reference: string): Promise<PaystackTransaction>;
  /** The account name the bank holds for this number. */
  resolveAccount(accountNumber: string, bankCode: string): Promise<{ accountName: string }>;
  createRecipient(p: { name: string; accountNumber: string; bankCode: string }): Promise<{ recipientCode: string }>;
  transfer(p: { amountKobo: number; recipient: string; reference: string; reason: string }): Promise<PaystackTransfer>;
  /** Refunds all of a payment, or `amountKobo` of it. */
  refund(p: { transaction: string; amountKobo?: number }): Promise<{ status: string }>;
  banks(): Promise<PaystackBank[]>;
}

export function paystackApi(secretKey: string, opts: { baseUrl?: string; fetch?: typeof fetch } = {}): PaystackApi {
  const base = opts.baseUrl ?? 'https://api.paystack.co';
  const f = opts.fetch ?? fetch;

  async function call<T>(method: 'GET' | 'POST', path: string, body?: unknown): Promise<T> {
    let r: Response;
    try {
      r = await f(base + path, {
        method,
        headers: { authorization: `Bearer ${secretKey}`, 'content-type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(20_000),
      });
    } catch {
      throw new PaystackError('Paystack could not be reached.', 0);
    }
    const json = (await r.json().catch(() => ({}))) as { status?: boolean; message?: string; data?: T };
    if (!r.ok || json.status === false) throw new PaystackError(json.message || `Paystack error ${r.status}`, r.status || 500);
    return json.data as T;
  }

  return {
    async initialize(p) {
      const d = await call<{ authorization_url: string }>('POST', '/transaction/initialize', {
        email: p.email,
        amount: p.amountKobo,
        currency: 'NGN',
        reference: p.reference,
        callback_url: p.callbackUrl,
        metadata: p.metadata,
      });
      return { authorizationUrl: d.authorization_url };
    },
    verify: (reference) => call<PaystackTransaction>('GET', `/transaction/verify/${encodeURIComponent(reference)}`),
    async resolveAccount(accountNumber, bankCode) {
      const d = await call<{ account_name: string }>('GET', `/bank/resolve?account_number=${encodeURIComponent(accountNumber)}&bank_code=${encodeURIComponent(bankCode)}`);
      return { accountName: d.account_name };
    },
    async createRecipient(p) {
      const d = await call<{ recipient_code: string }>('POST', '/transferrecipient', { type: 'nuban', name: p.name, account_number: p.accountNumber, bank_code: p.bankCode, currency: 'NGN' });
      return { recipientCode: d.recipient_code };
    },
    transfer: (p) => call<PaystackTransfer>('POST', '/transfer', { source: 'balance', amount: p.amountKobo, recipient: p.recipient, reference: p.reference, reason: p.reason, currency: 'NGN' }),
    refund: (p) => call<{ status: string }>('POST', '/refund', { transaction: p.transaction, ...(p.amountKobo ? { amount: p.amountKobo } : {}) }),
    banks: () => call<PaystackBank[]>('GET', '/bank?country=nigeria&currency=NGN&perPage=100'),
  };
}

/** Paystack bank codes for the banks people can pick in the app (rules.ts BANKS). */
export const BANK_CODES: Record<string, string> = {
  'Access Bank': '044',
  Ecobank: '050',
  'Fidelity Bank': '070',
  'First Bank': '011',
  FCMB: '214',
  GTBank: '058',
  Kuda: '50211',
  Moniepoint: '50515',
  Opay: '999992',
  PalmPay: '999991',
  'Polaris Bank': '076',
  'Stanbic IBTC': '221',
  'Sterling Bank': '232',
  UBA: '033',
  'Union Bank': '032',
  'Wema Bank': '035',
  'Zenith Bank': '057',
};
