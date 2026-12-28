# StayX — Digital Guest Services Portal

A mobile-first Progressive Web Application (PWA) that digitises hotel guest requests, in-room dining, housekeeping, maintenance, emergency alerts, and guest assistance through QR-based room identification and authenticated guest sessions.

> **Project Scope & Status:** Active MVP implementation of the **StayX Guest PWA** and its shared backend API. The hotel Property Management System (PMS) remains the authority for official room-charge posting. The separate StayX Operations App and live third-party PMS/POS/payment-gateway postings are outside this repository's current runtime scope.

---

## Table of Contents

- [Problem Statement](#problem-statement)
- [Product Overview](#product-overview)
- [Features and Modules](#features-and-modules)
- [Technology Stack](#technology-stack)
- [System Architecture](#system-architecture)
- [Project Structure](#project-structure)
- [Prerequisites](#prerequisites)
- [Local Installation and Setup](#local-installation-and-setup)
- [Environment Configuration](#environment-configuration)
- [Running the Application](#running-the-application)
- [QR Code Generation](#qr-code-generation)
- [Public Demo Using Cloudflare](#public-demo-using-cloudflare)
- [Google Sheets Integration](#google-sheets-integration)
- [HMS / HAIP and POS Integration](#hms--haip-and-pos-integration)
- [API Documentation](#api-documentation)
- [Database Schema](#database-schema)
- [Request Lifecycle and SLA](#request-lifecycle-and-sla)
- [Security](#security)
- [Testing](#testing)
- [Deployment](#deployment)
- [Current Limitations and Future Enhancements](#current-limitations-and-future-enhancements)
- [License](#license)

---

## Problem Statement

Independent hotels commonly rely on room phones, verbal handoffs, and informal tracking for in-room dining and guest assistance. This creates operational friction:

- **Manual phone-based requests** increase the risk of misheard orders and language misunderstandings.
- **Poor request visibility** leaves reception and department staff without a single queue of active room needs.
- **Delayed departmental response** can lead to missed dining revenue and poor guest satisfaction.
- **Unstructured order management** makes tracking item customisations, quantities, taxes, and delivery times error-prone.
- **Lack of live tracking** forces guests to call reception repeatedly for status updates.
- **No SLA visibility** makes it difficult to detect unanswered requests or escalate them to reception on time.

StayX converts each room interaction into a structured, session-bound digital request with department routing, real-time updates, SLA tracking, and an auditable PostgreSQL record.

---

## Product Overview

StayX separates **room identification** from **guest authentication**:

- The **room QR code** contains only an opaque, revocable room token. It identifies the hotel and room — never the guest, reservation, or credentials.
- The **4-digit room PIN** (issued at Reception during check-in) authenticates the active guest session and binds every subsequent request to that guest, reservation, room, and hotel.

### Guest Journey

```text
QR Scan → Room PIN → Guest Authentication → Language Selection
  → Request Submission → Department Processing → Live Tracking
  → Completion → Guest Rating
```

---

## Features and Modules

### Implemented

| Module | Description |
| --- | --- |
| **QR-Based Room Identification** | Resolves opaque room tokens against HMAC-SHA256 hashes in PostgreSQL; supports revocation. |
| **Four-Digit Guest PIN Authentication** | OTP-style 4-digit input validated on the backend with `bcryptjs`, rate limiting, per-session lockout, and `HttpOnly` cookies. |
| **Multilingual Guest Experience** | `i18next` JSON locales for **8 launch languages**: English, Hindi, Gujarati (primary) plus French, German, Japanese, Mandarin Chinese, and Spanish (expandable view). English fallback. |
| **Guest Home Dashboard** | Hotel/room context, header `SOS` action, time-aware greeting, Wi-Fi Copy & Checkout chips, 2×2 Quick Requests (`Water`, `Towels`, `Clean Room`, `Late Checkout`), 2×2 department photo cards, and inline `My Requests` / `Reception Chat` links. |
| **In-Room Dining** | Dynamic meal filtering (`All Menu`, `Breakfast`, `Lunch`, `Dinner`), category pills, search, empty state with reset, and item detail views. |
| **Dynamic Food Categories and Cart** | Session-persisted multi-item cart, identical-customisation merging, separate lines for distinct customisations, item removal, sticky viewport-pinned `View Cart` bar, and post-add confirmation screen with `"You might also like"` recommendations. |
| **Food Customisation & Delivery Scheduling** | Spice level, portion, special instructions, quantity controls, ASAP or scheduled day/slot selection, and server-authoritative GST, service charge, and total calculation. |
| **Housekeeping Requests** | Service type selection, preferred time, optional notes, and permission-to-enter-room checkbox. |
| **Guest Amenities** | Uniform, responsive amenities catalogue (`Bottled Water`, `Bath Towel`, `Hand Towel`, `Bath Mat`, `Toothbrush Kit`, `Shampoo`, `Conditioner`, `Extra Pillow`, `Extra Blanket`) with detail sheet, quantity, and delivery time. |
| **Maintenance & Repair Requests** | `Electrical & HVAC`, `Plumbing & Bathroom`, and `Other Maintenance` categories with emergency redirect banner, priority selection, optional validated photo upload, and room-entry permission. |
| **SOS & Emergency Assistance** | High-priority crimson interface, 6 emergency categories, explicit confirmation modal, Reception-only alert dispatch, and configurable click-to-call contact link. |
| **Reception Chat** | Persistent conversation history, live Socket.IO messaging, online/offline indicator, and leave-a-message fallback. |
| **My Requests** | Filterable request list (`All`, `Dining`, `Housekeeping`, `Maintenance`) scoped strictly to the authenticated guest session. |
| **Live Request Tracking** | Socket.IO-driven 4-step status timeline (`PENDING → STAFF_ASSIGNED → IN_PROGRESS → COMPLETED`) with cancellation while `PENDING`. |
| **Guest Feedback & Ratings** | Duplicate-protected 1–5 star rating and optional comment on completed requests; low ratings flagged. |
| **Progressive Web App Support** | Installable manifest, service worker (`vite-plugin-pwa`), precached app shell, safe-area insets, and offline connectivity banner (`NetworkOnly` for API calls). |
| **Google Sheets Integration** | `GoogleAppsScriptExcelProvider` backed by PostgreSQL `IntegrationOutbox`, 39-column `StayX_Requests` upsert contract, HTTPS POST with redirect following, and exponential backoff retries. |

### Scaffolded / Planned (Not Yet Live)

- **Feature-Flagged Bill Summary (`BILL-01`):** Disabled by default (`ENABLE_GUEST_BILL_TAB=false`); shows StayX-originated charges only with a PMS disclaimer when enabled.
- **Payment Gateways (UPI / Card):** Disabled by default; requires real payment provider contracts before activation.
- **HAIP / HMS Integration:** Adapter, OAuth2 client, payload drafts, and HMAC-verified webhook handler are implemented, disabled by default (`HAIP_ENABLED=false`) pending live OpenAPI DTO verification.
- **POS Integration:** Decoupled behind `PosAdapter` (`NoopPosAdapter` default, `POS_ENABLED=false`).
- **StayX Operations App:** Separate staff/worker app is outside this repository.

---

## Technology Stack

Verified against workspace `package.json` manifests:

| Layer | Technology |
| --- | --- |
| **Frontend** | React 19, TypeScript 5.7, Vite 6, Tailwind CSS 3, React Router 7, TanStack React Query 5, Lucide React |
| **PWA** | `vite-plugin-pwa` (Workbox service worker & web manifest) |
| **Internationalisation** | `i18next`, `react-i18next` (8 JSON locale files) |
| **Backend** | Node.js 20+, TypeScript 5.7, Express 4, Zod, `helmet`, `cors`, `cookie-parser`, `express-rate-limit`, `multer`, `bcryptjs` |
| **Database & ORM** | PostgreSQL 16 (via Docker Compose), Prisma ORM 6 |
| **Real-Time Communication** | Socket.IO 4 / `socket.io-client` 4 |
| **Cache & Coordination** | Redis 7 (via Docker Compose), `ioredis` 5 (graceful in-process fallback when unavailable) |
| **Background Processing** | Server-side SLA escalation worker & `ExcelSyncWorker` outbox retry loop |
| **QR & Workbook Tooling** | `qrcode`, `exceljs` |
| **Testing** | Vitest 3, Supertest 7, Playwright 1.50 (mobile viewports) |
| **Containerisation & Proxy** | Docker, Docker Compose, Nginx 1.27 (`nginx/nginx.conf`) |
| **External Integrations** | Google Apps Script (Google Sheets), optional Microsoft Power Automate webhook, HAIP adapter, POS adapter interface |

---

## System Architecture

```mermaid
flowchart LR
    Guest["Guest Mobile Browser"]
    PWA["StayX React PWA (apps/guest-web)"]
    API["Node.js / Express API + Socket.IO (apps/api)"]
    PG[("PostgreSQL (Source of Truth)")]
    Redis[("Redis (Pub/Sub Event Coordination)")]
    Outbox["IntegrationOutbox + ExcelSyncWorker"]
    GAS["Google Sheets via Apps Script (39-Col Upsert)"]
    HAIP["HAIP / HMS Adapter (Optional)"]
    POS["POS Adapter Interface (Optional)"]

    Guest -->|"QR HTTPS/HTTP"| PWA
    PWA -->|"REST /api/v1 (relative)"| API
    PWA <-->|"WebSocket /socket.io (same-origin)"| API
    API --> PG
    API <--> Redis
    PG --> Outbox
    Outbox -->|"HTTPS POST (enabled via env)"| GAS
    API -.->|"Disabled by default"| HAIP
    API -.->|"Disabled by default"| POS
```

### Architectural Responsibilities

- **PostgreSQL** is the single durable source of truth for hotels, rooms, sessions, menus, services, tickets, chat messages, ratings, billing records, and outbox rows.
- **Socket.IO** pushes real-time updates to authenticated session rooms; clients resynchronise state from REST endpoints.
- **Redis** fans out Socket.IO events across API instances when `REDIS_URL` is configured.
- **IntegrationOutbox** decouples external delivery from guest requests so Google Sheets outages never block submissions.
- **Google Sheets** acts strictly as an operational mirror/reporting destination keyed by `request_id`.

---

## Project Structure

```text
StayX_Webapp/
├── apps/
│   ├── guest-web/                    # Mobile-first React PWA
│   │   ├── e2e/                      # Playwright mobile E2E tests
│   │   ├── public/                   # PWA icons & local hospitality imagery
│   │   ├── src/
│   │   │   ├── components/           # AppShell, TopHeader, StatusBadge, StayXLogo
│   │   │   ├── i18n/                 # i18next config & 8 locale JSON files
│   │   │   ├── pages/                # QR, PIN, Welcome, Language, Home, Dining,
│   │   │   │                         # Housekeeping, Maintenance, Emergency, Chat,
│   │   │   │                         # Requests, Rating, Expired, Bill
│   │   │   ├── services/             # Relative /api/v1 HTTP client
│   │   │   ├── store/                # SessionContext & CartContext
│   │   │   ├── types/                # Frontend DTO types
│   │   │   └── utils/                # Contact phone helper
│   │   ├── Dockerfile
│   │   ├── playwright.config.ts
│   │   └── vite.config.ts            # Host binding & /api, /socket.io reverse proxy
│   │
│   └── api/                          # Express + Socket.IO + Prisma backend
│       ├── prisma/
│       │   ├── schema.prisma         # Relational PostgreSQL schema
│       │   └── seed.ts               # Demo hotel seed script
│       ├── src/
│       │   ├── config/               # Env loader & shared CORS rules
│       │   ├── controllers/          # Guest API handlers & cookie management
│       │   ├── database/             # Prisma client singleton
│       │   ├── events/               # Socket.IO + optional Redis pub/sub bus
│       │   ├── integrations/
│       │   │   ├── excel/            # Mapper, SyncService, Worker, GAS & Power Automate providers
│       │   │   ├── haip/             # Client, Mapper, SyncService, WebhookHandler
│       │   │   └── pos/              # PosAdapter interface & NoopPosAdapter
│       │   ├── jobs/                 # 60s server-authoritative SLA worker
│       │   ├── middleware/           # Auth, rate limiter, uploads, error handler
│       │   ├── routes/               # Guest, health, and webhook routers
│       │   ├── services/             # Session, catalog, ticket, chat business logic
│       │   ├── utils/                # Crypto, error classes, logger
│       │   ├── app.ts
│       │   └── server.ts
│       └── Dockerfile
│
├── packages/
│   └── shared/                       # Shared Zod schemas, enums & 39-col Excel contract
│
├── scripts/
│   ├── generate-room-qrs.ts          # Room QR PNG/SVG & mapping CSV generator
│   └── generate-excel-template.ts    # Validates code contract vs StayX_Final_Request_Integration.xlsx
│
├── docs/
│   ├── API.md
│   ├── architecture/system-architecture.md
│   └── integration/                  # Excel/Sheets, HAIP & POS guides
│
├── nginx/nginx.conf                  # Production reverse-proxy template
├── docker-compose.yml                # PostgreSQL 16, Redis 7, API, Guest Web
├── StayX_Final_Request_Integration.xlsx # Blank 39-column integration template
├── .env.example                      # Sanitised environment template
├── .gitignore
├── package.json                      # Root npm workspace scripts
└── tsconfig.base.json
```

---

## Prerequisites

Verified local toolchain:

- **Node.js** `20+` (tested on `v24.5.0`)
- **npm** `10+` (tested on `11.5.1`)
- **Docker Desktop** (tested on Docker `29.8.0`) for PostgreSQL 16 and Redis 7
- **Git** (`2.49.0`)
- **Cloudflared** *(optional — for temporary public HTTPS demo access)*: install on macOS via `brew install cloudflared`

---

## Local Installation and Setup

1. **Clone the repository and enter the project folder:**
   ```bash
   git clone https://github.com/Hitarth00011/StayX.git
   cd StayX
   ```

2. **Install workspace dependencies:**
   ```bash
   npm install
   ```

3. **Create your local `.env` from the sanitised template:**
   ```bash
   cp .env.example .env
   ```
   Fill in your database password (matching `docker-compose.yml` for local development), session secrets, and any optional integration settings.

4. **Start PostgreSQL and Redis via Docker Compose:**
   ```bash
   docker compose up -d postgres redis
   ```

5. **Build shared types, generate the Prisma client, and push the database schema:**
   ```bash
   npm run build:shared
   npm run db:generate
   npm run db:push
   ```

6. **Seed sample hotel data (optional, for local development):**
   ```bash
   ENABLE_DEMO_SEED=true npm run db:seed
   ```

7. **Start frontend and backend development servers:**
   ```bash
   npm run dev
   ```

---

## Environment Configuration

All variables are defined in `.env.example` using safe placeholder values. Backend secrets are loaded from root `.env` via `apps/api/src/config/env.ts` and are never sent to the browser.

### Application & Public URL / PWA
| Variable | Required | Description |
| --- | --- | --- |
| `NODE_ENV` | Yes | `development` or `production` |
| `PORT` | Yes | API listen port (default `4000`) |
| `LOG_LEVEL` | No | Log level (`info`) |
| `SCHEMA_VERSION` | No | Contract schema version (`1.0.0`) |
| `PUBLIC_GUEST_APP_URL` | Yes | Public URL used when generating room QR codes |
| `GUEST_APP_ORIGIN` | Yes | Comma-separated allowed CORS / Socket.IO origins |
| `API_PUBLIC_URL` | No | API base URL for local reference |
| `VITE_API_BASE_URL` | Yes | Frontend API path (keep `/api/v1` for same-origin proxy) |
| `VITE_SOCKET_URL` | No | Leave empty for same-origin Socket.IO |

### Database & Redis
| Variable | Required | Description |
| --- | --- | --- |
| `DATABASE_URL` | Yes | PostgreSQL connection string |
| `REDIS_URL` | No | Redis URL for event pub/sub (falls back to in-process Socket.IO if unset) |

### Authentication, Sessions, QR & Reception Configuration
| Variable | Required | Description |
| --- | --- | --- |
| `SESSION_SECRET` | Yes | Secret for HMAC-hashing session tokens (generate strong random value in production) |
| `COOKIE_SECURE` | Yes | `true` in production HTTPS; in dev, cookies automatically set `Secure` over forwarded HTTPS |
| `COOKIE_SAME_SITE` | No | Cookie `SameSite` policy (`lax`) |
| `SESSION_COOKIE_NAME` | No | Cookie name (`stayx_guest_session`) |
| `PIN_MAX_ATTEMPTS` | No | Failed PIN attempts before lockout (`5`) |
| `PIN_LOCKOUT_SECONDS` | No | Lockout duration in seconds (`300`) |
| `PIN_RATE_LIMIT_WINDOW_MS` | No | Rate-limit window (`900000`) |
| `QR_TOKEN_PEPPER` | Yes | Pepper for HMAC-SHA256 room QR token hashing |
| `SLA_ACCEPTANCE_SECONDS` | No | Acceptance SLA window (`60`) |
| `SLA_WARNING_SECONDS` | No | Pre-escalation warning threshold (`45`) |
| `SLA_SWEEP_INTERVAL_MS` | No | SLA sweep interval (`5000`) |
| `ENABLE_GUEST_BILL_TAB` / `VITE_ENABLE_GUEST_BILL_TAB` | No | Feature flag for read-only Bill view (`false`) |
| `ENABLE_DEV_TICKET_SIMULATOR` | No | Enables dev-only status simulator endpoint (never active in production) |
| `ENABLE_DEMO_SEED` | No | Enables `npm run db:seed` (`false` in template) |
| `ENABLE_TAMIL_LOCALE` | No | Optional Tamil locale flag (`false`) |
| `VITE_DEMO_RECEPTION_PHONE` | No | Configurable fallback reception phone placeholder for demos |
| `STORAGE_DRIVER` / `UPLOAD_DIR` / `MAX_UPLOAD_BYTES` | No | Maintenance photo upload settings (`local`, `./uploads`, 5 MB) |
| `PAYMENT_*_ENABLED` | No | Payment method flags (`UPI` and `CARD` disabled by default) |

### Google Sheets / Excel Integration (Optional)
| Variable | Required | Description |
| --- | --- | --- |
| `EXCEL_SYNC_ENABLED` | No | `true` to enable background outbox sync (`false` default) |
| `EXCEL_SYNC_PROVIDER` | No | `google_apps_script` (default) or `power_automate` |
| `EXCEL_SYNC_WEBHOOK_URL` | If enabled | Deployed HTTPS webhook URL (**never commit**) |
| `EXCEL_SYNC_SECRET` | If enabled | Server-side shared secret sent in POST body (**never commit**) |
| `EXCEL_SYNC_WEBHOOK_SECRET` | If Power Automate | Optional HMAC signing secret |
| `EXCEL_SHEET_NAME` | No | Target sheet/tab name (`StayX_Requests`) |
| `EXCEL_TABLE_NAME` | No | Target table name (`StayXRequests`) |
| `EXCEL_MAX_RETRIES` | No | Maximum retry attempts (`5`) |
| `EXCEL_WORKER_INTERVAL_MS` | No | Outbox poll interval (`10000`) |

### HAIP & POS Integrations (Optional)
| Variable | Required | Description |
| --- | --- | --- |
| `HAIP_ENABLED`, `HAIP_BASE_URL`, `HAIP_PROPERTY_ID`, `HAIP_CLIENT_ID`, `HAIP_CLIENT_SECRET`, `HAIP_OAUTH_TOKEN_URL`, `HAIP_WEBHOOK_SECRET`, `HAIP_TIMEOUT_MS` | No | HAIP/HMS adapter settings (disabled by default) |
| `POS_ENABLED`, `POS_PROVIDER`, `POS_BASE_URL`, `POS_API_KEY` | No | Independent POS adapter settings (disabled by default) |

---

## Running the Application

| Task | Command |
| --- | --- |
| Start DB & Redis | `docker compose up -d postgres redis` |
| Start API & Guest PWA (dev) | `npm run dev` |
| Start API only | `npm run dev:api` |
| Start Guest PWA only | `npm run dev:web` |
| Stop DB & Redis | `docker compose down` |
| Typecheck all workspaces | `npm run typecheck` |
| Production build (all workspaces) | `npm run build` |
| Validate 39-col Excel contract | `npm run excel:template` |
| Unit & API integration tests | `npm test` (or `npm run test --workspace=apps/api`) |
| Mobile Playwright E2E tests | `npm run test:e2e` |

- **Local Frontend URL:** `http://localhost:5173`
- **Local API URL:** `http://127.0.0.1:4000/api/v1`
- **Health Endpoint:** `http://127.0.0.1:4000/api/v1/health` (or via Vite proxy at `http://localhost:5173/api/v1/health`)

Vite proxies `/api` and `/socket.io` (with WebSocket upgrade enabled) to `http://127.0.0.1:4000` so the frontend uses relative URLs and same-origin cookies in both local and tunneled environments.

---

## QR Code Generation

Each room QR encodes an unpredictable, opaque token mapped via HMAC-SHA256 hash inside `room_qr_tokens`. QR URLs never contain guest names, PINs, reservation details, or API credentials.

```bash
# Local LAN QRs (same Wi-Fi — replace <YOUR-LAN-IP>)
npm run qr:generate -- --url=http://<YOUR-LAN-IP>:5173 --hotel=<HOTEL_CODE> --rooms=508,509 --output-dir=generated-qrs/local

# Public HTTPS QRs (deployed domain or temporary tunnel URL)
npm run qr:generate -- --url=https://<YOUR-PUBLIC-HOST> --hotel=<HOTEL_CODE> --rooms=508,509 --output-dir=generated-qrs/public
```

- Outputs PNG, SVG, and `room-qr-mapping.csv` inside the specified `--output-dir`.
- Generated QR images and CSV mappings are excluded from Git via `.gitignore`.
- The script refuses `localhost` / `127.0.0.1` URLs unless `--allow-local` is explicitly passed.

---

## Public Demo Using Cloudflare

To test on mobile data using a temporary HTTPS URL (while keeping Vite host validation enabled — no `allowedHosts: true`):

1. Install Cloudflared: `brew install cloudflared`
2. Keep `docker compose up -d postgres redis` and `npm run dev` running.
3. In a separate terminal, start the Quick Tunnel:
   ```bash
   cloudflared tunnel --url http://localhost:5173 --http-host-header localhost:5173
   ```
4. Copy the temporary `https://<random>.trycloudflare.com` URL printed by Cloudflared.
5. Generate fresh public QRs into `generated-qrs/public/` using that HTTPS URL.

Notes:
- Quick Tunnel URLs are temporary and change whenever `cloudflared` restarts — regenerate public QRs when the URL changes.
- Both `npm run dev` and `cloudflared` must remain running during the demo.
- Over forwarded HTTPS (`X-Forwarded-Proto: https`), StayX automatically sets `HttpOnly; Secure; SameSite=Lax` guest cookies.

---

## Google Sheets Integration

StayX integrates with Google Sheets using **Google Apps Script** (`GoogleAppsScriptExcelProvider`) backed by the blank 39-column contract in `StayX_Final_Request_Integration.xlsx`. Optional Microsoft Power Automate support remains available via `EXCEL_SYNC_PROVIDER=power_automate`.

### Contract
- **Worksheet:** `StayX_Requests`
- **Table:** `StayXRequests` (header row `A4:AM4`)
- **Unique Upsert Key:** `request_id`
- **Columns (39):** `request_id`, `created_at`, `updated_at`, `hotel_id`, `guest_id`, `guest_name`, `reservation_id`, `room_number`, `category`, `sub_category`, `request_type`, `department`, `item_or_issue`, `line_items_json`, `guest_notes`, `preferred_time`, `room_entry_permission`, `priority`, `attachment_url`, `status`, `assigned_staff`, `accepted_at`, `completed_at`, `sla_due_at`, `sla_breached`, `escalated`, `subtotal`, `tax_amount`, `service_charge`, `discount_amount`, `total_amount`, `currency`, `payment_method`, `payment_status`, `hms_reference`, `hms_sync_status`, `pos_reference`, `pos_sync_status`, `guest_rating`

### Webhook Setup
1. Create a Google Sheet with tab `StayX_Requests` matching the 39 column headers.
2. In Apps Script **Project Settings → Script Properties**, configure:
   - `SPREADSHEET_ID` — your target Google Sheet ID
   - `STAYX_WEBHOOK_SECRET` — strong random secret matching backend `EXCEL_SYNC_SECRET`
3. Deploy the Apps Script as a **Web App** (HTTPS `/exec` endpoint).
4. Set `EXCEL_SYNC_ENABLED=true`, `EXCEL_SYNC_PROVIDER=google_apps_script`, `EXCEL_SYNC_WEBHOOK_URL`, and `EXCEL_SYNC_SECRET` in root `.env`, then restart the API.

### Sync Behavior
- Every operational request (`Dining`, `Housekeeping`, `Maintenance`, `Emergency`, `Front Desk`) enqueues into PostgreSQL `integration_outbox` without blocking the guest request.
- Chat messages are **never** exported to Google Sheets.
- `ExcelSyncWorker` posts `operation: "UPSERT"` with `uniqueKey: "request_id"`, follows Apps Script `302` redirects, checks `{ "success": true }`, and retries failures (`success: false`, HTTP errors, non-JSON responses) with exponential backoff (30s, 2m, 10m, 1h, 6h).
- Full details: [docs/integration/excel-integration.md](docs/integration/excel-integration.md).

---

## HMS / HAIP and POS Integration

- **HAIP / HMS (`apps/api/src/integrations/haip/`):** Built against [TelivityAI/haip](https://github.com/TelivityAI/haip) architecture (`OAuth2 client_credentials` JWT client, lean webhook HMAC-SHA256 `X-HAIP-Signature` verification, `X-HAIP-Event-Id` deduplication, folio charge draft staging, and room-cleaning task guard so towel/maintenance items are not blindly mapped as cleaning tasks). **Disabled by default** (`HAIP_ENABLED=false`) until verified against a running HAIP OpenAPI schema (`/docs`).
- **POS (`apps/api/src/integrations/pos/`):** Decoupled behind the `PosAdapter` interface (`NoopPosAdapter` default, `POS_ENABLED=false`). External references (`hms_reference`, `pos_reference`) are tracked on tickets and exported in the 39-column sheet contract.
- Details: [docs/integration/haip-integration.md](docs/integration/haip-integration.md) and [docs/integration/pos-integration.md](docs/integration/pos-integration.md).

---

## API Documentation

All endpoints are mounted under `/api/v1` with consistent `{ success, data }` / `{ success: false, error }` envelopes. See [docs/API.md](docs/API.md) for full details.

| Group | Key Routes |
| --- | --- |
| **Health** | `GET /api/v1/health` |
| **QR & Auth** | `POST /guest/qr/resolve`, `POST /guest/session/verify-pin` |
| **Session** | `POST /guest/session/refresh`, `POST /guest/session/logout`, `GET /guest/bootstrap`, `PATCH /guest/session/language` |
| **Menu & Services** | `GET /guest/menu`, `GET /guest/services`, `GET /guest/bill` *(feature-flagged)* |
| **Tickets & Status** | `POST /guest/tickets`, `GET /guest/tickets`, `GET /guest/tickets/:id`, `POST /guest/tickets/:id/cancel` |
| **Rating** | `POST /guest/tickets/:id/rating` |
| **Reception Chat** | `POST /guest/conversations`, `GET /guest/conversations/:id/messages`, `POST /guest/conversations/:id/messages` |
| **Uploads** | `POST /guest/uploads` |
| **Webhooks** | `POST /webhooks/haip` |

---

## Database Schema

Defined in [apps/api/prisma/schema.prisma](apps/api/prisma/schema.prisma) (PostgreSQL, UUID primary keys, UTC timestamps):

- **Tenant & Room Isolation:** `hotels`, `rooms`, `room_qr_tokens`, `reservation_references`, `guest_sessions` (every hotel-owned record is scoped by `hotel_id` and carries `property_id`).
- **Catalogs:** `menu_categories`, `menu_items`, `menu_add_ons`, `service_categories`, `service_items`.
- **Operations & Tracking:** `tickets`, `ticket_items`, `ticket_events`.
- **Guest Engagement:** `chat_conversations`, `chat_messages`, `ratings`.
- **Billing & Integration Reliability:** `billing_records`, `integration_outbox`, `integration_logs`, `webhook_events`.

---

## Request Lifecycle and SLA

Canonical guest-facing ticket states:

```text
PENDING → STAFF_ASSIGNED → IN_PROGRESS → COMPLETED
```

- **Server-authoritative SLA:** Acceptance deadline (`sla_due_at_utc`, default `60s`) is computed strictly on the backend using server time.
- **Escalation:** `SlaWorker` periodically checks pending tickets, optionally emits `SLA_WARNING` at `45s`, and escalates unaccepted tickets past `60s` (`sla_breached = true`, `escalated_at_utc`, Reception notified, audit event recorded, outbox update queued).
- Escalation is tracked independently from the four canonical ticket states.

---

## Security

- **PIN Hashing & Throttling:** `bcryptjs` hashes, IP rate limiting, and per-session lockout after `PIN_MAX_ATTEMPTS`.
- **Guest Sessions:** Opaque tokens hashed with HMAC-SHA256 in PostgreSQL and stored in `HttpOnly`, `SameSite=Lax` cookies (`Secure` on HTTPS / forwarded HTTPS).
- **QR Security:** Opaque tokens stored as HMAC-SHA256 hashes; revocable; zero PII or credentials encoded in QR URLs.
- **Tenant & Request Ownership Isolation:** Every authenticated endpoint derives `hotel_id`, `room_id`, `reservation_id`, and `guest_session_id` exclusively from the verified session cookie.
- **Idempotency:** Unique `(guest_session_id, idempotency_key)` constraint prevents duplicate orders/requests.
- **File Uploads:** MIME-type allowlist (`JPEG`, `PNG`, `WebP`, `HEIC`), 5 MB cap, served only to authenticated sessions.
- **Integration Security:** Server-only secrets from `.env`, HTTPS POST enforced for Apps Script, raw-body HMAC-SHA256 verification for HAIP webhooks, and full audit logging in `ticket_events` and `integration_logs`.

---

## Testing

| Suite | Command | Scope |
| --- | --- | --- |
| **TypeScript Checks** | `npm run typecheck` | `packages/shared`, `apps/api`, `apps/guest-web` |
| **API & Integration (Vitest + Supertest)** | `EXCEL_SYNC_ENABLED=false npm run test --workspace=apps/api` | 39-col workbook check, 5-category mapping, GAS & Power Automate providers, HAIP guard/HMAC, live PostgreSQL QR/PIN/menu/cart/ticket/SLA/rating/chat/outbox tests |
| **Mobile E2E (Playwright)** | `npm run test:e2e` | `402×874` (iPhone 17 Pro canvas) & `412×915` (Android) end-to-end guest flows |
| **Production Builds** | `npm run build` | Compiled API + Vite PWA bundle (`sw.js`, manifest, precache) |

---

## Deployment

Temporary Cloudflare Quick Tunnels are **only for development demos**. For production:

1. Provision PostgreSQL 16 and Redis 7 with persistent volumes and automated backups.
2. Set `NODE_ENV=production`, `COOKIE_SECURE=true`, strong `SESSION_SECRET` / `QR_TOKEN_PEPPER`, production `PUBLIC_GUEST_APP_URL`, and `GUEST_APP_ORIGIN`.
3. Build and run services via `docker compose up -d --build` (or deploy `apps/api` and `apps/guest-web/dist` behind Nginx using `nginx/nginx.conf` with TLS termination).
4. Run database migrations and confirm `GET /api/v1/health` returns `database: "ok"`.
5. Regenerate room QR codes against your permanent HTTPS domain before printing room stands.

---

## Current Limitations and Future Enhancements

- Separate **StayX Operations App** (staff/worker tablet runtime, foreground alert audio, billing queue UI) is planned outside this repository.
- Live **HAIP / HMS** folio charge posting and task creation require verification against a running HAIP OpenAPI schema and Keycloak credentials.
- Concrete **POS adapter** implementation requires target hotel POS API contracts.
- **UPI / Card payment gateways** require merchant/provider contracts before enabling.
- Production observability (error tracking, metrics, log aggregation) and hotel-admin CRUD UI for menus, services, translations, and room configuration are future enhancements.

---

## License

No open-source license has been assigned to this project. All rights are reserved by the repository owner pending formal licensing approval.
