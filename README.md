# StayX demo

HAIP (the hotel system) plus the StayX room-service POS and kitchen display (KMS), in one repo:
- Staff look guests up in HAIP before ordering.
- The kitchen display gets orders live.
- Delivered orders are posted to the guest's HAIP folio.

## Layout

```
stayX_demo/
├── haip/        HAIP, from TelivityAI/haip at 467b6d7 (git subtree, squashed). Not edited here.
├── pos/         StayX POS + KMS (imported from risri-odoo/POS-KMS with its full history; developed here now)
├── guest-app/   StayX guest app (Hitarth00011/StayX, subtree with history; changed here from now on)
├── docker/      Docker files for the POS API and screens
├── scripts/     setup-all.ps1 and stop-all.ps1
├── docker-compose.yml   the whole demo stack
└── secrets/     local passwords and keys (git-ignored, except its README)
```

`haip/` and `pos/` are separate projects, each with its own pnpm workspace, Docker files and docs. The repo root is deliberately **not** a pnpm workspace, so nothing installs packages into `haip/`. HAIP's image build copies host folders and HAIP has no `.dockerignore`, so local `node_modules` there would break it (N13 in `pos/INTEGRATION_DESIGN.md`). Run `pnpm` only inside `pos/`.

## Getting started

Run `.\scripts\setup-all.ps1`: see [SETUP.md](SETUP.md). It starts HAIP, Keycloak, the POS API and both screens in Docker and connects them.

To develop the POS from source, follow [pos/SETUP.md](pos/SETUP.md) instead. Its paths (`..\haip`, `..\secrets`) match this layout. Skip its cloning steps: `haip/` here is already at `467b6d7`.

## Updating HAIP

`haip/` is a squashed subtree. To move it to a newer HAIP commit or tag (replace `<ref>`):

```
git subtree pull --prefix=haip https://github.com/TelivityAI/haip.git <ref> --squash -m "Update HAIP to <ref>"
```

Then run `.\scripts\setup-all.ps1`: it rebuilds HAIP's image, and the `haip-init` job runs HAIP's new migrations. Check the results against "When HAIP is updated" in `pos/MANUAL_TEST.md`, and the request list in `pos/HAIP_REQUESTS.md`.

Back up HAIP's and Keycloak's databases first. Keep HAIP changes upstream: don't edit files under `haip/` here, or later pulls will conflict.

## POS development happens here

All POS and KMS work now happens in `pos/` in this repo. `risri-odoo/POS-KMS` will be archived.

**Transition only, until POS-KMS is archived:** if a commit still lands in POS-KMS, bring it in with:

```
git subtree pull --prefix=pos https://github.com/risri-odoo/POS-KMS.git main -m "Update POS from POS-KMS main"
```

After the archive, don't pull from or push to POS-KMS.

## Guest app (StayX)

`guest-app/` is Hitarth's StayX (`Hitarth00011/StayX`), added as a subtree with its history. Hitarth agreed that it lives and changes here from now on. Its compose file in `guest-app/` is not used: the root `docker-compose.yml` runs it on port 8088 (guest web) with its own Postgres and Redis.

## Licences

HAIP is Apache-2.0: see [haip/LICENSE](haip/LICENSE). Its copy here is unmodified.
