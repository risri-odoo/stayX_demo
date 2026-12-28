import { Router } from 'express';
import { prisma } from '../database/prisma.js';
import { haipSyncService } from '../integrations/haip/HaipSyncService.js';
import { env } from '../config/env.js';

export const healthRouter = Router();

healthRouter.get('/health', async (_req, res) => {
  let dbOk = false;
  try {
    await prisma.$queryRaw`SELECT 1`;
    dbOk = true;
  } catch {
    dbOk = false;
  }

  res.status(dbOk ? 200 : 503).json({
    success: dbOk,
    service: 'stayx-api',
    timestamp: new Date().toISOString(),
    database: dbOk ? 'ok' : 'unavailable',
    integrations: {
      excelSyncEnabled: env.excel.enabled,
      excelSyncProvider: env.excel.provider,
      excelSheetName: env.excel.sheetName,
      excelTableName: env.excel.tableName,
      excelWebhookConfigured: Boolean(env.excel.webhookUrl),
      excelSecretConfigured: Boolean(env.excel.syncSecret),
      haip: haipSyncService.getStatus(),
      posEnabled: env.pos.enabled,
    },
  });
});
