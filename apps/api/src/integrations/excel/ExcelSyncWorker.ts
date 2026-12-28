import type { ExcelRequestRow } from '@stayx/shared';
import { prisma } from '../../database/prisma.js';
import { env } from '../../config/env.js';
import { logger } from '../../utils/logger.js';
import {
  PowerAutomateExcelProvider,
  type ExcelProvider,
} from './PowerAutomateExcelProvider.js';
import { GoogleAppsScriptExcelProvider } from './GoogleAppsScriptExcelProvider.js';

const RETRY_BACKOFF_SECONDS = [30, 120, 600, 3600, 21600];

export function createExcelProvider(): ExcelProvider {
  if (env.excel.provider.toLowerCase() === 'power_automate') {
    return new PowerAutomateExcelProvider();
  }
  return new GoogleAppsScriptExcelProvider();
}

export class ExcelSyncWorker {
  private timer: NodeJS.Timeout | null = null;
  private isRunning = false;

  constructor(private readonly provider: ExcelProvider = createExcelProvider()) {}

  start(): void {
    if (!env.excel.enabled) {
      logger.info('Excel sync worker disabled (EXCEL_SYNC_ENABLED=false)');
      return;
    }
    if (this.timer) return;
    this.timer = setInterval(() => {
      void this.processBatch();
    }, env.excel.workerIntervalMs);
    logger.info('Excel sync worker started', {
      intervalMs: env.excel.workerIntervalMs,
      provider: env.excel.provider,
      sheetName: env.excel.sheetName,
      tableName: env.excel.tableName,
    });
  }

  stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  async processBatch(limit = 20): Promise<{ processed: number; succeeded: number; failed: number }> {
    if (this.isRunning) return { processed: 0, succeeded: 0, failed: 0 };
    this.isRunning = true;
    let processed = 0;
    let succeeded = 0;
    let failed = 0;

    try {
      const jobs = await prisma.integrationOutbox.findMany({
        where: {
          targetSystem: 'EXCEL',
          entityType: 'TICKET',
          status: { in: ['PENDING', 'FAILED'] },
          nextRetryAtUtc: { lte: new Date() },
        },
        orderBy: { createdAt: 'asc' },
        take: limit,
      });

      for (const job of jobs) {
        if (job.attempts >= job.maxAttempts) continue;
        processed++;
        const startedAt = Date.now();
        await prisma.integrationOutbox.update({
          where: { id: job.id },
          data: { status: 'PROCESSING', attempts: { increment: 1 } },
        });

        const row = job.payloadJson as unknown as ExcelRequestRow;
        const result = await this.provider.upsertRow(
          job.operation === 'UPDATE' ? 'UPDATE' : 'CREATE',
          row,
        );
        const durationMs = Date.now() - startedAt;

        if (result.success) {
          succeeded++;
          await prisma.integrationOutbox.update({
            where: { id: job.id },
            data: {
              status: 'SYNCED',
              externalRecordId: result.externalRecordId ?? job.transactionId,
              syncedAtUtc: new Date(),
              lastError: null,
            },
          });
        } else {
          failed++;
          const attemptIdx = Math.min(job.attempts, RETRY_BACKOFF_SECONDS.length - 1);
          const delaySec = RETRY_BACKOFF_SECONDS[attemptIdx];
          await prisma.integrationOutbox.update({
            where: { id: job.id },
            data: {
              status: 'FAILED',
              lastError: result.error ?? 'Excel sync failed',
              nextRetryAtUtc: new Date(Date.now() + delaySec * 1000),
            },
          });
        }

        await prisma.integrationLog.create({
          data: {
            hotelId: job.hotelId,
            targetSystem: 'EXCEL',
            direction: 'OUTBOUND',
            operation: job.operation,
            entityId: job.entityId,
            httpStatus: result.httpStatus,
            success: result.success,
            requestMeta: {
              requestId: job.transactionId,
              sheetName: env.excel.sheetName,
              tableName: env.excel.tableName,
            },
            responseMeta: { externalRecordId: result.externalRecordId },
            errorMessage: result.error,
            durationMs,
          },
        });
      }
    } catch (err) {
      logger.error('Excel sync worker batch error', {
        error: err instanceof Error ? err.message : String(err),
      });
    } finally {
      this.isRunning = false;
    }

    return { processed, succeeded, failed };
  }
}

export const excelSyncWorker = new ExcelSyncWorker();
