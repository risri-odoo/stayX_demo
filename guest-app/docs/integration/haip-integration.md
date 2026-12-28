# HAIP / HMS Integration Guide

Reference repository: [TelivityAI/haip](https://github.com/TelivityAI/haip) (open-source, API-first NestJS hotel PMS).

## Verified Architecture Findings
- **Authentication:** Keycloak OAuth 2.0 / OpenID Connect JWT bearer tokens (`Authorization: Bearer <token>`).
- **Webhooks (`docs/webhooks.md`):**
  - `X-HAIP-Signature`: `sha256=<hex HMAC-SHA256 of raw request body>` verified via `crypto.timingSafeEqual`.
  - `X-HAIP-Event-Id`: Logical event UUID used for idempotent deduplication (at-least-once delivery).
  - `X-HAIP-Event-Type`: Event name (e.g., `reservation.checked_in`, `reservation.checked_out`).
  - Lean payloads intentionally omit PII; full details are fetched via REST API with OAuth credentials.
- **Endpoints Referenced:**
  - `POST /api/v1/folios/:id/charges` (charge posting)
  - `POST /api/v1/housekeeping/tasks`, `GET /api/v1/housekeeping/tasks`, `PATCH /api/v1/housekeeping/tasks/:id`

## Implemented StayX Adapters
- `apps/api/src/integrations/haip/HaipClient.ts` — OAuth2 `client_credentials` token manager & timeout-safe HTTP client (disabled when `HAIP_ENABLED=false`).
- `apps/api/src/integrations/haip/HaipPayloadMapper.ts` — Structured drafts + `isRoomCleaningServiceCode()` guard (prevents blindly turning towel/maintenance requests into room-cleaning tasks).
- `apps/api/src/integrations/haip/HaipSyncService.ts` — Outbox staging + duplicate-charge guard (`pmsChargeId`) + demo record exclusion.
- `apps/api/src/integrations/haip/HaipWebhookHandler.ts` — Raw-body HMAC-SHA256 verification + `webhook_events` deduplication on `X-HAIP-Event-Id`.

## Outstanding External Dependencies
Before enabling `HAIP_ENABLED=true`:
1. Inspect the running HAIP instance's OpenAPI schema (`/docs`) to confirm exact request DTOs for `POST /api/v1/folios/:id/charges` (department codes, revenue codes, tax breakdown) and `POST /api/v1/housekeeping/tasks`.
2. Confirm how HAIP models non-cleaning guest requests (amenities such as towels/water) and maintenance tickets.
3. Configure Keycloak client credentials (`HAIP_OAUTH_TOKEN_URL`, `HAIP_CLIENT_ID`, `HAIP_CLIENT_SECRET`) and `HAIP_WEBHOOK_SECRET`.
