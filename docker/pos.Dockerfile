# StayX POS API image. The same image runs:
#   - the API                      (default command)
#   - the one-off init job         (migrations + registering the demo hotel)
#   - the demo menu seed           (scripts/seed-demo.mjs, through a temporary API)
# Build context: pos/ (see docker-compose.yml). Dev dependencies stay in the image because
# the init job runs drizzle-kit. This image is for the local demo, not production
# (DEPLOYMENT_PLAN.md lists what a production image needs).
FROM node:22-alpine

RUN corepack enable && corepack prepare pnpm@9.15.4 --activate
WORKDIR /app

# Dependencies first, so source edits don't reinstall everything.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/api/package.json apps/api/
COPY apps/pos/package.json apps/pos/
COPY apps/kms/package.json apps/kms/
COPY packages/database/package.json packages/database/
COPY packages/ui/package.json packages/ui/
COPY packages/web-common/package.json packages/web-common/
RUN pnpm install --frozen-lockfile

COPY . .
RUN pnpm --filter @stayx/database run build && pnpm --filter @stayx/api run build

ENV PORT=4000
EXPOSE 4000
CMD ["node", "apps/api/dist/main.js"]
