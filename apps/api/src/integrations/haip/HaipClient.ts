import { env } from '../../config/env.js';

export interface HaipRequestOptions {
  method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  path: string;
  body?: unknown;
  idempotencyKey?: string;
}

/**
 * HTTP client adapter for HAIP (https://github.com/TelivityAI/haip).
 * Uses Keycloak OAuth2 client_credentials JWT bearer tokens when configured.
 * Strictly guarded by HAIP_ENABLED — never fabricates responses when disabled.
 */
export class HaipClient {
  private cachedToken: { value: string; expiresAt: number } | null = null;

  get isEnabled(): boolean {
    return env.haip.enabled && Boolean(env.haip.baseUrl);
  }

  private async getAccessToken(): Promise<string> {
    if (this.cachedToken && this.cachedToken.expiresAt > Date.now() + 30_000) {
      return this.cachedToken.value;
    }
    if (!env.haip.oauthTokenUrl || !env.haip.clientId || !env.haip.clientSecret) {
      throw new Error('HAIP OAuth credentials are not fully configured');
    }
    const res = await fetch(env.haip.oauthTokenUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'client_credentials',
        client_id: env.haip.clientId,
        client_secret: env.haip.clientSecret,
      }),
    });
    if (!res.ok) {
      throw new Error(`HAIP token request failed with status ${res.status}`);
    }
    const json = (await res.json()) as { access_token: string; expires_in?: number };
    this.cachedToken = {
      value: json.access_token,
      expiresAt: Date.now() + (json.expires_in ?? 300) * 1000,
    };
    return this.cachedToken.value;
  }

  async request<T>(opts: HaipRequestOptions): Promise<T> {
    if (!this.isEnabled) {
      throw new Error('HAIP integration is disabled (HAIP_ENABLED=false)');
    }
    const token = await this.getAccessToken();
    const url = `${env.haip.baseUrl.replace(/\/$/, '')}${opts.path}`;
    const headers: Record<string, string> = {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      ...(opts.idempotencyKey ? { 'Idempotency-Key': opts.idempotencyKey } : {}),
    };
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), env.haip.timeoutMs);
    try {
      const res = await fetch(url, {
        method: opts.method,
        headers,
        body: opts.body ? JSON.stringify(opts.body) : undefined,
        signal: controller.signal,
      });
      if (!res.ok) {
        const errText = await res.text().catch(() => '');
        throw new Error(`HAIP ${opts.method} ${opts.path} failed (${res.status}): ${errText.slice(0, 300)}`);
      }
      return (await res.json()) as T;
    } finally {
      clearTimeout(timer);
    }
  }
}

export const haipClient = new HaipClient();
