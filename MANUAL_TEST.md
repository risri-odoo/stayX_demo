# Manual integration test (local, login on)

The real POS and kitchen display with staff login, against the local HAIP: the stay lookup asks HAIP, and delivered orders are posted to the guest's folio. Demo hotel only (`a0000001-0000-4000-a000-000000000001`). Uses your dev database `stayx_pos`; never `stayx_pos_live`.

Last run against HAIP `467b6d7` on 2026-12-28 (see "When HAIP is updated" at the end).

Commands are for **PowerShell**, run from the `pos` folder unless noted. Secrets come from `..\secrets\` (outside the repos) and are never printed.

## 1. Start the containers

Start Docker Desktop and wait for "Engine running". Then:

```powershell
docker start haip-postgres haip-redis
docker start haip-keycloak          # wait until http://localhost:8080/realms/haip answers (about 20 s)
docker start haip-api haip-api-auth # 3000 = login off (HAIP dashboard), 3001 = login on (POS uses this)
docker start pos-postgres-1 pos-redis-1
```

Keycloak shows "unhealthy" in `docker ps`. That is HAIP's health-check bug (N11); it works.

## 2. The demo hotel's HAIP key (once)

Posting needs a HAIP folio-inbound key for the demo hotel, kept in `..\secrets\haip-key-demo.env`. Without it, the test still works up to delivery, but charges park as **"Hotel not set up"** instead of posting.

To create one (this adds a key to HAIP's database; step 6 revokes it):

```powershell
$r = Invoke-RestMethod -Method Post -ContentType 'application/json' `
  -Uri 'http://localhost:3000/api/v1/admin/connect/credentials?propertyId=a0000001-0000-4000-a000-000000000001' `
  -Body '{"name":"StayX POS manual test"}'
"HAIP_KEY_DEMO=$($r.key)`nHAIP_KEY_DEMO_CREDENTIAL_ID=$($r.id)" | Set-Content -Path ..\secrets\haip-key-demo.env -Encoding ascii
```

The demo hotel's row in `stayx_pos` already names `HAIP_KEY_DEMO` (`node scripts/property.mjs list`).

## 3. Start the POS API (terminal 1)

```powershell
function Import-EnvFile($path) { if (Test-Path $path) { Get-Content $path | ForEach-Object { if ($_ -match '^\s*([A-Z_0-9]+)\s*=(.*)$') { Set-Item "env:$($Matches[1])" $Matches[2] } } } }
Import-EnvFile ..\secrets\stayx-pos-sp.env     # stay lookup: service principal (HAIP_STAY_LOOKUP=haip, HAIP_SP_*)
Import-EnvFile ..\secrets\haip-key-demo.env    # the demo hotel's HAIP key, if created
$env:NODE_ENV = 'development'
$env:POS_AUTH_ENABLED = 'true'                 # overrides POS_AUTH_ENABLED=false in pos\.env
$env:POS_OIDC_ISSUER = 'http://localhost:8080/realms/haip'
$env:DATABASE_URL = 'postgres://stayx:stayx@localhost:5433/stayx_pos'
$env:REDIS_URL = 'redis://localhost:6380/0'
$env:HAIP_BRIDGE_ENABLED = 'true'
$env:HAIP_API_URL = 'http://localhost:3001/api/v1'
pnpm --filter @stayx/api run build
node apps\api\dist\main.js
```

The log should say "Staff login on", "Stay lookup uses HAIP staff REST at http://localhost:3001/api/v1" and "HAIP bridge enabled". Check: http://localhost:4000/api/v1/health/ready.

## 4. Start the screens (terminals 2 and 3)

```powershell
$env:VITE_OIDC_AUTHORITY = 'http://localhost:8080/realms/haip'; pnpm --filter @stayx/pos exec vite --port 5180
```

```powershell
$env:VITE_OIDC_AUTHORITY = 'http://localhost:8080/realms/haip'; pnpm --filter @stayx/kms exec vite --port 5181
```

## 5. Test

| Screen | URL | Sign in as | Sees |
|---|---|---|---|
| POS, ordering | http://localhost:5180 | `pos-staff-1` | Orders only |
| POS, manager | http://localhost:5180 (another browser or a private window) | `pos-manager-1` | Orders, Menu, Outbox/Errors (with the badge) |
| Kitchen display | http://localhost:5181 | `kitchen-t1` | The demo hotel's board |
| Kitchen, other hotel | http://localhost:5181 (private window) | `kitchen-t2` | Hotel B: an empty board; can't see the demo hotel |

The password for all four is `POS_TEST_USER_PASSWORD` in `..\secrets\keycloak-local.env`. Each screen keeps its own session: the POS in that browser tab, the kitchen display across tabs. Use separate browsers or private windows to be two users at once.

**In-house rooms at the demo hotel** (HAIP seed data; all `checked_in`):

| Room | Guest (as the POS shows it) | Open guest folio |
|---|---|---|
| 101 | David P. | `f2000001-0000-4000-a000-000000000008` |
| 102 | Takeshi Y. | `f2000001-0000-4000-a000-00000000000a` |
| 110 | Sarah J. | `7dd22c40-fe3c-4555-8ba6-581ccd452aae` |
| 201 | Marcus W. | `f2000001-0000-4000-a000-000000000006` |
| 205 | Elena P. | `f2000001-0000-4000-a000-000000000007` |
| 210 | Hans M. | `f2000001-0000-4000-a000-00000000000b` |
| 301 | Sofia C. | `f2000001-0000-4000-a000-000000000005` |
| 302 | Ahmed A. | `f2000001-0000-4000-a000-000000000009` |
| 309 | Yuki T. | `f2000001-0000-4000-a000-00000000000c` |
| 310 | Carlos R. | `f2000001-0000-4000-a000-00000000000d` |
| 401 | James M. | `f2000001-0000-4000-a000-000000000004` |
| 405 | Lisa T. | `f2000001-0000-4000-a000-00000000000e` |
| 408 | Priya P. | `f2000001-0000-4000-a000-00000000000f` |

A room not in the list (e.g. 103) has no in-house guest: the POS offers "Unverified" only if the lookup is unavailable, otherwise it refuses.

**A typical run**
1. **POS, as `pos-staff-1`:** room `101` → **Find guest** → choose **David P.** → add items → **Place order**.
2. **Kitchen display, as `kitchen-t1`:** the order appears. **Accept** → **Start preparing** → **Mark ready** → **Mark delivered**.
3. **The charge:**
   - **With the key:** within seconds it is posted to David's folio.
   - **Without the key:** it parks as "Hotel not set up". Create the key (step 2), restart the API (step 3), then **Retry** it on Outbox/Errors as `pos-manager-1`.
4. **The folio in HAIP:**
   - **Dashboard (login off):** open `http://localhost:3000/folios/<folio id>`, e.g. http://localhost:3000/folios/f2000001-0000-4000-a000-000000000008 for room 101. The charge reads "Room service RS-… (n item lines)", type food & beverage.
   - **Raw data:** http://localhost:3000/api/v1/folios/f2000001-0000-4000-a000-000000000008/charges?propertyId=a0000001-0000-4000-a000-000000000001
5. **More to try:**
   - In HAIP, check a guest out (or move them to another room) between ordering and delivery. The charge parks as "stay ended" (or follows the guest to the new room).
   - As the manager, resolve a parked charge with a type and note.
   - Watch the badge on Outbox/Errors.

## 6. Stop

1. Press Ctrl+C in the three terminals. If they were started in the background instead:
   ```powershell
   Get-NetTCPConnection -LocalPort 4000,5180,5181 -State Listen -ErrorAction SilentlyContinue | ForEach-Object { Stop-Process -Id $_.OwningProcess -Force }
   ```
2. If you created a HAIP key in step 2 and are finished with it, revoke it:
   ```powershell
   $id = (Get-Content ..\secrets\haip-key-demo.env | Select-String 'HAIP_KEY_DEMO_CREDENTIAL_ID=(.*)').Matches[0].Groups[1].Value
   Invoke-RestMethod -Method Delete -Uri "http://localhost:3000/api/v1/admin/connect/credentials/$($id)?propertyId=a0000001-0000-4000-a000-000000000001"
   Remove-Item ..\secrets\haip-key-demo.env
   ```
3. Stop the containers:
   ```powershell
   docker stop haip-api haip-api-auth haip-keycloak pos-redis-1 pos-postgres-1 haip-redis haip-postgres
   ```

**Left behind:**
- **POS:** the orders and outbox rows you made stay in `stayx_pos`.
- **HAIP:** posted charges (and any check-outs or room moves) stay in HAIP's database. To reset HAIP to just before the `467b6d7` update, restore `..\backups\haip-before-467b6d7-20261228-145329.dump` the same way as in `AUDIT.md` §16 (it keeps the service principal and the demo key). The older `haip-before-phase1-20261123-131146.dump` predates migrations 0034–0035, so restoring it needs HAIP's migrations run again afterwards.
- **Old dev charges:** `stayx_pos` has 3 charges from October parked as "Hotel not set up" (made before the demo key existed). Retrying them from Outbox/Errors posts them if the guest is still in house; resolve them instead if you don't want them on the folios.

## When HAIP is updated

Don't edit `..\haip`. With Docker running and the HAIP containers started:

1. **Back up** HAIP's database and Keycloak's (the Keycloak dump holds the realm with the POS clients, roles and test users):
   ```powershell
   $t = Get-Date -Format yyyyMMdd-HHmmss; $c = (git -C ..\haip rev-parse --short HEAD)
   docker exec haip-postgres pg_dump -U haip -d haip -Fc -f /tmp/haip.dump;     docker cp haip-postgres:/tmp/haip.dump "..\backups\haip-before-$c-$t.dump"
   docker exec haip-postgres pg_dump -U haip -d keycloak -Fc -f /tmp/kc.dump;   docker cp haip-postgres:/tmp/kc.dump "..\backups\keycloak-before-$c-$t.dump"
   ```
2. **Keep the old image** for rollback: `docker tag haip-api:latest haip-api:before-<new commit>`.
3. **Build from a clean export**, so the host's `node_modules` can't break the image (N13): `git -C ..\haip archive HEAD | docker build -t haip-api:latest -f apps/api/Dockerfile -` (Git Bash, for the pipe).
4. **Migrate:** run the new image once with `haip-init`'s settings and command (`docker inspect haip-init`); the seed skips because the demo hotel exists.
5. **Recreate** `haip-api` (`-p 3000:3000`) and `haip-api-auth` (`-p 127.0.0.1:3001:3000`) on network `haip_default` with the same environment as the old containers (`docker inspect`; keep it in a temporary file, never on screen), after renaming the old ones to `*-before-<new commit>`.
6. **Check:** `pnpm --filter @stayx/api exec vitest run haip-stay-lookup fake-stay-lookup stay-recheck`, then this test from step 1.

Last done for `467b6d7` on 2026-12-28 (`AUDIT.md` §18). Rollback containers `haip-api-before-467b6d7` and `haip-api-auth-before-467b6d7` and image `haip-api:before-467b6d7` are kept until you remove them.
