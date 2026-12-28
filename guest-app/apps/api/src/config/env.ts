import dotenv from 'dotenv';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const candidateEnvPaths = [
  path.resolve(__dirname, '../../../../.env'), // StayX_Webapp/.env (from both src/config and dist/config)
  path.resolve(process.cwd(), '.env'),         // apps/api/.env if present
];

const loadedEnvFiles: string[] = [];
for (const envPath of [...new Set(candidateEnvPaths)]) {
  if (fs.existsSync(envPath)) {
    const result = dotenv.config({ path: envPath });
    if (!result.error) {
      loadedEnvFiles.push(envPath);
    }
  }
}

function bool(val: string | undefined, fallback: boolean): boolean {
  if (val === undefined) return fallback;
  const normalized = val.trim().toLowerCase();
  if (normalized === '') return fallback;
  return normalized === 'true' || normalized === '1';
}

function num(val: string | undefined, fallback: number): number {
  const n = Number(val);
  return Number.isFinite(n) ? n : fallback;
}

export const env = {
  loadedEnvFiles,
  nodeEnv: process.env.NODE_ENV || 'development',
  isProd: process.env.NODE_ENV === 'production',
  port: num(process.env.PORT, 4000),
  schemaVersion: process.env.SCHEMA_VERSION || '1.0.0',

  publicGuestAppUrl: process.env.PUBLIC_GUEST_APP_URL || 'http://localhost:5173',
  guestAppOrigin: process.env.GUEST_APP_ORIGIN || 'http://localhost:5173',
  apiPublicUrl: process.env.API_PUBLIC_URL || 'http://localhost:4000',

  databaseUrl:
    process.env.DATABASE_URL ||
    'postgresql://stayx:stayx_dev_password@localhost:5432/stayx?schema=public',
  redisUrl: process.env.REDIS_URL || '',

  sessionSecret: process.env.SESSION_SECRET || 'dev-stayx-session-secret-change-in-prod',
  cookieSecure: bool(process.env.COOKIE_SECURE, process.env.NODE_ENV === 'production'),
  cookieSameSite: (process.env.COOKIE_SAME_SITE || 'lax') as 'lax' | 'strict' | 'none',
  sessionCookieName: process.env.SESSION_COOKIE_NAME || 'stayx_guest_session',
  pinMaxAttempts: num(process.env.PIN_MAX_ATTEMPTS, 5),
  pinLockoutSeconds: num(process.env.PIN_LOCKOUT_SECONDS, 300),
  pinRateLimitWindowMs: num(process.env.PIN_RATE_LIMIT_WINDOW_MS, 15 * 60 * 1000),
  qrTokenPepper: process.env.QR_TOKEN_PEPPER || 'dev-qr-pepper-change-in-prod',

  slaAcceptanceSeconds: num(process.env.SLA_ACCEPTANCE_SECONDS, 60),
  slaWarningSeconds: num(process.env.SLA_WARNING_SECONDS, 45),
  slaSweepIntervalMs: num(process.env.SLA_SWEEP_INTERVAL_MS, 5000),

  enableGuestBillTab: bool(process.env.ENABLE_GUEST_BILL_TAB, false),
  enableDevTicketSimulator: bool(
    process.env.ENABLE_DEV_TICKET_SIMULATOR,
    process.env.NODE_ENV !== 'production',
  ),
  enableDemoSeed: bool(process.env.ENABLE_DEMO_SEED, process.env.NODE_ENV !== 'production'),
  enableTamilLocale: bool(process.env.ENABLE_TAMIL_LOCALE, false),

  storageDriver: process.env.STORAGE_DRIVER || 'local',
  uploadDir: process.env.UPLOAD_DIR || path.resolve(__dirname, '../../uploads'),
  maxUploadBytes: num(process.env.MAX_UPLOAD_BYTES, 5 * 1024 * 1024),

  payments: {
    upiEnabled: bool(process.env.PAYMENT_UPI_ENABLED, false),
    cardEnabled: bool(process.env.PAYMENT_CARD_ENABLED, false),
    payAtDeliveryEnabled: bool(process.env.PAYMENT_PAY_AT_DELIVERY_ENABLED, true),
    chargeToRoomEnabled: bool(process.env.PAYMENT_CHARGE_TO_ROOM_ENABLED, true),
  },

  excel: {
    enabled: bool(process.env.EXCEL_SYNC_ENABLED, false),
    provider: (process.env.EXCEL_SYNC_PROVIDER || 'google_apps_script').trim(),
    webhookUrl: (process.env.EXCEL_SYNC_WEBHOOK_URL || '').trim(),
    syncSecret: (
      process.env.EXCEL_SYNC_SECRET ||
      process.env.EXCEL_SYNC_WEBHOOK_SECRET ||
      ''
    ).trim(),
    webhookSecret: (process.env.EXCEL_SYNC_WEBHOOK_SECRET || '').trim(),
    tableName: (process.env.EXCEL_TABLE_NAME || 'StayXRequests').trim(),
    sheetName: (process.env.EXCEL_SHEET_NAME || 'StayX_Requests').trim(),
    maxRetries: num(process.env.EXCEL_MAX_RETRIES, 5),
    workerIntervalMs: num(process.env.EXCEL_WORKER_INTERVAL_MS, 10000),
  },

  haip: {
    enabled: bool(process.env.HAIP_ENABLED, false),
    baseUrl: process.env.HAIP_BASE_URL || '',
    propertyId: process.env.HAIP_PROPERTY_ID || '',
    clientId: process.env.HAIP_CLIENT_ID || '',
    clientSecret: process.env.HAIP_CLIENT_SECRET || '',
    oauthTokenUrl: process.env.HAIP_OAUTH_TOKEN_URL || '',
    webhookSecret: process.env.HAIP_WEBHOOK_SECRET || '',
    timeoutMs: num(process.env.HAIP_TIMEOUT_MS, 10000),
    // Guest housekeeping/maintenance/emergency requests -> HAIP service requests (stayx-guest
    // service account). Independent of HAIP_ENABLED, which stays off (the POS posts charges).
    serviceRequestsEnabled: bool(process.env.HAIP_SERVICE_REQUESTS_ENABLED, false),
    serviceRequestPollMs: num(process.env.HAIP_SERVICE_REQUEST_POLL_MS, 15000),
    sendDemoRequests: bool(process.env.HAIP_SEND_DEMO_REQUESTS, false),
  },

  pos: {
    enabled: bool(process.env.POS_ENABLED, false),
    provider: process.env.POS_PROVIDER || 'none',
    baseUrl: process.env.POS_BASE_URL || '',
    apiKey: process.env.POS_API_KEY || '',
    // provider 'stayx-pos': the StayX POS guest channel (OAuth2 client credentials).
    tokenUrl: process.env.POS_TOKEN_URL || '',
    clientId: process.env.POS_CLIENT_ID || '',
    clientSecret: process.env.POS_CLIENT_SECRET || '',
    // Demo-flagged tickets are skipped unless this is on (the HAIP-synced hotel isn't demo-flagged).
    sendDemoOrders: bool(process.env.POS_SEND_DEMO_ORDERS, false),
    // Shared with the POS: signs the order status webhooks it sends to /api/v1/webhooks/pos.
    webhookSecret: process.env.GUEST_CHANNEL_WEBHOOK_SECRET || '',
    timeoutMs: num(process.env.POS_TIMEOUT_MS, 10000),
  },
} as const;
