import type { z } from 'zod';
import {
  type createTicketSchema,
  type TicketStatus,
} from '@stayx/shared';
import { Prisma } from '@prisma/client';
import { prisma } from '../database/prisma.js';
import { env } from '../config/env.js';
import { Errors } from '../utils/errors.js';
import { generateRequestReference } from '../utils/crypto.js';
import type { AuthenticatedGuestContext } from '../middleware/guestAuth.js';
import {
  departmentRoom,
  emitEvent,
  receptionRoom,
  sessionRoom,
  SOCKET_EVENTS,
} from '../events/eventBus.js';
import { excelSyncService } from '../integrations/excel/ExcelSyncService.js';
import { haipSyncService } from '../integrations/haip/HaipSyncService.js';
import { posOrderSync } from '../integrations/pos/PosOrderSync.js';
import { haipServiceRequestSync } from '../integrations/haip/HaipServiceRequestSync.js';

export type CreateTicketInput = z.infer<typeof createTicketSchema>;

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function serializeTicket(ticket: {
  id: string;
  transactionId: string;
  requestReference: string;
  recordType: string;
  category: string;
  subcategory: string | null;
  requestCode: string | null;
  serviceCode: string | null;
  department: string;
  title: string;
  description: string | null;
  guestNotes: string | null;
  priority: string;
  status: string;
  preferredTimeLabel: string | null;
  requestedForAtUtc: Date | null;
  permissionToEnter: boolean;
  attachmentUrlsJson: unknown;
  itemCount: number;
  currency: string;
  subtotal: Prisma.Decimal;
  discountTotal: Prisma.Decimal;
  taxTotal: Prisma.Decimal;
  serviceCharge: Prisma.Decimal;
  grandTotal: Prisma.Decimal;
  paymentMethod: string;
  paymentStatus: string;
  billable: boolean;
  billingStatus: string;
  assignedStaffName: string | null;
  acceptedAtUtc: Date | null;
  startedAtUtc: Date | null;
  completedAtUtc: Date | null;
  cancelledAtUtc: Date | null;
  slaDueAtUtc: Date;
  slaBreached: boolean;
  escalatedAtUtc: Date | null;
  receptionNotified: boolean;
  createdAt: Date;
  updatedAt: Date;
  room?: { roomNumber: string };
  items?: Array<{
    id: string;
    code: string;
    name: string;
    quantity: number;
    unitPrice: Prisma.Decimal;
    lineTotal: Prisma.Decimal;
    customizationsJson: unknown;
    specialInstructions: string | null;
  }>;
  events?: Array<{
    id: string;
    eventType: string;
    fromStatus: string | null;
    toStatus: string | null;
    actorType: string;
    actorName: string | null;
    details: unknown;
    createdAt: Date;
  }>;
  rating?: {
    id: string;
    value: number;
    comment: string | null;
    createdAt: Date;
  } | null;
}) {
  return {
    id: ticket.id,
    transactionId: ticket.transactionId,
    requestReference: ticket.requestReference,
    recordType: ticket.recordType,
    category: ticket.category,
    subcategory: ticket.subcategory,
    requestCode: ticket.requestCode,
    serviceCode: ticket.serviceCode,
    department: ticket.department,
    title: ticket.title,
    description: ticket.description,
    guestNotes: ticket.guestNotes,
    priority: ticket.priority,
    status: ticket.status as TicketStatus,
    roomNumber: ticket.room?.roomNumber,
    preferredTimeLabel: ticket.preferredTimeLabel,
    requestedForAtUtc: ticket.requestedForAtUtc?.toISOString() ?? null,
    permissionToEnter: ticket.permissionToEnter,
    attachmentUrls: (ticket.attachmentUrlsJson as string[]) ?? [],
    itemCount: ticket.itemCount,
    currency: ticket.currency,
    subtotal: Number(ticket.subtotal),
    discountTotal: Number(ticket.discountTotal),
    taxTotal: Number(ticket.taxTotal),
    serviceCharge: Number(ticket.serviceCharge),
    grandTotal: Number(ticket.grandTotal),
    paymentMethod: ticket.paymentMethod,
    paymentStatus: ticket.paymentStatus,
    billable: ticket.billable,
    billingStatus: ticket.billingStatus,
    assignedStaffName: ticket.assignedStaffName,
    acceptedAtUtc: ticket.acceptedAtUtc?.toISOString() ?? null,
    startedAtUtc: ticket.startedAtUtc?.toISOString() ?? null,
    completedAtUtc: ticket.completedAtUtc?.toISOString() ?? null,
    cancelledAtUtc: ticket.cancelledAtUtc?.toISOString() ?? null,
    slaDueAtUtc: ticket.slaDueAtUtc.toISOString(),
    slaBreached: ticket.slaBreached,
    escalatedAtUtc: ticket.escalatedAtUtc?.toISOString() ?? null,
    receptionNotified: ticket.receptionNotified,
    createdAt: ticket.createdAt.toISOString(),
    updatedAt: ticket.updatedAt.toISOString(),
    items: ticket.items?.map((i) => ({
      id: i.id,
      code: i.code,
      name: i.name,
      quantity: i.quantity,
      unitPrice: Number(i.unitPrice),
      lineTotal: Number(i.lineTotal),
      customizations: i.customizationsJson,
      specialInstructions: i.specialInstructions,
    })),
    events: ticket.events?.map((e) => ({
      id: e.id,
      eventType: e.eventType,
      fromStatus: e.fromStatus,
      toStatus: e.toStatus,
      actorType: e.actorType,
      actorName: e.actorName,
      details: e.details,
      createdAt: e.createdAt.toISOString(),
    })),
    rating: ticket.rating
      ? {
          id: ticket.rating.id,
          value: ticket.rating.value,
          comment: ticket.rating.comment,
          createdAt: ticket.rating.createdAt.toISOString(),
        }
      : null,
  };
}

export class TicketService {
  async createTicket(guest: AuthenticatedGuestContext, input: CreateTicketInput) {
    // 1. Idempotency check (prevent duplicate submissions)
    const existing = await prisma.ticket.findUnique({
      where: {
        guestSessionId_idempotencyKey: {
          guestSessionId: guest.sessionId,
          idempotencyKey: input.idempotencyKey,
        },
      },
      include: { items: true, events: true, rating: true, room: { select: { roomNumber: true } } },
    });
    if (existing) {
      return { ticket: serializeTicket(existing), duplicate: true };
    }

    const hotel = await prisma.hotel.findUnique({ where: { id: guest.hotelId } });
    if (!hotel) throw Errors.notFound('HOTEL_NOT_FOUND', 'Hotel configuration not found');

    const slaDueAtUtc = new Date(Date.now() + (hotel.slaAcceptanceSeconds || env.slaAcceptanceSeconds) * 1000);

    let createdTicketId = '';
    let ticketDepartment = 'RECEPTION';

    if (input.type === 'DINING_ORDER') {
      // Validate payment method availability (never fabricate unsupported payments)
      if (input.paymentMethod === 'UPI' && !env.payments.upiEnabled) {
        throw Errors.unprocessable(
          'PAYMENT_METHOD_UNAVAILABLE',
          'UPI payments are not yet configured for this hotel. Please choose Charge to Room or Pay at Delivery.',
        );
      }
      if (input.paymentMethod === 'CARD' && !env.payments.cardEnabled) {
        throw Errors.unprocessable(
          'PAYMENT_METHOD_UNAVAILABLE',
          'Card payments are not yet configured for this hotel. Please choose Charge to Room or Pay at Delivery.',
        );
      }
      if (input.paymentMethod === 'CHARGE_TO_ROOM' && !env.payments.chargeToRoomEnabled) {
        throw Errors.unprocessable('PAYMENT_METHOD_UNAVAILABLE', 'Charge to Room is disabled.');
      }
      if (input.paymentMethod === 'PAY_AT_DELIVERY' && !env.payments.payAtDeliveryEnabled) {
        throw Errors.unprocessable('PAYMENT_METHOD_UNAVAILABLE', 'Pay at Delivery is disabled.');
      }

      // Server-authoritative pricing from PostgreSQL
      const itemIds = input.items.map((i) => i.menuItemId);
      const dbItems = await prisma.menuItem.findMany({
        where: { id: { in: itemIds }, hotelId: guest.hotelId, isAvailable: true },
        include: { addOns: true },
      });
      const dbMap = new Map(dbItems.map((i) => [i.id, i]));

      let subtotal = 0;
      let totalQty = 0;
      const ticketItemsData: Prisma.TicketItemCreateWithoutTicketInput[] = [];

      for (const reqItem of input.items) {
        const dbItem = dbMap.get(reqItem.menuItemId);
        if (!dbItem) {
          throw Errors.badRequest('MENU_ITEM_UNAVAILABLE', 'One or more selected menu items are unavailable.');
        }

        let unitPrice = Number(dbItem.price);
        const portions = (dbItem.portions as Array<{ label: string; delta: number }>) || [];
        const selectedPortion = portions.find((p) => p.label === reqItem.portion);
        if (selectedPortion) unitPrice += Number(selectedPortion.delta || 0);

        const selectedAddOns: Array<{ code: string; name: string; priceDelta: number }> = [];
        if (reqItem.addOnIds?.length) {
          for (const addOnId of reqItem.addOnIds) {
            const addOn = dbItem.addOns.find((a) => a.id === addOnId && a.isAvailable);
            if (addOn) {
              const delta = Number(addOn.priceDelta);
              unitPrice += delta;
              selectedAddOns.push({ code: addOn.code, name: addOn.name, priceDelta: delta });
            }
          }
        }

        const lineTotal = round2(unitPrice * reqItem.quantity);
        subtotal += lineTotal;
        totalQty += reqItem.quantity;

        ticketItemsData.push({
          itemRefId: dbItem.id,
          code: dbItem.code,
          name: dbItem.name,
          quantity: reqItem.quantity,
          unitPrice: round2(unitPrice),
          lineTotal,
          customizationsJson: {
            spiceLevel: reqItem.spiceLevel ?? null,
            portion: reqItem.portion ?? null,
            addOns: selectedAddOns,
          },
          specialInstructions: reqItem.specialInstructions ?? null,
        });
      }

      subtotal = round2(subtotal);
      const discountTotal = 0;
      const taxTotal = round2(subtotal * (hotel.gstRatePercent / 100));
      const serviceCharge = round2(subtotal * (hotel.serviceChargePercent / 100));
      const grandTotal = round2(subtotal - discountTotal + taxTotal + serviceCharge);

      const preferredTimeLabel =
        input.deliveryMode === 'ASAP'
          ? 'As Soon As Possible'
          : `${input.scheduledDate || 'Scheduled'} · ${input.scheduledSlot || ''}`.trim();

      const requestReference = generateRequestReference('ORD');
      ticketDepartment = 'DINING';

      const created = await prisma.$transaction(async (tx) => {
        const ticket = await tx.ticket.create({
          data: {
            requestReference,
            idempotencyKey: input.idempotencyKey,
            hotelId: guest.hotelId,
            roomId: guest.roomId,
            reservationId: guest.reservationId,
            guestSessionId: guest.sessionId,
            propertyId: guest.propertyId,
            guestId: guest.guestId,
            guestName: guest.guestName,
            guestLanguage: guest.language,
            recordType: 'DINING_ORDER',
            category: 'IN_ROOM_DINING',
            subcategory: input.deliveryMode,
            requestCode: 'DINING_ORDER',
            department: 'DINING',
            title: `Dining order · ${totalQty} item${totalQty === 1 ? '' : 's'}`,
            description: ticketItemsData.map((i) => `${i.name} ×${i.quantity}`).join(', '),
            guestNotes: input.guestNotes ?? null,
            priority: 'NORMAL',
            status: 'PENDING',
            preferredTimeLabel,
            itemCount: totalQty,
            currency: hotel.currency,
            subtotal,
            discountTotal,
            taxTotal,
            serviceCharge,
            grandTotal,
            paymentMethod: input.paymentMethod,
            paymentStatus:
              input.paymentMethod === 'CHARGE_TO_ROOM' ? 'CHARGE_TO_ROOM_PENDING' : 'PENDING',
            billable: true,
            billingStatus: 'PENDING_COMPLETION',
            slaDueAtUtc,
            receptionNotified: true,
            requestPayloadJson: input as unknown as Prisma.InputJsonValue,
            isDemo: guest.isDemo,
            items: { create: ticketItemsData },
            events: {
              create: {
                eventType: 'TICKET_CREATED',
                toStatus: 'PENDING',
                actorType: 'GUEST',
                actorId: guest.guestId,
                actorName: guest.guestName,
                details: { deliveryMode: input.deliveryMode, grandTotal },
              },
            },
          },
        });

        await tx.billingRecord.create({
          data: {
            ticketId: ticket.id,
            hotelId: guest.hotelId,
            propertyId: guest.propertyId,
            currency: hotel.currency,
            subtotal,
            discountTotal,
            taxTotal,
            serviceCharge,
            grandTotal,
            paymentMethod: input.paymentMethod,
            billingStatus: 'PENDING_COMPLETION',
            isDemo: guest.isDemo,
          },
        });

        await excelSyncService.enqueueTicketSync(ticket.id, 'CREATE', 'TICKET_CREATED', tx);
        return ticket;
      });
      createdTicketId = created.id;
    } else if (input.type === 'SERVICE_REQUEST') {
      const serviceItem = input.serviceItemId
        ? await prisma.serviceItem.findFirst({
            where: { id: input.serviceItemId, hotelId: guest.hotelId, isAvailable: true },
          })
        : await prisma.serviceItem.findFirst({
            where: { code: input.serviceCode, hotelId: guest.hotelId, isAvailable: true },
          });

      const resolvedTitle =
        input.title || serviceItem?.name || input.serviceCode.replace(/_/g, ' ');
      const unitPrice = serviceItem?.billable ? Number(serviceItem.unitPrice) : 0;
      const subtotal = round2(unitPrice * input.quantity);
      const isBillable = Boolean(serviceItem?.billable && subtotal > 0);
      const requestReference = generateRequestReference('HK');
      ticketDepartment = serviceItem?.department || 'HOUSEKEEPING';

      const created = await prisma.$transaction(async (tx) => {
        const ticket = await tx.ticket.create({
          data: {
            requestReference,
            idempotencyKey: input.idempotencyKey,
            hotelId: guest.hotelId,
            roomId: guest.roomId,
            reservationId: guest.reservationId,
            guestSessionId: guest.sessionId,
            propertyId: guest.propertyId,
            guestId: guest.guestId,
            guestName: guest.guestName,
            guestLanguage: guest.language,
            recordType: 'SERVICE_REQUEST',
            category: 'HOUSEKEEPING',
            subcategory: input.subcategory,
            requestCode: input.serviceCode,
            serviceCode: input.serviceCode,
            department: ticketDepartment,
            title: `${resolvedTitle} · ${input.preferredTimeLabel === 'As Soon As Possible' ? 'ASAP' : input.preferredTimeLabel}`,
            description: input.quantity > 1 ? `${resolvedTitle} ×${input.quantity}` : resolvedTitle,
            guestNotes: input.guestNotes ?? null,
            priority: 'NORMAL',
            status: 'PENDING',
            requestedForAtUtc: input.requestedForAtUtc ? new Date(input.requestedForAtUtc) : null,
            preferredTimeLabel: input.preferredTimeLabel,
            permissionToEnter: input.permissionToEnter,
            itemCount: input.quantity,
            currency: hotel.currency,
            subtotal,
            grandTotal: subtotal,
            paymentMethod: isBillable ? 'CHARGE_TO_ROOM' : 'NONE',
            paymentStatus: isBillable ? 'CHARGE_TO_ROOM_PENDING' : 'NOT_APPLICABLE',
            billable: isBillable,
            billingStatus: isBillable ? 'PENDING_COMPLETION' : 'NOT_BILLABLE',
            slaDueAtUtc,
            receptionNotified: true,
            requestPayloadJson: input as unknown as Prisma.InputJsonValue,
            isDemo: guest.isDemo,
            items: {
              create: {
                itemRefId: serviceItem?.id ?? null,
                code: input.serviceCode,
                name: resolvedTitle,
                quantity: input.quantity,
                unitPrice,
                lineTotal: subtotal,
                specialInstructions: input.guestNotes ?? null,
              },
            },
            events: {
              create: {
                eventType: 'TICKET_CREATED',
                toStatus: 'PENDING',
                actorType: 'GUEST',
                actorId: guest.guestId,
                actorName: guest.guestName,
                details: {
                  subcategory: input.subcategory,
                  serviceCode: input.serviceCode,
                  quantity: input.quantity,
                  permissionToEnter: input.permissionToEnter,
                },
              },
            },
          },
        });

        await excelSyncService.enqueueTicketSync(ticket.id, 'CREATE', 'TICKET_CREATED', tx);
        return ticket;
      });
      createdTicketId = created.id;
    } else if (input.type === 'MAINTENANCE_REQUEST') {
      const requestReference = generateRequestReference('MT');
      ticketDepartment = 'MAINTENANCE';

      const created = await prisma.$transaction(async (tx) => {
        const ticket = await tx.ticket.create({
          data: {
            requestReference,
            idempotencyKey: input.idempotencyKey,
            hotelId: guest.hotelId,
            roomId: guest.roomId,
            reservationId: guest.reservationId,
            guestSessionId: guest.sessionId,
            propertyId: guest.propertyId,
            guestId: guest.guestId,
            guestName: guest.guestName,
            guestLanguage: guest.language,
            recordType: 'MAINTENANCE_REQUEST',
            category: 'MAINTENANCE',
            subcategory: input.subcategory,
            requestCode: input.requestCode,
            serviceCode: input.requestCode,
            department: 'MAINTENANCE',
            title: `${input.title} · ${input.priority[0] + input.priority.slice(1).toLowerCase()}`,
            description: input.description || input.title,
            priority: input.priority,
            status: 'PENDING',
            preferredTimeLabel: input.preferredTimeLabel,
            permissionToEnter: input.permissionToEnter,
            attachmentUrlsJson: input.attachmentUrls,
            itemCount: 1,
            currency: hotel.currency,
            slaDueAtUtc,
            receptionNotified: true,
            requestPayloadJson: input as unknown as Prisma.InputJsonValue,
            isDemo: guest.isDemo,
            events: {
              create: {
                eventType: 'TICKET_CREATED',
                toStatus: 'PENDING',
                actorType: 'GUEST',
                actorId: guest.guestId,
                actorName: guest.guestName,
                details: {
                  subcategory: input.subcategory,
                  requestCode: input.requestCode,
                  priority: input.priority,
                  attachmentCount: input.attachmentUrls.length,
                },
              },
            },
          },
        });

        await excelSyncService.enqueueTicketSync(ticket.id, 'CREATE', 'TICKET_CREATED', tx);
        return ticket;
      });
      createdTicketId = created.id;
    } else {
      // EMERGENCY_INCIDENT
      const requestReference = generateRequestReference('INC');
      ticketDepartment = 'RECEPTION';

      const created = await prisma.$transaction(async (tx) => {
        const ticket = await tx.ticket.create({
          data: {
            requestReference,
            idempotencyKey: input.idempotencyKey,
            hotelId: guest.hotelId,
            roomId: guest.roomId,
            reservationId: guest.reservationId,
            guestSessionId: guest.sessionId,
            propertyId: guest.propertyId,
            guestId: guest.guestId,
            guestName: guest.guestName,
            guestLanguage: guest.language,
            recordType: 'EMERGENCY_INCIDENT',
            category: 'EMERGENCY',
            subcategory: input.requestCode,
            requestCode: input.requestCode,
            serviceCode: input.requestCode,
            department: 'RECEPTION',
            title: input.title,
            description: input.description || input.title,
            priority: 'CRITICAL',
            status: 'PENDING',
            itemCount: 1,
            currency: hotel.currency,
            slaDueAtUtc: new Date(Date.now() + 30 * 1000),
            receptionNotified: true,
            requestPayloadJson: input as unknown as Prisma.InputJsonValue,
            isDemo: guest.isDemo,
            events: {
              create: {
                eventType: 'TICKET_CREATED',
                toStatus: 'PENDING',
                actorType: 'GUEST',
                actorId: guest.guestId,
                actorName: guest.guestName,
                details: {
                  emergencyCategory: input.requestCode,
                  note: 'Alert dispatched to Hotel Reception. External emergency services are not automatically contacted.',
                },
              },
            },
          },
        });

        await excelSyncService.enqueueTicketSync(ticket.id, 'CREATE', 'TICKET_CREATED', tx);
        return ticket;
      });
      createdTicketId = created.id;
    }

    const fullTicket = await prisma.ticket.findUniqueOrThrow({
      where: { id: createdTicketId },
      include: {
        items: true,
        events: { orderBy: { createdAt: 'asc' } },
        rating: true,
        room: { select: { roomNumber: true } },
      },
    });

    const serialized = serializeTicket(fullTicket);

    emitEvent(
      [
        sessionRoom(guest.sessionId),
        departmentRoom(guest.hotelId, ticketDepartment),
        receptionRoom(guest.hotelId),
      ],
      SOCKET_EVENTS.TICKET_CREATED,
      serialized,
    );

    // Dining orders go to the POS kitchen (not awaited: the guest gets their confirmation now).
    if (input.type === 'DINING_ORDER') posOrderSync.submitSoon(createdTicketId);
    else haipServiceRequestSync.submitSoon(createdTicketId);

    return { ticket: serialized, duplicate: false };
  }

  async listGuestTickets(guest: AuthenticatedGuestContext, filterCategory?: string) {
    const where: Prisma.TicketWhereInput = {
      guestSessionId: guest.sessionId,
      hotelId: guest.hotelId,
    };

    if (filterCategory && filterCategory.toUpperCase() !== 'ALL') {
      const f = filterCategory.toUpperCase();
      if (f === 'DINING') where.department = 'DINING';
      else if (f === 'HOUSEKEEPING') where.department = 'HOUSEKEEPING';
      else if (f === 'MAINTENANCE') where.department = 'MAINTENANCE';
      else if (f === 'EMERGENCY') where.department = 'RECEPTION';
    }

    const tickets = await prisma.ticket.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      include: {
        items: true,
        events: { orderBy: { createdAt: 'asc' } },
        rating: true,
        room: { select: { roomNumber: true } },
      },
    });

    return tickets.map(serializeTicket);
  }

  async getGuestTicket(guest: AuthenticatedGuestContext, ticketId: string) {
    const ticket = await prisma.ticket.findFirst({
      where: {
        id: ticketId,
        guestSessionId: guest.sessionId,
        hotelId: guest.hotelId,
      },
      include: {
        items: true,
        events: { orderBy: { createdAt: 'asc' } },
        rating: true,
        room: { select: { roomNumber: true } },
      },
    });
    if (!ticket) {
      throw Errors.notFound('TICKET_NOT_FOUND', 'Request not found.');
    }
    return serializeTicket(ticket);
  }

  async cancelGuestTicket(guest: AuthenticatedGuestContext, ticketId: string) {
    // A dining order already in the POS is cancelled there first; once the kitchen has
    // accepted it, the guest can't cancel from the app.
    const inPos = await prisma.ticket.findFirst({
      where: { id: ticketId, guestSessionId: guest.sessionId, hotelId: guest.hotelId, cancelledAtUtc: null },
      select: { propertyId: true, transactionId: true, posOrderId: true, recordType: true },
    });
    if (inPos) {
      const pos = await posOrderSync.cancelInPos(inPos);
      if (pos.status === 'TOO_LATE') {
        throw Errors.unprocessable(
          'CANNOT_CANCEL_ACKNOWLEDGED',
          'The kitchen has already accepted this order and it can no longer be cancelled. Please contact Reception.',
        );
      }
      if (pos.status === 'FAILED') {
        throw Errors.conflict('POS_UNAVAILABLE', 'We could not reach the kitchen to cancel this order. Please try again or contact Reception.');
      }
    }
    const now = new Date();
    const updated = await prisma.$transaction(async (tx) => {
      const ticket = await tx.ticket.findFirst({
        where: {
          id: ticketId,
          guestSessionId: guest.sessionId,
          hotelId: guest.hotelId,
        },
      });
      if (!ticket) throw Errors.notFound('TICKET_NOT_FOUND', 'Request not found.');
      if (ticket.cancelledAtUtc) throw Errors.conflict('ALREADY_CANCELLED', 'Request is already cancelled.');
      if (ticket.status !== 'PENDING') {
        throw Errors.unprocessable(
          'CANNOT_CANCEL_ACKNOWLEDGED',
          'This request has already been acknowledged by staff and cannot be cancelled. Please contact Reception.',
        );
      }

      const res = await tx.ticket.updateMany({
        where: { id: ticketId, status: 'PENDING', cancelledAtUtc: null },
        data: { cancelledAtUtc: now },
      });
      if (res.count !== 1) {
        throw Errors.conflict('STATE_CHANGED', 'Request status changed; please refresh.');
      }

      await tx.ticketEvent.create({
        data: {
          ticketId: ticket.id,
          eventType: 'TICKET_CANCELLED',
          fromStatus: ticket.status,
          toStatus: ticket.status,
          actorType: 'GUEST',
          actorId: guest.guestId,
          actorName: guest.guestName,
          details: { cancelledBy: 'GUEST' },
        },
      });

      await excelSyncService.enqueueTicketSync(ticket.id, 'UPDATE', 'TICKET_CANCELLED', tx);

      return tx.ticket.findUniqueOrThrow({
        where: { id: ticket.id },
        include: {
          items: true,
          events: { orderBy: { createdAt: 'asc' } },
          rating: true,
          room: { select: { roomNumber: true } },
        },
      });
    });

    // Housekeeping, maintenance or emergency: cancel the HAIP service request too.
    await haipServiceRequestSync.cancelInHaip(updated);

    const serialized = serializeTicket(updated);
    emitEvent(
      [
        sessionRoom(guest.sessionId),
        departmentRoom(guest.hotelId, updated.department),
        receptionRoom(guest.hotelId),
      ],
      SOCKET_EVENTS.TICKET_UPDATED,
      serialized,
    );
    return serialized;
  }

  async submitRating(
    guest: AuthenticatedGuestContext,
    ticketId: string,
    value: number,
    comment?: string,
  ) {
    const ticket = await prisma.ticket.findFirst({
      where: {
        id: ticketId,
        guestSessionId: guest.sessionId,
        hotelId: guest.hotelId,
      },
      include: { rating: true },
    });
    if (!ticket) throw Errors.notFound('TICKET_NOT_FOUND', 'Request not found.');
    if (ticket.status !== 'COMPLETED') {
      throw Errors.unprocessable('TICKET_NOT_COMPLETED', 'Only completed requests can be rated.');
    }
    if (ticket.rating) {
      throw Errors.conflict('ALREADY_RATED', 'This request has already been rated.');
    }

    const rating = await prisma.$transaction(async (tx) => {
      const created = await tx.rating.create({
        data: {
          ticketId: ticket.id,
          hotelId: guest.hotelId,
          guestSessionId: guest.sessionId,
          value,
          comment: comment?.trim() || null,
          flaggedLow: value <= 2,
        },
      });

      await tx.ticketEvent.create({
        data: {
          ticketId: ticket.id,
          eventType: 'RATING_SUBMITTED',
          fromStatus: ticket.status,
          toStatus: ticket.status,
          actorType: 'GUEST',
          actorId: guest.guestId,
          actorName: guest.guestName,
          details: { value, flaggedLow: value <= 2 },
        },
      });

      await excelSyncService.enqueueTicketSync(ticket.id, 'UPDATE', 'RATING_SUBMITTED', tx);
      return created;
    });

    return {
      id: rating.id,
      ticketId: rating.ticketId,
      value: rating.value,
      comment: rating.comment,
      flaggedLow: rating.flaggedLow,
      createdAt: rating.createdAt.toISOString(),
    };
  }

  /**
   * Development-only helper for testing live Socket.IO status updates without
   * exposing any developer controls in production.
   */
  async simulateStatusTransition(
    guest: AuthenticatedGuestContext,
    ticketId: string,
    targetStatus: TicketStatus,
    staffName?: string,
    milestone?: string,
  ) {
    if (!env.enableDevTicketSimulator || env.isProd) {
      throw Errors.forbidden('SIMULATOR_DISABLED', 'Ticket status simulator is disabled.');
    }

    const now = new Date();
    const updated = await prisma.$transaction(async (tx) => {
      const ticket = await tx.ticket.findFirst({
        where: { id: ticketId, guestSessionId: guest.sessionId },
      });
      if (!ticket) throw Errors.notFound('TICKET_NOT_FOUND', 'Request not found.');

      const data: Prisma.TicketUpdateInput = {
        status: targetStatus,
      };
      if (targetStatus === 'STAFF_ASSIGNED') {
        data.acceptedAtUtc = ticket.acceptedAtUtc ?? now;
        data.assignedStaffName = staffName || 'Priya Patel';
        data.assignedStaffId = 'staff-demo-01';
      } else if (targetStatus === 'IN_PROGRESS') {
        data.acceptedAtUtc = ticket.acceptedAtUtc ?? now;
        data.startedAtUtc = ticket.startedAtUtc ?? now;
        data.assignedStaffName = staffName || ticket.assignedStaffName || 'Priya Patel';
      } else if (targetStatus === 'COMPLETED') {
        data.acceptedAtUtc = ticket.acceptedAtUtc ?? now;
        data.startedAtUtc = ticket.startedAtUtc ?? now;
        data.completedAtUtc = now;
        data.assignedStaffName = staffName || ticket.assignedStaffName || 'Priya Patel';
        if (ticket.billable) {
          data.billingStatus = 'READY_FOR_PMS';
          await tx.billingRecord.updateMany({
            where: { ticketId: ticket.id },
            data: { billingStatus: 'READY_FOR_PMS' },
          });
        }
      }

      const next = await tx.ticket.update({
        where: { id: ticket.id },
        data,
      });

      const eventType =
        targetStatus === 'STAFF_ASSIGNED'
          ? 'TICKET_ACCEPTED'
          : targetStatus === 'COMPLETED'
            ? 'TICKET_COMPLETED'
            : 'TICKET_PROGRESS';

      await tx.ticketEvent.create({
        data: {
          ticketId: ticket.id,
          eventType,
          fromStatus: ticket.status,
          toStatus: targetStatus,
          actorType: 'STAFF',
          actorName: (data.assignedStaffName as string) || 'Staff',
          details: milestone ? { milestone } : {},
        },
      });

      await excelSyncService.enqueueTicketSync(ticket.id, 'UPDATE', eventType, tx);
      return next;
    });

    if (targetStatus === 'COMPLETED' && updated.billable) {
      void haipSyncService.queueFolioChargeIfEligible(updated.id);
    }

    const full = await prisma.ticket.findUniqueOrThrow({
      where: { id: updated.id },
      include: {
        items: true,
        events: { orderBy: { createdAt: 'asc' } },
        rating: true,
        room: { select: { roomNumber: true } },
      },
    });
    const serialized = serializeTicket(full);

    const socketEvent =
      targetStatus === 'STAFF_ASSIGNED'
        ? SOCKET_EVENTS.TICKET_ACCEPTED
        : targetStatus === 'COMPLETED'
          ? SOCKET_EVENTS.TICKET_COMPLETED
          : SOCKET_EVENTS.TICKET_UPDATED;

    emitEvent(
      [sessionRoom(guest.sessionId), receptionRoom(guest.hotelId)],
      socketEvent,
      serialized,
    );

    return serialized;
  }
}

export const ticketService = new TicketService();
