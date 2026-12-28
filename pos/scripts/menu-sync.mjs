#!/usr/bin/env node
// Loads the shared demo menu (menu/demo-menu.json at the repo root) into the POS for one hotel.
//
//   node scripts/menu-sync.mjs --property <HAIP property id> < demo-menu.json
//   node scripts/menu-sync.mjs --property <id> --dry-run < demo-menu.json
//
// Items are matched by code. An item without a code but with the same name (the older
// seed-demo.mjs menu) is adopted and given the code. Each item gets price_inr and price_usd;
// a missing one is filled from fxInrPerUsd. The active price follows the hotel's currency.
// POS items that are not in the file are left as they are and listed. Safe to re-run.
//
// Database: DATABASE_URL (development default: the docker-compose database).
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { pricesInBoth } from './menu-prices.mjs';

const DEV_DATABASE_URL = 'postgres://stayx:stayx@localhost:5433/stayx_pos';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CODE = /^[A-Z0-9_]{2,64}$/;

function fail(message) {
  console.error(`menu-sync: ${message}`);
  process.exit(2);
}

const args = process.argv.slice(2);
const propIdx = args.indexOf('--property');
const propertyId = propIdx >= 0 ? args[propIdx + 1] : undefined;
const dryRun = args.includes('--dry-run');
if (!propertyId || !UUID.test(propertyId)) fail('--property <HAIP property UUID> is required');

let menu;
try {
  menu = JSON.parse(readFileSync(0, 'utf8'));
} catch (error) {
  fail(`could not read the menu JSON from stdin (${error.message})`);
}
const fx = Number(menu.fxInrPerUsd);
if (!(fx > 0)) fail('fxInrPerUsd must be a positive number');
const categories = new Map((menu.categories ?? []).map((c) => [c.code, c]));
const items = menu.items ?? [];
if (items.length === 0) fail('the menu has no items');
const seen = new Set();
for (const item of items) {
  if (!CODE.test(item.code ?? '')) fail(`bad item code "${item.code}"`);
  if (seen.has(item.code)) fail(`item code ${item.code} is listed twice`);
  seen.add(item.code);
  if (!item.name) fail(`${item.code} has no name`);
  if (!categories.has(item.category)) fail(`${item.code} uses unknown category ${item.category}`);
}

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
  if (!property) fail(`property ${propertyId} is not registered (scripts/property.mjs add)`);
  const currency = property.currency_code;
  if (currency !== 'INR' && currency !== 'USD') fail(`${property.name} uses ${currency}; the demo menu has INR and USD prices only`);

  const existing = await sql`select id, code, name from menu_items where property_id = ${propertyId}`;
  const byCode = new Map(existing.filter((r) => r.code).map((r) => [r.code, r]));
  const byName = new Map(existing.filter((r) => !r.code).map((r) => [r.name.toLowerCase(), r]));
  const result = { property: property.name, currency, created: [], updated: [], notInFile: [] };
  const used = new Set();

  await sql.begin(async (tx) => {
    for (const [index, item] of items.entries()) {
      const { inr, usd } = pricesInBoth(item, fx);
      const category = categories.get(item.category);
      const values = {
        code: item.code,
        name: item.name,
        description: item.description ?? null,
        category: category.name,
        price_inr: inr,
        price_usd: usd,
        price: currency === 'INR' ? inr : usd,
        currency_code: currency,
        sort_order: (category.sortOrder ?? 0) * 100 + index,
      };
      const match = byCode.get(item.code) ?? byName.get(item.name.toLowerCase());
      if (match) {
        used.add(match.id);
        result.updated.push(item.code);
        if (!dryRun) {
          await tx`update menu_items set ${tx(values)}, updated_at = now() where id = ${match.id}`;
        }
      } else {
        result.created.push(item.code);
        if (!dryRun) await tx`insert into menu_items ${tx({ ...values, property_id: propertyId, is_available: true })}`;
      }
    }
  });
  result.notInFile = existing.filter((r) => !used.has(r.id)).map((r) => r.code ?? r.name);
  if (dryRun) result.dryRun = true;
  console.log(JSON.stringify(result));
} finally {
  await sql.end({ timeout: 5 });
}
