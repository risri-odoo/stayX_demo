import { prisma } from '../src/database/prisma.js';
import { env } from '../src/config/env.js';
import { hashPin, hashQrToken } from '../src/utils/crypto.js';
import { seedDemoCatalog } from '../src/demo/demoCatalog.js';

/**
 * Deterministic demo values strictly marked `isDemo: true` so they can never
 * enter live HMS/POS/Excel production exports.
 */
export const DEMO_QR_TOKEN_ROOM_508 = 'stayx-demo-grand-plaza-room-508-token-v1';
export const DEMO_PIN_ROOM_508 = '4826';

async function seed() {
  if (!env.enableDemoSeed && env.isProd) {
    console.log('Skipping demo seed in production (ENABLE_DEMO_SEED=false).');
    return;
  }

  console.log('Seeding StayX demo hotel: Grand Plaza · Room 508 · Alex Morgan...');

  const hotel = await prisma.hotel.upsert({
    where: { code: 'GRAND_PLAZA' },
    update: {
      name: 'Grand Plaza',
      propertyId: 'haip-demo-grand-plaza',
      timezone: 'Asia/Kolkata',
      currency: 'INR',
      currencySymbol: '₹',
      receptionPhone: process.env.VITE_DEMO_RECEPTION_PHONE || '+919876543210',
      emergencyPhone: process.env.VITE_DEMO_RECEPTION_PHONE || '+919876543210',
      wifiSsid: 'GrandPlaza-Guest',
      wifiPassword: 'StayX2026!',
      defaultCheckoutTime: '11 AM',
      gstRatePercent: 5,
      serviceChargePercent: 10,
      slaAcceptanceSeconds: 60,
      receptionOnline: true,
      isDemo: true,
    },
    create: {
      code: 'GRAND_PLAZA',
      propertyId: 'haip-demo-grand-plaza',
      name: 'Grand Plaza',
      timezone: 'Asia/Kolkata',
      currency: 'INR',
      currencySymbol: '₹',
      defaultLanguage: 'en',
      receptionPhone: process.env.VITE_DEMO_RECEPTION_PHONE || '+919876543210',
      emergencyPhone: process.env.VITE_DEMO_RECEPTION_PHONE || '+919876543210',
      wifiSsid: 'GrandPlaza-Guest',
      wifiPassword: 'StayX2026!',
      defaultCheckoutTime: '11 AM',
      gstRatePercent: 5,
      serviceChargePercent: 10,
      slaAcceptanceSeconds: 60,
      receptionOnline: true,
      isDemo: true,
    },
  });

  // Rooms
  const room508 = await prisma.room.upsert({
    where: { hotelId_roomNumber: { hotelId: hotel.id, roomNumber: '508' } },
    update: { isActive: true, roomType: 'Deluxe King Suite', floor: '5' },
    create: {
      hotelId: hotel.id,
      propertyId: hotel.propertyId,
      roomNumber: '508',
      floor: '5',
      roomType: 'Deluxe King Suite',
      wifiSsid: 'GrandPlaza-Guest',
      wifiPassword: 'StayX2026!',
    },
  });

  const room509 = await prisma.room.upsert({
    where: { hotelId_roomNumber: { hotelId: hotel.id, roomNumber: '509' } },
    update: { isActive: true, roomType: 'Executive Twin', floor: '5' },
    create: {
      hotelId: hotel.id,
      propertyId: hotel.propertyId,
      roomNumber: '509',
      floor: '5',
      roomType: 'Executive Twin',
    },
  });

  // Room QR Tokens (only hash stored in DB)
  const qr508Hash = hashQrToken(DEMO_QR_TOKEN_ROOM_508);
  await prisma.roomQRToken.upsert({
    where: { tokenHash: qr508Hash },
    update: { isRevoked: false, revokedAt: null },
    create: {
      hotelId: hotel.id,
      roomId: room508.id,
      propertyId: hotel.propertyId,
      tokenHash: qr508Hash,
      label: 'Room 508 Demo Stand',
    },
  });

  const qr509Hash = hashQrToken('stayx-demo-grand-plaza-room-509-token-v1');
  await prisma.roomQRToken.upsert({
    where: { tokenHash: qr509Hash },
    update: { isRevoked: false, revokedAt: null },
    create: {
      hotelId: hotel.id,
      roomId: room509.id,
      propertyId: hotel.propertyId,
      tokenHash: qr509Hash,
      label: 'Room 509 Demo Stand',
    },
  });

  // Reservation & Active Guest Session for Alex Morgan (Room 508)
  const now = new Date();
  const checkOut = new Date(now.getTime() + 48 * 60 * 60 * 1000);
  const reservation = await prisma.reservationReference.upsert({
    where: {
      hotelId_externalReservationId: {
        hotelId: hotel.id,
        externalReservationId: 'DEMO-RES-508',
      },
    },
    update: {
      guestName: 'Alex Morgan',
      status: 'CHECKED_IN',
      checkOutAtUtc: checkOut,
      checkoutDisplayTime: '11 AM',
      isDemo: true,
    },
    create: {
      hotelId: hotel.id,
      roomId: room508.id,
      propertyId: hotel.propertyId,
      externalReservationId: 'DEMO-RES-508',
      pmsFolioId: null,
      guestId: 'demo-guest-alex-morgan',
      guestName: 'Alex Morgan',
      guestEmail: 'alex.morgan@example.com',
      checkInAtUtc: now,
      checkOutAtUtc: checkOut,
      checkoutDisplayTime: '11 AM',
      status: 'CHECKED_IN',
      isDemo: true,
    },
  });

  const existingSession = await prisma.guestSession.findFirst({
    where: { hotelId: hotel.id, roomId: room508.id, reservationId: reservation.id },
  });
  const pinHash = await hashPin(DEMO_PIN_ROOM_508);
  const session = existingSession
    ? await prisma.guestSession.update({
        where: { id: existingSession.id },
        data: {
          pinHash,
          isActive: true,
          clearedAtUtc: null,
          clearedReason: null,
          failedPinAttempts: 0,
          pinLockedUntilUtc: null,
          expiresAtUtc: checkOut,
          isDemo: true,
        },
      })
    : await prisma.guestSession.create({
        data: {
          hotelId: hotel.id,
          roomId: room508.id,
          reservationId: reservation.id,
          propertyId: hotel.propertyId,
          guestId: reservation.guestId,
          guestName: reservation.guestName,
          pinHash,
          language: 'en',
          isActive: true,
          expiresAtUtc: checkOut,
          isDemo: true,
        },
      });

  await seedDemoCatalog(hotel);

  // Initial welcome chat conversation for Room 508
  const existingConv = await prisma.chatConversation.findFirst({
    where: { guestSessionId: session.id },
  });
  if (!existingConv) {
    const conv = await prisma.chatConversation.create({
      data: {
        hotelId: hotel.id,
        roomId: room508.id,
        guestSessionId: session.id,
        propertyId: hotel.propertyId,
        status: 'OPEN',
        isDemo: true,
      },
    });
    await prisma.chatMessage.create({
      data: {
        conversationId: conv.id,
        senderType: 'RECEPTION',
        senderName: 'Front Desk',
        body: 'Hello Alex! Welcome to StayX. How may we assist you today?',
      },
    });
  }

  console.log('Seed complete!');
  console.log(`Demo Room 508 QR route: /r/${DEMO_QR_TOKEN_ROOM_508}`);
  console.log(`Demo Room 508 PIN: ${DEMO_PIN_ROOM_508}`);
}

seed()
  .catch((err) => {
    console.error('Seed failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
