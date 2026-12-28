import type { Prisma } from '@prisma/client';
import { prisma } from '../../database/prisma.js';
import { env } from '../../config/env.js';
import { logger } from '../../utils/logger.js';
import { mapTicketToExcelRow } from './ExcelPayloadMapper.js';

/**
 * Enqueues normalized StayX_Requests rows in the PostgreSQL IntegrationOutbox.
 * PostgreSQL remains the source of truth — Excel sync never blocks guest requests.
 * Chat messages are intentionally NOT exported as operational requests.
 */
export class ExcelSyncService {
  async enqueueTicketSync(
    ticketId: string,
    operation: 'CREATE' | 'UPDATE',
    _eventType: string,
    tx?: Prisma.TransactionClient,
  ): Promise<void> {
    const db = tx ?? prisma;
    try {
      const ticket = await db.ticket.findUnique({
        where: { id: ticketId },
        include: {
          room: { select: { roomNumber: true } },
          reservation: { select: { pmsFolioId: true } },
          items: true,
          rating: { select: { value: true, comment: true } },
        },
      });

      if (!ticket) return;

      const row = mapTicketToExcelRow(ticket);

      await db.integrationOutbox.create({
        data: {
          hotelId: ticket.hotelId,
          targetSystem: 'EXCEL',
          operation,
          entityType: 'TICKET',
          entityId: ticket.id,
          transactionId: row.request_id as string,
          payloadJson: row as unknown as Prisma.InputJsonValue,
          status: env.excel.enabled ? 'PENDING' : 'SKIPPED',
          maxAttempts: env.excel.maxRetries,
          lastError: env.excel.enabled ? null : 'EXCEL_SYNC_ENABLED is false',
        },
      });
    } catch (err) {
      logger.error('Failed to enqueue Excel request sync', {
        ticketId,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }
}

export const excelSyncService = new ExcelSyncService();
