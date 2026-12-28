import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { inrFromUsd, portionsFor, pricesInBoth, usdDeltaFromInr, usdFromInr } from './syncMenu.js';

const repoRoot = fileURLToPath(new URL('../../../../../', import.meta.url));
const menuPath = `${repoRoot}menu/demo-menu.json`;
const hasRepo = existsSync(menuPath);

describe('shared demo menu price rules (same as pos/scripts/menu-prices.mjs)', () => {
  it('converts a missing price with the demo exchange rate', () => {
    expect(usdFromInr(280, 83)).toBe(3.5);
    expect(inrFromUsd(18.5, 83)).toBe(1540);
    expect(usdFromInr(10, 83)).toBe(0.5); // never below 0.50
    expect(pricesInBoth({ code: 'A', priceInr: 280 }, 83)).toEqual({ inr: 280, usd: 3.5 });
    expect(pricesInBoth({ code: 'B', priceUsd: 22 }, 83)).toEqual({ inr: 1830, usd: 22 });
    expect(pricesInBoth({ code: 'C', priceInr: 300, priceUsd: 4 }, 83)).toEqual({ inr: 300, usd: 4 });
    expect(() => pricesInBoth({ code: 'D' }, 83)).toThrow(/neither/);
  });

  it('keeps zero deltas at zero and picks the delta for the hotel currency', () => {
    expect(usdDeltaFromInr(0, 83)).toBe(0);
    const first = portionsFor([{ label: 'Regular', delta: 0 }, { label: 'Large', delta: 120 }], 'USD', 83);
    expect(first).toEqual([
      { label: 'Regular', delta: 0, deltaInr: 0, deltaUsd: 0 },
      { label: 'Large', delta: 1.5, deltaInr: 120, deltaUsd: 1.5 },
    ]);
    // After the first sync the stored per-currency deltas win, whatever `delta` says.
    expect(portionsFor(first, 'INR', 83)[1]).toEqual({ label: 'Large', delta: 120, deltaInr: 120, deltaUsd: 1.5 });
  });
});

describe.skipIf(!hasRepo)('menu/demo-menu.json is the union of both demo menus', () => {
  const menu = hasRepo ? JSON.parse(readFileSync(menuPath, 'utf8')) : { items: [], categories: [] };
  const codes = menu.items.map((i: { code: string }) => i.code);

  it('has unique codes, known categories and a price for every item', () => {
    expect(new Set(codes).size).toBe(codes.length);
    const cats = new Set(menu.categories.map((c: { code: string }) => c.code));
    for (const item of menu.items) {
      expect(cats.has(item.category)).toBe(true);
      expect(() => pricesInBoth(item, menu.fxInrPerUsd)).not.toThrow();
    }
  });

  it('contains every StayX demo catalog item and every POS demo seed item', () => {
    const catalog = readFileSync(new URL('../demo/demoCatalog.ts', import.meta.url), 'utf8');
    const stayxCodes = [...catalog.matchAll(/code: '([A-Z_]+)',\s*categoryCode:/g)].map((m) => m[1]);
    expect(stayxCodes.length).toBeGreaterThan(0);
    for (const code of stayxCodes) expect(codes).toContain(code);

    const seed = readFileSync(`${repoRoot}pos/scripts/seed-demo.mjs`, 'utf8');
    const posNames = [...seed.matchAll(/name: '([^']+)'/g)].map((m) => m[1]);
    expect(posNames.length).toBeGreaterThan(0);
    const names = menu.items.map((i: { name: string }) => i.name);
    for (const name of posNames) expect(names).toContain(name);
  });
});
