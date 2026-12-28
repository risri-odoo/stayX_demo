import { Router } from 'express';
import { guestController } from '../controllers/guestController.js';
import { requireGuestAuth } from '../middleware/guestAuth.js';
import { pinRateLimiter } from '../middleware/rateLimiter.js';
import { uploadMaintenancePhoto } from '../middleware/upload.js';
import { env } from '../config/env.js';

export const guestRouter = Router();

// Public QR & PIN endpoints (session established on valid PIN)
guestRouter.post('/qr/resolve', guestController.resolveQr);
guestRouter.post('/session/verify-pin', pinRateLimiter, guestController.verifyPin);

// Authenticated guest endpoints
guestRouter.use(requireGuestAuth);

guestRouter.post('/session/refresh', guestController.refreshSession);
guestRouter.post('/session/logout', guestController.logout);
guestRouter.get('/bootstrap', guestController.bootstrap);
guestRouter.patch('/session/language', guestController.updateLanguage);

guestRouter.get('/menu', guestController.getMenu);
guestRouter.get('/services', guestController.getServices);
guestRouter.get('/bill', guestController.getBill);

guestRouter.post('/uploads', uploadMaintenancePhoto.single('photo'), guestController.uploadPhoto);

guestRouter.post('/tickets', guestController.createTicket);
guestRouter.get('/tickets', guestController.listTickets);
guestRouter.get('/tickets/:id', guestController.getTicket);
guestRouter.post('/tickets/:id/cancel', guestController.cancelTicket);
guestRouter.post('/tickets/:id/rating', guestController.submitRating);

guestRouter.post('/conversations', guestController.createConversation);
guestRouter.get('/conversations/:id/messages', guestController.listMessages);
guestRouter.post('/conversations/:id/messages', guestController.sendMessage);

// Dev-only live status simulator (never mounted in production)
if (env.enableDevTicketSimulator && !env.isProd) {
  guestRouter.post('/dev/tickets/:id/simulate-status', guestController.simulateStatus);
}
