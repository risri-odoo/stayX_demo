import type { NextFunction, Request, Response } from 'express';
import { env } from '../config/env.js';
import { prisma } from '../database/prisma.js';
import { hashSessionToken } from '../utils/crypto.js';
import { Errors } from '../utils/errors.js';

export interface AuthenticatedGuestContext {
  sessionId: string;
  hotelId: string;
  roomId: string;
  reservationId: string;
  propertyId: string;
  guestId: string;
  guestName: string;
  language: string;
  isDemo: boolean;
  expiresAtUtc: Date;
  roomNumber: string;
  hotelName: string;
  hotelCode: string;
  currency: string;
  currencySymbol: string;
  timezone: string;
}

declare global {
  namespace Express {
    interface Request {
      guest?: AuthenticatedGuestContext;
    }
  }
}

export async function resolveSessionFromToken(
  rawToken: string | undefined,
): Promise<AuthenticatedGuestContext | null> {
  if (!rawToken) return null;
  const tokenHash = hashSessionToken(rawToken);
  const session = await prisma.guestSession.findUnique({
    where: { sessionTokenHash: tokenHash },
    include: {
      room: { select: { roomNumber: true } },
      hotel: {
        select: {
          name: true,
          code: true,
          currency: true,
          currencySymbol: true,
          timezone: true,
        },
      },
      reservation: { select: { status: true } },
    },
  });

  if (!session) return null;
  if (
    !session.isActive ||
    session.clearedAtUtc !== null ||
    session.expiresAtUtc <= new Date() ||
    session.reservation.status === 'CHECKED_OUT'
  ) {
    return null;
  }

  return {
    sessionId: session.id,
    hotelId: session.hotelId,
    roomId: session.roomId,
    reservationId: session.reservationId,
    propertyId: session.propertyId,
    guestId: session.guestId,
    guestName: session.guestName,
    language: session.language,
    isDemo: session.isDemo,
    expiresAtUtc: session.expiresAtUtc,
    roomNumber: session.room.roomNumber,
    hotelName: session.hotel.name,
    hotelCode: session.hotel.code,
    currency: session.hotel.currency,
    currencySymbol: session.hotel.currencySymbol,
    timezone: session.hotel.timezone,
  };
}

export async function requireGuestAuth(
  req: Request,
  _res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const cookieToken = req.cookies?.[env.sessionCookieName] as string | undefined;
    const context = await resolveSessionFromToken(cookieToken);
    if (!context) {
      next(Errors.sessionExpired());
      return;
    }
    req.guest = context;
    void prisma.guestSession
      .update({
        where: { id: context.sessionId },
        data: { lastSeenAtUtc: new Date() },
      })
      .catch(() => {});
    next();
  } catch (err) {
    next(err);
  }
}
