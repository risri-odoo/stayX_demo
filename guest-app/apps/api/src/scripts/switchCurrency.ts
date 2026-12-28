/**
 * Demo INR/USD switch for the StayX hotel (scripts/switch-currency.ps1 runs it).
 *
 *   node apps/api/dist/scripts/switchCurrency.js --currency INR --fx 83
 *   node apps/api/dist/scripts/switchCurrency.js --currency USD --fx 83 --check
 *
 * - Refuses (exit 3) while a dining order of the hotel is still open (not completed or
 *   cancelled): its prices are in the old currency.
 * - Sets the hotel's currency and symbol, and every menu item's price, portion deltas and
 *   add-on deltas from their INR / USD values (scripts/syncMenu.ts fills them; a missing
 *   delta is converted at --fx, a missing item price is refused).
 * --check only reports what is open. Prints one JSON line. Env: DATABASE_URL; optional
 * STAYX_HOTEL_CODE (default HAIP_DEMO).
 */
import { Prisma } from '@prisma/client';
import { prisma } from '../database/prisma.js';
import { portionsFor, usdDeltaFromInr } from './syncMenu.js';

const SYMBOLS: Record<string, string> = { INR: '₹', USD: '$' };

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

async function main(): Promise<number> {
  const currency = (arg('currency') ?? '').toUpperCase() as 'INR' | 'USD';
  if (!(currency in SYMBOLS)) throw new Error('--currency must be INR or USD');
  const fx = Number(arg('fx') ?? '83');
  if (!(fx > 0)) throw new Error('--fx must be a positive number');
  const code = process.env.STAYX_HOTEL_CODE || 'HAIP_DEMO';
  const hotel = await prisma.hotel.findUnique({ where: { code } });
  if (!hotel) throw new Error(`StayX hotel ${code} not found`);

  const open = await prisma.ticket.findMany({
    where: { hotelId: hotel.id, recordType: 'DINING_ORDER', cancelledAtUtc: null, status: { not: 'COMPLETED' } },
    select: { requestReference: true, status: true },
    take: 20,
  });
  const openList = open.map((t) => `${t.requestReference} (${t.status})`);
  if (process.argv.includes('--check')) {
    process.stdout.write(JSON.stringify({ hotel: hotel.code, currency: hotel.currency, open: openList }) + '\n');
    return 0;
  }
  if (openList.length) {
    process.stdout.write(JSON.stringify({ refused: true, hotel: hotel.code, open: openList }) + '\n');
    process.stderr.write('switchCurrency: the hotel has open dining orders; finish or cancel them first\n');
    return 3;
  }

  const items = await prisma.menuItem.findMany({ where: { hotelId: hotel.id }, include: { addOns: true } });
  const missing = items.filter((i) => (currency === 'INR' ? i.priceInr : i.priceUsd) == null).map((i) => i.code);
  if (missing.length) throw new Error(`no ${currency} price for: ${missing.join(', ')} (run scripts/sync-menu.ps1)`);

  await prisma.$transaction(async (tx) => {
    await tx.hotel.update({ where: { id: hotel.id }, data: { currency, currencySymbol: SYMBOLS[currency] } });
    for (const item of items) {
      const portions = portionsFor((item.portions as Array<{ label: string; delta: number }>) ?? [], currency, fx);
      await tx.menuItem.update({
        where: { id: item.id },
        data: { price: (currency === 'INR' ? item.priceInr : item.priceUsd)!, currency, portions },
      });
      for (const addOn of item.addOns) {
        const inr = addOn.priceDeltaInr != null ? Number(addOn.priceDeltaInr) : Number(addOn.priceDelta);
        const usd = addOn.priceDeltaUsd != null ? Number(addOn.priceDeltaUsd) : usdDeltaFromInr(inr, fx);
        await tx.menuAddOn.update({
          where: { id: addOn.id },
          data: {
            priceDeltaInr: new Prisma.Decimal(inr),
            priceDeltaUsd: new Prisma.Decimal(usd),
            priceDelta: new Prisma.Decimal(currency === 'INR' ? inr : usd),
          },
        });
      }
    }
  }, { timeout: 30_000 });
  process.stdout.write(JSON.stringify({ hotel: hotel.code, from: hotel.currency, currency, menuItems: items.length }) + '\n');
  return 0;
}

main()
  .then(async (code) => {
    await prisma.$disconnect();
    process.exit(code);
  })
  .catch(async (error) => {
    process.stderr.write(`switchCurrency: ${error instanceof Error ? error.message : String(error)}\n`);
    await prisma.$disconnect();
    process.exit(1);
  });
