# Setup: the StayX demo on a fresh machine

One script sets up and starts everything:
- HAIP (the hotel system) with Keycloak and its login-on API;
- the StayX POS API;
- the POS and kitchen display (KMS) screens.

When it's done, POS looks up guests in HAIP, the kitchen display gets orders live, and delivered orders post to the guest's HAIP folio.

Time: about 15–25 minutes the first time, mostly image builds. Commands are for **Windows PowerShell**.

---

## 1. Before you start

Install:
- **Git**
- **Docker Desktop**: start it and wait for "Engine running". Give it at least 6 GB of memory (Settings → Resources).

You don't need Node.js or pnpm to run the demo; everything builds inside Docker.

These ports must be free: **3000, 3001, 4000, 5180, 5181, 8080**. Stop any other HAIP or POS containers first (`docker ps` lists them).

## 2. Get the code

```
git clone https://github.com/risri-odoo/stayX_demo.git C:\work\stayX_demo
```
```
cd C:\work\stayX_demo
```

## 3. Run the setup script

```
.\scripts\setup-all.ps1
```

If Windows refuses to run scripts, run this first (only for this window):
```
Set-ExecutionPolicy -Scope Process Bypass
```

On the first run the script asks you to **choose a password for the four POS test users**. You'll type it when you sign in. It saves it, with a generated Keycloak admin password, in `secrets\keycloak-local.env`, and never shows either one.

For an unattended run (no prompt), set `$env:POS_TEST_USER_PASSWORD` first, or pass `-TestUserPassword`. The environment variable keeps the password out of your command history.

Then it:
1. builds and starts the stack;
2. creates the POS logins in Keycloak;
3. creates the read-only stay-lookup service account;
4. creates the demo hotel's HAIP key;
5. loads the demo menu.

It ends with **"Ready"** and the URLs. It's safe to run again: it updates what exists and keeps keys and passwords.

## 4. Sign in

| Screen | URL | User |
|---|---|---|
| POS | http://localhost:5180 | `pos-staff-1` (staff) or `pos-manager-1` (manager: adds Menu and Outbox/Errors) |
| Kitchen display | http://localhost:5181 | `kitchen-t1` (demo hotel) or `kitchen-t2` (another hotel: empty board) |
| HAIP dashboard | http://localhost:3000 | no sign-in |
| Guest app (StayX) | http://localhost:8088, or `http://<this PC's Wi-Fi address>:8088` from a phone | scan a room QR, then the room PIN |

The password is the one you chose in step 3 (`POS_TEST_USER_PASSWORD` in `secrets\keycloak-local.env`). Use a private window for a second user.

## 5. Test that POS and HAIP are connected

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
| 9 | Private window → KMS as `kitchen-t2` | Empty board (another hotel can't see demo orders) |

If 2 and 7 pass, POS and HAIP are connected both ways.

Other in-house rooms: 102, 110, 201, 205, 210, 301, 302, 309, 310, 401, 405, 408. Folio ids are in `pos\MANUAL_TEST.md`.

## 6. Stop, start again, reset

- **Stop (keeps all data):** `.\scripts\stop-all.ps1`
- **Start again:** `.\scripts\setup-all.ps1` (quick after the first run)
- **Start from scratch:** `.\scripts\stop-all.ps1 -Reset`. This deletes HAIP's, Keycloak's and POS's data after you type `yes`. Then run `.\scripts\setup-all.ps1`.

## What runs

| Container | Port | What |
|---|---|---|
| `stayx-haip-api` | 3000 | HAIP API, login off; serves HAIP's dashboard |
| `stayx-haip-api-auth` | 127.0.0.1:3001 | HAIP API, login on; the POS uses this one |
| `stayx-keycloak` | 127.0.0.1:8080 | Sign-in (realm `haip`) |
| `stayx-pos-api` | 4000 | StayX POS API |
| `stayx-pos-screen`, `stayx-kms-screen` | 5180, 5181 | The screens (production build, nginx, strict Content-Security-Policy) |
| `stayx-guest-web` | 8088 (all networks, for phones) | StayX guest app (nginx; proxies `/api` and `/socket.io` to the StayX API) |
| `stayx-guest-api` | 127.0.0.1:4100 | StayX API (applies its Prisma schema at start) |
| `stayx-guest-postgres`, `stayx-guest-redis` | not published | StayX's database and Redis |
| `stayx-haip-postgres`, `stayx-haip-redis`, `stayx-pos-postgres`, `stayx-pos-redis` | not published | Databases |

`stayx-haip-init`, `stayx-haip-connect-tables` and `stayx-pos-init` are one-off setup jobs; they show as "Exited (0)". `stayx-haip-connect-tables` adds HAIP's folio-key table, which HAIP's own setup leaves out on a fresh database (Q10 in `pos\HAIP_REQUESTS.md`).

## Troubleshooting

| Problem | Fix |
|---|---|
| `Docker is not running` | Open Docker Desktop, wait for "Engine running" |
| `port is already allocated` | Another stack uses one of the ports. `docker ps`, stop it, run the script again |
| `... cannot be loaded because running scripts is disabled` | `Set-ExecutionPolicy -Scope Process Bypass`, then run the script again |
| Keycloak doesn't answer within 300 s | `docker compose logs keycloak`. On a slow machine, run the script again |
| `kcadm config credentials failed` | Keycloak was first started with another admin password (old data). `.\scripts\stop-all.ps1 -Reset`, then setup again |
| Find guest shows "Unverified" | `docker compose logs pos-api`. Run the script again (it rewrites the service account settings) |
| Charge parks as "Hotel not set up" | Run the script again (it checks the HAIP key), then Retry in Outbox/Errors as `pos-manager-1` |
| Sign-in fails | Wrong password: check `POS_TEST_USER_PASSWORD` in `secrets\keycloak-local.env` |
| Guest app says the QR code is not valid, or a PIN fails | Run `.\scripts\sync-guest-app.ps1` (syncs stays from HAIP, clears PIN lockouts; keeps the codes). Print `secrets\demo-qr-pins.html` again. `-NewCodes` replaces every QR code and PIN |
| Guest app and POS menus differ, or you edited `menu\demo-menu.json` | `.\scripts\sync-menu.ps1` (matches items by code in both; INR and USD prices, a missing one converted with `fxInrPerUsd`) |
| A phone can't open the guest app | Phone and PC on the same Wi-Fi; allow Docker Desktop through Windows Firewall (Private networks). The address is printed at the end of the script. From outside the Wi-Fi: run a tunnel (e.g. `cloudflared tunnel --url http://localhost:8088`), then `.\scripts\setup-all.ps1 -GuestPublicUrl https://<name>.trycloudflare.com` so the QR codes use it |
| Docker keeps closing / builds fail with "killed" | Low memory. Close apps, or raise Docker's memory limit |

## Developing instead of running the demo

To run the POS API and screens from source (hot reload) against HAIP, follow `pos\SETUP.md`. It starts HAIP's own containers and runs the POS with Node and pnpm. Don't run both setups at once: they use the same ports.

## Never commit

`secrets\` holds passwords and keys; git ignores everything in it except its README. Don't paste the values into chat or tickets.
