import { describe, it, expect } from 'vitest';
import { Decimal } from 'decimal.js';
import { buildInboundCharge, folioAmount, type ChargeableOrder } from './charge-mapper.js';

// Demo INR/USD switch, option (b): HAIP's property and folios stay USD; in INR mode the POS
// posts the USD amount at the demo rate and keeps the INR total in the description.
const inrOrder: ChargeableOrder = {
  orderNumber: 'RS-261228-AB12',
  roomNumber: '101',
  subtotal: '800.00',
  grandTotal: '920.00',
  gstRatePercent: '5.00',
  serviceChargePercent: '10.00',
  currencyCode: 'INR',
  deliveredAt: new Date('2026-12-28T12:00:00Z'),
  updatedAt: new Date('2026-12-28T12:00:00Z'),
  items: [{}, {}],
};
const usdFolio = { folioCurrencyCode: 'USD', folioFxRate: '83.0000' };

describe('folio currency conversion', () => {
  it('converts an INR total to USD at the demo rate, half-up to cents', () => {
    expect(folioAmount(new Decimal('920.00'), 'INR', usdFolio)).toEqual({ currencyCode: 'USD', amount: '11.08', rate: '83' });
    // 41.5 / 83 = 0.5 exactly; 0.415 rounds half-up
    expect(folioAmount(new Decimal('41.50'), 'INR', usdFolio)?.amount).toBe('0.50');
    expect(folioAmount(new Decimal('34.445'), 'INR', { folioCurrencyCode: 'USD', folioFxRate: '83' })?.amount).toBe('0.42');
  });

  it('does nothing without a folio currency, or when the order is already in it', () => {
    expect(folioAmount(new Decimal('25.30'), 'USD', usdFolio)).toBeNull();
    expect(folioAmount(new Decimal('920'), 'INR', { folioCurrencyCode: null, folioFxRate: null })).toBeNull();
    expect(folioAmount(new Decimal('920'), 'INR', null)).toBeNull();
  });

  it('posts the USD amount with the INR total in the description', () => {
    const charge = buildInboundCharge(inrOrder, 'stayx-rs-1', 'Asia/Kolkata', usdFolio);
    expect(charge.amount).toBe('11.08');
    expect(charge.currencyCode).toBe('USD');
    expect(charge.description).toBe('Room service RS-261228-AB12 (2 item lines) incl. GST 5% + SC 10% (INR 920.00 at 83 INR/USD)');
  });

  it('USD mode is unchanged', () => {
    const charge = buildInboundCharge({ ...inrOrder, currencyCode: 'USD', grandTotal: '25.30' }, 'v', 'UTC', { folioCurrencyCode: null, folioFxRate: null });
    expect(charge).toMatchObject({ amount: '25.30', currencyCode: 'USD', description: 'Room service RS-261228-AB12 (2 item lines) incl. GST 5% + SC 10%' });
  });
});
