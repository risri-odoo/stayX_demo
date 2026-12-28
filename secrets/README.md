# secrets/

Local passwords and keys for the demo stack. Everything in this folder except this README is ignored by git.

The scripts in `pos/scripts/` read and write files here. They expect this folder next to `haip/` and `pos/`:

| File | Holds | Written by |
|---|---|---|
| `keycloak-local.env` | `KC_ADMIN_PASSWORD`, `POS_TEST_USER_PASSWORD` | you (`pos/SETUP.md` step 3) |
| `keycloak-pos-login-state.json` | realm settings saved before the POS login setup | `pos/scripts/keycloak/setup-pos-login.ps1` |
| `stayx-pos-sp.env` | the stay-lookup service account (`HAIP_STAY_LOOKUP`, `HAIP_SP_*`) | `pos/scripts/keycloak/setup-stay-lookup-sp.ps1` |
| `haip-key-demo.env` | the demo hotel's HAIP folio key (`HAIP_KEY_DEMO`) | you (`pos/SETUP.md` step 6b) |

Don't paste their values into chat, tickets or commits.
