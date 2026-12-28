# StayX demo

HAIP (the hotel system) plus the StayX room-service POS and kitchen display (KMS), in one repo:
- Staff look guests up in HAIP before ordering.
- The kitchen display gets orders live.
- Delivered orders are posted to the guest's HAIP folio.

## Layout

```
stayX_demo/
├── haip/        HAIP, from TelivityAI/haip at 467b6d7 (git subtree, squashed). Not edited here.
├── pos/         StayX POS + KMS, from risri-odoo/POS-KMS (git subtree, full history)
├── guest-app/   StayX guest app (coming soon)
└── secrets/     local passwords and keys (git-ignored, except its README)
```

`haip/` and `pos/` are separate projects, each with its own pnpm workspace, Docker files and docs. The repo root is deliberately **not** a pnpm workspace, so nothing installs packages into `haip/`. HAIP's image build copies host folders and HAIP has no `.dockerignore`, so local `node_modules` there would break it (N13 in `pos/INTEGRATION_DESIGN.md`). Run `pnpm` only inside `pos/`.

## Getting started

Follow [pos/SETUP.md](pos/SETUP.md). The paths it uses (`..\haip`, `..\secrets`) match this layout. For "clone the two repos", clone this one instead, and skip the `git checkout 467b6d7`: `haip/` is already at that commit.

## Updating HAIP

`haip/` is a squashed subtree. To move it to a newer HAIP commit or tag (replace `<ref>`):

```
git subtree pull --prefix=haip https://github.com/TelivityAI/haip.git <ref> --squash -m "Update HAIP to <ref>"
```

Then:
- rebuild HAIP's image;
- run its migrations;
- repeat the checks in `pos/MANUAL_TEST.md` ("When HAIP is updated").

Back up HAIP's and Keycloak's databases first. Keep HAIP changes upstream: don't edit files under `haip/` here, or later pulls will conflict.

## Updating POS from POS-KMS

`pos/` keeps the full POS-KMS history. To bring in new POS-KMS commits:

```
git subtree pull --prefix=pos https://github.com/risri-odoo/POS-KMS.git main -m "Update POS from POS-KMS main"
```

To send changes made here back to POS-KMS (on a branch, for review):

```
git subtree push --prefix=pos https://github.com/risri-odoo/POS-KMS.git <branch>
```

## Licences

HAIP is Apache-2.0: see [haip/LICENSE](haip/LICENSE). Its copy here is unmodified.
