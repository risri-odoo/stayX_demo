import { describe, it, expect, vi } from 'vitest';
import { orderCharges, postsToFolio } from './order-pricing.js';
import { buildInboundCharge, chargesLabel } from '../haip/charge-mapper.js';
import { OrdersService, type Order } from './orders.service.js';
import { NotConfiguredStayLookup } from '../haip/stay-lookup.js';
import type { Db } from '../database/database.module.js';
import type { MenuService } from '../menu/menu.service.js';
import type { OrderEventsService } from '../events/order-events.service.js';
import type { HaipQueue } from '../haip/haip-queue.service.js';
import type { PropertyDirectory } from '../properties/properties.service.js';

const PROPERTY_ID = 'a0000001-0000-4000-a000-000000000001';
const hotel = { gstRatePercent: '5.00', serviceChargePercent: '10.00', postPaymentMethods: 'charge_to_room' };

describe('orderCharges (GST and service charge on the subtotal)', () => {
  it('adds GST 5% and SC 10% of the subtotal, rounded to cents', () => {
    expect(orderCharges('800.00', hotel)).toEqual({
      gstRatePercent: '5.00',
      serviceChargePercent: '10.00',
      taxTotal: '40.00',
      serviceCharge: '80.00',
      grandTotal: '920.00',
    });
    // 33.33 × 5% = 1.6665 → 1.67; × 10% = 3.333 → 3.33
    expect(orderCharges('33.33', hotel)).toMatchObject({ taxTotal: '1.67', serviceCharge: '3.33', grandTotal: '38.33' });
  });

  it('no rates: the total is the subtotal', () => {
    expect(orderCharges('22.00', { gstRatePercent: '0', serviceChargePercent: '0' })).toMatchObject({ grandTotal: '22.00', taxTotal: '0.00' });
  });
});

describe('postsToFolio', () => {
  it('posts only the payment methods the hotel lists', () => {
    expect(postsToFolio('charge_to_room', hotel)).toBe(true);
    expect(postsToFolio('pay_at_delivery', hotel)).toBe(false);
    expect(postsToFolio('pay_at_delivery', { postPaymentMethods: 'charge_to_room, pay_at_delivery' })).toBe(true);
    // No hotel row (should not happen): the old behaviour, charge to the room.
    expect(postsToFolio('charge_to_room', null)).toBe(true);
  });
});

describe('folio charge', () => {
  const order = {
    orderNumber: 'RS-261228-ABCD',
    roomNumber: '101',
    subtotal: '800.00',
    currencyCode: 'USD',
    deliveredAt: new Date('2026-12-28T10:00:00Z'),
    updatedAt: new Date('2026-12-28T10:00:00Z'),
    items: [{}, {}],
  };

  it('posts the grand total and names the charges', () => {
    const charge = buildInboundCharge({ ...order, grandTotal: '920.00', gstRatePercent: '5.00', serviceChargePercent: '10.00' }, 'stayx-rs-x', 'UTC');
    expect(charge.amount).toBe('920.00');
    expect(charge.description).toBe('Room service RS-261228-ABCD (2 item lines) incl. GST 5% + SC 10%');
  });

  it('an order from before Step 5 posts its subtotal, with no charges named', () => {
    const charge = buildInboundCharge({ ...order, grandTotal: null }, 'stayx-rs-x', 'UTC');
    expect(charge.amount).toBe('800.00');
    expect(charge.description).toBe('Room service RS-261228-ABCD (2 item lines)');
    expect(chargesLabel({ gstRatePercent: '0', serviceChargePercent: '10' })).toBe('SC 10%');
  });
});

describe('delivered: which orders reach the folio', () => {
  function serviceFor(paymentMethod: string) {
    const row = { id: 'o1', propertyId: PROPERTY_ID, status: 'delivered', paymentMethod, source: 'staff' } as unknown as Order;
    const insert = vi.fn(() => ({ values: () => ({ onConflictDoNothing: () => ({ returning: () => Promise.resolve([{ id: 'out-1' }]) }) }) }));
    const tx = {
      select: () => ({ from: () => ({ where: () => Promise.resolve([{ status: 'ready' }]) }) }),
      update: () => ({ set: () => ({ where: () => ({ returning: () => Promise.resolve([row]) }) }) }),
      insert,
    };
    const db = { transaction: vi.fn((fn: (t: unknown) => unknown) => fn(tx)) };
    const queue = { enqueue: vi.fn().mockResolvedValue(undefined) };
    const directory: PropertyDirectory = { find: () => Promise.resolve({ id: PROPERTY_ID, ...hotel } as never) };
    const service = new OrdersService(
      db as unknown as Db,
      {} as MenuService,
      { emitOrderCreated: vi.fn(), emitOrderStatusChanged: vi.fn() } as unknown as OrderEventsService,
      queue as unknown as HaipQueue,
      new NotConfiguredStayLookup(),
      directory,
    );
    return { service, insert, queue };
  }

  it('charge to room: an outbox row is written and queued', async () => {
    const { service, insert, queue } = serviceFor('charge_to_room');
    await service.updateStatus('o1', PROPERTY_ID, 'delivered');
    expect(insert).toHaveBeenCalledTimes(1);
    expect(queue.enqueue).toHaveBeenCalledWith('out-1');
  });

  it('pay at delivery: nothing goes to the folio', async () => {
    const { service, insert, queue } = serviceFor('pay_at_delivery');
    await service.updateStatus('o1', PROPERTY_ID, 'delivered');
    expect(insert).not.toHaveBeenCalled();
    expect(queue.enqueue).not.toHaveBeenCalled();
  });
});
