import { Decimal } from 'decimal.js';

/** HAIP folio-inbound request body. No propertyId: the API key is bound to one property. */
export interface InboundCharge {
  roomNumber: string;
  type: 'food_beverage';
  amount: string;
  currencyCode: string;
  vendorTxnId: string;
  description: string;
  serviceDate: string;
}

/** The order fields the mapper needs. */
export interface ChargeableOrder {
  orderNumber: string;
  roomNumber: string;
  subtotal: string;
  currencyCode: string;
  /** Subtotal + GST + service charge (Step 5). Null for orders from before Step 5. */
  grandTotal?: string | null;
  gstRatePercent?: string | null;
  serviceChargePercent?: string | null;
  deliveredAt: Date | null;
  updatedAt: Date;
  items: readonly unknown[];
}

const MAX_DESCRIPTION = 255;

/** Deterministic HAIP idempotency key for an order. Never regenerate it. */
export function vendorTxnIdFor(orderId: string): string {
  return `stayx-rs-${orderId}`;
}

/** Calendar date (YYYY-MM-DD) of `instant` in an IANA time zone. */
export function calendarDateIn(instant: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(instant);
  const get = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)?.value ?? '';
  return `${get('year')}-${get('month')}-${get('day')}`;
}

/** "GST 5% + SC 10%" for the rates that are set; empty when none are. */
export function chargesLabel(order: Pick<ChargeableOrder, 'gstRatePercent' | 'serviceChargePercent'>): string {
  const parts: string[] = [];
  const gst = new Decimal(order.gstRatePercent || '0');
  const sc = new Decimal(order.serviceChargePercent || '0');
  if (gst.gt(0)) parts.push(`GST ${gst.toString()}%`);
  if (sc.gt(0)) parts.push(`SC ${sc.toString()}%`);
  return parts.join(' + ');
}

/**
 * Map a delivered order to a HAIP folio charge. `amount` is the order's grand total: the
 * subtotal plus the hotel's GST and service charge (Step 5 of the StayX integration), which
 * the description names. HAIP must have no tax rule of its own for food_beverage, or it would
 * tax twice (the demo property has none). Orders from before Step 5 post their subtotal.
 */
export function buildInboundCharge(
  order: ChargeableOrder,
  vendorTxnId: string,
  timeZone: string,
  folio?: FolioCurrency | null,
): InboundCharge {
  const charges = chargesLabel(order);
  const total = new Decimal(order.grandTotal ?? order.subtotal);
  const converted = folioAmount(total, order.currencyCode, folio);
  const original = converted ? ` (${order.currencyCode} ${total.toFixed(2)} at ${converted.rate} ${order.currencyCode}/${converted.currencyCode})` : '';
  const description = `Room service ${order.orderNumber} (${order.items.length} item lines)${charges ? ` incl. ${charges}` : ''}${original}`;
  return {
    roomNumber: order.roomNumber,
    type: 'food_beverage',
    amount: converted ? converted.amount : total.toFixed(2),
    currencyCode: converted ? converted.currencyCode : order.currencyCode,
    vendorTxnId,
    description: description.slice(0, MAX_DESCRIPTION),
    // deliveredAt is always set for delivered orders; updatedAt is a defensive fallback.
    serviceDate: calendarDateIn(order.deliveredAt ?? order.updatedAt, timeZone),
  };
}

/** The hotel's folio currency when HAIP's folio uses another one (demo INR/USD switch). */
export interface FolioCurrency {
  folioCurrencyCode: string | null;
  /** Units of the order currency per 1 unit of the folio currency, e.g. '83'. */
  folioFxRate: string | null;
}

/**
 * The total in the folio currency, or null when no conversion applies (no folio currency set,
 * or the order is already in it). Rounded half-up to cents.
 */
export function folioAmount(total: Decimal, orderCurrency: string, folio?: FolioCurrency | null) {
  const code = folio?.folioCurrencyCode?.trim();
  if (!code || !folio?.folioFxRate || code === orderCurrency) return null;
  const rate = new Decimal(folio.folioFxRate);
  if (!rate.gt(0)) return null;
  return { currencyCode: code, amount: total.div(rate).toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toFixed(2), rate: rate.toString() };
}

export type ChargeOutcome = 'posted' | 'terminal' | 'retry';

/**
 * How to treat a HAIP response.
 * - posted: 2xx.
 * - terminal: a human must fix something (room not in-house, validation, bad
 *   or revoked key, wrong URL). Retrying unchanged would fail the same way.
 * - retry: transient (5xx, 429, 408, timeout, network). NOTE: on a RETRY a 5xx
 *   is ambiguous, because HAIP answers a duplicate vendorTxnId with 500.
 */
export function classifyResponse(result: number | 'timeout' | 'network'): ChargeOutcome {
  if (result === 'timeout' || result === 'network') return 'retry';
  if (result >= 200 && result < 300) return 'posted';
  if (result >= 500 || result === 429 || result === 408) return 'retry';
  // 400, 401, 403, 404, 422 and any other unexpected status: needs a human.
  return 'terminal';
}
