import type { NextFunction, Request, Response } from 'express';
import {
  createMessageSchema,
  createTicketSchema,
  devSimulateStatusSchema,
  ratingSchema,
  resolveQrSchema,
  updateLanguageSchema,
  verifyPinSchema,
} from '@stayx/shared';
import { env } from '../config/env.js';
import { sessionService } from '../services/sessionService.js';
import { catalogService } from '../services/catalogService.js';
import { ticketService } from '../services/ticketService.js';
import { chatService } from '../services/chatService.js';
import { Errors } from '../utils/errors.js';

function isRequestSecure(req: Request): boolean {
  if (env.cookieSecure || env.isProd) return true;
  if (req.secure) return true;
  const forwardedProto = req.headers['x-forwarded-proto'];
  if (typeof forwardedProto === 'string') {
    const first = forwardedProto.split(',')[0]?.trim().toLowerCase();
    return first === 'https';
  }
  return false;
}

function cookieOptions(req: Request) {
  return {
    httpOnly: true,
    secure: isRequestSecure(req),
    sameSite: env.cookieSameSite,
    path: '/',
  };
}

function setSessionCookie(req: Request, res: Response, rawToken: string, expiresAtUtc: string) {
  const maxAge = Math.max(60_000, new Date(expiresAtUtc).getTime() - Date.now());
  res.cookie(env.sessionCookieName, rawToken, {
    ...cookieOptions(req),
    maxAge,
  });
}

function clearSessionCookie(req: Request, res: Response) {
  res.clearCookie(env.sessionCookieName, cookieOptions(req));
}

export const guestController = {
  resolveQr: async (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsed = resolveQrSchema.parse(req.body);
      const data = await sessionService.resolveQrToken(parsed.token);
      res.json({ success: true, data });
    } catch (err) {
      next(err);
    }
  },

  verifyPin: async (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsed = verifyPinSchema.parse(req.body);
      const { rawSessionToken, guest } = await sessionService.verifyPinAndCreateSession(
        parsed.token,
        parsed.pin,
      );
      setSessionCookie(req, res, rawSessionToken, guest.expiresAtUtc);
      res.json({ success: true, data: { guest } });
    } catch (err) {
      next(err);
    }
  },

  refreshSession: async (req: Request, res: Response, next: NextFunction) => {
    try {
      if (!req.guest) throw Errors.sessionExpired();
      const data = await sessionService.getBootstrap(req.guest.sessionId);
      res.json({ success: true, data });
    } catch (err) {
      next(err);
    }
  },

  logout: async (req: Request, res: Response, next: NextFunction) => {
    try {
      if (req.guest) {
        await sessionService.logout(req.guest.sessionId);
      }
      clearSessionCookie(req, res);
      res.json({ success: true, data: { loggedOut: true } });
    } catch (err) {
      next(err);
    }
  },

  bootstrap: async (req: Request, res: Response, next: NextFunction) => {
    try {
      const data = await sessionService.getBootstrap(req.guest!.sessionId);
      res.json({ success: true, data });
    } catch (err) {
      next(err);
    }
  },

  updateLanguage: async (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsed = updateLanguageSchema.parse(req.body);
      const data = await sessionService.updateLanguage(req.guest!.sessionId, parsed.language);
      res.json({ success: true, data });
    } catch (err) {
      next(err);
    }
  },

  getMenu: async (req: Request, res: Response, next: NextFunction) => {
    try {
      const lang = String(req.query.lang || req.guest!.language || 'en');
      const mealType = req.query.meal ? String(req.query.meal) : undefined;
      const category = req.query.category ? String(req.query.category) : undefined;
      const search = req.query.search ? String(req.query.search) : undefined;
      const data = await catalogService.getMenu(req.guest!.hotelId, lang, mealType, category, search);
      res.json({ success: true, data });
    } catch (err) {
      next(err);
    }
  },

  getServices: async (req: Request, res: Response, next: NextFunction) => {
    try {
      const lang = String(req.query.lang || req.guest!.language || 'en');
      const department = req.query.department ? String(req.query.department) : undefined;
      const data = await catalogService.getServices(req.guest!.hotelId, lang, department);
      res.json({ success: true, data });
    } catch (err) {
      next(err);
    }
  },

  createTicket: async (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsed = createTicketSchema.parse(req.body);
      const result = await ticketService.createTicket(req.guest!, parsed);
      res.status(result.duplicate ? 200 : 201).json({
        success: true,
        data: result.ticket,
        meta: { duplicate: result.duplicate },
      });
    } catch (err) {
      next(err);
    }
  },

  listTickets: async (req: Request, res: Response, next: NextFunction) => {
    try {
      const category = req.query.category ? String(req.query.category) : undefined;
      const data = await ticketService.listGuestTickets(req.guest!, category);
      res.json({ success: true, data });
    } catch (err) {
      next(err);
    }
  },

  getTicket: async (req: Request, res: Response, next: NextFunction) => {
    try {
      const data = await ticketService.getGuestTicket(req.guest!, String(req.params.id));
      res.json({ success: true, data });
    } catch (err) {
      next(err);
    }
  },

  cancelTicket: async (req: Request, res: Response, next: NextFunction) => {
    try {
      const data = await ticketService.cancelGuestTicket(req.guest!, String(req.params.id));
      res.json({ success: true, data });
    } catch (err) {
      next(err);
    }
  },

  submitRating: async (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsed = ratingSchema.parse(req.body);
      const data = await ticketService.submitRating(
        req.guest!,
        String(req.params.id),
        parsed.value,
        parsed.comment,
      );
      res.status(201).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  },

  uploadPhoto: async (req: Request, res: Response, next: NextFunction) => {
    try {
      if (!req.file) {
        throw Errors.badRequest('FILE_REQUIRED', 'Please attach an image file.');
      }
      const relativeUrl = `/api/v1/uploads/${req.file.filename}`;
      res.status(201).json({
        success: true,
        data: {
          url: relativeUrl,
          filename: req.file.filename,
          mimeType: req.file.mimetype,
          size: req.file.size,
        },
      });
    } catch (err) {
      next(err);
    }
  },

  createConversation: async (req: Request, res: Response, next: NextFunction) => {
    try {
      const data = await chatService.getOrCreateConversation(req.guest!);
      res.json({ success: true, data });
    } catch (err) {
      next(err);
    }
  },

  listMessages: async (req: Request, res: Response, next: NextFunction) => {
    try {
      const data = await chatService.listMessages(req.guest!, String(req.params.id));
      res.json({ success: true, data });
    } catch (err) {
      next(err);
    }
  },

  sendMessage: async (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsed = createMessageSchema.parse(req.body);
      const data = await chatService.sendGuestMessage(
        req.guest!,
        String(req.params.id),
        parsed.body,
        parsed.idempotencyKey,
      );
      res.status(201).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  },

  getBill: async (req: Request, res: Response, next: NextFunction) => {
    try {
      const data = await sessionService.getBillSummary(req.guest!.sessionId);
      res.json({ success: true, data });
    } catch (err) {
      next(err);
    }
  },

  simulateStatus: async (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsed = devSimulateStatusSchema.parse(req.body);
      const data = await ticketService.simulateStatusTransition(
        req.guest!,
        String(req.params.id),
        parsed.status,
        parsed.staffName,
        parsed.milestone,
      );
      res.json({ success: true, data });
    } catch (err) {
      next(err);
    }
  },
};
