import http from 'node:http';
import { Server as SocketServer } from 'socket.io';
import cookie from 'node:querystring';
import { createApp } from './app.js';
import { env } from './config/env.js';
import { isAllowedOrigin } from './config/cors.js';
import { logger } from './utils/logger.js';
import { resolveSessionFromToken } from './middleware/guestAuth.js';
import {
  attachSocketServer,
  closeRedisCoordination,
  initRedisCoordination,
  sessionRoom,
} from './events/eventBus.js';
import { slaWorker } from './jobs/slaWorker.js';
import { excelSyncWorker } from './integrations/excel/ExcelSyncWorker.js';
import { prisma } from './database/prisma.js';
import { posOrderSync } from './integrations/pos/PosOrderSync.js';
import { haipServiceRequestSync } from './integrations/haip/HaipServiceRequestSync.js';

function parseCookieHeader(header: string | undefined, name: string): string | undefined {
  if (!header) return undefined;
  const parts = header.split(';');
  for (const part of parts) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    if (k === name) return decodeURIComponent(part.slice(idx + 1).trim());
  }
  return undefined;
}
void cookie;

async function start() {
  const app = createApp();
  const server = http.createServer(app);

  const io = new SocketServer(server, {
    cors: {
      origin: (origin, cb) => {
        if (isAllowedOrigin(origin)) {
          return cb(null, true);
        }
        return cb(new Error('Socket origin not allowed'));
      },
      credentials: true,
    },
  });

  // Authenticate every Socket.IO connection via HTTP-only guest session cookie
  io.use(async (socket, next) => {
    try {
      const token = parseCookieHeader(socket.request.headers.cookie, env.sessionCookieName);
      const guest = await resolveSessionFromToken(token);
      if (!guest) {
        next(new Error('SESSION_EXPIRED'));
        return;
      }
      socket.data.guest = guest;
      next();
    } catch {
      next(new Error('UNAUTHORIZED'));
    }
  });

  io.on('connection', (socket) => {
    const guest = socket.data.guest as { sessionId: string; roomNumber: string };
    socket.join(sessionRoom(guest.sessionId));
    logger.info('Guest socket connected', {
      sessionId: guest.sessionId,
      roomNumber: guest.roomNumber,
    });

    socket.on('disconnect', () => {
      logger.info('Guest socket disconnected', { sessionId: guest.sessionId });
    });
  });

  attachSocketServer(io);
  await initRedisCoordination();
  slaWorker.start();
  excelSyncWorker.start();
  posOrderSync.start();
  haipServiceRequestSync.start();

  server.listen(env.port, () => {
    logger.info(`StayX API listening on port ${env.port}`, {
      env: env.nodeEnv,
      envFilesLoaded: env.loadedEnvFiles,
      billTabEnabled: env.enableGuestBillTab,
      excelSyncEnabled: env.excel.enabled,
      excelSyncProvider: env.excel.provider,
      excelSheetName: env.excel.sheetName,
      excelTableName: env.excel.tableName,
      excelWebhookConfigured: Boolean(env.excel.webhookUrl),
      excelSecretConfigured: Boolean(env.excel.syncSecret),
      haipEnabled: env.haip.enabled,
      posProvider: posOrderSync.enabled ? env.pos.provider : 'none',
    });
  });

  const shutdown = async () => {
    logger.info('Shutting down StayX API...');
    slaWorker.stop();
    excelSyncWorker.stop();
    posOrderSync.stop();
    haipServiceRequestSync.stop();
    closeRedisCoordination();
    io.close();
    server.close();
    await prisma.$disconnect();
    process.exit(0);
  };

  process.on('SIGINT', () => void shutdown());
  process.on('SIGTERM', () => void shutdown());
}

void start();
