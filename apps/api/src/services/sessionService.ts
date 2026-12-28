import { env } from '../config/env.js';
import { prisma } from '../database/prisma.js';
import {
  generateOpaqueToken,
  hashQrToken,
  hashSessionToken,
  verifyPinHash,
} from '../utils/crypto.js';
import { Errors } from '../utils/errors.js';
import { emitEvent, sessionRoom, SOCKET_EVENTS } from '../events/eventBus.js';

export class SessionService {
  async resolveQrToken(rawToken: string) {
    const tokenHash = hashQrToken(rawToken);
    const qr = await prisma.roomQRToken.findUnique({
      where: { tokenHash },
      include: {
        hotel: {
          select: {
            id: true,
            code: true,
            name: true,
            receptionPhone: true,
            emergencyPhone: true,
            defaultLanguage: true,
            currency: true,
            currencySymbol: true,
            timezone: true,
          },
        },
        room: {
          select: {
            id: true,
            roomNumber: true,
            roomType: true,
            isActive: true,
          },
        },
      },
    });

    if (!qr || qr.isRevoked || !qr.room.isActive) {
      throw Errors.notFound(
        'INVALID_QR_TOKEN',
        'This room QR code is invalid or has been revoked. Please contact Reception.',
      );
    }

    await prisma.roomQRToken.update({
      where: { id: qr.id },
      data: { lastUsedAt: new Date() },
    });

    const activeSession = await prisma.guestSession.findFirst({
      where: {
        hotelId: qr.hotelId,
        roomId: qr.roomId,
        isActive: true,
        clearedAtUtc: null,
        expiresAtUtc: { gt: new Date() },
      },
      select: { id: true },
    });

    return {
      hotel: {
        id: qr.hotel.id,
        code: qr.hotel.code,
        name: qr.hotel.name,
        receptionPhone: qr.hotel.receptionPhone,
        emergencyPhone: qr.hotel.emergencyPhone,
        defaultLanguage: qr.hotel.defaultLanguage,
      },
      room: {
        id: qr.room.id,
        roomNumber: qr.room.roomNumber,
        roomType: qr.room.roomType,
      },
      hasActiveSession: Boolean(activeSession),
    };
  }

  async verifyPinAndCreateSession(rawQrToken: string, pin: string) {
    const tokenHash = hashQrToken(rawQrToken);
    const qr = await prisma.roomQRToken.findUnique({
      where: { tokenHash },
      include: { hotel: true, room: true },
    });

    if (!qr || qr.isRevoked || !qr.room.isActive) {
      throw Errors.notFound('INVALID_QR_TOKEN', 'This room QR code is invalid or revoked.');
    }

    const session = await prisma.guestSession.findFirst({
      where: {
        hotelId: qr.hotelId,
        roomId: qr.roomId,
        isActive: true,
        clearedAtUtc: null,
      },
      orderBy: { createdAt: 'desc' },
      include: { reservation: true },
    });

    if (!session || session.expiresAtUtc <= new Date() || session.reservation.status === 'CHECKED_OUT') {
      throw Errors.sessionExpired('No active guest session found for this room. Please contact Reception.');
    }

    if (session.pinLockedUntilUtc && session.pinLockedUntilUtc > new Date()) {
      const waitSeconds = Math.ceil((session.pinLockedUntilUtc.getTime() - Date.now()) / 1000);
      throw Errors.tooManyRequests(
        'PIN_LOCKED',
        `Too many incorrect PIN attempts. Try again in ${waitSeconds} seconds or contact Reception.`,
      );
    }

    const isValid = await verifyPinHash(pin, session.pinHash);
    if (!isValid) {
      const attempts = session.failedPinAttempts + 1;
      const shouldLock = attempts >= env.pinMaxAttempts;
      await prisma.guestSession.update({
        where: { id: session.id },
        data: {
          failedPinAttempts: attempts,
          pinLockedUntilUtc: shouldLock
            ? new Date(Date.now() + env.pinLockoutSeconds * 1000)
            : null,
        },
      });
      if (shouldLock) {
        throw Errors.tooManyRequests(
          'PIN_LOCKED',
          'Maximum PIN attempts reached. Please wait or contact Reception.',
        );
      }
      throw Errors.unauthorized(
        'INVALID_PIN',
        `Incorrect 4-digit PIN. ${env.pinMaxAttempts - attempts} attempt(s) remaining.`,
      );
    }

    const rawSessionToken = generateOpaqueToken(32);
    const sessionTokenHash = hashSessionToken(rawSessionToken);
    const now = new Date();

    const updated = await prisma.guestSession.update({
      where: { id: session.id },
      data: {
        sessionTokenHash,
        failedPinAttempts: 0,
        pinLockedUntilUtc: null,
        authenticatedAtUtc: now,
        lastSeenAtUtc: now,
      },
    });

    return {
      rawSessionToken,
      guest: {
        sessionId: updated.id,
        guestName: updated.guestName,
        language: updated.language,
        roomNumber: qr.room.roomNumber,
        hotelName: qr.hotel.name,
        expiresAtUtc: updated.expiresAtUtc.toISOString(),
        isDemo: updated.isDemo,
      },
    };
  }

  async updateLanguage(sessionId: string, language: string) {
    const updated = await prisma.guestSession.update({
      where: { id: sessionId },
      data: { language },
      select: { id: true, language: true },
    });
    return updated;
  }

  async getBootstrap(sessionId: string) {
    const session = await prisma.guestSession.findUnique({
      where: { id: sessionId },
      include: {
        hotel: true,
        room: true,
        reservation: true,
      },
    });

    if (!session || !session.isActive || session.clearedAtUtc || session.expiresAtUtc <= new Date()) {
      throw Errors.sessionExpired();
    }

    const wifiSsid = session.room.wifiSsid || session.hotel.wifiSsid || null;
    const wifiPassword = session.room.wifiPassword || session.hotel.wifiPassword || null;
    const checkoutTime =
      session.reservation.checkoutDisplayTime || session.hotel.defaultCheckoutTime || null;

    const firstName = session.guestName.trim().split(/\s+/)[0] || session.guestName;

    return {
      guest: {
        sessionId: session.id,
        guestName: session.guestName,
        firstName,
        language: session.language,
        expiresAtUtc: session.expiresAtUtc.toISOString(),
        isDemo: session.isDemo,
      },
      hotel: {
        name: session.hotel.name,
        code: session.hotel.code,
        timezone: session.hotel.timezone,
        currency: session.hotel.currency,
        currencySymbol: session.hotel.currencySymbol,
        receptionPhone: session.hotel.receptionPhone,
        emergencyPhone: session.hotel.emergencyPhone,
        receptionOnline: session.hotel.receptionOnline,
        gstRatePercent: session.hotel.gstRatePercent,
        serviceChargePercent: session.hotel.serviceChargePercent,
        deliverySlots: session.hotel.deliverySlotsJson as string[],
      },
      room: {
        roomNumber: session.room.roomNumber,
        roomType: session.room.roomType,
        wifi: wifiSsid ? { ssid: wifiSsid, password: wifiPassword } : null,
        checkoutTime,
      },
      features: {
        billTabEnabled: env.enableGuestBillTab,
        devSimulatorEnabled: env.enableDevTicketSimulator && !env.isProd,
        tamilLocaleEnabled: env.enableTamilLocale,
        payments: {
          chargeToRoom: env.payments.chargeToRoomEnabled,
          payAtDelivery: env.payments.payAtDeliveryEnabled,
          upi: env.payments.upiEnabled,
          card: env.payments.cardEnabled,
        },
      },
    };
  }

  async logout(sessionId: string) {
    await prisma.guestSession.update({
      where: { id: sessionId },
      data: { sessionTokenHash: null },
    });
  }

  async clearSessionForCheckout(sessionId: string, reason = 'CHECKOUT') {
    const now = new Date();
    const session = await prisma.guestSession.update({
      where: { id: sessionId },
      data: {
        isActive: false,
        sessionTokenHash: null,
        clearedAtUtc: now,
        clearedReason: reason,
      },
    });
    await prisma.reservationReference.update({
      where: { id: session.reservationId },
      data: { status: 'CHECKED_OUT' },
    });
    emitEvent([sessionRoom(sessionId)], SOCKET_EVENTS.SESSION_CLEARED, {
      sessionId,
      reason,
      clearedAtUtc: now.toISOString(),
    });
    return session;
  }

  async getBillSummary(sessionId: string) {
    if (!env.enableGuestBillTab) {
      throw Errors.notFound('FEATURE_DISABLED', 'Guest bill summary is currently disabled.');
    }
    const tickets = await prisma.ticket.findMany({
      where: {
        guestSessionId: sessionId,
        billable: true,
        cancelledAtUtc: null,
      },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        requestReference: true,
        category: true,
        title: true,
        currency: true,
        grandTotal: true,
        paymentMethod: true,
        paymentStatus: true,
        billingStatus: true,
        pmsChargeId: true,
        createdAt: true,
      },
    });

    const total = tickets.reduce((sum, t) => sum + Number(t.grandTotal), 0);

    return {
      disclaimer:
        'Displays StayX-originated charges only. The official room folio is maintained in the hotel PMS.',
      items: tickets.map((t) => ({
        ...t,
        grandTotal: Number(t.grandTotal),
        createdAt: t.createdAt.toISOString(),
      })),
      total: Number(total.toFixed(2)),
    };
  }
}

export const sessionService = new SessionService();
