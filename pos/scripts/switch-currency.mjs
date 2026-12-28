#!/usr/bin/env node
// Demo INR/USD switch for one hotel in the POS (scripts/switch-currency.ps1 runs it).
//
//   node scripts/switch-currency.mjs --property <id> --currency INR --folio-currency USD --fx 83
//   node scripts/switch-currency.mjs --property <id> --currency USD --folio-currency USD --fx 83 --check
//
// - Refuses (exit 3) while the hotel has an open order (not delivered or cancelled) or an
//   outbox charge that is not posted or resolved: their amounts are in the old currency.
// - Sets the hotel's currency and every menu item's active price from price_inr / price_usd
//   (refuses if an item has no price in the new currency; run scripts/menu-sync.mjs first).
// - HAIP's folio stays in --folio-currency: when the hotel currency differs, folio charges are
//   converted at --fx (units of the hotel currency per 1 folio unit) and keep the original total
//   in their description. When they are the same, no conversion is set.
// --check only reports what is open. Prints one JSON line.
//
// Database: DATABASE_URL (development default: the docker-compose database).
import { createRequire } from 'node:module';

const DEV_DATABASE_URL = 'postgres://stayx:stayx@localhost:5433/stayx_pos';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SUPPORTED = ['INR', 'USD'];

function fail(message, code = 2) {
  console.error(`switch-currency: ${message}`);
  process.exit(code);
}

const args = process.argv.slice(2);
const opt = (name) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};
const propertyId = opt('property');
const currency = opt('currency')?.toUpperCase();
const folioCurrency = (opt('folio-currency') ?? 'USD').toUpperCase();
const fx = opt('fx');
const checkOnly = args.includes('--check');
if (!propertyId || !UUID.test(propertyId)) fail('--property <HAIP property UUID> is required');
if (!SUPPORTED.includes(currency)) fail(`--currency must be one of ${SUPPORTED.join(', ')}`);
if (!/^[A-Z]{3}$/.test(folioCurrency)) fail('--folio-currency must be a 3-letter code');
if (currency !== folioCurrency && !(Number(fx) > 0)) fail('--fx must be a positive number when the folio currency differs');

function databaseUrl() {
  const url = process.env.DATABASE_URL?.trim();
  if (url) {
    if (process.env.NODE_ENV === 'production' && /\/\/stayx:stayx@/.test(url)) fail('DATABASE_URL uses the development credentials; not allowed when NODE_ENV=production');
    return url;
  }
  if (process.env.NODE_ENV === 'production') fail('DATABASE_URL must be set when NODE_ENV=production');
  return DEV_DATABASE_URL;
}

const postgres = createRequire(new URL('../apps/api/package.json', import.meta.url))('postgres');
const sql = postgres(databaseUrl(), { max: 1, onnotice: () => {} });

try {
  const [property] = await sql`select id, name, currency_code from properties where id = ${propertyId}`;
  if (!property) fail(`property ${propertyId} is not registered`);

  const openOrders = await sql`
    select order_number, status from orders
    where property_id = ${propertyId} and status not in ('delivered', 'cancelled')
    order by created_at limit 20`;
  const openOutbox = await sql`
    select o.order_number, x.status from haip_post_outbox x join orders o on o.id = x.order_id
    where x.property_id = ${propertyId} and x.status not in ('posted', 'resolved')
    order by x.created_at limit 20`;
  const open = {
    orders: openOrders.map((r) => `${r.order_number} (${r.status})`),
    outbox: openOutbox.map((r) => `${r.order_number} (${r.status})`),
  };
  if (checkOnly) {
    console.log(JSON.stringify({ property: property.name, currency: property.currency_code.trim(), open }));
    process.exit(0);
  }
  if (open.orders.length || open.outbox.length) {
    console.log(JSON.stringify({ refused: true, property: property.name, open }));
    fail(`${property.name} has open orders or outbox charges; finish or cancel them first`, 3);
  }

  const missing = await sql`
    select coalesce(code, name) as item from menu_items
    where property_id = ${propertyId} and ${currency === 'INR' ? sql`price_inr` : sql`price_usd`} is null`;
  if (missing.length) fail(`no ${currency} price for: ${missing.map((r) => r.item).join(', ')} (run scripts/sync-menu.ps1)`);

  const conversion = currency === folioCurrency ? { code: null, rate: null } : { code: folioCurrency, rate: String(fx) };
  let items = 0;
  await sql.begin(async (tx) => {
    await tx`
      update properties set currency_code = ${currency}, folio_currency_code = ${conversion.code},
        folio_fx_rate = ${conversion.rate}, updated_at = now()
      where id = ${propertyId}`;
    const updated = await tx`
      update menu_items set price = ${currency === 'INR' ? sql`price_inr` : sql`price_usd`},
        currency_code = ${currency}, updated_at = now()
      where property_id = ${propertyId}
      returning id`;
    items = updated.length;
  });
  console.log(JSON.stringify({
    property: property.name,
    from: property.currency_code.trim(),
    currency,
    folio: conversion.code ? `${conversion.code} at ${conversion.rate} ${currency}/${conversion.code}` : currency,
    menuItems: items,
  }));
} finally {
  await sql.end({ timeout: 5 });
}
