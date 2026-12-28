// Price rules for the shared demo menu (menu/demo-menu.json). The StayX guest app applies the
// same rules in guest-app/apps/api/src/scripts/syncMenu.ts; keep the two in step.
//
// An item gives priceInr and/or priceUsd. A missing one is converted with fxInrPerUsd:
// INR rounded to the nearest 10, USD to the nearest 0.50 (never below 0.50).

export function inrFromUsd(usd, fx) {
  return Math.round((usd * fx) / 10) * 10;
}

export function usdFromInr(inr, fx) {
  return Math.max(0.5, Math.round((inr / fx) * 2) / 2);
}

/** Both prices as strings with two decimals. */
export function pricesInBoth(item, fx) {
  const hasInr = typeof item.priceInr === 'number' && item.priceInr >= 0;
  const hasUsd = typeof item.priceUsd === 'number' && item.priceUsd >= 0;
  if (!hasInr && !hasUsd) throw new Error(`${item.code} has neither priceInr nor priceUsd`);
  const inr = hasInr ? item.priceInr : inrFromUsd(item.priceUsd, fx);
  const usd = hasUsd ? item.priceUsd : usdFromInr(item.priceInr, fx);
  return { inr: inr.toFixed(2), usd: usd.toFixed(2) };
}
