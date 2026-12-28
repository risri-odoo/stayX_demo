# Setup: POS + KMS connected to HAIP (fresh machine)

This gets a tester from two fresh clones to a working, connected setup: POS looks up guests in HAIP, the kitchen display (KMS) gets orders live, and delivered orders post to the guest's HAIP folio.

Time: about 30–45 minutes the first time.
Commands are for **Windows PowerShell** (VS Code terminal is fine). Run them **one at a time**.

Written for HAIP commit **`467b6d7`** (step 1 checks it out). A newer HAIP may need these steps rechecked.

---

## 0. Before you start

Install:
- **Git**
- **Docker Desktop** (start it and wait for "Engine running")
- **Node.js 22 LTS**
- **pnpm 9.15.4**:
  ```
  corepack enable
  ```
  ```
  corepack prepare pnpm@9.15.4 --activate
  ```

You need read access to both GitHub repos:
- POS + KMS: `risri-odoo/POS-KMS` (private, ask for collaborator access)
- HAIP: `TelivityAI/haip`

Free laptop memory: the full stack runs 7 containers. Close heavy apps.

---

## 1. Folder layout (important)

The scripts expect the two repos **side by side**, with a `secrets` folder next to them:

```
C:\work\stayx\
├── haip\       ← HAIP repo
├── pos\        ← POS-KMS repo
└── secrets\    ← local passwords and keys (never committed)
```

```
mkdir C:\work\stayx
```
```
cd C:\work\stayx
```
```
git clone https://github.com/TelivityAI/haip.git haip
```
Use the HAIP version this guide was written for:
```
git -C haip checkout 467b6d7
```
(Git says "detached HEAD". That's expected.)
```
git clone https://github.com/risri-odoo/POS-KMS.git pos
```
```
mkdir secrets
```

You can use any parent folder, but keep the three names and the side-by-side layout.

---

## 2. Start HAIP

```
cd C:\work\stayx\haip
```
```
docker compose --profile auth up -d
```

The `auth` profile is needed: without it HAIP doesn't start Keycloak. The first run builds HAIP's image, which takes several minutes. It starts HAIP's API (`haip-api`, port 3000, login off), Postgres, Redis and Keycloak. A one-off `haip-init` container sets up the database and loads the demo hotel ("Telivity Grand Hotel", 13 checked-in rooms), then exits.

Don't run `pnpm install` inside `haip`: HAIP has no `.dockerignore`, so local `node_modules` would break later image builds (N13). Nothing in this guide needs it.

Check:
- Keycloak: http://localhost:8080/realms/haip should answer (give it ~30 seconds). `docker ps` may show Keycloak as "unhealthy". That's a known HAIP health-check bug (N11); it still works.
- HAIP dashboard: http://localhost:3000

POS talks to a second HAIP API with **login on**: `haip-api-auth` on port 3001. It uses the same image and database. HAIP's compose files don't define it, so start it yourself (one line):
```
docker run -d --name haip-api-auth --network haip_default -p 127.0.0.1:3001:3000 -e NODE_ENV=development -e PORT=3000 -e AUTH_ENABLED=true -e HAIP_ALLOW_INSECURE=true -e STRIPE_MODE=mock -e DATABASE_URL=postgresql://haip:haip@postgres:5432/haip -e REDIS_URL=redis://redis:6379 -e KEYCLOAK_URL=http://localhost:8080 -e KEYCLOAK_REALM=haip -e KEYCLOAK_CLIENT_ID=haip-api -e KEYCLOAK_ALLOWED_AZP=haip-dashboard,stayx-pos -e OIDC_JWKS_URI=http://haip-keycloak:8080/realms/haip/protocol/openid-connect/certs haip-api node apps/api/dist/main.js
```
- `KEYCLOAK_URL` is `localhost` so it matches the address in the tokens. `OIDC_JWKS_URI` reaches Keycloak inside Docker.
- `haip_default` is the network Docker Compose creates for a folder named `haip`. If your folder has another name, use `<folder>_default`.

Check: http://localhost:3001/api/v1/health should answer `200`.

The Keycloak admin password is `admin`, as set in HAIP's `docker-compose.yml`.

---

## 3. Save local passwords

Run these **one line at a time** (pasting them together breaks the password prompts):

```
$f = 'C:\work\stayx\secrets\keycloak-local.env'
```
```
$toText = { param($s) [Runtime.InteropServices.Marshal]::PtrToStringBSTR([Runtime.InteropServices.Marshal]::SecureStringToBSTR($s)) }
```
At the prompt, type the Keycloak admin password from step 2:
```
$admin = Read-Host 'Keycloak admin password (local dev)' -AsSecureString
```
At the prompt, make up a password for the 4 POS test users and remember it:
```
$users = Read-Host 'Password for the 4 POS test users' -AsSecureString
```
```
"KC_ADMIN_PASSWORD=$(& $toText $admin)`r`nPOS_TEST_USER_PASSWORD=$(& $toText $users)" | Set-Content -Path $f -Encoding ascii
```
Should print `True`:
```
Test-Path $f
```

---

## 4. Set up POS

```
cd C:\work\stayx\pos
```
Create `pos\.env` for local development (login off; steps 7–8 turn it on for the test):
```
Set-Content -Path .env -Value "POS_AUTH_ENABLED=false"
```
Install, start POS's own Postgres (port 5433) and Redis (port 6380), run the migrations and register the demo hotel. Use `pnpm run setup`, not `pnpm setup`, which is a different pnpm command:
```
pnpm run setup
```
Check the demo hotel is registered:
```
node scripts/property.mjs list
```
It should list `a0000001-0000-4000-a000-000000000001`, `active`, `USD`, `America/New_York`, `HAIP_KEY_DEMO (NOT set here)`. "NOT set here" is expected: the key comes in step 6.

Load the demo menu. It goes through the API, so start the API with login off in this terminal:
```
pnpm dev
```
When it logs "Nest application successfully started", open a **second terminal** and run:
```
cd C:\work\stayx\pos
```
```
pnpm seed:demo
```
It should print "✔ Demo menu for property a0000001-…: added …" (safe to re-run; existing items are skipped). Then press **Ctrl+C** in the first terminal to stop the API, and close the second one.

---

## 5. Create the POS logins in Keycloak

This adds the POS clients, roles (`pos_staff`, `pos_kitchen`, `pos_manager`) and 4 test users to your **local** HAIP realm. It saves the old realm settings so the teardown script can put them back.

```
.\scripts\keycloak\setup-pos-login.ps1 -AllowPropertyIdsAttribute
```

Test users (password = the one you chose in step 3):

| User | Role | Hotel |
|---|---|---|
| `pos-staff-1` | Staff | Demo hotel |
| `pos-manager-1` | Manager | Demo hotel |
| `kitchen-t1` | Kitchen | Demo hotel |
| `kitchen-t2` | Kitchen | Hotel B (sees an empty board) |

Safe to re-run: a second run updates instead of duplicating.

---

## 6. Link POS to HAIP

POS needs two things from HAIP:

**a) A read-only service account (for guest lookup).**
From `C:\work\stayx\pos`:
```
.\scripts\keycloak\setup-stay-lookup-sp.ps1
```
It does three things:
1. Creates the Keycloak client `stayx-pos`, a service account limited to the demo hotel.
2. Runs HAIP's own `integration:link` script inside `haip-api`, which gives the account HAIP role `integration_stayx-pos` with only `reservations.read` and `folios.read`.
3. Writes `C:\work\stayx\secrets\stayx-pos-sp.env` (`HAIP_STAY_LOOKUP=haip` and the `HAIP_SP_*` values).

It never shows the secret. It should end with "token check: OK" and "Done". Safe to re-run: the second run keeps the same secret.

**b) A HAIP key for the demo hotel (for posting charges).**
```
$r = Invoke-RestMethod -Method Post -ContentType 'application/json' -Uri 'http://localhost:3000/api/v1/admin/connect/credentials?propertyId=a0000001-0000-4000-a000-000000000001' -Body '{"name":"StayX POS local"}'
```
```
"HAIP_KEY_DEMO=$($r.key)`nHAIP_KEY_DEMO_CREDENTIAL_ID=$($r.id)" | Set-Content -Path ..\secrets\haip-key-demo.env -Encoding ascii
```
Should print `True`:
```
[bool]$r.key
```

---

## 7. Start the POS API (terminal 1)

From `C:\work\stayx\pos`, one line at a time:

```
function Import-EnvFile($path) { if (Test-Path $path) { Get-Content $path | ForEach-Object { if ($_ -match '^\s*([A-Z_0-9]+)\s*=(.*)$') { Set-Item "env:$($Matches[1])" $Matches[2] } } } }
```
```
Import-EnvFile ..\secrets\stayx-pos-sp.env
```
```
Import-EnvFile ..\secrets\haip-key-demo.env
```
```
$env:NODE_ENV = 'development'
```
```
$env:POS_AUTH_ENABLED = 'true'
```
```
$env:POS_OIDC_ISSUER = 'http://localhost:8080/realms/haip'
```
```
$env:DATABASE_URL = 'postgres://stayx:stayx@localhost:5433/stayx_pos'
```
```
$env:REDIS_URL = 'redis://localhost:6380/0'
```
```
$env:HAIP_BRIDGE_ENABLED = 'true'
```
```
$env:HAIP_API_URL = 'http://localhost:3001/api/v1'
```
```
pnpm --filter @stayx/api run build
```
```
node apps\api\dist\main.js
```

The log should say **"Staff login on"**, **"Stay lookup uses HAIP"** and **"HAIP bridge enabled"**. Leave this terminal running.

Check: http://localhost:4000/api/v1/health/ready

---

## 8. Start the screens (terminals 2 and 3)

Terminal 2, POS:
```
cd C:\work\stayx\pos
```
```
$env:VITE_OIDC_AUTHORITY = 'http://localhost:8080/realms/haip'
```
```
pnpm --filter @stayx/pos exec vite --port 5180
```

Terminal 3, kitchen display:
```
cd C:\work\stayx\pos
```
```
$env:VITE_OIDC_AUTHORITY = 'http://localhost:8080/realms/haip'
```
```
pnpm --filter @stayx/kms exec vite --port 5181
```

---

## 9. Test that POS and HAIP are connected

| # | Do this | Expected |
|---|---|---|
| 1 | Open http://localhost:5180, sign in as `pos-staff-1` | POS order screen, "Live", no Menu/Outbox tabs |
| 2 | Add items, room `101` → **Find guest** | **David P.** appears (comes from HAIP) |
| 3 | Room `103` → **Find guest** | "No guest checked in", order blocked |
| 4 | Room 101 → tap **David P.** → **Place order** | Order placed, number like `RS-…` |
| 5 | Private window → http://localhost:5181, sign in as `kitchen-t1` | The order appears live |
| 6 | **Accept → Start preparing → Mark ready → Mark delivered** | Order leaves the board |
| 7 | Open http://localhost:3000/folios/f2000001-0000-4000-a000-000000000008 | "Room service RS-…" charge with your total |
| 8 | Private window → POS as `pos-manager-1` | Menu and Outbox/Errors tabs visible |
| 9 | Private window → KMS as `kitchen-t2` | Empty board (other hotel can't see demo orders) |

If 2 and 7 pass, POS and HAIP are connected both ways.

Other in-house rooms to try: 102, 110, 201, 205, 210, 301, 302, 309, 310, 401, 405, 408. Folio ids are in `MANUAL_TEST.md`.

---

## 10. Stop everything

1. Ctrl+C in the three terminals.
2. Stop the containers:
   ```
   docker stop haip-api haip-api-auth haip-keycloak pos-redis-1 pos-postgres-1 haip-redis haip-postgres
   ```

Data stays. Next time, start Docker Desktop, then run:
```
docker start haip-postgres haip-redis haip-keycloak haip-api haip-api-auth pos-postgres-1 pos-redis-1
```
Wait until http://localhost:8080/realms/haip answers, then do steps 7–8 only. (`haip-init` isn't needed again.)

---

## Troubleshooting

| Problem | Fix |
|---|---|
| `failed to connect to the docker API` | Docker Desktop isn't running. Open it, wait for "Engine running" |
| `Port 5180 is already in use` | The screen is already running. Just open it in the browser |
| `Import-EnvFile is not recognized` | Run the `function Import-EnvFile…` line first |
| Find guest shows "Unverified" / lookup unavailable | `haip-api-auth` (3001) isn't running, or `stayx-pos-sp.env` is missing |
| Charge parks as "Hotel not set up" | `haip-key-demo.env` missing or API started before it existed. Create the key (6b), restart the API (7), then Retry in Outbox/Errors as `pos-manager-1` |
| API refuses to start | Read the message: it lists every missing setting |
| Docker keeps closing | Low memory. Close apps, or raise Docker's memory limit in Settings → Resources |
| Sign-in fails | Wrong password: check `secrets\keycloak-local.env` (`POS_TEST_USER_PASSWORD`) |
| No Keycloak container / http://localhost:8080 doesn't answer | HAIP was started without `--profile auth`. Run `docker compose --profile auth up -d` in `haip` |
| `docker run` for `haip-api-auth`: "network haip_default not found" or "Unable to find image haip-api" | Step 2's `docker compose` hasn't finished, or the HAIP folder isn't named `haip` (see step 2) |
| HAIP image build fails copying `node_modules` | `pnpm install` was run inside `haip` (N13). Delete `haip\node_modules`, `haip\apps\*\node_modules` and `haip\packages\*\node_modules`, then build again |
| `setup-stay-lookup-sp.ps1`: "Container haip-api is not running" | Start HAIP (step 2). The script needs both `haip-keycloak` and `haip-api` |

## Resetting

- **Remove the POS logins from Keycloak:** `.\scripts\keycloak\teardown-pos-login.ps1` (syntax-checked only; not yet run against Keycloak).
- **Remove the stay-lookup service account:** there's no script yet; follow "How to stop or undo" in `AUDIT.md` §15.
- **Reset HAIP data** (after check-outs or room moves): restore HAIP from a backup taken before testing, as in `AUDIT.md` §16 and "When HAIP is updated" in `MANUAL_TEST.md`.
- **Start HAIP from scratch:** in `haip`, run `docker rm -f haip-api-auth`, then `docker compose --profile auth down -v`. This **deletes all HAIP and Keycloak data**, including the POS logins and the service account. Then redo steps 2, 5 and 6.
- **Revoke the demo HAIP key:** see step 6 of `MANUAL_TEST.md`.

## Never commit

`secrets\` and `pos\.env` hold passwords and keys. Both are outside git or ignored by it. Don't paste their values into chat or tickets.
