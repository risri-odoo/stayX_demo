import { prisma } from '../../database/prisma.js';
import { env } from '../../config/env.js';
import { logger } from '../../utils/logger.js';
import { haipClient } from './HaipClient.js';
import {
  buildHaipFolioChargeDraft,
  isRoomCleaningServiceCode,
} from './HaipPayloadMapper.js';

export interface HaipSyncResult {
  status: 'DISABLED' | 'SKIPPED_DEMO' | 'SKIPPED_UNSUPPORTED_ENTITY' | 'REQUIRES_SCHEMA_CONFIRMATION' | 'ALREADY_POSTED' | 'FAILED';
  message: string;
}

/**
 * HAIP integration service.
 * Never fabricates successful PMS folio postings or housekeeping task creations.
 * When disabled (default), returns explicit DISABLED status.
 */
export class HaipSyncService {
  getStatus() {
    return {
      enabled: haipClient.isEnabled,
      configuredBaseUrl: Boolean(env.haip.baseUrl),
      configuredPropertyId: Boolean(env.haip.propertyId),
      webhookVerificationConfigured: Boolean(env.haip.webhookSecret),
      notes: [
        'Inspect live HAIP OpenAPI schema (/docs) before enabling folio charge posting.',
        'Amenity and maintenance requests require dedicated HAIP entity mapping before posting.',
      ],
    };
  }

  async queueFolioChargeIfEligible(ticketId: string): Promise<HaipSyncResult> {
    if (!haipClient.isEnabled) {
      return { status: 'DISABLED', message: 'HAIP integration is disabled (HAIP_ENABLED=false)' };
    }

    const ticket = await prisma.ticket.findUnique({
      where: { id: ticketId },
      include: { items: true, reservation: true },
    });
    if (!ticket) {
      return { status: 'FAILED', message: 'Ticket not found' };
    }
    if (ticket.isDemo) {
      return { status: 'SKIPPED_DEMO', message: 'Demo records are never posted to HAIP/PMS' };
    }
    if (ticket.pmsChargeId) {
      return { status: 'ALREADY_POSTED', message: `Already posted as ${ticket.pmsChargeId}` };
    }

    const folioId = ticket.pmsFolioId || ticket.reservation.pmsFolioId;
    if (!folioId) {
      return {
        status: 'REQUIRES_SCHEMA_CONFIRMATION',
        message: 'No PMS folioId linked to reservation yet; confirm folio mapping before posting.',
      };
    }

    const draft = buildHaipFolioChargeDraft({
      folioId,
      propertyId: ticket.propertyId,
      transactionId: ticket.transactionId,
      ticketId: ticket.id,
      requestReference: ticket.requestReference,
      roomId: ticket.roomId,
      reservationId: ticket.reservationId,
      guestId: ticket.guestId,
      currency: ticket.currency,
      subtotal: Number(ticket.subtotal),
      taxAmount: Number(ticket.taxTotal),
      serviceCharge: Number(ticket.serviceCharge),
      grandTotal: Number(ticket.grandTotal),
      items: ticket.items.map((i) => ({
        code: i.code,
        name: i.name,
        quantity: i.quantity,
        lineTotal: Number(i.lineTotal),
      })),
    });

    await prisma.integrationOutbox.create({
      data: {
        hotelId: ticket.hotelId,
        targetSystem: 'HAIP',
        operation: 'FOLIO_CHARGE_DRAFT',
        entityType: 'TICKET',
        entityId: ticket.id,
        transactionId: ticket.transactionId,
        payloadJson: draft as unknown as object,
        status: 'PENDING',
        isDemo: ticket.isDemo,
        lastError: 'Awaiting verified live HAIP /api/v1/folios/:id/charges OpenAPI DTO mapping',
      },
    });

    logger.info('Queued HAIP folio charge draft', { ticketId, folioId });
    return {
      status: 'REQUIRES_SCHEMA_CONFIRMATION',
      message: 'Draft queued in IntegrationOutbox; verify live HAIP OpenAPI schema before posting.',
    };
  }

  async classifyHousekeepingTaskMapping(serviceCode: string | null): Promise<HaipSyncResult> {
    if (!haipClient.isEnabled) {
      return { status: 'DISABLED', message: 'HAIP integration is disabled (HAIP_ENABLED=false)' };
    }
    if (!isRoomCleaningServiceCode(serviceCode)) {
      return {
        status: 'SKIPPED_UNSUPPORTED_ENTITY',
        message: `Service code "${serviceCode}" is not a room-cleaning task; do not blindly create a cleaning task in HAIP.`,
      };
    }
    return {
      status: 'REQUIRES_SCHEMA_CONFIRMATION',
      message: 'Verify POST /api/v1/housekeeping/tasks schema on running HAIP instance before live dispatch.',
    };
  }
}

export const haipSyncService = new HaipSyncService();
