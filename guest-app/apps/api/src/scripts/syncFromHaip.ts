/**
 * Sync StayX with HAIP for one property (Step 2 of the StayX integration).
 *
 *   docker exec -i stayx-guest-api node apps/api/dist/scripts/syncFromHaip.js < state.json > result.json
 *
 * - The StayX hotel IS the HAIP property (hotels.property_id = HAIP property id).
 * - Rooms and reservations come from HAIP's in-house stays, with HAIP's real reservation,
 *   guest and folio ids. Stays no longer in-house are marked CHECKED_OUT and their guest
 *   sessions closed.
 * - One QR code per room and one PIN per stay. Only hashes are stored in StayX. The raw QR
 *   tokens and PINs travel in stdin/stdout only, so the caller keeps them outside git
 *   (scripts/sync-guest-app.ps1 writes them to secrets/). Given the previous state on stdin,
 *   the same QR codes and PINs are kept; anything missing or no longer valid is replaced.
 * - Loads StayX's demo catalog into the hotel when it has no menu yet.
 *
 * Settings (env): HAIP_BASE_URL, HAIP_OAUTH_TOKEN_URL, HAIP_CLIENT_ID, HAIP_CLIENT_SECRET,
 * HAIP_PROPERTY_ID, PUBLIC_GUEST_APP_URL; optional STAYX_HOTEL_CODE, STAYX_HOTEL_NAME,
 * STAYX_HOTEL_CURRENCY (first sync only; switch later with scripts/switch-currency.ps1).
 * Read-only towards HAIP. Never prints secrets.
 */
import crypto from 'node:crypto';
import QRCode from 'qrcode';
import { prisma } from '../database/prisma.js';
import { env } from '../config/env.js';
import { generateOpaqueToken, hashPin, hashQrToken, verifyPinHash } from '../utils/crypto.js';
import { seedDemoCatalog } from '../demo/demoCatalog.js';

interface SyncState {
  rooms?: Record<string, { qrToken?: string }>;
  pins?: Record<string, string>;
}

interface InHouseStay {
  reservationId: string;
  roomNumber: string;
  status: string;
  arrivalDate: string;
  departureDate: string;
  guestId: string;
  guestName: string;
  folioId: string | null;
}

const IN_HOUSE = 'checked_in,stayover,due_out';
const CURRENCY_SYMBOLS: Record<string, string> = { INR: '₹', USD: '$', EUR: '€', GBP: '£' };
/** Demo sessions stay usable for at least this long, even when HAIP's departure is sooner. */
const MIN_SESSION_MS = 48 * 60 * 60 * 1000;

function required(name: string, value: string): string {
  if (!value) throw new Error(`${name} is not set`);
  return value;
}

class Haip {
  private token: { value: string; expiresAt: number } | null = null;
  constructor(
    private readonly apiUrl: string,
    private readonly tokenUrl: string,
    private readonly clientId: string,
    private readonly clientSecret: string,
  ) {}

  private async accessToken(): Promise<string> {
    if (this.token && this.token.expiresAt - 30_000 > Date.now()) return this.token.value;
    const res = await fetch(this.tokenUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'client_credentials',
        client_id: this.clientId,
        client_secret: this.clientSecret,
      }).toString(),
    });
    if (!res.ok) throw new Error(`HAIP token endpoint answered HTTP ${res.status}`);
    const body = (await res.json()) as { access_token?: string; expires_in?: number };
    if (!body.access_token) throw new Error('HAIP token endpoint returned no access_token');
    this.token = { value: body.access_token, expiresAt: Date.now() + (body.expires_in ?? 60) * 1000 };
    return this.token.value;
  }

  async get(path: string): Promise<any> {
    const res = await fetch(`${this.apiUrl.replace(/\/$/, '')}${path}`, {
      headers: { Authorization: `Bearer ${await this.accessToken()}`, Accept: 'application/json' },
    });
    if (!res.ok) throw new Error(`HAIP answered HTTP ${res.status} for ${path.split('?')[0]}`);
    return res.json();
  }
}

const q = encodeURIComponent;

async function inHouseStays(haip: Haip, propertyId: string): Promise<InHouseStay[]> {
  const stays: InHouseStay[] = [];
  for (let page = 1; page <= 50; page++) {
    const body = await haip.get(`/reservations?propertyId=${q(propertyId)}&statuses=${IN_HOUSE}&page=${page}&limit=100`);
    for (const r of Array.isArray(body?.data) ? body.data : []) {
      if (r?.propertyId !== propertyId || !r?.roomNumber) continue;
      const guests: any[] = await haip.get(`/reservations/${q(r.id)}/guests?propertyId=${q(propertyId)}`);
      const primary = (Array.isArray(guests) ? guests : []).find((g) => typeof g?.firstName === 'string');
      const folios = await haip.get(
        `/folios?propertyId=${q(propertyId)}&reservationId=${q(r.id)}&type=guest&status=open&limit=1`,
      );
      const first = String(primary?.firstName ?? 'Guest').trim();
      const lastInitial = String(primary?.lastName ?? '').trim().charAt(0).toUpperCase();
      stays.push({
        reservationId: String(r.id),
        roomNumber: String(r.roomNumber),
        status: String(r.status),
        arrivalDate: String(r.arrivalDate ?? '').slice(0, 10),
        departureDate: String(r.departureDate ?? '').slice(0, 10),
        guestId: String(primary?.id ?? primary?.guestId ?? r.guestId ?? r.id),
        // Same short form the POS shows ("David P."): no full surname in the guest app.
        guestName: lastInitial ? `${first} ${lastInitial}.` : first,
        folioId: typeof folios?.data?.[0]?.id === 'string' ? folios.data[0].id : null,
      });
    }
    if (!body?.hasMore) break;
  }
  return stays;
}

const esc = (v: unknown) =>
  String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/** Printable sheet: one card per room with its QR code and PIN. Kept outside git (secrets/). */
function sheetHtml(hotelName: string, baseUrl: string, now: Date, rooms: any[]): string {
  const cards = rooms
    .map(
      (r) => `<section class="card"><h2>Room ${esc(r.roomNumber)}</h2>${r.qrSvg}<p class="pin">PIN <b>${esc(r.pin)}</b></p>
<p>${esc(r.guestName)} · HAIP stay ${esc(r.reservationId.slice(0, 8))}…</p><p class="url">${esc(r.qrUrl)}</p></section>`,
    )
    .join('\n');
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>StayX demo QR codes and PINs</title>
<style>body{font-family:system-ui,sans-serif;margin:24px}h1{font-size:20px}.grid{display:flex;flex-wrap:wrap;gap:16px}
.card{border:1px solid #999;border-radius:8px;padding:12px;width:220px;break-inside:avoid;text-align:center}
.card h2{margin:0 0 8px;font-size:18px}.pin{font-size:22px;margin:8px 0}.url{font-size:9px;word-break:break-all;color:#555}
.warn{color:#a00}</style></head><body>
<h1>${esc(hotelName)}: guest app QR codes and PINs</h1>
<p>Guest app: ${esc(baseUrl)} · generated ${esc(now.toISOString())} · <span class="warn">Confidential: anyone with a QR code and PIN can order to that room's folio. Do not commit or share.</span></p>
<div class="grid">${cards || '<p>No in-house stays in HAIP.</p>'}</div></body></html>`;
}

async function readStdin(): Promise<string> {
  if (process.stdin.isTTY) return '';
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks).toString('utf8');
}

async function main() {
  const propertyId = required('HAIP_PROPERTY_ID', env.haip.propertyId);
  const haip = new Haip(
    required('HAIP_BASE_URL', env.haip.baseUrl),
    required('HAIP_OAUTH_TOKEN_URL', env.haip.oauthTokenUrl),
    required('HAIP_CLIENT_ID', env.haip.clientId),
    required('HAIP_CLIENT_SECRET', env.haip.clientSecret),
  );
  const raw = (await readStdin()).trim();
  const state: SyncState = raw ? JSON.parse(raw.replace(/^\uFEFF/, '')) : {};
  const code = process.env.STAYX_HOTEL_CODE || 'HAIP_DEMO';
  const currency = (process.env.STAYX_HOTEL_CURRENCY || 'USD').toUpperCase();

  const stays = await inHouseStays(haip, propertyId);

  // The hotel. Currency and rates are set on the first sync only.
  const hotel = await prisma.hotel.upsert({
    where: { code },
    update: { propertyId, name: process.env.STAYX_HOTEL_NAME || undefined, isDemo: false },
    create: {
      code,
      propertyId,
      name: process.env.STAYX_HOTEL_NAME || 'Demo hotel',
      timezone: process.env.STAYX_HOTEL_TIMEZONE || 'Asia/Kolkata',
      currency,
      currencySymbol: CURRENCY_SYMBOLS[currency] ?? currency,
      defaultCheckoutTime: '11 AM',
      gstRatePercent: 5,
      serviceChargePercent: 10,
      isDemo: false,
    },
  });
  if ((await prisma.menuItem.count({ where: { hotelId: hotel.id } })) === 0) {
    await seedDemoCatalog(hotel);
  }

  const now = new Date();
  const baseUrl = env.publicGuestAppUrl.replace(/\/$/, '');
  const out: any[] = [];

  for (const stay of stays) {
    const room = await prisma.room.upsert({
      where: { hotelId_roomNumber: { hotelId: hotel.id, roomNumber: stay.roomNumber } },
      update: { isActive: true, propertyId },
      create: { hotelId: hotel.id, propertyId, roomNumber: stay.roomNumber, isActive: true },
    });

    // QR: keep the previous token if it is still valid for this room.
    let qrToken = state.rooms?.[stay.roomNumber]?.qrToken;
    const existingQr = qrToken
      ? await prisma.roomQRToken.findUnique({ where: { tokenHash: hashQrToken(qrToken) } })
      : null;
    if (!existingQr || existingQr.isRevoked || existingQr.roomId !== room.id) {
      await prisma.roomQRToken.updateMany({
        where: { roomId: room.id, isRevoked: false },
        data: { isRevoked: true, revokedAt: now },
      });
      qrToken = generateOpaqueToken(24);
      await prisma.roomQRToken.create({
        data: { hotelId: hotel.id, roomId: room.id, propertyId, tokenHash: hashQrToken(qrToken), label: `Room ${stay.roomNumber}` },
      });
    }

    const departureEnd = new Date(`${stay.departureDate}T06:00:00.000Z`);
    const checkOut = Number.isNaN(departureEnd.getTime()) || departureEnd.getTime() < now.getTime() + MIN_SESSION_MS
      ? new Date(now.getTime() + MIN_SESSION_MS)
      : departureEnd;
    const checkIn = new Date(`${stay.arrivalDate}T09:00:00.000Z`);

    const reservation = await prisma.reservationReference.upsert({
      where: { hotelId_externalReservationId: { hotelId: hotel.id, externalReservationId: stay.reservationId } },
      update: {
        roomId: room.id,
        pmsFolioId: stay.folioId,
        guestId: stay.guestId,
        guestName: stay.guestName,
        checkOutAtUtc: checkOut,
        status: 'CHECKED_IN',
        isDemo: false,
      },
      create: {
        hotelId: hotel.id,
        roomId: room.id,
        propertyId,
        externalReservationId: stay.reservationId,
        pmsFolioId: stay.folioId,
        guestId: stay.guestId,
        guestName: stay.guestName,
        checkInAtUtc: Number.isNaN(checkIn.getTime()) ? now : checkIn,
        checkOutAtUtc: checkOut,
        checkoutDisplayTime: '11 AM',
        status: 'CHECKED_IN',
        isDemo: false,
      },
    });

    // PIN: one guest session per stay; keep the previous PIN if it still matches.
    let pin = state.pins?.[stay.reservationId];
    const session = await prisma.guestSession.findFirst({
      where: { hotelId: hotel.id, reservationId: reservation.id, isActive: true },
      orderBy: { createdAt: 'desc' },
    });
    const pinStillValid = Boolean(pin && session && (await verifyPinHash(pin, session.pinHash)));
    if (!pinStillValid) pin = String(crypto.randomInt(1000, 10000));
    if (session) {
      await prisma.guestSession.update({
        where: { id: session.id },
        data: {
          roomId: room.id,
          guestId: stay.guestId,
          guestName: stay.guestName,
          expiresAtUtc: checkOut,
          // A sync before the demo also clears any PIN lockout.
          failedPinAttempts: 0,
          pinLockedUntilUtc: null,
          ...(pinStillValid ? {} : { pinHash: await hashPin(pin!) }),
        },
      });
    } else {
      await prisma.guestSession.create({
        data: {
          hotelId: hotel.id,
          roomId: room.id,
          reservationId: reservation.id,
          propertyId,
          guestId: stay.guestId,
          guestName: stay.guestName,
          pinHash: await hashPin(pin!),
          expiresAtUtc: checkOut,
          isDemo: false,
        },
      });
    }

    const qrUrl = `${baseUrl}/r/${qrToken}`;
    out.push({
      roomNumber: stay.roomNumber,
      guestName: stay.guestName,
      reservationId: stay.reservationId,
      folioId: stay.folioId,
      haipStatus: stay.status,
      departureDate: stay.departureDate,
      sessionExpiresAt: checkOut.toISOString(),
      qrToken,
      qrUrl,
      pin,
      qrSvg: await QRCode.toString(qrUrl, { type: 'svg', margin: 1, width: 180 }),
    });
  }

  // Stays StayX knows but HAIP no longer has in-house: close them.
  const inHouseIds = stays.map((s) => s.reservationId);
  const gone = await prisma.reservationReference.findMany({
    where: { hotelId: hotel.id, status: { not: 'CHECKED_OUT' }, externalReservationId: { notIn: inHouseIds } },
    select: { id: true },
  });
  if (gone.length > 0) {
    const ids = gone.map((g) => g.id);
    await prisma.guestSession.updateMany({
      where: { reservationId: { in: ids }, isActive: true },
      data: { isActive: false, clearedAtUtc: now, clearedReason: 'HAIP_NOT_IN_HOUSE' },
    });
    await prisma.reservationReference.updateMany({ where: { id: { in: ids } }, data: { status: 'CHECKED_OUT' } });
  }

  out.sort((a, b) => a.roomNumber.localeCompare(b.roomNumber, undefined, { numeric: true }));
  process.stdout.write(
    JSON.stringify({
      hotel: { id: hotel.id, code: hotel.code, name: hotel.name, propertyId, currency: hotel.currency },
      guestAppUrl: baseUrl,
      syncedAt: now.toISOString(),
      closedStays: gone.length,
      rooms: out.map(({ qrSvg: _svg, ...rest }) => rest),
      sheetHtml: sheetHtml(hotel.name, baseUrl, now, out),
    }),
  );
}

main()
  .then(() => prisma.$disconnect())
  .catch(async (error) => {
    process.stderr.write(`HAIP sync failed: ${(error as Error).message}\n`);
    await prisma.$disconnect();
    process.exit(1);
  });
