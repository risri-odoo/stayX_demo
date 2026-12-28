import { createHmac } from 'node:crypto';
import { Injectable, Logger, type OnModuleDestroy } from '@nestjs/common';
import type { orders } from '@stayx/database';

type Order = typeof orders.$inferSelect;

/** The body POSTed to the guest app when a guest-channel order changes status. */
export interface GuestOrderStatusEvent {
  eventId: string;
  type: 'order.status_changed';
  propertyId: string;
  posOrderId: string;
  orderNumber: string;
  transactionId: string;
  requestReference: string | null;
  status: string;
  occurredAt: string;
}

export interface GuestChannelNotifierOptions {
  url?: string;
  secret?: string;
  fetchImpl?: typeof fetch;
  /** Delays before each retry, in ms. */
  retryDelaysMs?: number[];
  timeoutMs?: number;
}

/** sha256=<hex HMAC-SHA256 of the exact body>, the same format HAIP and StayX use. */
export function signBody(body: string, secret: string): string {
  return `sha256=${createHmac('sha256', secret).update(body).digest('hex')}`;
}

export function statusEventFor(order: Order): GuestOrderStatusEvent | null {
  if (order.source !== 'guest_channel' || !order.externalRef) return null;
  return {
    eventId: `${order.id}:${order.status}`,
    type: 'order.status_changed',
    propertyId: order.propertyId,
    posOrderId: order.id,
    orderNumber: order.orderNumber,
    transactionId: order.externalRef,
    requestReference: order.externalRequestRef ?? null,
    status: order.status,
    occurredAt: (order.updatedAt ?? new Date()).toISOString(),
  };
}

/**
 * Tells the StayX guest app when a guest-channel order moves (accepted, preparing, ready,
 * delivered, cancelled), so the guest sees it live. Signed webhook (GUEST_CHANNEL_WEBHOOK_URL,
 * GUEST_CHANNEL_WEBHOOK_SECRET). Best effort with a few retries, never blocks the kitchen:
 * StayX deduplicates by eventId and ignores steps backwards.
 */
@Injectable()
export class GuestChannelNotifier implements OnModuleDestroy {
  private readonly logger = new Logger(GuestChannelNotifier.name);
  private readonly url: string;
  private readonly secret: string;
  private readonly fetchImpl: typeof fetch;
  private readonly retryDelaysMs: number[];
  private readonly timeoutMs: number;
  private readonly timers = new Set<NodeJS.Timeout>();
  private warnedUnconfigured = false;

  constructor(options?: GuestChannelNotifierOptions) {
    this.url = (options?.url ?? process.env.GUEST_CHANNEL_WEBHOOK_URL ?? '').trim();
    this.secret = (options?.secret ?? process.env.GUEST_CHANNEL_WEBHOOK_SECRET ?? '').trim();
    this.fetchImpl = options?.fetchImpl ?? fetch;
    this.retryDelaysMs = options?.retryDelaysMs ?? [2_000, 10_000, 30_000];
    this.timeoutMs = options?.timeoutMs ?? 5_000;
  }

  get configured(): boolean {
    return Boolean(this.url && this.secret);
  }

  /** Fire and forget. */
  statusChanged(order: Order): void {
    const event = statusEventFor(order);
    if (!event) return;
    if (!this.configured) {
      if (!this.warnedUnconfigured) {
        this.logger.warn('Guest-channel webhook not configured (GUEST_CHANNEL_WEBHOOK_URL/SECRET): the guest app gets no status updates');
        this.warnedUnconfigured = true;
      }
      return;
    }
    void this.deliver(event, 0);
  }

  /** Resolves true when StayX accepted the event. Exposed for tests. */
  async deliver(event: GuestOrderStatusEvent, attempt: number): Promise<boolean> {
    const body = JSON.stringify(event);
    let retry = false;
    try {
      const res = await this.fetchImpl(this.url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-POS-Event-Id': event.eventId, 'X-POS-Signature': signBody(body, this.secret) },
        body,
        signal: AbortSignal.timeout(this.timeoutMs),
        redirect: 'error',
      });
      if (res.ok) return true;
      retry = res.status >= 500 || res.status === 429 || res.status === 408;
      this.logger.warn(`Guest app answered HTTP ${res.status} for ${event.orderNumber} → ${event.status}${retry ? '' : ' (not retried)'}`);
    } catch (error) {
      retry = true;
      this.logger.warn(`Could not reach the guest app for ${event.orderNumber} → ${event.status}: ${(error as Error)?.message ?? error}`);
    }
    const delay = this.retryDelaysMs[attempt];
    if (retry && delay !== undefined) {
      const timer = setTimeout(() => {
        this.timers.delete(timer);
        void this.deliver(event, attempt + 1);
      }, delay);
      timer.unref?.();
      this.timers.add(timer);
    } else if (retry) {
      this.logger.error(`Gave up telling the guest app ${event.orderNumber} → ${event.status} after ${attempt + 1} attempts`);
    }
    return false;
  }

  onModuleDestroy(): void {
    for (const t of this.timers) clearTimeout(t);
    this.timers.clear();
  }
}
