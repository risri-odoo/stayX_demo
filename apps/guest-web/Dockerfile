FROM node:20-alpine AS builder
WORKDIR /app

COPY package.json tsconfig.base.json ./
COPY packages/shared/package.json packages/shared/tsconfig.json ./packages/shared/
COPY apps/guest-web/package.json apps/guest-web/tsconfig.json ./apps/guest-web/

RUN npm install --workspace=packages/shared --workspace=apps/guest-web

COPY packages/shared/src ./packages/shared/src
COPY apps/guest-web ./apps/guest-web

ARG VITE_ENABLE_GUEST_BILL_TAB=false
ENV VITE_ENABLE_GUEST_BILL_TAB=$VITE_ENABLE_GUEST_BILL_TAB

RUN npm run build --workspace=packages/shared && npm run build --workspace=apps/guest-web

FROM nginx:1.27-alpine
COPY nginx/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=builder /app/apps/guest-web/dist /usr/share/nginx/html
EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
