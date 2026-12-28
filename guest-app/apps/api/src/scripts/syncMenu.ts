/**
 * Loads the shared demo menu (menu/demo-menu.json at the stayX_demo repo root) into the
 * StayX hotel, so the guest app offers exactly the items the POS and kitchen know.
 *
 *   docker exec -i stayx-guest-api node apps/api/dist/scripts/syncMenu.js < menu/demo-menu.json
 *
 * - Categories and items are upserted by code; StayX items not in the file are marked
 *   unavailable (listed in the output), so the guest never orders something the kitchen lacks.
 * - Each item, portion and add-on gets an INR and a USD price; a missing one is converted with
 *   fxInrPerUsd using the same rules as pos/scripts/menu-prices.mjs (INR to 10, USD to 0.50).
 *   Portion and add-on deltas already in the database are taken as INR the first time
 *   (the StayX demo catalog is priced in INR).
 * - The active price, portion delta and add-on delta follow the hotel's currency (INR or USD).
 *
 * Env: DATABASE_URL; optional STAYX_HOTEL_CODE (default HAIP_DEMO). Safe to re-run.
 */
import { Prisma } from '@prisma/client';
import { prisma } from '../database/prisma.js';

type MenuFile = {
  fxInrPerUsd: number;
  categories: Array<{ code: string; name: string; sortOrder?: number }>;
  items: Array<{
    code: string;
    name: string;
    category: string;
    description?: string;
    priceInr?: number;
    priceUsd?: number;
    veg?: boolean;
  }>;
};

type Portion = { label: string; delta: number; deltaInr?: number; deltaUsd?: number };

export function inrFromUsd(usd: number, fx: number): number {
  return Math.round((usd * fx) / 10) * 10;
}

export function usdFromInr(inr: number, fx: number): number {
  return Math.max(0.5, Math.round((inr / fx) * 2) / 2);
}

/** Deltas may be zero; a non-zero INR delta never converts below 0.50 USD. */
export function usdDeltaFromInr(inr: number, fx: number): number {
  return inr === 0 ? 0 : usdFromInr(inr, fx);
}

export function pricesInBoth(item: { code: string; priceInr?: number; priceUsd?: number }, fx: number) {
  const hasInr = typeof item.priceInr === 'number' && item.priceInr >= 0;
  const hasUsd = typeof item.priceUsd === 'number' && item.priceUsd >= 0;
  if (!hasInr && !hasUsd) throw new Error(`${item.code} has neither priceInr nor priceUsd`);
  return {
    inr: hasInr ? item.priceInr! : inrFromUsd(item.priceUsd!, fx),
    usd: hasUsd ? item.priceUsd! : usdFromInr(item.priceInr!, fx),
  };
}

/** Portions with both deltas filled in and `delta` set for the given currency. */
export function portionsFor(portions: Portion[], currency: 'INR' | 'USD', fx: number): Portion[] {
  return portions.map((p) => {
    const deltaInr = p.deltaInr ?? Number(p.delta || 0);
    const deltaUsd = p.deltaUsd ?? usdDeltaFromInr(deltaInr, fx);
    return { label: p.label, delta: currency === 'INR' ? deltaInr : deltaUsd, deltaInr, deltaUsd };
  });
}

async function readStdin(): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks).toString('utf8');
}

async function main() {
  const menu = JSON.parse((await readStdin()).replace(/^\uFEFF/, '')) as MenuFile;
  const fx = Number(menu.fxInrPerUsd);
  if (!(fx > 0)) throw new Error('fxInrPerUsd must be a positive number');
  const code = process.env.STAYX_HOTEL_CODE || 'HAIP_DEMO';
  const hotel = await prisma.hotel.findUnique({ where: { code } });
  if (!hotel) throw new Error(`StayX hotel ${code} not found; run scripts/sync-guest-app.ps1 first`);
  const currency = hotel.currency as 'INR' | 'USD';
  if (currency !== 'INR' && currency !== 'USD') throw new Error(`hotel currency ${hotel.currency} is not INR or USD`);

  const categoryIds = new Map<string, string>();
  for (const c of menu.categories) {
    const row = await prisma.menuCategory.upsert({
      where: { hotelId_code: { hotelId: hotel.id, code: c.code } },
      update: { name: c.name, sortOrder: c.sortOrder ?? 0, isActive: true },
      create: { hotelId: hotel.id, code: c.code, name: c.name, sortOrder: c.sortOrder ?? 0 },
    });
    categoryIds.set(c.code, row.id);
  }

  const result = { hotel: hotel.code, currency, created: [] as string[], updated: [] as string[], madeUnavailable: [] as string[] };
  const codes = new Set<string>();
  for (const [index, item] of menu.items.entries()) {
    const categoryId = categoryIds.get(item.category);
    if (!categoryId) throw new Error(`${item.code} uses unknown category ${item.category}`);
    codes.add(item.code);
    const { inr, usd } = pricesInBoth(item, fx);
    const price = currency === 'INR' ? inr : usd;
    const existing = await prisma.menuItem.findUnique({
      where: { hotelId_code: { hotelId: hotel.id, code: item.code } },
      include: { addOns: true },
    });
    const common = {
      name: item.name,
      description: item.description ?? '',
      categoryId,
      price: new Prisma.Decimal(price),
      currency,
      priceInr: new Prisma.Decimal(inr),
      priceUsd: new Prisma.Decimal(usd),
      isVegetarian: item.veg ?? true,
      isAvailable: true,
      sortOrder: index + 1,
    };
    if (existing) {
      const portions = portionsFor((existing.portions as Portion[]) ?? [], currency, fx);
      await prisma.menuItem.update({ where: { id: existing.id }, data: { ...common, portions } });
      for (const addOn of existing.addOns) {
        const deltaInr = addOn.priceDeltaInr != null ? Number(addOn.priceDeltaInr) : Number(addOn.priceDelta);
        const deltaUsd = addOn.priceDeltaUsd != null ? Number(addOn.priceDeltaUsd) : usdDeltaFromInr(deltaInr, fx);
        await prisma.menuAddOn.update({
          where: { id: addOn.id },
          data: {
            priceDeltaInr: new Prisma.Decimal(deltaInr),
            priceDeltaUsd: new Prisma.Decimal(deltaUsd),
            priceDelta: new Prisma.Decimal(currency === 'INR' ? deltaInr : deltaUsd),
          },
        });
      }
      result.updated.push(item.code);
    } else {
      // Items that came from the POS menu: one portion, no spice choice, all day.
      await prisma.menuItem.create({
        data: {
          ...common,
          hotelId: hotel.id,
          code: item.code,
          mealTypes: ['ALL'],
          spiceLevels: item.category === 'MAIN_COURSE' || item.category === 'STARTERS' ? ['Mild', 'Medium', 'Spicy'] : [],
          portions: [{ label: 'Regular', delta: 0, deltaInr: 0, deltaUsd: 0 }],
          prepTimeMinutes: item.category === 'DRINKS' ? 10 : 25,
        },
      });
      result.created.push(item.code);
    }
  }

  const extra = await prisma.menuItem.findMany({ where: { hotelId: hotel.id, code: { notIn: [...codes] }, isAvailable: true } });
  for (const item of extra) {
    await prisma.menuItem.update({ where: { id: item.id }, data: { isAvailable: false } });
    result.madeUnavailable.push(item.code);
  }
  process.stdout.write(JSON.stringify(result) + '\n');
}

if (process.argv[1]?.includes('syncMenu')) {
  main()
    .then(() => prisma.$disconnect())
    .catch(async (error) => {
      process.stderr.write(`syncMenu: ${error instanceof Error ? error.message : String(error)}\n`);
      await prisma.$disconnect();
      process.exit(1);
    });
}
