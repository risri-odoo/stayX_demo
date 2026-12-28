# POS or kitchen display (KMS) screen: production build served by nginx with the strict
# Content-Security-Policy as an HTTP header, plus frame-ancestors 'none' (header-only).
# Build context: pos/; extra context "docker" = this folder (see docker-compose.yml).
#   APP=pos  -> POS screen        APP=kms -> kitchen display
FROM node:22-alpine AS build

RUN corepack enable && corepack prepare pnpm@9.15.4 --activate
WORKDIR /app

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/api/package.json apps/api/
COPY apps/pos/package.json apps/pos/
COPY apps/kms/package.json apps/kms/
COPY packages/database/package.json packages/database/
COPY packages/ui/package.json packages/ui/
COPY packages/web-common/package.json packages/web-common/
RUN pnpm install --frozen-lockfile

COPY . .

ARG APP
# Baked into the page at build time (Vite). These are browser addresses, so localhost.
ARG VITE_API_URL=http://localhost:4000/api/v1
ARG VITE_OIDC_AUTHORITY=http://localhost:8080/realms/haip
ARG VITE_DEFAULT_PROPERTY_ID=a0000001-0000-4000-a000-000000000001
ENV VITE_API_URL=$VITE_API_URL \
    VITE_OIDC_AUTHORITY=$VITE_OIDC_AUTHORITY \
    VITE_DEFAULT_PROPERTY_ID=$VITE_DEFAULT_PROPERTY_ID
RUN test -n "$APP" && pnpm --filter "@stayx/$APP" run build

# nginx config whose CSP header is the policy the build put in the page, plus header-only parts.
COPY --from=docker write-screen-nginx-conf.mjs /tmp/
RUN node /tmp/write-screen-nginx-conf.mjs "apps/$APP/dist/index.html" /tmp/default.conf

FROM nginx:1.27-alpine
ARG APP
COPY --from=build /app/apps/${APP}/dist /usr/share/nginx/html
COPY --from=build /tmp/default.conf /etc/nginx/conf.d/default.conf
EXPOSE 80
