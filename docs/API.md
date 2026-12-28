# StayX Guest API Reference (`/api/v1`)

All responses use a consistent JSON envelope:
- Success: `{ "success": true, "data": ..., "meta": ... }`
- Error: `{ "success": false, "error": { "code": "...", "message": "...", "details": ... } }`

## Public Endpoints
| Method | Path | Description |
|---|---|---|
| `GET` | `/api/v1/health` | Service, database & integration health status |
| `POST` | `/api/v1/guest/qr/resolve` | Resolve opaque room QR token → hotel & room context |
| `POST` | `/api/v1/guest/session/verify-pin` | Verify 4-digit PIN (rate-limited, lockout-protected); sets `HttpOnly` cookie |
| `POST` | `/api/v1/webhooks/haip` | Incoming HAIP webhook (HMAC-SHA256 verified via `X-HAIP-Signature`, deduped via `X-HAIP-Event-Id`) |

## Authenticated Guest Endpoints (requires valid session cookie)
| Method | Path | Description |
|---|---|---|
| `POST` | `/api/v1/guest/session/refresh` | Refresh session & return bootstrap payload |
| `POST` | `/api/v1/guest/session/logout` | Clear server session token hash & cookie |
| `GET` | `/api/v1/guest/bootstrap` | Dynamic hotel, room, Wi-Fi, checkout, guest & feature flags |
| `PATCH` | `/api/v1/guest/session/language` | Persist guest session language (`en`, `hi`, `gu`, `fr`, `de`, `ja`, `zh`, `es`) |
| `GET` | `/api/v1/guest/menu` | Localized dining menu with meal/category/search filters |
| `GET` | `/api/v1/guest/services` | Localized housekeeping & amenity catalogue |
| `GET` | `/api/v1/guest/bill` | Feature-flagged read-only StayX charges summary (`ENABLE_GUEST_BILL_TAB=true`) |
| `POST` | `/api/v1/guest/uploads` | Multipart maintenance photo upload (JPEG/PNG/WebP/HEIC, max 5 MB) |
| `POST` | `/api/v1/guest/tickets` | Idempotent ticket creation (`DINING_ORDER`, `SERVICE_REQUEST`, `MAINTENANCE_REQUEST`, `EMERGENCY_INCIDENT`) |
| `GET` | `/api/v1/guest/tickets` | List authenticated guest session's tickets |
| `GET` | `/api/v1/guest/tickets/:id` | Single ticket details & event history (session-isolated) |
| `POST` | `/api/v1/guest/tickets/:id/cancel` | Cancel unacknowledged `PENDING` ticket |
| `POST` | `/api/v1/guest/tickets/:id/rating` | Submit 1–5 star rating for `COMPLETED` ticket (duplicate-protected) |
| `POST` | `/api/v1/guest/conversations` | Get or create guest's Reception chat conversation |
| `GET` | `/api/v1/guest/conversations/:id/messages` | Fetch message history & Reception online flag |
| `POST` | `/api/v1/guest/conversations/:id/messages` | Send persistent chat message (emits `CHAT_MESSAGE`) |

## Dev-Only Endpoint (disabled in production)
| Method | Path | Description |
|---|---|---|
| `POST` | `/api/v1/guest/dev/tickets/:id/simulate-status` | Transition ticket status & broadcast live Socket.IO event (`ENABLE_DEV_TICKET_SIMULATOR=true`) |
