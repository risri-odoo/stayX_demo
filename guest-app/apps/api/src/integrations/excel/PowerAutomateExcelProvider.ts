import crypto from 'node:crypto';
import {
  EXCEL_UNIQUE_KEY,
  type ExcelRequestRow,
} from '@stayx/shared';
import { env } from '../../config/env.js';

export interface ExcelSyncResult {
  success: boolean;
  externalRecordId?: string;
  httpStatus?: number;
  error?: string;
}

export interface ExcelProvider {
  upsertRow(operation: 'CREATE' | 'UPDATE', row: ExcelRequestRow): Promise<ExcelSyncResult>;
}

/**
 * Posts normalized StayXRequests rows to a Microsoft Power Automate HTTPS
 * trigger webhook. Uses `request_id` as the unique upsert key so status,
 * assignment, completion, payment, and integration updates modify the existing
 * row instead of creating duplicates.
 */
export class PowerAutomateExcelProvider implements ExcelProvider {
  async upsertRow(
    operation: 'CREATE' | 'UPDATE',
    row: ExcelRequestRow,
  ): Promise<ExcelSyncResult> {
    if (!env.excel.webhookUrl) {
      return {
        success: false,
        error: 'EXCEL_SYNC_WEBHOOK_URL is not configured',
      };
    }

    const requestId = String(row.request_id ?? '');

    const body = JSON.stringify({
      operation,
      sheetName: env.excel.sheetName,
      tableName: env.excel.tableName,
      uniqueKey: EXCEL_UNIQUE_KEY,
      uniqueValue: requestId,
      row,
    });

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'X-StayX-Request-Id': requestId,
      'X-StayX-Operation': operation,
    };

    if (env.excel.webhookSecret) {
      const sig = crypto
        .createHmac('sha256', env.excel.webhookSecret)
        .update(body)
        .digest('hex');
      headers['X-StayX-Signature'] = `sha256=${sig}`;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10_000);

    try {
      const res = await fetch(env.excel.webhookUrl, {
        method: 'POST',
        headers,
        body,
        signal: controller.signal,
      });

      if (!res.ok) {
        const text = await res.text().catch(() => '');
        return {
          success: false,
          httpStatus: res.status,
          error: `Power Automate webhook returned ${res.status}: ${text.slice(0, 300)}`,
        };
      }

      const data = (await res.json().catch(() => ({}))) as {
        recordId?: string;
        itemId?: string;
      };

      return {
        success: true,
        httpStatus: res.status,
        externalRecordId: data.recordId || data.itemId || requestId,
      };
    } catch (err) {
      return {
        success: false,
        error: err instanceof Error ? err.message : 'Unknown Excel webhook error',
      };
    } finally {
      clearTimeout(timer);
    }
  }
}
