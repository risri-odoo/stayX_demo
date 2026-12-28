import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import QRCode from 'qrcode';
import dotenv from 'dotenv';

dotenv.config();

const args = process.argv.slice(2);

function getArgValue(flag: string): string | undefined {
  const eq = args.find((a) => a.startsWith(`${flag}=`));
  if (eq) return eq.slice(flag.length + 1);
  const idx = args.indexOf(flag);
  if (idx !== -1 && args[idx + 1] && !args[idx + 1].startsWith('--')) {
    return args[idx + 1];
  }
  return undefined;
}

const allowLocal = args.includes('--allow-local');
const baseUrlArg = getArgValue('--url');
const hotelCode = getArgValue('--hotel') || 'GRAND_PLAZA';
const roomsArg = getArgValue('--rooms') || '508,509';
const outputDirArg = getArgValue('--output-dir') || 'generated-qrs';
const outDir = path.resolve(process.cwd(), outputDirArg);

const publicUrl = (
  baseUrlArg ||
  process.env.PUBLIC_GUEST_APP_URL ||
  ''
).replace(/\/$/, '');

if (!publicUrl) {
  console.error(
    'Missing target URL. Supply --url=<https-or-lan-url> or set PUBLIC_GUEST_APP_URL in .env.',
  );
  process.exit(1);
}

const isLocalhost = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?/i.test(publicUrl);
if (isLocalhost && !allowLocal) {
  console.error(
    `Refusing to generate room QR codes pointing to localhost (${publicUrl}).\n` +
      `Supply your LAN IP (e.g. http://192.168.31.117:5173) or Cloudflare HTTPS URL,\n` +
      `or pass --allow-local for local-only development testing.`,
  );
  process.exit(1);
}

const DEMO_TOKENS: Record<string, string> = {
  'GRAND_PLAZA:508': 'stayx-demo-grand-plaza-room-508-token-v1',
  'GRAND_PLAZA:509': 'stayx-demo-grand-plaza-room-509-token-v1',
};

async function run() {
  fs.mkdirSync(outDir, { recursive: true });
  const rooms = roomsArg.split(',').map((r) => r.trim()).filter(Boolean);
  const csvRows = ['hotel_code,room_number,qr_url,token_sha256,png_file,svg_file'];

  for (const room of rooms) {
    const key = `${hotelCode}:${room}`;
    const token =
      DEMO_TOKENS[key] || crypto.randomBytes(24).toString('base64url');
    const url = `${publicUrl}/r/${token}`;
    const tokenSha = crypto.createHash('sha256').update(token).digest('hex');

    const pngName = `${hotelCode.toLowerCase()}-room-${room}.png`;
    const svgName = `${hotelCode.toLowerCase()}-room-${room}.svg`;
    const pngPath = path.join(outDir, pngName);
    const svgPath = path.join(outDir, svgName);

    await QRCode.toFile(pngPath, url, {
      type: 'png',
      width: 600,
      margin: 2,
      color: { dark: '#102338', light: '#FFFFFF' },
      errorCorrectionLevel: 'H',
    });

    const svg = await QRCode.toString(url, {
      type: 'svg',
      margin: 2,
      color: { dark: '#102338', light: '#FFFFFF' },
      errorCorrectionLevel: 'H',
    });
    fs.writeFileSync(svgPath, svg, 'utf8');

    csvRows.push(`${hotelCode},${room},${url},${tokenSha},${pngName},${svgName}`);
    console.log(`Generated QR for ${hotelCode} Room ${room} -> ${url}`);
  }

  const csvPath = path.join(outDir, 'room-qr-mapping.csv');
  fs.writeFileSync(csvPath, csvRows.join('\n') + '\n', 'utf8');
  console.log(`\nSaved mapping CSV: ${csvPath}`);
  console.log('Reminder: Store only hashed tokens in PostgreSQL RoomQRToken. Never encode PINs or guest info in QR URLs.');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
