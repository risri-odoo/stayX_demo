import { describe, expect, it, vi } from 'vitest';
import { StayXPosAdapter, posPaymentMethod, type PosSubmitOrderInput } from './PosAdapter.js';
import { lineNote } from './PosOrderSync.js';

const input: PosSubmitOrderInput = {
  hotelId: 'h',
  propertyId: 'a0000001-0000-4000-a000-000000000001',
  ticketId: 't',
  transactionId: '9a6c1f3e-0b3c-4f7e-9d2a-1b2c3d4e5f60',
  requestReference: 'ORD-12345',
  roomNumber: '101',
  reservationId: 'f1000001-0000-4000-a000-000000000008',
  guestName: 'David P.',
  paymentMethod: 'CHARGE_TO_ROOM',
  notes: 'As Soon As Possible',
  currency: 'USD',
  items: [{ code: 'PANEER_TIKKA', name: 'Paneer Tikka', quantity: 2, unitPrice: 9.5, notes: 'Large · Spicy' }],
  subtotal: 19,
  taxTotal: 0.95,
  serviceCharge: 1.9,
  grandTotal: 21.85,
  isDemo: false,
};

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

function adapter(responses: Response[], sendDemoOrders = false) {
  const fetchImpl = vi.fn(async (url: string | URL) =>
    String(url).endsWith('/token') ? json(200, { access_token: 'tkn', expires_in: 300 }) : responses.shift()!,
  );
  const a = new StayXPosAdapter({
    baseUrl: 'http://pos-api:4000/api/v1',
    tokenUrl: 'http://keycloak/token',
    clientId: 'stayx-guest-channel',
    clientSecret: 's',
    sendDemoOrders,
    fetchImpl: fetchImpl as unknown as typeof fetch,
  });
  return { a, fetchImpl };
}

describe('StayXPosAdapter', () => {
  it('sends the order with StayX prices and returns the POS order id', async () => {
    const { a, fetchImpl } = adapter([json(201, { id: 'pos-1', orderNumber: 'RS-261228-ABCD' })]);
    await expect(a.submitOrder(input)).resolves.toMatchObject({ status: 'SUBMITTED', posOrderId: 'pos-1', posOrderNumber: 'RS-261228-ABCD' });
    const call = fetchImpl.mock.calls.find(([u]) => String(u).endsWith('/guest-channel/orders'))!;
    const body = JSON.parse(String((call[1] as RequestInit).body));
    expect(body).toMatchObject({
      transactionId: input.transactionId,
      paymentMethod: 'charge_to_room',
      subtotal: '19.00',
      guestName: 'David P.',
      items: [{ code: 'PANEER_TIKKA', unitPrice: '9.50', quantity: 2, notes: 'Large · Spicy' }],
    });
    expect((call[1] as RequestInit).headers).toMatchObject({ Authorization: 'Bearer tkn' });
  });

  it('a repeat (200) counts as submitted', async () => {
    const { a } = adapter([json(200, { id: 'pos-1', orderNumber: 'RS-1' })]);
    await expect(a.submitOrder(input)).resolves.toMatchObject({ status: 'SUBMITTED', posOrderId: 'pos-1' });
  });

  it('4xx is REJECTED (not retried), 5xx is FAILED (retried by the sweeper)', async () => {
    await expect(adapter([json(409, { message: 'not in-house' })]).a.submitOrder(input)).resolves.toMatchObject({ status: 'REJECTED' });
    await expect(adapter([json(503, {})]).a.submitOrder(input)).resolves.toMatchObject({ status: 'FAILED' });
  });

  it('skips demo-flagged tickets unless POS_SEND_DEMO_ORDERS is on', async () => {
    await expect(adapter([]).a.submitOrder({ ...input, isDemo: true })).resolves.toMatchObject({ status: 'SKIPPED_DEMO' });
    await expect(adapter([json(201, { id: 'p' })], true).a.submitOrder({ ...input, isDemo: true })).resolves.toMatchObject({ status: 'SUBMITTED' });
  });

  it('cancel: 200 cancelled, 409 too late', async () => {
    await expect(adapter([json(200, {})]).a.cancelOrder({ propertyId: 'p', transactionId: 'x' })).resolves.toEqual({ status: 'CANCELLED' });
    await expect(adapter([json(409, { message: 'accepted' })]).a.cancelOrder({ propertyId: 'p', transactionId: 'x' })).resolves.toMatchObject({ status: 'TOO_LATE' });
  });
});

describe('kitchen line notes and payment methods', () => {
  it('portion, spice, add-ons and the guest note in one line', () => {
    expect(lineNote({ portion: 'Large', spiceLevel: 'Spicy', addOns: [{ name: 'Extra cheese' }] }, 'no onions')).toBe(
      'Large · Spicy · + Extra cheese · Note: no onions',
    );
    expect(lineNote({ portion: 'Regular', spiceLevel: null, addOns: [] }, null)).toBeNull();
  });

  it('only Charge to Room is charged to the room', () => {
    expect(posPaymentMethod('CHARGE_TO_ROOM')).toBe('charge_to_room');
    expect(posPaymentMethod('PAY_AT_DELIVERY')).toBe('pay_at_delivery');
  });
});
