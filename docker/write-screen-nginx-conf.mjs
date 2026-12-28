// Writes the nginx config for a built POS/KMS screen. The Content-Security-Policy header is
// the exact policy the build put in the page's <meta> tag (pos/packages/web-common/src/csp.ts),
// plus the parts that only work as a header (frame-ancestors). Fails if the page has no policy.
// Usage: node write-screen-nginx-conf.mjs <dist/index.html> <out.conf>
import { readFileSync, writeFileSync } from 'node:fs';

const [, , htmlPath, outPath] = process.argv;
if (!htmlPath || !outPath) throw new Error('usage: write-screen-nginx-conf.mjs <index.html> <out.conf>');

const html = readFileSync(htmlPath, 'utf8');
const match = html.match(/<meta http-equiv="Content-Security-Policy" content="([^"]+)"/);
if (!match) throw new Error(`${htmlPath} has no Content-Security-Policy meta tag`);
const policy = `${match[1]}; frame-ancestors 'none'`;
if (policy.includes('"')) throw new Error('unexpected double quote in the policy');

const headers = [
  `add_header Content-Security-Policy "${policy}" always;`,
  'add_header X-Content-Type-Options "nosniff" always;',
  'add_header Referrer-Policy "no-referrer" always;',
  'add_header X-Frame-Options "DENY" always;',
].join('\n    ');

writeFileSync(
  outPath,
  `server {
    listen 80;
    root /usr/share/nginx/html;
    server_tokens off;

    ${headers}

    # Single-page app: unknown paths (e.g. the sign-in callback) get index.html.
    location / {
        try_files $uri /index.html;
    }
}
`,
);
console.log(`nginx config written to ${outPath}`);
