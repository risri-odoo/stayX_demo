/**
 * Guest dining orders ⇄ the StayX POS (Step 4 of the StayX integration).
 *
 * Out: a new DINING_ORDER ticket is sent to the POS guest channel as a Placed order (shown on
 *   the kitchen display and POS Recent orders). The POS order id is stored on the ticket
 *   (pos_order_id). A failed send is retried by a sweeper; a refused one is recorded on the
 *   ticket and not retried.
 * In: the POS sends signed status webhooks (/api/v1/webhooks/pos); they move the ticket so
 *   the guest app updates live:
 *     accepted → STAFF_ASSIGNED · preparing / ready → IN_PROGRESS (milestone) ·
 *     delivered → COMPLETED · cancelled → cancelled
 * StayX never posts the folio charge itself: the POS does, on delivery.
 */
import { prisma } from '../../database/prisma.js';
import { env } from '../../config/env.js';
import { logger } from '../../utils/logger.js';
import { verifyHmacSha256Signature } from '../../utils/crypto.js';
import { emitEvent, receptionRoom, sessionRoom, SOCKET_EVENTS } from '../../events/eventBus.js';
import { serializeTicket } from '../../services/ticketService.js';
import { posAdapter as defaultAdapter, type PosAdapter, type PosSubmitOrderInput } from './PosAdapter.js';

const SWEEP_INTERVAL_MS = 30_000;
/** Older unsent orders are left alone (a guest wouldn't expect them any more). */
const SWEEP_MAX_AGE_MS = 2 * 60 * 60 * 1000;

const ticketInclude = {
  items: true,
  events: { orderBy: { createdAt: 'asc' as const } },
  rating: true,
  room: { select: { roomNumber: true } },
};

type Customizations = {
  spiceLevel?: string | null;
  portion?: string | null;
  addOns?: Array<{ name?: string }>;
};

/** Portion, spice, add-ons and the guest's note, as one kitchen line note. */
export function lineNote(customizations: unknown, specialInstructions?: string | null): string | null {
  const c = (customizations ?? {}) as Customizations;
  const parts: string[] = [];
  if (c.portion && c.portion !== 'Regular') parts.push(c.portion);
  if (c.spiceLevel) parts.push(c.spiceLevel);
  for (const a of c.addOns ?? []) if (a?.name) parts.push(`+ ${a.name}`);
  if (specialInstructions?.trim()) parts.push(`Note: ${specialInstructions.trim()}`);
  return parts.length ? parts.join(' · ') : null;
}

/** Where each POS status puts the ticket, and how far along that is (never move back). */
const POS_STATUS_MAP: Record<string, { status: string; rank: number; milestone?: string; eventType: string }> = {
  accepted: { status: 'STAFF_ASSIGNED', rank: 1, eventType: 'TICKET_ACCEPTED' },
  preparing: { status: 'IN_PROGRESS', rank: 2, milestone: 'PREPARING', eventType: 'TICKET_PROGRESS' },
  ready: { status: 'IN_PROGRESS', rank: 3, milestone: 'READY', eventType: 'TICKET_PROGRESS' },
  delivered: { status: 'COMPLETED', rank: 4, eventType: 'TICKET_COMPLETED' },
};

function currentRank(ticket: { status: string; events: Array<{ details: unknown; eventType: string }> }): number {
  if (ticket.status === 'COMPLETED') return 4;
  if (ticket.status === 'IN_PROGRESS') {
    const ready = ticket.events.some((e) => (e.details as { milestone?: string } | null)?.milestone === 'READY');
    return ready ? 3 : 2;
  }
  if (ticket.status === 'STAFF_ASSIGNED') return 1;
  return 0;
}

export interface PosWebhookInput {
  rawBody: Buffer;
  signatureHeader?: string;
  eventIdHeader?: string;
  parsedBody: Record<string, unknown>;
}

export class PosOrderSync {
  private timer: NodeJS.Timeout | null = null;
  private sweeping = false;

  constructor(private readonly adapter: PosAdapter = defaultAdapter) {}

  get enabled(): boolean {
    return this.adapter.enabled;
  }

  /** Send a dining ticket to the POS. Safe to call twice: the POS is idempotent on transactionId. */
  async submitTicket(ticketId: string): Promise<void> {
    if (!this.adapter.enabled) return;
    const ticket = await prisma.ticket.findUnique({
      where: { id: ticketId },
      include: { items: true, room: { select: { roomNumber: true } }, reservation: true },
    });
    if (!ticket || ticket.recordType !== 'DINING_ORDER' || ticket.posOrderId || ticket.cancelledAtUtc) return;

    const input: PosSubmitOrderInput = {
      hotelId: ticket.hotelId,
      propertyId: ticket.propertyId,
      ticketId: ticket.id,
      transactionId: ticket.transactionId,
      requestReference: ticket.requestReference,
      roomNumber: ticket.room.roomNumber,
      reservationId: ticket.reservation.externalReservationId,
      guestName: ticket.guestName,
      paymentMethod: ticket.paymentMethod,
      notes: [ticket.preferredTimeLabel, ticket.guestNotes].filter(Boolean).join(' · ') || null,
      currency: ticket.currency,
      items: ticket.items.map((i) => ({
        code: i.code,
        name: i.name,
        quantity: i.quantity,
        unitPrice: Number(i.unitPrice),
        notes: lineNote(i.customizationsJson, i.specialInstructions),
      })),
      subtotal: Number(ticket.subtotal),
      taxTotal: Number(ticket.taxTotal),
      serviceCharge: Number(ticket.serviceCharge),
      grandTotal: Number(ticket.grandTotal),
      isDemo: ticket.isDemo,
    };

    const result = await this.adapter.submitOrder(input);
    if (result.status === 'SUBMITTED' && result.posOrderId) {
      await prisma.$transaction([
        prisma.ticket.update({ where: { id: ticket.id }, data: { posOrderId: result.posOrderId } }),
        prisma.ticketEvent.create({
          data: {
            ticketId: ticket.id,
            eventType: 'POS_ORDER_CREATED',
            actorType: 'SYSTEM',
            actorName: 'POS',
            details: { posOrderId: result.posOrderId, posOrderNumber: result.posOrderNumber ?? null },
          },
        }),
      ]);
      logger.info('Dining order sent to POS', { ticket: ticket.requestReference, posOrder: result.posOrderNumber });
    } else if (result.status === 'REJECTED' || result.status === 'SKIPPED_DEMO') {
      await prisma.ticketEvent.create({
        data: {
          ticketId: ticket.id,
          eventType: result.status === 'REJECTED' ? 'POS_ORDER_REJECTED' : 'POS_ORDER_SKIPPED',
          actorType: 'SYSTEM',
          actorName: 'POS',
          details: { message: result.message ?? null },
        },
      });
      logger.warn('POS did not take the dining order', { ticket: ticket.requestReference, status: result.status, message: result.message });
    } else {
      logger.warn('Could not send the dining order to POS; will retry', { ticket: ticket.requestReference, message: result.message });
    }
  }

  /** Fire and forget, for the request that created the ticket. */
  submitSoon(ticketId: string): void {
    if (!this.adapter.enabled) return;
    this.submitTicket(ticketId).catch((error) =>
      logger.error('POS submit failed', { ticketId, error: (error as Error).message }),
    );
  }

  /** Cancel in the POS before StayX cancels. TOO_LATE: the kitchen already accepted it. */
  async cancelInPos(ticket: { propertyId: string; transactionId: string; posOrderId: string | null; recordType: string }) {
    if (!this.adapter.enabled || ticket.recordType !== 'DINING_ORDER' || !ticket.posOrderId || !this.adapter.cancelOrder) {
      return { status: 'DISABLED' as const };
    }
    return this.adapter.cancelOrder({ propertyId: ticket.propertyId, transactionId: ticket.transactionId });
  }

  async sweep(): Promise<void> {
    if (!this.adapter.enabled || this.sweeping) return;
    this.sweeping = true;
    try {
      const unsent = await prisma.ticket.findMany({
        where: {
          recordType: 'DINING_ORDER',
          posOrderId: null,
          cancelledAtUtc: null,
          status: 'PENDING',
          createdAt: { gt: new Date(Date.now() - SWEEP_MAX_AGE_MS), lt: new Date(Date.now() - 5_000) },
          events: { none: { eventType: { in: ['POS_ORDER_REJECTED', 'POS_ORDER_SKIPPED'] } } },
        },
        select: { id: true },
        take: 20,
      });
      for (const t of unsent) await this.submitTicket(t.id);
    } catch (error) {
      logger.error('POS sweep failed', { error: (error as Error).message });
    } finally {
      this.sweeping = false;
    }
  }

  start(): void {
    if (!this.adapter.enabled || this.timer) return;
    this.timer = setInterval(() => void this.sweep(), SWEEP_INTERVAL_MS);
    this.timer.unref?.();
    logger.info('POS order sync started', { provider: this.adapter.providerName });
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  /** A signed status webhook from the POS. */
  async handleWebhook(input: PosWebhookInput): Promise<{ statusCode: number; body: Record<string, unknown> }> {
    const secret = env.pos.webhookSecret;
    if (!secret) return { statusCode: 503, body: { success: false, error: { code: 'POS_WEBHOOK_NOT_CONFIGURED' } } };
    if (!verifyHmacSha256Signature(input.rawBody, input.signatureHeader, secret)) {
      return { statusCode: 401, body: { success: false, error: { code: 'INVALID_SIGNATURE' } } };
    }
    const body = input.parsedBody;
    const eventId = String(input.eventIdHeader || body.eventId || '');
    const transactionId = String(body.transactionId ?? '');
    const posStatus = String(body.status ?? '');
    if (!eventId || !transactionId || !posStatus) {
      return { statusCode: 400, body: { success: false, error: { code: 'MISSING_FIELDS' } } };
    }

    const seen = await prisma.webhookEvent.findUnique({ where: { provider_eventId: { provider: 'stayx-pos', eventId } } });
    if (seen) return { statusCode: 200, body: { success: true, duplicate: true } };

    const ticket = await prisma.ticket.findUnique({ where: { transactionId }, include: { events: true } });
    if (!ticket) return { statusCode: 404, body: { success: false, error: { code: 'TICKET_NOT_FOUND' } } };
    if (body.propertyId && body.propertyId !== ticket.propertyId) {
      return { statusCode: 404, body: { success: false, error: { code: 'TICKET_NOT_FOUND' } } };
    }

    const now = new Date();
    const posOrderNumber = typeof body.orderNumber === 'string' ? body.orderNumber : null;
    const target = POS_STATUS_MAP[posStatus];
    let changed = false;

    await prisma.$transaction(async (tx) => {
      await tx.webhookEvent.create({
        data: { provider: 'stayx-pos', eventId, eventType: `order.${posStatus}`, payloadJson: body as object },
      });
      const base = !ticket.posOrderId && typeof body.posOrderId === 'string' ? { posOrderId: body.posOrderId } : {};

      if (posStatus === 'cancelled') {
        if (ticket.cancelledAtUtc) return;
        await tx.ticket.update({ where: { id: ticket.id }, data: { ...base, cancelledAtUtc: now } });
        await tx.ticketEvent.create({
          data: {
            ticketId: ticket.id,
            eventType: 'TICKET_CANCELLED',
            fromStatus: ticket.status,
            toStatus: ticket.status,
            actorType: 'STAFF',
            actorName: 'Kitchen',
            details: { cancelledBy: 'POS', posOrderNumber },
          },
        });
        changed = true;
        return;
      }
      if (!target || ticket.cancelledAtUtc || target.rank <= currentRank(ticket)) return;

      const data: Record<string, unknown> = { ...base, status: target.status };
      if (target.rank >= 1) {
        data.acceptedAtUtc = ticket.acceptedAtUtc ?? now;
        data.assignedStaffName = ticket.assignedStaffName ?? 'Kitchen';
      }
      if (target.rank >= 2) data.startedAtUtc = ticket.startedAtUtc ?? now;
      if (target.rank === 4) {
        data.completedAtUtc = now;
        // Charge to room: the POS posts it to the HAIP folio (incl. GST and service charge), so
        // StayX's HaipSyncService never does. Pay at delivery: collected at the door, no folio.
        if (ticket.billable) {
          data.billingStatus = ticket.paymentMethod === 'CHARGE_TO_ROOM' ? 'POSTED_VIA_POS' : 'COLLECT_ON_DELIVERY';
        }
      }
      await tx.ticket.update({ where: { id: ticket.id }, data });
      await tx.ticketEvent.create({
        data: {
          ticketId: ticket.id,
          eventType: target.eventType,
          fromStatus: ticket.status,
          toStatus: target.status,
          actorType: 'STAFF',
          actorName: 'Kitchen',
          details: { posStatus, posOrderNumber, ...(target.milestone ? { milestone: target.milestone } : {}) },
        },
      });
      changed = true;
    });

    if (changed) {
      const full = await prisma.ticket.findUniqueOrThrow({ where: { id: ticket.id }, include: ticketInclude });
      const socketEvent =
        posStatus === 'accepted'
          ? SOCKET_EVENTS.TICKET_ACCEPTED
          : posStatus === 'delivered'
            ? SOCKET_EVENTS.TICKET_COMPLETED
            : SOCKET_EVENTS.TICKET_UPDATED;
      emitEvent([sessionRoom(ticket.guestSessionId), receptionRoom(ticket.hotelId)], socketEvent, serializeTicket(full));
    }
    return { statusCode: 200, body: { success: true, applied: changed } };
  }
}

export const posOrderSync = new PosOrderSync();
