import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createHmac } from 'node:crypto';
import { BadRequestException, ConflictException } from '@nestjs/common';
import { FakeStayLookup, demoStays } from '../haip/fake-stay-lookup.js';
import { OrdersService, GUEST_CHANNEL_PLACED_BY, type Order, type OrderWithItems } from '../orders/orders.service.js';
import type { Db } from '../database/database.module.js';
import type { MenuService } from '../menu/menu.service.js';
import type { OrderEventsService } from '../events/order-events.service.js';
import type { HaipQueue } from '../haip/haip-queue.service.js';
import type { PropertyDirectory } from '../properties/properties.service.js';
import { POS_ROLES, MACHINE_ROLES } from '../auth/roles.decorator.js';
import { GuestChannelNotifier, signBody, statusEventFor } from './guest-channel-notifier.js';
import type { CreateGuestOrderDto } from './dto/guest-order.dto.js';

const PROPERTY_ID = 'a0000001-0000-4000-a000-000000000001';
const TXN = '9a6c1f3e-0b3c-4f7e-9d2a-1b2c3d4e5f60';
const usdHotel: PropertyDirectory = {
  find: (id: string) => Promise.resolve(id === PROPERTY_ID ? ({ id, name: 'Demo hotel', currencyCode: 'USD', timezone: 'UTC' } as never) : null),
};

const dto: CreateGuestOrderDto = {
  propertyId: PROPERTY_ID,
  transactionId: TXN,
  requestReference: 'ORD-12345',
  roomNumber: '101',
  reservationId: 'f0000000-0000-4000-a000-000000000001',
  guestName: 'Ada L.',
  paymentMethod: 'charge_to_room',
  currencyCode: 'USD',
  subtotal: '27.00',
  notes: 'ASAP',
  items: [
    { code: 'PANEER_TIKKA', name: 'Paneer Tikka', quantity: 2, unitPrice: '9.50', notes: 'Large · Spicy' },
    { code: 'BUTTER_NAAN', name: 'Butter Naan', quantity: 2, unitPrice: '4.00' },
  ],
};

const guestOrder = (over: Partial<Order> = {}): Order =>
  ({
    id: '33333333-3333-4333-8333-333333333333',
    propertyId: PROPERTY_ID,
    orderNumber: 'RS-261228-ABCD',
    status: 'placed',
    source: 'guest_channel',
    externalRef: TXN,
    externalRequestRef: 'ORD-12345',
    updatedAt: new Date('2026-12-28T10:00:00Z'),
    ...over,
  }) as Order;

/** db.transaction runs the callback with a tx whose inserts record their values. */
function fakeDb(insertError?: unknown) {
  const inserted: unknown[] = [];
  const tx = {
    insert: () => ({
      values: (v: unknown) => {
        inserted.push(v);
        return {
          returning: () => {
            if (insertError) return Promise.reject(insertError);
            return Promise.resolve(Array.isArray(v) ? v.map((x, i) => ({ id: `item-${i}`, ...(x as object) })) : [{ id: 'order-1', ...(v as object) }]);
          },
        };
      },
    }),
  };
  return { db: { transaction: vi.fn((fn: (t: unknown) => unknown) => fn(tx)) }, inserted };
}

function makeService(db: unknown, notifier?: GuestChannelNotifier) {
  const events = { emitOrderCreated: vi.fn(), emitOrderStatusChanged: vi.fn() };
  const service = new OrdersService(
    db as Db,
    // Only Paneer Tikka is on the POS menu under its shared code; Butter Naan stays free text.
    { idsByCode: vi.fn(async () => new Map([['PANEER_TIKKA', 'menu-paneer']])) } as unknown as MenuService,
    events as unknown as OrderEventsService,
    { enqueue: vi.fn().mockResolvedValue(undefined) } as unknown as HaipQueue,
    new FakeStayLookup(demoStays()),
    usdHotel,
    notifier,
  );
  return { service, events };
}

describe('guest channel: OrdersService.createFromGuestChannel', () => {
  it('places a new order as Placed, from the guest app, with its transactionId and payment method', async () => {
    const { db, inserted } = fakeDb();
    const { service, events } = makeService(db);
    vi.spyOn(service, 'findByExternalRef').mockResolvedValue(null);

    const { order, created } = await service.createFromGuestChannel(dto);

    expect(created).toBe(true);
    const row = inserted[0] as Record<string, unknown>;
    expect(row).toMatchObject({
      status: 'placed',
      source: 'guest_channel',
      externalRef: TXN,
      externalRequestRef: 'ORD-12345',
      paymentMethod: 'charge_to_room',
      placedBy: GUEST_CHANNEL_PLACED_BY,
      subtotal: '27.00',
      currencyCode: 'USD',
      roomNumber: '101',
      haipReservationId: 'f0000000-0000-4000-a000-000000000001',
      verificationStatus: 'verified',
      verifiedGuestName: 'Ada L.',
    });
    // StayX's unit prices are kept; portion/spice/add-ons arrive as the line note.
    expect(inserted[1]).toEqual([
      expect.objectContaining({ name: 'Paneer Tikka', unitPrice: '9.50', quantity: 2, lineTotal: '19.00', notes: 'Large · Spicy', menuItemId: 'menu-paneer' }),
      expect.objectContaining({ name: 'Butter Naan', unitPrice: '4.00', quantity: 2, lineTotal: '8.00', menuItemId: null }),
    ]);
    expect(events.emitOrderCreated).toHaveBeenCalledWith(order);
  });

  it('returns the existing order for a transactionId it has seen (no second order)', async () => {
    const { db } = fakeDb();
    const { service, events } = makeService(db);
    const existing = { ...guestOrder(), items: [] } as OrderWithItems;
    vi.spyOn(service, 'findByExternalRef').mockResolvedValue(existing);

    await expect(service.createFromGuestChannel(dto)).resolves.toEqual({ order: existing, created: false });
    expect(db.transaction).not.toHaveBeenCalled();
    expect(events.emitOrderCreated).not.toHaveBeenCalled();
  });

  it('returns the winner when the same transactionId is inserted twice at once', async () => {
    const collision = Object.assign(new Error('dup'), { cause: { code: '23505', constraint_name: 'orders_property_source_external_ref_unique' } });
    const { db } = fakeDb(collision);
    const { service } = makeService(db);
    const winner = { ...guestOrder(), items: [] } as OrderWithItems;
    vi.spyOn(service, 'findByExternalRef').mockResolvedValueOnce(null).mockResolvedValueOnce(winner);

    await expect(service.createFromGuestChannel(dto)).resolves.toEqual({ order: winner, created: false });
  });

  it('refuses a currency other than the hotel’s', async () => {
    const { service } = makeService(fakeDb().db);
    vi.spyOn(service, 'findByExternalRef').mockResolvedValue(null);
    await expect(service.createFromGuestChannel({ ...dto, currencyCode: 'INR' })).rejects.toBeInstanceOf(BadRequestException);
  });

  it('refuses a subtotal that does not match the lines', async () => {
    const { service } = makeService(fakeDb().db);
    vi.spyOn(service, 'findByExternalRef').mockResolvedValue(null);
    await expect(service.createFromGuestChannel({ ...dto, subtotal: '26.00' })).rejects.toBeInstanceOf(BadRequestException);
  });

  it('refuses a guest who is not on the in-house stay in that room', async () => {
    const { service } = makeService(fakeDb().db);
    vi.spyOn(service, 'findByExternalRef').mockResolvedValue(null);
    await expect(service.createFromGuestChannel({ ...dto, roomNumber: '102' })).rejects.toBeInstanceOf(ConflictException);
  });
});

describe('guest channel: cancel', () => {
  it('cancels while Placed, refuses once the kitchen accepted it', async () => {
    const { service } = makeService(fakeDb().db);
    const update = vi.spyOn(service, 'updateStatus').mockResolvedValue(guestOrder({ status: 'cancelled' }));
    vi.spyOn(service, 'findByExternalRef').mockResolvedValueOnce({ ...guestOrder(), items: [] } as OrderWithItems);
    await service.cancelFromGuestChannel(PROPERTY_ID, TXN);
    expect(update).toHaveBeenCalledWith('33333333-3333-4333-8333-333333333333', PROPERTY_ID, 'cancelled');

    vi.spyOn(service, 'findByExternalRef').mockResolvedValueOnce({ ...guestOrder({ status: 'accepted' }), items: [] } as OrderWithItems);
    await expect(service.cancelFromGuestChannel(PROPERTY_ID, TXN)).rejects.toBeInstanceOf(ConflictException);
  });
});

describe('guest channel: role', () => {
  it('pos_guest_channel is a machine role, never a screen role (kitchen socket)', () => {
    expect(MACHINE_ROLES).toContain('pos_guest_channel');
    expect(POS_ROLES as readonly string[]).not.toContain('pos_guest_channel');
  });
});

describe('GuestChannelNotifier', () => {
  const secret = 'test-secret';

  it('builds an event only for guest-channel orders', () => {
    expect(statusEventFor(guestOrder({ status: 'accepted' }))).toMatchObject({
      eventId: '33333333-3333-4333-8333-333333333333:accepted',
      transactionId: TXN,
      status: 'accepted',
      orderNumber: 'RS-261228-ABCD',
    });
    expect(statusEventFor(guestOrder({ source: 'staff', externalRef: null }))).toBeNull();
  });

  it('signs the exact body with HMAC-SHA256 and sends it', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(new Response(null, { status: 200 }));
    const n = new GuestChannelNotifier({ url: 'http://guest-api/api/v1/webhooks/pos', secret, fetchImpl, retryDelaysMs: [] });
    const event = statusEventFor(guestOrder({ status: 'delivered' }))!;
    await expect(n.deliver(event, 0)).resolves.toBe(true);
    const [, init] = fetchImpl.mock.calls[0]!;
    const expected = `sha256=${createHmac('sha256', secret).update(init.body).digest('hex')}`;
    expect(init.headers['X-POS-Signature']).toBe(expected);
    expect(signBody(init.body, secret)).toBe(expected);
    expect(JSON.parse(init.body)).toMatchObject({ status: 'delivered', transactionId: TXN });
  });

  it('retries on 5xx, not on 4xx', async () => {
    vi.useFakeTimers();
    try {
      const fetchImpl = vi.fn().mockResolvedValue(new Response(null, { status: 503 }));
      const n = new GuestChannelNotifier({ url: 'http://x', secret, fetchImpl, retryDelaysMs: [10] });
      await n.deliver(statusEventFor(guestOrder())!, 0);
      await vi.advanceTimersByTimeAsync(20);
      expect(fetchImpl).toHaveBeenCalledTimes(2);

      const refused = vi.fn().mockResolvedValue(new Response(null, { status: 401 }));
      const m = new GuestChannelNotifier({ url: 'http://x', secret, fetchImpl: refused, retryDelaysMs: [10] });
      await m.deliver(statusEventFor(guestOrder())!, 0);
      await vi.advanceTimersByTimeAsync(20);
      expect(refused).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('does nothing when not configured', () => {
    const fetchImpl = vi.fn();
    const n = new GuestChannelNotifier({ url: '', secret: '', fetchImpl });
    n.statusChanged(guestOrder());
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});
