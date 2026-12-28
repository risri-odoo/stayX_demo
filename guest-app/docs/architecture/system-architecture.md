# StayX System Architecture

## Overview
Monorepo managed with npm workspaces:
- `packages/shared` — Shared Zod schemas, canonical enums (`TICKET_STATUSES`, `EXCEL_HEADERS`, `SOCKET_EVENTS`), and localization helpers.
- `apps/api` — Express + TypeScript + Prisma (PostgreSQL) + Socket.IO + optional Redis pub/sub + SLA escalation worker + Excel/HAIP/POS integration adapters.
- `apps/guest-web` — React 19 + TypeScript + Vite + Tailwind CSS + React Query + i18next (8 languages) + Socket.IO Client + `vite-plugin-pwa`.

## Source of Truth & Multi-Tenancy
- **PostgreSQL** owns all durable guest sessions, menu/service catalogs, tickets, events, chat messages, ratings, billing records, and integration outbox rows.
- Every hotel-owned row is scoped by `hotel_id` and carries `property_id` for HAIP mapping.
- **Socket.IO** is a real-time transport only; clients reconnect and resynchronize from REST endpoints.
- **Redis** coordinates Socket.IO broadcasts across multiple API instances when `REDIS_URL` is configured.

## Security Model
- Room QR tokens are unpredictable opaque strings stored HMAC-SHA256-hashed in `room_qr_tokens`. They encode **only** room-level lookup context (never guest ID, PIN, or credentials).
- Guest PINs are hashed with `bcryptjs` and protected by IP rate limiting + per-session lockout after `PIN_MAX_ATTEMPTS`.
- Authenticated guest sessions use `HttpOnly`, `SameSite`, and `Secure` (in production) cookies. All ticket, chat, rating, and upload queries derive `guest_session_id`, `hotel_id`, `room_id`, and `reservation_id` exclusively from the verified session cookie.
- Canonical ticket states are `PENDING → STAFF_ASSIGNED → IN_PROGRESS → COMPLETED`. SLA escalation (`sla_breached`, `escalated_at_utc`) is tracked separately from these four states.
