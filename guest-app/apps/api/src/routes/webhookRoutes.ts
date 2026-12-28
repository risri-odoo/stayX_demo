import express, { Router } from 'express';
import { handleHaipWebhook } from '../integrations/haip/HaipWebhookHandler.js';
import { posOrderSync } from '../integrations/pos/PosOrderSync.js';

export const webhookRouter = Router();

// Raw body parser required for exact HMAC-SHA256 signature verification
webhookRouter.post(
  '/haip',
  express.raw({ type: 'application/json', limit: '1mb' }),
  async (req, res) => {
    const rawBody = Buffer.isBuffer(req.body)
      ? req.body
      : Buffer.from(JSON.stringify(req.body ?? {}));

    let parsedBody: Record<string, unknown> = {};
    try {
      parsedBody = JSON.parse(rawBody.toString('utf8')) as Record<string, unknown>;
    } catch {
      res.status(400).json({
        success: false,
        error: { code: 'INVALID_JSON', message: 'Webhook body must be valid JSON' },
      });
      return;
    }

    const result = await handleHaipWebhook({
      rawBody,
      signatureHeader: req.header('X-HAIP-Signature'),
      eventIdHeader: req.header('X-HAIP-Event-Id'),
      eventTypeHeader: req.header('X-HAIP-Event-Type'),
      parsedBody,
    });

    res.status(result.statusCode).json(result.body);
  },
);

// Order status from the StayX POS (guest-channel orders), signed with GUEST_CHANNEL_WEBHOOK_SECRET.
webhookRouter.post(
  '/pos',
  express.raw({ type: 'application/json', limit: '256kb' }),
  async (req, res) => {
    const rawBody = Buffer.isBuffer(req.body) ? req.body : Buffer.from('');
    let parsedBody: Record<string, unknown>;
    try {
      parsedBody = JSON.parse(rawBody.toString('utf8')) as Record<string, unknown>;
    } catch {
      res.status(400).json({ success: false, error: { code: 'INVALID_JSON' } });
      return;
    }
    try {
      const result = await posOrderSync.handleWebhook({
        rawBody,
        signatureHeader: req.header('X-POS-Signature'),
        eventIdHeader: req.header('X-POS-Event-Id'),
        parsedBody,
      });
      res.status(result.statusCode).json(result.body);
    } catch {
      res.status(500).json({ success: false, error: { code: 'INTERNAL' } });
    }
  },
);
