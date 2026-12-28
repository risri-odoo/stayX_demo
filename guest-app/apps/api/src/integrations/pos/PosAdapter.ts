/**
 * Independent POS Adapter interface.
 * StayX does NOT assume HAIP exposes a complete restaurant POS API simply
 * because it manages products and folios.
 *
 * Providers:
 * - 'none' (default): NoopPosAdapter, nothing is sent.
 * - 'stayx-pos': StayXPosAdapter, the StayX POS guest channel
 *   (POST /guest-channel/orders, machine to machine, OAuth2 client credentials).
 */
import { env } from '../../config/env.js';

export interface PosOrderItem {
  code: string;
  name: string;
  quantity: number;
  unitPrice: number;
  modifiers?: string[];
  notes?: string | null;
}

export interface PosSubmitOrderInput {
  hotelId: string;
  propertyId: string;
  ticketId: string;
  /** StayX ticket transactionId: the POS idempotency key. */
  transactionId?: string;
  requestReference: string;
  roomNumber: string;
  /** HAIP reservation id and guest name ("David P."), re-checked by the POS. */
  reservationId?: string;
  guestName?: string;
  paymentMethod?: string;
  notes?: string | null;
  currency: string;
  items: PosOrderItem[];
  subtotal: number;
  taxTotal: number;
  serviceCharge: number;
  grandTotal: number;
  isDemo: boolean;
}

export interface PosSubmitOrderResult {
  submitted: boolean;
  posOrderId?: string;
  posOrderNumber?: string;
  /** FAILED: worth retrying (POS down, 5xx). REJECTED: the POS refused it (4xx); don't retry. */
  status: 'DISABLED' | 'SKIPPED_DEMO' | 'SUBMITTED' | 'FAILED' | 'REJECTED';
  message?: string;
}

export interface PosCancelResult {
  status: 'CANCELLED' | 'TOO_LATE' | 'DISABLED' | 'FAILED';
  message?: string;
}

export interface PosAdapter {
  readonly providerName: string;
  readonly enabled: boolean;
  submitOrder(input: PosSubmitOrderInput): Promise<PosSubmitOrderResult>;
  cancelOrder?(input: { propertyId: string; transactionId: string }): Promise<PosCancelResult>;
  getOrderStatus(posOrderId: string): Promise<{ status: string } | null>;
}

export class NoopPosAdapter implements PosAdapter {
  readonly providerName = 'none';
  readonly enabled = false;

  async submitOrder(input: PosSubmitOrderInput): Promise<PosSubmitOrderResult> {
    if (input.isDemo) {
      return { submitted: false, status: 'SKIPPED_DEMO', message: 'Demo orders are not sent to POS' };
    }
    return {
      submitted: false,
      status: 'DISABLED',
      message: 'POS integration is disabled (POS_ENABLED=false). Confirm POS API contract before enabling.',
    };
  }

  async getOrderStatus(_posOrderId: string): Promise<{ status: string } | null> {
    return null;
  }
}

/** Guest-app payment methods → the POS's. */
export function posPaymentMethod(method: string | undefined): 'charge_to_room' | 'pay_at_delivery' {
  return method === 'CHARGE_TO_ROOM' ? 'charge_to_room' : 'pay_at_delivery';
}

const money = (n: number) => (Math.round(n * 100) / 100).toFixed(2);

export interface StayXPosAdapterOptions {
  baseUrl: string;
  tokenUrl: string;
  clientId: string;
  clientSecret: string;
  sendDemoOrders?: boolean;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

/** The StayX POS guest channel. */
export class StayXPosAdapter implements PosAdapter {
  readonly providerName = 'stayx-pos';
  readonly enabled = true;
  private token: { value: string; expiresAt: number } | null = null;
  private readonly fetchImpl: typeof fetch;

  constructor(private readonly options: StayXPosAdapterOptions) {
    this.fetchImpl = options.fetchImpl ?? fetch;
  }

  private async accessToken(force = false): Promise<string> {
    if (!force && this.token && this.token.expiresAt - 30_000 > Date.now()) return this.token.value;
    const res = await this.fetchImpl(this.options.tokenUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'client_credentials',
        client_id: this.options.clientId,
        client_secret: this.options.clientSecret,
      }).toString(),
      signal: AbortSignal.timeout(this.options.timeoutMs ?? 10_000),
    });
    if (!res.ok) throw new Error(`POS token endpoint answered HTTP ${res.status}`);
    const body = (await res.json()) as { access_token?: string; expires_in?: number };
    if (!body.access_token) throw new Error('POS token endpoint returned no access_token');
    this.token = { value: body.access_token, expiresAt: Date.now() + (body.expires_in ?? 60) * 1000 };
    return this.token.value;
  }

  private async post(path: string, payload: unknown): Promise<{ status: number; body: any }> {
    for (let attempt = 1; ; attempt++) {
      const res = await this.fetchImpl(`${this.options.baseUrl.replace(/\/$/, '')}${path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await this.accessToken(attempt > 1)}` },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(this.options.timeoutMs ?? 10_000),
      });
      if (res.status === 401 && attempt === 1) continue;
      let body: any = null;
      try {
        body = await res.json();
      } catch {
        body = null;
      }
      return { status: res.status, body };
    }
  }

  async submitOrder(input: PosSubmitOrderInput): Promise<PosSubmitOrderResult> {
    if (input.isDemo && !this.options.sendDemoOrders) {
      return { submitted: false, status: 'SKIPPED_DEMO', message: 'Demo orders are not sent to POS (POS_SEND_DEMO_ORDERS=false)' };
    }
    if (!input.transactionId || !input.reservationId || !input.guestName) {
      return { submitted: false, status: 'REJECTED', message: 'Missing transactionId, reservation or guest name' };
    }
    const payload = {
      propertyId: input.propertyId,
      transactionId: input.transactionId,
      requestReference: input.requestReference,
      roomNumber: input.roomNumber,
      reservationId: input.reservationId,
      guestName: input.guestName,
      paymentMethod: posPaymentMethod(input.paymentMethod),
      currencyCode: input.currency,
      subtotal: money(input.subtotal),
      ...(input.notes ? { notes: input.notes.slice(0, 1000) } : {}),
      items: input.items.map((i) => ({
        code: i.code,
        name: i.name,
        quantity: i.quantity,
        unitPrice: money(i.unitPrice),
        ...(i.notes ? { notes: i.notes.slice(0, 500) } : {}),
      })),
    };
    try {
      const { status, body } = await this.post('/guest-channel/orders', payload);
      if (status === 200 || status === 201) {
        return { submitted: true, status: 'SUBMITTED', posOrderId: body?.id, posOrderNumber: body?.orderNumber };
      }
      const message = `POS answered HTTP ${status}: ${String(body?.message ?? '').slice(0, 300)}`;
      const retryable = status >= 500 || status === 429 || status === 408;
      return { submitted: false, status: retryable ? 'FAILED' : 'REJECTED', message };
    } catch (error) {
      return { submitted: false, status: 'FAILED', message: (error as Error).message };
    }
  }

  async cancelOrder(input: { propertyId: string; transactionId: string }): Promise<PosCancelResult> {
    try {
      const { status, body } = await this.post(`/guest-channel/orders/${encodeURIComponent(input.transactionId)}/cancel`, {
        propertyId: input.propertyId,
      });
      if (status === 200) return { status: 'CANCELLED' };
      if (status === 409) return { status: 'TOO_LATE', message: String(body?.message ?? '') };
      if (status === 404) return { status: 'CANCELLED', message: 'not in the POS' };
      return { status: 'FAILED', message: `POS answered HTTP ${status}` };
    } catch (error) {
      return { status: 'FAILED', message: (error as Error).message };
    }
  }

  async getOrderStatus(_posOrderId: string): Promise<{ status: string } | null> {
    return null; // Status arrives by webhook (/api/v1/webhooks/pos).
  }
}

export function createPosAdapter(): PosAdapter {
  const p = env.pos;
  if (p.enabled && p.provider === 'stayx-pos' && p.baseUrl && p.tokenUrl && p.clientId && p.clientSecret) {
    return new StayXPosAdapter({
      baseUrl: p.baseUrl,
      tokenUrl: p.tokenUrl,
      clientId: p.clientId,
      clientSecret: p.clientSecret,
      sendDemoOrders: p.sendDemoOrders,
      timeoutMs: p.timeoutMs,
    });
  }
  return new NoopPosAdapter();
}

export const posAdapter = createPosAdapter();
