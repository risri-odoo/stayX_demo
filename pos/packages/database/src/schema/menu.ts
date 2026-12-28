import { pgTable, uuid, varchar, text, numeric, boolean, integer, timestamp, index, uniqueIndex } from 'drizzle-orm/pg-core';

export const menuItems = pgTable(
  'menu_items',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    propertyId: uuid('property_id').notNull(),
    /** Shared item code (menu/demo-menu.json), matched with the StayX guest app. */
    code: varchar('code', { length: 64 }),
    category: varchar('category', { length: 100 }),
    name: varchar('name', { length: 255 }).notNull(),
    description: text('description'),
    price: numeric('price', { precision: 12, scale: 2 }).notNull(),
    currencyCode: varchar('currency_code', { length: 3 }).notNull(),
    /** Prices per currency for the demo INR/USD switch; price follows the hotel currency. */
    priceInr: numeric('price_inr', { precision: 12, scale: 2 }),
    priceUsd: numeric('price_usd', { precision: 12, scale: 2 }),
    isAvailable: boolean('is_available').notNull().default(true),
    sortOrder: integer('sort_order').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    propertyIdx: index('menu_items_property_idx').on(t.propertyId),
    propertyCodeUnique: uniqueIndex('menu_items_property_code_unique').on(t.propertyId, t.code),
  }),
);