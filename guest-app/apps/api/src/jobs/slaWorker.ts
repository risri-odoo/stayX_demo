import { prisma } from '../database/prisma.js';
import { env } from '../config/env.js';
import { logger } from '../utils/logger.js';
import {
  departmentRoom,
  emitEvent,
  receptionRoom,
  sessionRoom,
  SOCKET_EVENTS,
} from '../events/eventBus.js';
import { excelSyncService } from '../integrations/excel/ExcelSyncService.js';

export class SlaWorker {
  private timer: NodeJS.Timeout | null = null;
  private running = false;

  start(): void {
    if (this.timer) return;
    this.timer = setInterval(() => {
      void this.sweep();
    }, env.slaSweepIntervalMs);
    logger.info('SLA escalation worker started', {
      intervalMs: env.slaSweepIntervalMs,
      acceptanceSeconds: env.slaAcceptanceSeconds,
    });
  }

  stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  async sweep(now = new Date()): Promise<{ warnings: number; escalations: number }> {
    if (this.running) return { warnings: 0, escalations: 0 };
    this.running = true;
    let warnings = 0;
    let escalations = 0;

    try {
      // 1. Optional SLA warning at 45s
      const warningLeadMs = Math.max(0, (env.slaAcceptanceSeconds - env.slaWarningSeconds) * 1000);
      if (warningLeadMs > 0) {
        const warningCutoff = new Date(now.getTime() + warningLeadMs);
        const nearingBreach = await prisma.ticket.findMany({
          where: {
            status: 'PENDING',
            slaWarningSent: false,
            slaBreached: false,
            slaDueAtUtc: { lte: warningCutoff, gt: now },
          },
          take: 50,
        });

        for (const ticket of nearingBreach) {
          const updated = await prisma.ticket.updateMany({
            where: { id: ticket.id, slaWarningSent: false, status: 'PENDING' },
            data: { slaWarningSent: true },
          });
          if (updated.count === 1) {
            warnings++;
            await prisma.ticketEvent.create({
              data: {
                ticketId: ticket.id,
                eventType: 'SLA_WARNING',
                fromStatus: 'PENDING',
                toStatus: 'PENDING',
                actorType: 'SYSTEM',
                actorName: 'SLA Engine',
                details: { slaDueAtUtc: ticket.slaDueAtUtc.toISOString() },
              },
            });
            emitEvent(
              [
                sessionRoom(ticket.guestSessionId),
                departmentRoom(ticket.hotelId, ticket.department),
                receptionRoom(ticket.hotelId),
              ],
              SOCKET_EVENTS.SLA_WARNING,
              {
                ticketId: ticket.id,
                requestReference: ticket.requestReference,
                slaDueAtUtc: ticket.slaDueAtUtc.toISOString(),
              },
            );
          }
        }
      }

      // 2. 60-second SLA breach escalation (separate from the 4 canonical user-facing states)
      const breached = await prisma.ticket.findMany({
        where: {
          status: 'PENDING',
          slaBreached: false,
          slaDueAtUtc: { lte: now },
        },
        take: 50,
      });

      for (const ticket of breached) {
        const updated = await prisma.ticket.updateMany({
          where: { id: ticket.id, status: 'PENDING', slaBreached: false },
          data: {
            slaBreached: true,
            escalatedAtUtc: now,
            receptionNotified: true,
          },
        });
        if (updated.count === 1) {
          escalations++;
          await prisma.ticketEvent.create({
            data: {
              ticketId: ticket.id,
              eventType: 'TICKET_ESCALATED',
              fromStatus: 'PENDING',
              toStatus: 'PENDING',
              actorType: 'SYSTEM',
              actorName: 'SLA Engine',
              details: {
                reason: 'Acceptance SLA exceeded (60s)',
                slaDueAtUtc: ticket.slaDueAtUtc.toISOString(),
                escalatedAtUtc: now.toISOString(),
              },
            },
          });

          emitEvent(
            [
              sessionRoom(ticket.guestSessionId),
              receptionRoom(ticket.hotelId),
              departmentRoom(ticket.hotelId, ticket.department),
            ],
            SOCKET_EVENTS.TICKET_ESCALATED,
            {
              ticketId: ticket.id,
              requestReference: ticket.requestReference,
              department: ticket.department,
              escalatedAtUtc: now.toISOString(),
              slaBreached: true,
            },
          );

          await excelSyncService.enqueueTicketSync(ticket.id, 'UPDATE', 'TICKET_ESCALATED');
        }
      }
    } catch (err) {
      logger.error('SLA sweep error', {
        error: err instanceof Error ? err.message : String(err),
      });
    } finally {
      this.running = false;
    }

    return { warnings, escalations };
  }
}

export const slaWorker = new SlaWorker();
