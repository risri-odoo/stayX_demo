import { env } from './env.js';

const LOCAL_DEV_ORIGIN_RE =
  /^http:\/\/(localhost|127\.0\.0\.1|192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+|172\.(1[6-9]|2\d|3[0-1])\.\d+\.\d+)(:\d+)?$/i;

const TRYCLOUDFLARE_ORIGIN_RE = /^https:\/\/[a-z0-9-]+\.trycloudflare\.com$/i;

const configuredOrigins = () =>
  env.guestAppOrigin
    .split(',')
    .map((o) => o.trim().replace(/\/$/, ''))
    .filter(Boolean);

export function isAllowedOrigin(origin: string | undefined): boolean {
  if (!origin) return true;
  const normalized = origin.replace(/\/$/, '');
  if (configuredOrigins().includes(normalized)) return true;
  if (!env.isProd) {
    if (LOCAL_DEV_ORIGIN_RE.test(normalized)) return true;
    if (TRYCLOUDFLARE_ORIGIN_RE.test(normalized)) return true;
  }
  return false;
}
