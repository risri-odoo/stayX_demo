import { sql } from 'drizzle-orm';
import { pgTable, uuid, varchar, boolean, timestamp, char, check, numeric } from 'drizzle-orm/pg-core';

/**
 * The hotels POS serves (AUDIT.md item 4). The id IS the HAIP property id: staff tokens
 * carry HAIP property ids in property_ids, so there is nothing to translate.
 * Managed with scripts/property.mjs (no API or screen yet).
 */
export const properties = pgTable('properties', {
  id: uuid('id').primaryKey(),
  name: varchar('name', { length: 200 }).notNull(),
  /** ISO 4217, e.g. USD. Menu items and orders must use it (Step 5). */
  currencyCode: char('currency_code', { length: 3 }).notNull(),
  /** IANA zone for the folio service date, e.g. America/New_York. */
  timezone: varchar('timezone', { length: 64 }).notNull(),
  /**
   * The NAME of the environment variable holding this hotel's HAIP folio-inbound key,
   * e.g. HAIP_KEY_DEMO. Never the key itself. Must start with HAIP_KEY_. Null: the hotel
   * isn't posted to HAIP (its charges park for a person).
   */
  haipApiKeyEnv: varchar('haip_api_key_env', { length: 100 }),
  /** Inactive hotels are refused like unknown ones (404). */
  active: boolean('active').notNull().default(true),
  /**
   * Charges added to every order and included in the folio charge (Step 5 of the StayX
   * integration), as percentages of the subtotal, e.g. GST 5 and service charge 10.
   * HAIP must then have no tax rule of its own for food_beverage, or it is taxed twice.
   */
  gstRatePercent: numeric('gst_rate_percent', { precision: 5, scale: 2 }).notNull().default('0'),
  serviceChargePercent: numeric('service_charge_percent', { precision: 5, scale: 2 }).notNull().default('0'),
  /** Comma list of the payment methods posted to the guest folio, e.g. charge_to_room. */
  postPaymentMethods: varchar('post_payment_methods', { length: 100 }).notNull().default('charge_to_room'),
  /**
   * Demo INR/USD switch: the currency HAIP's folio uses when it differs from currencyCode
   * (HAIP's property stays USD). Folio charges are converted at folioFxRate = units of
   * currencyCode per 1 unit of folioCurrencyCode (e.g. 83 INR per USD), and the description
   * keeps the original total. Both null: the folio uses currencyCode.
   */
  folioCurrencyCode: char('folio_currency_code', { length: 3 }),
  folioFxRate: numeric('folio_fx_rate', { precision: 12, scale: 4 }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  // The same rules as scripts/property.mjs, so a hand-written INSERT can't break them.
  check('properties_currency_code_format', sql`${t.currencyCode} ~ '^[A-Z]{3}$'`),
  check('properties_rates_range', sql`${t.gstRatePercent} >= 0 AND ${t.gstRatePercent} <= 100 AND ${t.serviceChargePercent} >= 0 AND ${t.serviceChargePercent} <= 100`),
  check('properties_folio_currency', sql`(${t.folioCurrencyCode} IS NULL AND ${t.folioFxRate} IS NULL) OR (${t.folioCurrencyCode} ~ '^[A-Z]{3}$' AND ${t.folioFxRate} > 0)`),
  check('properties_haip_api_key_env_format', sql`${t.haipApiKeyEnv} IS NULL OR ${t.haipApiKeyEnv} ~ '^HAIP_KEY_[A-Z0-9_]+$'`),
]);
