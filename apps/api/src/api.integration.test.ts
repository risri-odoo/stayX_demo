import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from './app.js';
import { prisma } from './database/prisma.js';
import { hashPin, hashQrToken } from './utils/crypto.js';
import { slaWorker } from './jobs/slaWorker.js';
import { sessionService } from './services/sessionService.js';

const TEST_QR_TOKEN = 'test-vitest-opaque-qr-token-room-901-0001';
const TEST_PIN = '7319';

const app = createApp();

let hotelId = '';
let roomId = '';
let sessionId = '';
let menuItemId = '';
let authCookie: string[] = [];

async function isDatabaseAvailable(): Promise<boolean> {
  try {
    await prisma.$queryRaw`SELECT 1`;
    return true;
  } catch {
    return false;
  }
}

describe('StayX Guest API Integration Suite', async () => {
  const dbUp = await isDatabaseAvailable();
  if (!dbUp) {
    it.skip('requires PostgreSQL database running', () => {});
    return;
  }

  beforeAll(async () => {
    const hotel = await prisma.hotel.create({
      data: {
        code: `TEST_HOTEL_${Date.now()}`,
        propertyId: 'test-haip-prop',
        name: 'Test StayX Hotel',
        gstRatePercent: 5,
        serviceChargePercent: 10,
        isDemo: true,
      },
    });
    hotelId = hotel.id;

    const room = await prisma.room.create({
      data: {
        hotelId,
        propertyId: hotel.propertyId,
        roomNumber: '901',
      },
    });
    roomId = room.id;

    await prisma.roomQRToken.create({
      data: {
        hotelId,
        roomId,
        propertyId: hotel.propertyId,
        tokenHash: hashQrToken(TEST_QR_TOKEN),
      },
    });

    const now = new Date();
    const later = new Date(now.getTime() + 86_400_000);
    const resRef = await prisma.reservationReference.create({
      data: {
        hotelId,
        roomId,
        propertyId: hotel.propertyId,
        externalReservationId: `TEST-RES-${Date.now()}`,
        guestId: 'test-guest-001',
        guestName: 'Test Guest',
        checkInAtUtc: now,
        checkOutAtUtc: later,
        isDemo: true,
      },
    });

    const gs = await prisma.guestSession.create({
      data: {
        hotelId,
        roomId,
        reservationId: resRef.id,
        propertyId: hotel.propertyId,
        guestId: resRef.guestId,
        guestName: resRef.guestName,
        pinHash: await hashPin(TEST_PIN),
        expiresAtUtc: later,
        isDemo: true,
      },
    });
    sessionId = gs.id;

    const cat = await prisma.menuCategory.create({
      data: { hotelId, code: 'MAIN_COURSE', name: 'Main Course' },
    });
    const item = await prisma.menuItem.create({
      data: {
        hotelId,
        categoryId: cat.id,
        code: 'TEST_BIRYANI',
        name: 'Chicken Biryani',
        description: 'Dum cooked',
        price: 620,
        mealTypes: ['LUNCH', 'DINNER'],
      },
    });
    menuItemId = item.id;
  });

  afterAll(async () => {
    if (hotelId) {
      await prisma.hotel.delete({ where: { id: hotelId } }).catch(() => {});
    }
    await prisma.$disconnect();
  });

  it('1. resolves valid room QR token', async () => {
    const res = await request(app)
      .post('/api/v1/guest/qr/resolve')
      .send({ token: TEST_QR_TOKEN });
    expect(res.status).toBe(200);
    expect(res.body.data.room.roomNumber).toBe('901');
  });

  it('2. rejects invalid room QR token', async () => {
    const res = await request(app)
      .post('/api/v1/guest/qr/resolve')
      .send({ token: 'invalid-non-existent-qr-token-123456' });
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('INVALID_QR_TOKEN');
  });

  it('3. rejects invalid PIN', async () => {
    const res = await request(app)
      .post('/api/v1/guest/session/verify-pin')
      .send({ token: TEST_QR_TOKEN, pin: '0000' });
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('INVALID_PIN');
  });

  it('4. authenticates valid PIN and sets HttpOnly cookie', async () => {
    const res = await request(app)
      .post('/api/v1/guest/session/verify-pin')
      .send({ token: TEST_QR_TOKEN, pin: TEST_PIN });
    expect(res.status).toBe(200);
    const setCookie = res.headers['set-cookie'];
    expect(setCookie).toBeDefined();
    authCookie = Array.isArray(setCookie) ? setCookie : [setCookie];
    expect(authCookie[0]).toMatch(/HttpOnly/i);
  });

  it('5. persists language selection', async () => {
    const patch = await request(app)
      .patch('/api/v1/guest/session/language')
      .set('Cookie', authCookie)
      .send({ language: 'hi' });
    expect(patch.status).toBe(200);
    const boot = await request(app)
      .get('/api/v1/guest/bootstrap')
      .set('Cookie', authCookie);
    expect(boot.body.data.guest.language).toBe('hi');
  });

  it('6. loads menu and supports meal filtering & empty search', async () => {
    const all = await request(app).get('/api/v1/guest/menu').set('Cookie', authCookie);
    expect(all.body.data.items.length).toBe(1);
    const breakfast = await request(app)
      .get('/api/v1/guest/menu?meal=BREAKFAST')
      .set('Cookie', authCookie);
    expect(breakfast.body.data.items.length).toBe(0);
  });

  it('7. computes authoritative dining totals on backend & prevents duplicate orders', async () => {
    const payload = {
      type: 'DINING_ORDER',
      idempotencyKey: 'idem-dining-test-0001',
      items: [{ menuItemId, quantity: 2, spiceLevel: 'Medium', portion: 'Regular' }],
      deliveryMode: 'ASAP',
      paymentMethod: 'CHARGE_TO_ROOM',
    };

    const first = await request(app)
      .post('/api/v1/guest/tickets')
      .set('Cookie', authCookie)
      .send(payload);
    expect(first.status).toBe(201);
    expect(first.body.data.subtotal).toBe(1240);
    expect(first.body.data.taxTotal).toBe(62);
    expect(first.body.data.serviceCharge).toBe(124);
    expect(first.body.data.grandTotal).toBe(1426);

    const dup = await request(app)
      .post('/api/v1/guest/tickets')
      .set('Cookie', authCookie)
      .send(payload);
    expect(dup.status).toBe(200);
    expect(dup.body.meta.duplicate).toBe(true);
    expect(dup.body.data.id).toBe(first.body.data.id);

    // Ensure outbox row uses new 39-column StayX_Requests schema keyed by request_id,
    // and remains SKIPPED while EXCEL_SYNC_ENABLED is false by default.
    const outbox = await prisma.integrationOutbox.findFirst({
      where: { entityId: first.body.data.id, targetSystem: 'EXCEL' },
    });
    expect(outbox).toBeTruthy();
    expect(outbox?.status).toBe('SKIPPED');
    expect(outbox?.transactionId).toBe(first.body.data.requestReference);
    const outboxPayload = outbox?.payloadJson as Record<string, unknown>;
    expect(Object.keys(outboxPayload)).toHaveLength(39);
    expect(outboxPayload.request_id).toBe(first.body.data.requestReference);
    expect(outboxPayload.category).toBe('DINING');
  });

  it('8. submits towel, housekeeping, maintenance & emergency requests', async () => {
    const towel = await request(app)
      .post('/api/v1/guest/tickets')
      .set('Cookie', authCookie)
      .send({
        type: 'SERVICE_REQUEST',
        idempotencyKey: 'idem-towel-0001',
        subcategory: 'GUEST_AMENITY',
        serviceCode: 'BATH_TOWEL',
        quantity: 2,
      });
    expect(towel.status).toBe(201);
    expect(towel.body.data.department).toBe('HOUSEKEEPING');

    const hk = await request(app)
      .post('/api/v1/guest/tickets')
      .set('Cookie', authCookie)
      .send({
        type: 'SERVICE_REQUEST',
        idempotencyKey: 'idem-hk-0001',
        subcategory: 'GENERAL_HOUSEKEEPING',
        serviceCode: 'ROOM_CLEANING',
        permissionToEnter: true,
      });
    expect(hk.status).toBe(201);

    const mnt = await request(app)
      .post('/api/v1/guest/tickets')
      .set('Cookie', authCookie)
      .send({
        type: 'MAINTENANCE_REQUEST',
        idempotencyKey: 'idem-mnt-0001',
        subcategory: 'ELECTRICAL_HVAC',
        requestCode: 'AC_NOT_COOLING',
        title: 'AC Not Cooling',
        priority: 'NORMAL',
      });
    expect(mnt.status).toBe(201);
    expect(mnt.body.data.department).toBe('MAINTENANCE');

    const sos = await request(app)
      .post('/api/v1/guest/tickets')
      .set('Cookie', authCookie)
      .send({
        type: 'EMERGENCY_INCIDENT',
        idempotencyKey: 'idem-sos-0001',
        requestCode: 'FIRE_SMOKE',
        title: 'Fire / Smoke',
        confirmed: true,
      });
    expect(sos.status).toBe(201);
    expect(sos.body.data.priority).toBe('CRITICAL');
    expect(sos.body.data.department).toBe('RECEPTION');
  });

  it('9. escalates unaccepted ticket past 60s SLA deadline', async () => {
    const tk = await prisma.ticket.findFirst({ where: { guestSessionId: sessionId } });
    await prisma.ticket.update({
      where: { id: tk!.id },
      data: { slaDueAtUtc: new Date(Date.now() - 5000), slaBreached: false },
    });
    const sweep = await slaWorker.sweep(new Date());
    expect(sweep.escalations).toBeGreaterThanOrEqual(1);
    const updated = await prisma.ticket.findUnique({ where: { id: tk!.id } });
    expect(updated?.slaBreached).toBe(true);
    expect(updated?.escalatedAtUtc).toBeTruthy();
  });

  it('10. transitions ticket to COMPLETED and records rating once', async () => {
    const tk = await prisma.ticket.findFirst({
      where: { guestSessionId: sessionId, department: 'HOUSEKEEPING' },
    });
    const sim = await request(app)
      .post(`/api/v1/guest/dev/tickets/${tk!.id}/simulate-status`)
      .set('Cookie', authCookie)
      .send({ status: 'COMPLETED' });
    expect(sim.status).toBe(200);
    expect(sim.body.data.status).toBe('COMPLETED');

    const rate1 = await request(app)
      .post(`/api/v1/guest/tickets/${tk!.id}/rating`)
      .set('Cookie', authCookie)
      .send({ value: 5, comment: 'Fast delivery!' });
    expect(rate1.status).toBe(201);

    const rate2 = await request(app)
      .post(`/api/v1/guest/tickets/${tk!.id}/rating`)
      .set('Cookie', authCookie)
      .send({ value: 4 });
    expect(rate2.status).toBe(409);
  });

  it('11. persists Reception chat messages', async () => {
    const conv = await request(app)
      .post('/api/v1/guest/conversations')
      .set('Cookie', authCookie);
    expect(conv.status).toBe(200);

    const send = await request(app)
      .post(`/api/v1/guest/conversations/${conv.body.data.id}/messages`)
      .set('Cookie', authCookie)
      .send({ body: 'Could I get a late checkout tomorrow?' });
    expect(send.status).toBe(201);

    const list = await request(app)
      .get(`/api/v1/guest/conversations/${conv.body.data.id}/messages`)
      .set('Cookie', authCookie);
    expect(list.body.data.messages.some((m: { body: string }) => m.body.includes('late checkout'))).toBe(true);

    // Chat messages must NOT be exported to Excel as operational requests
    const chatOutbox = await prisma.integrationOutbox.findMany({
      where: { targetSystem: 'EXCEL', entityType: 'CHAT_MESSAGE', hotelId },
    });
    expect(chatOutbox).toHaveLength(0);
  });

  it('12. retries failed Google Apps Script sync responses via IntegrationOutbox and ignores SKIPPED rows', async () => {
    const { ExcelSyncWorker } = await import('./integrations/excel/ExcelSyncWorker.js');
    const tk = await prisma.ticket.findFirstOrThrow({ where: { guestSessionId: sessionId } });

    const skippedRow = await prisma.integrationOutbox.findFirst({
      where: { entityId: tk.id, targetSystem: 'EXCEL', status: 'SKIPPED' },
    });
    const pendingJob = await prisma.integrationOutbox.create({
      data: {
        hotelId,
        targetSystem: 'EXCEL',
        operation: 'CREATE',
        entityType: 'TICKET',
        entityId: tk.id,
        transactionId: tk.requestReference,
        payloadJson: { request_id: tk.requestReference },
        status: 'PENDING',
        maxAttempts: 5,
      },
    });

    const failingProvider = {
      upsertRow: async () => ({ success: false, httpStatus: 200, error: 'Unauthorized: invalid secret' }),
    };
    const failWorker = new ExcelSyncWorker(failingProvider);
    const r1 = await failWorker.processBatch(20);
    expect(r1.failed).toBeGreaterThanOrEqual(1);

    const afterFail = await prisma.integrationOutbox.findUniqueOrThrow({
      where: { id: pendingJob.id },
    });
    expect(afterFail.status).toBe('FAILED');
    expect(afterFail.attempts).toBe(1);
    expect(afterFail.lastError).toContain('Unauthorized');

    if (skippedRow) {
      const stillSkipped = await prisma.integrationOutbox.findUniqueOrThrow({
        where: { id: skippedRow.id },
      });
      expect(stillSkipped.status).toBe('SKIPPED');
    }

    // Re-run after nextRetryAtUtc with succeeding provider
    await prisma.integrationOutbox.update({
      where: { id: pendingJob.id },
      data: { nextRetryAtUtc: new Date(Date.now() - 1000) },
    });
    const successWorker = new ExcelSyncWorker({
      upsertRow: async () => ({ success: true, httpStatus: 200, externalRecordId: tk.requestReference }),
    });
    const r2 = await successWorker.processBatch(20);
    expect(r2.succeeded).toBeGreaterThanOrEqual(1);

    const afterSuccess = await prisma.integrationOutbox.findUniqueOrThrow({
      where: { id: pendingJob.id },
    });
    expect(afterSuccess.status).toBe('SYNCED');
    expect(afterSuccess.externalRecordId).toBe(tk.requestReference);
  });

  it('13. invalidates session on checkout', async () => {
    await sessionService.clearSessionForCheckout(sessionId, 'CHECKOUT');
    const res = await request(app)
      .get('/api/v1/guest/bootstrap')
      .set('Cookie', authCookie);
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('SESSION_EXPIRED');
  });
});
