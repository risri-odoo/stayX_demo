# Deployment plan: StayX POS + kitchen display

Proposal, 2026-11-30. Nothing here is built yet. The hosting choice (§3) is to be made with the team lead; the build steps (§2) are the same whichever is chosen, apart from the last mile.

## 1. What runs

| Piece | What it is | Talks to |
|---|---|---|
| **POS API** | NestJS on Node 24 (one process; also runs the HAIP posting worker) | Postgres, Redis, HAIP API, Keycloak (keys and the service-principal token) |
| **POS screen** | Static files (Vite build) | API (HTTPS + WebSocket), Keycloak (sign-in) |
| **Kitchen display** | Static files (Vite build) | Same |
| **Postgres 16** | POS data (orders, menu, outbox, hotels) | Only the API |
| **Redis 7** | Posting queue and the stay-lookup limit | Only the API |
| **Reverse proxy** | TLS, security headers, routing | In front of everything public |

**Shared with HAIP, not ours:** Keycloak (realm `haip`) and HAIP's API. POS must reach both. The browsers must reach Keycloak at the same address as the token issuer.

**One API process for now.** Live kitchen updates are kept in the API process's memory, and the posting worker runs in it too. Two API processes would need a Socket.IO Redis adapter (a new package) and a sticky or WebSocket-only proxy. Not needed at our size; revisit if one process isn't enough.

## 2. What we need to build (whatever the hosting)

| Step | What | Effort |
|---|---|---|
| **D1. API image** | Multi-stage Dockerfile: install with pnpm, build `packages/database` and the API, copy only `dist` and production dependencies; run as a non-root user; `HEALTHCHECK` on `/api/v1/health`. A `.dockerignore` (the problem HAIP has, N13) | 0.5 day |
| **D2. Migrations on deploy** | A small `migrate` command in the image (drizzle's own migrator, no `drizzle-kit` in production), run **once before** the new API starts: a compose `migrate` service like HAIP's `init`, or a release command. Refuses the development database login (already enforced). Followed by `property.mjs check-menu-currency` as a report | 0.5 day |
| **D3. Screens per environment** | `VITE_API_URL`, `VITE_OIDC_AUTHORITY`, `VITE_OIDC_CLIENT_ID` are fixed at build time, and so are the CSP's allowed hosts. So: a build per environment (staging, production), each producing an image (or folder) of static files | 0.5 day |
| **D4. Proxy and headers** | Serve POS and KMS with the **Content-Security-Policy as an HTTP header, plus `frame-ancestors 'none'`**, and also `Strict-Transport-Security`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`. Pass WebSocket upgrades to the API. Caddy or nginx config in the repo, tested by a script that checks the headers | 0.5–1 day |
| **D5. Settings and secrets** | `.env.production.example` with every setting (below); secrets only in the host's secret store or an env file outside git | 0.5 day |
| **D6. Runbook** | `RUNBOOK.md` (below) | 0.5–1 day |
| **D7. Staging** | One full deploy to staging, with the integration test pointed at it and a manual check per role | 1 day |
| **D8. Item 23** | `stayx_pos_live` (our live-run database): back it up, apply `0002`–`0003`, register its hotel with `--key-env HAIP_KEY_LIVE`, run the live posting script once | 0.5 day |

About 4–6 days in all, plus the hosting set-up itself.

### Settings and secrets (D5)

| Setting | Example | Secret? |
|---|---|---|
| `NODE_ENV` | `production` | |
| `DATABASE_URL` | `postgres://pos_app:…@db:5432/stayx_pos` | **yes** |
| `REDIS_URL` | `redis://:…@redis:6379/0` | **yes** (password) |
| `CORS_ORIGINS` | `https://pos.example.com,https://kitchen.example.com` | |
| `POS_AUTH_ENABLED` | `true` (production refuses `false`) | |
| `POS_OIDC_ISSUER` | `https://auth.example.com/realms/haip` | |
| `POS_OIDC_AUDIENCE`, `POS_OIDC_ALLOWED_AZP` | defaults (`stayx-pos-api`; `stayx-pos-web,stayx-kms-web`) | |
| `HAIP_BRIDGE_ENABLED` | `true` | |
| `HAIP_API_URL` | `https://pms.example.com/api/v1` | |
| `HAIP_KEY_<HOTEL>` | one per hotel, named in its `properties` row | **yes** |
| `HAIP_STAY_LOOKUP` | `haip` | |
| `HAIP_STAFF_API_URL` | HAIP's auth-on API | |
| `HAIP_SP_TOKEN_URL`, `HAIP_SP_CLIENT_ID` | Keycloak token URL; `stayx-pos` | |
| `HAIP_SP_CLIENT_SECRET` | service principal | **yes** |
| `OUTBOX_STUCK_AFTER_MINUTES`, `STAY_LOOKUP_RATE_LIMIT_*` | defaults (30; 30 per 60 s) | |
| Screens (build time) | `VITE_API_URL`, `VITE_OIDC_AUTHORITY`, `VITE_OIDC_CLIENT_ID` | |

The API refuses to start in production without `DATABASE_URL` and `CORS_ORIGINS` (plus `REDIS_URL` and `HAIP_API_URL` with the bridge on), and refuses the development login, so a missing setting fails the deploy instead of running half-configured.

### Runbook contents (D6)

- **Deploy and roll back:** build, migrate, start, check `/health/ready`. Roll back to the previous image (migrations only add, so the old code still runs).
- **Add a hotel:** register it with HAIP's currency and timezone (e.g. INR, Asia/Kolkata), set its `HAIP_KEY_*`, add its Keycloak users and kitchen tablet.
- **Rotate secrets:** a hotel's HAIP key, the service-principal secret, database passwords.
- **When charges need attention:** what each reason means, and when to Retry vs Resolve (from the Outbox screen).
- **Backups:** nightly `pg_dump`, kept off the machine; a restore tested once a month.
- **Watching:** `/health/ready` (including `outbox.oldestPendingMinutes`), warn logs for stuck charges, disk and memory.
- **Lost tablet / leaver:** disable the account in Keycloak.

## 3. Hosting options

| | **A. VPS with docker compose** | **B. Railway / Render** | **C. The hotel's own machine** |
|---|---|---|---|
| **What** | One rented Linux server (e.g. 2–4 vCPU, 4–8 GB) running API, Postgres, Redis and Caddy in compose | Managed services: the API as a web service, managed Postgres and Redis, static sites for the screens | A PC or mini-server in each hotel, compose as in A |
| **Cost (rough)** | Low and fixed (one server) | Low to start; grows with each service and with managed database size | Hardware per hotel, plus our time |
| **Fits HAIP** | **Best if HAIP is self-hosted on a VPS:** same server or private network, no public traffic between them, one Caddy | Fits if HAIP is on the same platform; otherwise POS↔HAIP and POS↔Keycloak go over the internet (fine with TLS) | HAIP is in the cloud anyway, so the hotel still needs internet for posting and sign-in |
| **Ops work** | Ours: OS updates, backups, monitoring, TLS (Caddy does certificates) | Least: platform handles servers, TLS, database backups | Most: one install per hotel, remote access, power cuts, disks, backups at each site |
| **Reliability** | One server is a single point of failure, unless we add backups and a tested restore | Platform redundancy; zero-downtime deploys | Depends on each hotel's power, network and staff |
| **Data location (India, DPDP)** | Pick an Indian region (e.g. a Mumbai or Bangalore data centre) | Check the current regions: they may not offer India, so data could sit in Singapore or elsewhere | In the hotel |
| **Socket / one process** | Simple | Make sure the platform keeps one instance and passes WebSockets | Simple |
| **Good for** | A pilot and the first hotels, at low cost with full control | A small team with no ops time, if a non-Indian region is acceptable | Only if a hotel insists on keeping data on site or has poor internet (but POS still needs HAIP online) |

**Recommendation:** put POS **wherever HAIP's production runs**, on the same private network. If HAIP is self-hosted on a VPS (HAIP's own docs cover this path), choose **A** and add our services to that server or a second one beside it. Choose **B** only if HAIP is on that platform too and its region is acceptable. Rule out **C**, unless a hotel requires it: it multiplies the ops work, and posting and sign-in still depend on HAIP in the cloud.

## 4. Questions for the lead

1. **Where does HAIP production run, and who runs it?** This decides most of §3.
2. **Data location:** must guest-related data (orders, rooms, names on orders) stay in India?
3. **Domains:** e.g. `pos.`, `kitchen.` and `pos-api.` under the hotel group's domain, and who controls DNS.
4. **Who is on call** for the POS, and how we are told when it's down (ties in with the email alerts decision, `INTEGRATION_DESIGN.md` §9).
5. **Staging:** a separate staging environment (recommended), and where.
6. **The pending alert decisions** (recipients, channel, timings, consent), made together with this.
