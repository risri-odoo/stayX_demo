import {
  EXCEL_UNIQUE_KEY,
  type ExcelRequestRow,
} from '@stayx/shared';
import { env } from '../../config/env.js';
import type { ExcelProvider, ExcelSyncResult } from './PowerAutomateExcelProvider.js';

interface AppsScriptResponseBody {
  success?: boolean;
  action?: string;
  request_id?: string;
  requestId?: string;
  recordId?: string;
  rowNumber?: number;
  error?: string;
  message?: string;
}

/**
 * Posts normalized 39-column StayXRequests rows to a deployed Google Apps Script
 * Web App webhook backed by Google Sheets.
 *
 * Security notes:
 * - Sends `EXCEL_SYNC_SECRET` only in the server-to-server HTTPS JSON body.
 * - Never exposes the secret to the frontend, logs, or spreadsheet columns.
 * - Follows Apps Script HTTP 302 redirects automatically (`redirect: 'follow'`).
 * - Treats `{ success: false }` or non-JSON responses as failures so IntegrationOutbox retries.
 */
export class GoogleAppsScriptExcelProvider implements ExcelProvider {
  async upsertRow(
    _operation: 'CREATE' | 'UPDATE',
    row: ExcelRequestRow,
  ): Promise<ExcelSyncResult> {
    const webhookUrl = env.excel.webhookUrl.trim();
    if (!webhookUrl) {
      return {
        success: false,
        error: 'EXCEL_SYNC_WEBHOOK_URL is not configured',
      };
    }

    if (!/^https:\/\//i.test(webhookUrl)) {
      return {
        success: false,
        error: 'Google Apps Script webhook URL must use HTTPS',
      };
    }

    const secret = env.excel.syncSecret.trim();
    if (!secret) {
      return {
        success: false,
        error: 'EXCEL_SYNC_SECRET is not configured',
      };
    }

    const requestId = String(row.request_id ?? '');
    if (!requestId) {
      return {
        success: false,
        error: 'Row is missing unique key request_id',
      };
    }

    const body = JSON.stringify({
      operation: 'UPSERT',
      sheetName: env.excel.sheetName,
      tableName: env.excel.tableName,
      uniqueKey: EXCEL_UNIQUE_KEY,
      uniqueValue: requestId,
      secret,
      row,
    });

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15_000);

    try {
      const res = await fetch(webhookUrl, {
        method: 'POST',
        redirect: 'follow',
        headers: {
          'Content-Type': 'application/json',
        },
        body,
        signal: controller.signal,
      });

      const rawText = await res.text().catch(() => '');

      if (!res.ok) {
        return {
          success: false,
          httpStatus: res.status,
          error: `Google Apps Script webhook returned HTTP ${res.status}: ${rawText.slice(0, 300)}`,
        };
      }

      let data: AppsScriptResponseBody;
      try {
        data = JSON.parse(rawText) as AppsScriptResponseBody;
      } catch {
        return {
          success: false,
          httpStatus: res.status,
          error: 'Google Apps Script webhook returned a non-JSON response',
        };
      }

      if (data.success !== true) {
        return {
          success: false,
          httpStatus: res.status,
          error: data.error || data.message || 'Google Apps Script returned success: false',
        };
      }

      return {
        success: true,
        httpStatus: res.status,
        externalRecordId:
          data.recordId ||
          data.request_id ||
          data.requestId ||
          (data.rowNumber ? `row:${data.rowNumber}` : requestId),
      };
    } catch (err) {
      return {
        success: false,
        error: err instanceof Error ? err.message : 'Unknown Google Apps Script webhook error',
      };
    } finally {
      clearTimeout(timer);
    }
  }
}
