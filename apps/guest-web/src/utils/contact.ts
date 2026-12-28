const DEMO_FALLBACK_PHONE =
  (import.meta.env.VITE_DEMO_RECEPTION_PHONE as string | undefined)?.trim() || '+919876543210';

/**
 * Returns the hotel-configured reception phone if present and meaningful,
 * otherwise falls back to the configurable demo placeholder (`VITE_DEMO_RECEPTION_PHONE`).
 */
export function resolveReceptionPhone(hotelPhone?: string | null): {
  raw: string;
  display: string;
  href: string;
  isDemoFallback: boolean;
} {
  const cleaned = hotelPhone?.trim() ?? '';
  const isReal = cleaned.length > 0 && cleaned !== '0';
  const raw = isReal ? cleaned : DEMO_FALLBACK_PHONE;
  const normalized = raw.replace(/[^\d+]/g, '');
  return {
    raw: normalized,
    display: formatPhoneDisplay(normalized),
    href: `tel:${normalized}`,
    isDemoFallback: !isReal,
  };
}

export function formatPhoneDisplay(phone: string): string {
  const m = phone.match(/^\+91(\d{5})(\d{5})$/);
  if (m) return `+91 ${m[1]} ${m[2]}`;
  return phone;
}
