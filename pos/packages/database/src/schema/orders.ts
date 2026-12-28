import { pgTable, pgEnum, uuid, varchar, text, numeric, integer, timestamp, index, uniqueIndex } from 'drizzle-orm/pg-core';
import { menuItems } from './menu.js';

export const orderStatus = pgEnum('order_status', [
  'placed',
  'accepted',
  'preparing',
  'ready',
  'delivered',
  'cancelled',
]);

/** Whether staff bound the order to a HAIP stay when it was placed. Null for orders from before Phase 1. */
export const verificationStatus = pgEnum('verification_status', ['verified', 'unverified']);

export const orders = pgTable(
  'orders',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    propertyId: uuid('property_id').notNull(),
    orderNumber: varchar('order_number', { length: 30 }).notNull(),
    roomNumber: varchar('room_number', { length: 20 }).notNull(),
    status: orderStatus('status').notNull().default('placed'),
    subtotal: numeric('subtotal', { precision: 12, scale: 2 }).notNull(),
    currencyCode: varchar('currency_code', { length: 3 }).notNull(),
    notes: text('notes'),
    placedBy: varchar('placed_by', { length: 100 }),
    deliveredAt: timestamp('delivered_at', { withTimezone: true }),
    cancelledAt: timestamp('cancelled_at', { withTimezone: true }),
    // The HAIP stay this order is for (INTEGRATION_DESIGN.md §4.5). Room number stays the delivery room.
    haipReservationId: uuid('haip_reservation_id'),
    haipFolioId: uuid('haip_folio_id'),
    verificationStatus: verificationStatus('verification_status'),
    // First name + last initial the staff member confirmed with the guest, e.g. "Ada L.". Nothing more.
    verifiedGuestName: varchar('verified_guest_name', { length: 120 }),
    verifiedAt: timestamp('verified_at', { withTimezone: true }),
    // Where the order came from: 'staff' (POS screen) or 'guest_channel' (the StayX guest app).
    source: varchar('source', { length: 20 }).notNull().default('staff'),
    // Guest channel: StayX's ticket transactionId (idempotency key) and its reference, e.g. ORD-12345.
    externalRef: varchar('external_ref', { length: 100 }),
    externalRequestRef: varchar('external_request_ref', { length: 40 }),
    // 'charge_to_room' or 'pay_at_delivery'. Staff orders are charged to the room.
    paymentMethod: varchar('payment_method', { length: 30 }).notNull().default('charge_to_room'),
    // The hotel's rates when the order was placed, and the amounts on the subtotal. The folio
    // charge is grand_total (subtotal + GST + service charge). Null grand_total: an order from
    // before Step 5, charged its subtotal.
    gstRatePercent: numeric('gst_rate_percent', { precision: 5, scale: 2 }).notNull().default('0'),
    serviceChargePercent: numeric('service_charge_percent', { precision: 5, scale: 2 }).notNull().default('0'),
    taxTotal: numeric('tax_total', { precision: 12, scale: 2 }).notNull().default('0'),
    serviceCharge: numeric('service_charge', { precision: 12, scale: 2 }).notNull().default('0'),
    grandTotal: numeric('grand_total', { precision: 12, scale: 2 }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    orderNumberUnique: uniqueIndex('orders_property_order_number_unique').on(t.propertyId, t.orderNumber),
    statusIdx: index('orders_property_status_idx').on(t.propertyId, t.status),
    externalRefUnique: uniqueIndex('orders_property_source_external_ref_unique').on(t.propertyId, t.source, t.externalRef),
  }),
);

export const orderItems = pgTable(
  'order_items',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    propertyId: uuid('property_id').notNull(),
    orderId: uuid('order_id').notNull().references(() => orders.id),
    menuItemId: uuid('menu_item_id').references(() => menuItems.id),
    // Snapshots, so later menu edits never change past orders
    name: varchar('name', { length: 255 }).notNull(),
    unitPrice: numeric('unit_price', { precision: 12, scale: 2 }).notNull(),
    quantity: integer('quantity').notNull(),
    lineTotal: numeric('line_total', { precision: 12, scale: 2 }).notNull(),
    notes: text('notes'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    orderIdx: index('order_items_order_idx').on(t.propertyId, t.orderId),
  }),
);