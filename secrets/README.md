# secrets/

Local passwords and keys for the demo stack. Everything in this folder except this README is ignored by git.

The scripts in `pos/scripts/` read and write files here. They expect this folder next to `haip/` and `pos/`:

| File | Holds | Written by |
|---|---|---|
| `keycloak-local.env` | `KC_ADMIN_PASSWORD`, `POS_TEST_USER_PASSWORD` | you (`pos/SETUP.md` step 3) |
| `keycloak-pos-login-state.json` | realm settings saved before the POS login setup | `pos/scripts/keycloak/setup-pos-login.ps1` |
| `stayx-pos-sp.env` | the stay-lookup service account (`HAIP_STAY_LOOKUP`, `HAIP_SP_*`) | `pos/scripts/keycloak/setup-stay-lookup-sp.ps1` |
| `haip-key-demo.env` | the demo hotel's HAIP folio key (`HAIP_KEY_DEMO`) | `scripts/setup-all.ps1` (or you, `pos/SETUP.md` step 6b) |
| `stayx-guest.env` | StayX guest app: session secret, QR pepper, its HAIP client, its address | `scripts/setup-all.ps1` |
| `stayx-guest-haip-sp.env` | the guest app's HAIP service account (`stayx-guest`) | `scripts/setup-all.ps1` |
| `stayx-guest-channel.env` | the guest app's POS service account (`POS_CLIENT_ID`, `POS_CLIENT_SECRET`) | `pos/scripts/keycloak/setup-guest-channel.ps1` |
| `guest-channel.env` | `GUEST_CHANNEL_WEBHOOK_SECRET`, which signs the POS order status sent to the guest app | `scripts/setup-all.ps1` |
| `demo-qr-pins.html`, `demo-qr-pins.json` | the room QR codes and PINs (print the HTML) | `scripts/sync-guest-app.ps1` |

Don't paste their values into chat, tickets or commits.
