import { prisma } from '../../database/prisma.js';
import { env } from '../../config/env.js';
import { verifyHmacSha256Signature } from '../../utils/crypto.js';
import { logger } from '../../utils/logger.js';

export interface HaipWebhookInput {
  rawBody: Buffer;
  signatureHeader?: string;
  eventIdHeader?: string;
  eventTypeHeader?: string;
  parsedBody: Record<string, unknown>;
}

export interface HaipWebhookResult {
  statusCode: number;
  body: Record<string, unknown>;
}

/**
 * Verifies and deduplicates incoming HAIP webhooks per TelivityAI/haip docs/webhooks.md:
 *   - Header `X-HAIP-Signature`: sha256=<hex HMAC-SHA256 of raw request body>
 *   - Header `X-HAIP-Event-Id`: deduplication key (at-least-once delivery)
 *   - Header `X-HAIP-Event-Type`: e.g. reservation.checked_out
 */
export async function handleHaipWebhook(input: HaipWebhookInput): Promise<HaipWebhookResult> {
  if (!env.haip.webhookSecret) {
    return {
      statusCode: 503,
      body: {
        success: false,
        error: { code: 'HAIP_WEBHOOK_NOT_CONFIGURED', message: 'HAIP_WEBHOOK_SECRET not configured' },
      },
    };
  }

  const valid = verifyHmacSha256Signature(
    input.rawBody,
    input.signatureHeader,
    env.haip.webhookSecret,
  );
  if (!valid) {
    return {
      statusCode: 401,
      body: {
        success: false,
        error: { code: 'INVALID_SIGNATURE', message: 'Invalid X-HAIP-Signature header' },
      },
    };
  }

  const eventId = input.eventIdHeader;
  const eventType = input.eventTypeHeader || String(input.parsedBody.eventType || 'unknown');
  if (!eventId) {
    return {
      statusCode: 400,
      body: {
        success: false,
        error: { code: 'MISSING_EVENT_ID', message: 'Missing X-HAIP-Event-Id header' },
      },
    };
  }

  // Idempotent deduplication on X-HAIP-Event-Id
  const existing = await prisma.webhookEvent.findUnique({
    where: { provider_eventId: { provider: 'HAIP', eventId } },
  });
  if (existing) {
    return {
      statusCode: 200,
      body: { success: true, duplicate: true, eventId },
    };
  }

  await prisma.webhookEvent.create({
    data: {
      provider: 'HAIP',
      eventId,
      eventType,
      payloadJson: input.parsedBody as object,
    },
  });

  logger.info('Processed HAIP webhook event', { eventId, eventType });

  // Note: full entity fetch should call HAIP REST API using OAuth credentials
  // because HAIP intentionally sends lean payloads without PII.
  return {
    statusCode: 200,
    body: { success: true, duplicate: false, eventId, eventType },
  };
}
