/**
 * Guest housekeeping, maintenance and emergency requests -> HAIP service requests.
 *
 * - On create (and by a 30 s sweep for ones HAIP did not take yet), StayX posts the ticket to
 *   HAIP `POST /service-requests` as the stayx-guest service account (ops.manage). Emergencies
 *   get priority 10 and a linked high-priority housekeeping task (`POST /:id/create-task`), so
 *   they show as "High" on HAIP's Housekeeping page.
 * - HAIP has no webhooks for service requests, so StayX polls `GET /service-requests/:id`
 *   (ops.read) every HAIP_SERVICE_REQUEST_POLL_MS, and the linked housekeeping task if there is
 *   one (`GET /housekeeping/tasks/:id`, housekeeping.read), and moves the guest's ticket forward:
 *   task created or assigned -> STAFF_ASSIGNED, started -> IN_PROGRESS, completed -> COMPLETED;
 *   request done -> COMPLETED, cancelled -> cancelled. HAIP's dashboard can only create a task
 *   from a request (not close it), so the task is how front-desk staff move it along.
 * - A guest cancelling a still-pending request also cancels it in HAIP (best effort).
 *
 * HAIP has no idempotency key for service requests: before posting, StayX looks for an open
 * request whose description carries the ticket's StayX reference, so a retry after a lost
 * answer does not create a second one.
 *
 * Off unless HAIP_SERVICE_REQUESTS_ENABLED=true. Independent of HAIP_ENABLED (folio posting
 * stays off: the POS posts dining charges).
 */
import { prisma } from '../../database/prisma.js';
import { env } from '../../config/env.js';
import { logger } from '../../utils/logger.js';
import { emitEvent, receptionRoom, sessionRoom, SOCKET_EVENTS } from '../../events/eventBus.js';
import { serializeTicket } from '../../services/ticketService.js';
import { HaipOAuthClient } from './HaipOAuthClient.js';

export const HAIP_REQUEST_RECORD_TYPES = ['SERVICE_REQUEST', 'MAINTENANCE_REQUEST', 'EMERGENCY_INCIDENT'] as const;
const SWEEP_MAX_AGE_MS = 24 * 60 * 60 * 1000;
const SWEEP_INTERVAL_MS = 30_000;

const ticketInclude = {
  items: true,
  events: { orderBy: { createdAt: 'asc' as const } },
  rating: true,
  room: { select: { roomNumber: true } },
};

export interface HaipRequestTicket {
  recordType: string;
  requestReference: string;
  title: string;
  description: string | null;
  guestNotes: string | null;
  guestName: string;
  priority: string;
  preferredTimeLabel: string | null;
  permissionToEnter: boolean;
  roomNumber: string;
}

/** HAIP service request type: maintenance for maintenance and emergencies, else service_request. */
export function haipTypeFor(recordType: string): 'maintenance' | 'service_request' {
  return recordType === 'MAINTENANCE_REQUEST' || recordType === 'EMERGENCY_INCIDENT' ? 'maintenance' : 'service_request';
}

/** HAIP priority (its dashboard shows 5 and above as High). */
export function haipPriorityFor(recordType: string, priority: string): number {
  if (recordType === 'EMERGENCY_INCIDENT' || priority === 'CRITICAL') return 10;
  if (priority === 'HIGH') return 5;
  if (priority === 'LOW') return 0;
  return 1;
}

export function referenceTag(requestReference: string): string {
  return `StayX ref ${requestReference}`;
}

export function haipRequestBody(
  ticket: HaipRequestTicket,
  ids: { propertyId: string; roomId: string | null; reservationId: string | null },
) {
  const emergency = ticket.recordType === 'EMERGENCY_INCIDENT';
  const lines = [
    ticket.description,
    ticket.guestNotes ? `Guest note: ${ticket.guestNotes}` : null,
    ticket.preferredTimeLabel ? `When: ${ticket.preferredTimeLabel}` : null,
    ticket.recordType === 'SERVICE_REQUEST' ? `Permission to enter: ${ticket.permissionToEnter ? 'yes' : 'no'}` : null,
    `Guest: ${ticket.guestName} (room ${ticket.roomNumber}), from the StayX guest app`,
    referenceTag(ticket.requestReference),
  ].filter(Boolean);
  return {
    propertyId: ids.propertyId,
    ...(ids.roomId ? { roomId: ids.roomId } : {}),
    ...(ids.reservationId ? { reservationId: ids.reservationId } : {}),
    type: haipTypeFor(ticket.recordType),
    priority: haipPriorityFor(ticket.recordType, ticket.priority),
    title: `${emergency ? 'EMERGENCY - ' : ''}Room ${ticket.roomNumber}: ${ticket.title}`.slice(0, 250),
    description: lines.join('\n'),
  };
}

const RANK: Record<string, number> = { PENDING: 0, STAFF_ASSIGNED: 1, IN_PROGRESS: 2, COMPLETED: 4 };
type Target = 'STAFF_ASSIGNED' | 'IN_PROGRESS' | 'COMPLETED';

/**
 * What the guest's ticket should become for the HAIP request status and, when the request has
 * a linked housekeeping task, that task's status; null for no change. Forward only.
 */
export function ticketChangeFor(haipStatus: string, current: { status: string; cancelled: boolean }, taskStatus?: string | null) {
  if (current.cancelled) return null;
  if (haipStatus === 'cancelled') return { cancel: true as const };
  let target: Target | null = null;
  if (haipStatus === 'done') target = 'COMPLETED';
  else if (taskStatus === 'completed' || taskStatus === 'inspected') target = 'COMPLETED';
  else if (taskStatus === 'in_progress') target = 'IN_PROGRESS';
  else if (taskStatus === 'pending' || taskStatus === 'assigned') target = 'STAFF_ASSIGNED';
  else if (haipStatus === 'in_progress' && !taskStatus) target = 'IN_PROGRESS';
  if (!target || RANK[target]! <= (RANK[current.status] ?? 0)) return null;
  return { status: target };
}

export class HaipServiceRequestSync {
  private sweepTimer: NodeJS.Timeout | null = null;
  private pollTimer: NodeJS.Timeout | null = null;
  private busy = false;

  constructor(
    private readonly client = new HaipOAuthClient(
      env.haip.baseUrl,
      env.haip.oauthTokenUrl,
      env.haip.clientId,
      env.haip.clientSecret,
      env.haip.timeoutMs,
    ),
    private readonly propertyId = env.haip.propertyId,
  ) {}

  get enabled(): boolean {
    return env.haip.serviceRequestsEnabled && this.client.configured && Boolean(this.propertyId);
  }

  submitSoon(ticketId: string): void {
    if (!this.enabled) return;
    this.submitTicket(ticketId).catch((error) =>
      logger.error('HAIP service request submit failed', { ticketId, error: (error as Error).message }),
    );
  }

  async submitTicket(ticketId: string): Promise<void> {
    const ticket = await prisma.ticket.findUnique({
      where: { id: ticketId },
      include: { room: true, reservation: true },
    });
    if (!ticket || ticket.haipServiceRequestId || ticket.cancelledAtUtc) return;
    if (!(HAIP_REQUEST_RECORD_TYPES as readonly string[]).includes(ticket.recordType)) return;
    if (ticket.isDemo && !env.haip.sendDemoRequests) return;

    const propertyId = this.propertyId;
    const q = encodeURIComponent;
    const tag = referenceTag(ticket.requestReference);
    try {
      // A retry after a lost answer: reuse the request HAIP already has.
      const open: Array<{ id: string; description?: string | null; linkedTaskId?: string | null }> = await this.client.get(
        `/service-requests?propertyId=${q(propertyId)}&status=open`,
      );
      let request = (Array.isArray(open) ? open : []).find((r) => r.description?.includes(tag));
      if (!request) {
        const body = haipRequestBody(
          { ...ticket, roomNumber: ticket.room.roomNumber },
          { propertyId, roomId: ticket.room.pmsRoomId, reservationId: ticket.reservation.externalReservationId },
        );
        request = await this.client.request('POST', '/service-requests', body);
      }
      let taskId: string | null = request!.linkedTaskId ?? null;
      if (ticket.recordType === 'EMERGENCY_INCIDENT' && !taskId && ticket.room.pmsRoomId) {
        const linked: { task?: { id?: string } } = await this.client.request(
          'POST',
          `/service-requests/${q(request!.id)}/create-task`,
          { propertyId },
        );
        taskId = linked.task?.id ?? null;
      }
      await prisma.$transaction([
        prisma.ticket.update({ where: { id: ticket.id }, data: { haipServiceRequestId: request!.id, haipTaskId: taskId } }),
        prisma.ticketEvent.create({
          data: {
            ticketId: ticket.id,
            eventType: 'HAIP_SERVICE_REQUEST_CREATED',
            fromStatus: ticket.status,
            toStatus: ticket.status,
            actorType: 'SYSTEM',
            actorName: 'HAIP',
            details: { haipServiceRequestId: request!.id, haipTaskId: taskId, priority: haipPriorityFor(ticket.recordType, ticket.priority) },
          },
        }),
      ]);
      logger.info('HAIP service request created', { ticket: ticket.requestReference, haipServiceRequestId: request!.id, haipTaskId: taskId });
    } catch (error) {
      logger.warn('HAIP did not take the service request (will retry)', { ticket: ticket.requestReference, error: (error as Error).message });
    }
  }

  /** Before StayX cancels a pending request: cancel it in HAIP too (best effort). */
  async cancelInHaip(ticket: { haipServiceRequestId: string | null }): Promise<void> {
    if (!this.enabled || !ticket.haipServiceRequestId) return;
    try {
      await this.client.request(
        'PATCH',
        `/service-requests/${encodeURIComponent(ticket.haipServiceRequestId)}?propertyId=${encodeURIComponent(this.propertyId)}`,
        { status: 'cancelled' },
      );
    } catch (error) {
      logger.warn('Could not cancel the HAIP service request', { id: ticket.haipServiceRequestId, error: (error as Error).message });
    }
  }

  async sweep(): Promise<void> {
    const unsent = await prisma.ticket.findMany({
      where: {
        recordType: { in: [...HAIP_REQUEST_RECORD_TYPES] },
        haipServiceRequestId: null,
        cancelledAtUtc: null,
        status: { not: 'COMPLETED' },
        createdAt: { gt: new Date(Date.now() - SWEEP_MAX_AGE_MS), lt: new Date(Date.now() - 5_000) },
      },
      select: { id: true },
      take: 20,
    });
    for (const t of unsent) await this.submitTicket(t.id);
  }

  /** HAIP status -> guest ticket, for requests HAIP has and the guest is still waiting on. */
  async poll(): Promise<void> {
    const open = await prisma.ticket.findMany({
      where: { haipServiceRequestId: { not: null }, cancelledAtUtc: null, status: { not: 'COMPLETED' } },
      take: 50,
    });
    for (const ticket of open) {
      let haip: { status?: string; linkedTaskId?: string | null };
      try {
        haip = await this.client.get(
          `/service-requests/${encodeURIComponent(ticket.haipServiceRequestId!)}?propertyId=${encodeURIComponent(this.propertyId)}`,
        );
      } catch (error) {
        logger.warn('HAIP service request poll failed', { ticket: ticket.requestReference, error: (error as Error).message });
        continue;
      }
      const taskId = haip.linkedTaskId ?? ticket.haipTaskId;
      let taskStatus: string | null = null;
      if (taskId) {
        try {
          const task: { status?: string } = await this.client.get(
            `/housekeeping/tasks/${encodeURIComponent(taskId)}?propertyId=${encodeURIComponent(this.propertyId)}`,
          );
          taskStatus = task.status ?? null;
        } catch (error) {
          // Without housekeeping.read the request status alone is used.
          logger.warn('HAIP housekeeping task poll failed', { ticket: ticket.requestReference, error: (error as Error).message });
        }
      }
      const change = ticketChangeFor(String(haip.status ?? ''), { status: ticket.status, cancelled: Boolean(ticket.cancelledAtUtc) }, taskStatus);
      if (!change) continue;
      const now = new Date();
      if ('cancel' in change) {
        await prisma.$transaction([
          prisma.ticket.update({ where: { id: ticket.id }, data: { cancelledAtUtc: now } }),
          prisma.ticketEvent.create({
            data: {
              ticketId: ticket.id, eventType: 'TICKET_CANCELLED', fromStatus: ticket.status, toStatus: ticket.status,
              actorType: 'STAFF', actorName: 'Hotel staff (HAIP)', details: { cancelledBy: 'HAIP' },
            },
          }),
        ]);
      } else {
        const data: Record<string, unknown> = {
          status: change.status,
          acceptedAtUtc: ticket.acceptedAtUtc ?? now,
          assignedStaffName: ticket.assignedStaffName ?? 'Hotel staff',
          ...(change.status === 'STAFF_ASSIGNED' ? {} : { startedAtUtc: ticket.startedAtUtc ?? now }),
          ...(change.status === 'COMPLETED' ? { completedAtUtc: now } : {}),
          ...(haip.linkedTaskId && !ticket.haipTaskId ? { haipTaskId: haip.linkedTaskId } : {}),
        };
        await prisma.$transaction([
          prisma.ticket.update({ where: { id: ticket.id }, data }),
          prisma.ticketEvent.create({
            data: {
              ticketId: ticket.id,
              eventType: change.status === 'COMPLETED' ? 'TICKET_COMPLETED' : change.status === 'STAFF_ASSIGNED' ? 'TICKET_ACCEPTED' : 'TICKET_PROGRESS',
              fromStatus: ticket.status, toStatus: change.status,
              actorType: 'STAFF', actorName: 'Hotel staff (HAIP)', details: { haipStatus: haip.status, haipTaskStatus: taskStatus },
            },
          }),
        ]);
      }
      const full = await prisma.ticket.findUniqueOrThrow({ where: { id: ticket.id }, include: ticketInclude });
      const socketEvent =
        'cancel' in change
          ? SOCKET_EVENTS.TICKET_UPDATED
          : change.status === 'COMPLETED'
            ? SOCKET_EVENTS.TICKET_COMPLETED
            : change.status === 'STAFF_ASSIGNED'
              ? SOCKET_EVENTS.TICKET_ACCEPTED
              : SOCKET_EVENTS.TICKET_UPDATED;
      emitEvent([sessionRoom(ticket.guestSessionId), receptionRoom(ticket.hotelId)], socketEvent, serializeTicket(full));
    }
  }

  private async tick(work: () => Promise<void>, what: string) {
    if (this.busy) return;
    this.busy = true;
    try {
      await work();
    } catch (error) {
      logger.error(`HAIP service request ${what} failed`, { error: (error as Error).message });
    } finally {
      this.busy = false;
    }
  }

  start(): void {
    if (!this.enabled || this.sweepTimer) return;
    this.sweepTimer = setInterval(() => void this.tick(() => this.sweep(), 'sweep'), SWEEP_INTERVAL_MS);
    this.pollTimer = setInterval(() => void this.tick(() => this.poll(), 'poll'), env.haip.serviceRequestPollMs);
    this.sweepTimer.unref?.();
    this.pollTimer.unref?.();
    logger.info('HAIP service request sync started', { pollMs: env.haip.serviceRequestPollMs });
  }

  stop(): void {
    if (this.sweepTimer) clearInterval(this.sweepTimer);
    if (this.pollTimer) clearInterval(this.pollTimer);
    this.sweepTimer = null;
    this.pollTimer = null;
  }
}

export const haipServiceRequestSync = new HaipServiceRequestSync();
