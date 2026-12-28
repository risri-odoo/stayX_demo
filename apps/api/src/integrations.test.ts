import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { describe, expect, it, vi, afterEach } from 'vitest';
import {
  EXCEL_HEADERS,
  EXCEL_SHEET_NAME,
  EXCEL_TABLE_NAME,
  EXCEL_UNIQUE_KEY,
  TICKET_STATUSES,
} from '@stayx/shared';
import {
  mapTicketToExcelRow,
  orderedExcelValues,
  type TicketWithRelations,
} from './integrations/excel/ExcelPayloadMapper.js';
import { PowerAutomateExcelProvider } from './integrations/excel/PowerAutomateExcelProvider.js';
import { GoogleAppsScriptExcelProvider } from './integrations/excel/GoogleAppsScriptExcelProvider.js';
import { createExcelProvider } from './integrations/excel/ExcelSyncWorker.js';
import { isRoomCleaningServiceCode } from './integrations/haip/HaipPayloadMapper.js';
import { haipSyncService } from './integrations/haip/HaipSyncService.js';
import { verifyHmacSha256Signature } from './utils/crypto.js';
import { env } from './config/env.js';

function makeTicket(overrides: Partial<TicketWithRelations> = {}): TicketWithRelations {
  const now = new Date('2026-12-26T10:00:00.000Z');
  return {
    id: 'uuid-ticket-1',
    requestReference: 'ORD-52674',
    hotelId: 'uuid-hotel-1',
    reservationId: 'uuid-res-1',
    guestId: 'guest-alex-1',
    guestName: 'Alex Morgan',
    recordType: 'DINING_ORDER',
    category: 'IN_ROOM_DINING',
    subcategory: 'ASAP',
    requestCode: 'DINING_ORDER',
    serviceCode: null,
    department: 'DINING',
    title: 'Dining order · 2 items',
    description: 'Masala Omelette ×1, Chicken Biryani ×1',
    guestNotes: 'Less spicy',
    priority: 'NORMAL',
    status: 'PENDING',
    preferredTimeLabel: 'As Soon As Possible',
    permissionToEnter: false,
    attachmentUrlsJson: [],
    currency: 'INR',
    subtotal: 900,
    discountTotal: 0,
    taxTotal: 45,
    serviceCharge: 90,
    grandTotal: 1035,
    paymentMethod: 'CHARGE_TO_ROOM',
    paymentStatus: 'CHARGE_TO_ROOM_PENDING',
    billable: true,
    billingStatus: 'PENDING_COMPLETION',
    pmsFolioId: 'FOLIO-100',
    pmsChargeId: null,
    posOrderId: null,
    assignedStaffId: null,
    assignedStaffName: null,
    acceptedAtUtc: null,
    completedAtUtc: null,
    cancelledAtUtc: null,
    slaDueAtUtc: new Date('2026-12-26T10:01:00.000Z'),
    slaBreached: false,
    escalatedAtUtc: null,
    createdAt: now,
    updatedAt: now,
    room: { roomNumber: '508' },
    reservation: { pmsFolioId: 'FOLIO-100' },
    items: [
      {
        id: 'ti-1',
        itemRefId: 'menu-uuid-1',
        code: 'MASALA_OMELETTE',
        name: 'Masala Omelette',
        quantity: 1,
        unitPrice: 280,
        lineTotal: 280,
        customizationsJson: { spiceLevel: 'Medium', portion: 'Regular' },
        specialInstructions: 'Well done',
      },
      {
        id: 'ti-2',
        itemRefId: 'menu-uuid-2',
        code: 'CHICKEN_BIRYANI',
        name: 'Chicken Biryani',
        quantity: 1,
        unitPrice: 620,
        lineTotal: 620,
        customizationsJson: { spiceLevel: 'Mild', portion: 'Regular' },
        specialInstructions: null,
      },
    ],
    rating: null,
    ...overrides,
  };
}

describe('StayX Final Request Excel Integration & Shared Contracts', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('defines canonical 4 ticket states aligned with Spec v1.2', () => {
    expect(TICKET_STATUSES).toEqual([
      'PENDING',
      'STAFF_ASSIGNED',
      'IN_PROGRESS',
      'COMPLETED',
    ]);
  });

  it('matches exact 39-column workbook headers, sheet name, and table name in StayX_Final_Request_Integration.xlsx', () => {
    const workbookPath = path.resolve(process.cwd(), '../../StayX_Final_Request_Integration.xlsx');
    expect(fs.existsSync(workbookPath)).toBe(true);

    const py = `
import json, zipfile, xml.etree.ElementTree as ET
ns = {'m': 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'}
with zipfile.ZipFile(${JSON.stringify(workbookPath)}) as z:
    wb = ET.fromstring(z.read('xl/workbook.xml'))
    sheets = [s.attrib.get('name') for s in wb.findall('.//m:sheet', ns)]
    tbl = ET.fromstring(z.read('xl/tables/table1.xml'))
    table_name = tbl.attrib.get('name')
    cols = [c.attrib.get('name') for c in tbl.findall('.//m:tableColumn', ns)]
print(json.dumps({'sheets': sheets, 'tableName': table_name, 'columns': cols}))
`;
    const actual = JSON.parse(execFileSync('python3', ['-c', py], { encoding: 'utf8' })) as {
      sheets: string[];
      tableName: string;
      columns: string[];
    };

    expect(EXCEL_SHEET_NAME).toBe('StayX_Requests');
    expect(EXCEL_TABLE_NAME).toBe('StayXRequests');
    expect(EXCEL_UNIQUE_KEY).toBe('request_id');
    expect(actual.sheets).toContain(EXCEL_SHEET_NAME);
    expect(actual.tableName).toBe(EXCEL_TABLE_NAME);
    expect(EXCEL_HEADERS.length).toBe(39);
    expect(actual.columns).toEqual([...EXCEL_HEADERS]);
  });

  it('maps Dining orders with multiple items, financials, session IDs, and HMS/POS statuses', () => {
    const row = mapTicketToExcelRow(makeTicket());
    expect(Object.keys(row)).toEqual([...EXCEL_HEADERS]);
    expect(orderedExcelValues(row).length).toBe(39);
    expect(row.request_id).toBe('ORD-52674');
    expect(row.hotel_id).toBe('uuid-hotel-1');
    expect(row.guest_id).toBe('guest-alex-1');
    expect(row.reservation_id).toBe('uuid-res-1');
    expect(row.room_number).toBe('508');
    expect(row.category).toBe('DINING');
    expect(row.sub_category).toBe('ASAP');
    expect(row.request_type).toBe('DINING_ORDER');
    expect(row.department).toBe('DINING');
    expect(row.subtotal).toBe(900);
    expect(row.tax_amount).toBe(45);
    expect(row.service_charge).toBe(90);
    expect(row.discount_amount).toBe(0);
    expect(row.total_amount).toBe(1035);
    expect(row.hms_reference).toBe('FOLIO-100');
    expect(row.pos_sync_status).toBe('PENDING');

    const lineItems = JSON.parse(row.line_items_json as string) as Array<Record<string, unknown>>;
    expect(lineItems).toHaveLength(2);
    expect(lineItems[0]).toMatchObject({
      item_id: 'menu-uuid-1',
      code: 'MASALA_OMELETTE',
      name: 'Masala Omelette',
      quantity: 1,
      unit_price: 280,
      line_total: 280,
      customizations: { spiceLevel: 'Medium', portion: 'Regular' },
      special_instructions: 'Well done',
    });
  });

  it('maps Housekeeping, Maintenance, Emergency, and Front Desk requests accurately', () => {
    const hk = mapTicketToExcelRow(
      makeTicket({
        requestReference: 'HK-10001',
        recordType: 'SERVICE_REQUEST',
        category: 'HOUSEKEEPING',
        subcategory: 'GUEST_AMENITY',
        serviceCode: 'BATH_TOWEL',
        department: 'HOUSEKEEPING',
        billable: false,
        billingStatus: 'NOT_BILLABLE',
        pmsFolioId: null,
        reservation: { pmsFolioId: null },
        items: [
          {
            id: 'ti-towel',
            itemRefId: 'svc-uuid-towel',
            code: 'BATH_TOWEL',
            name: 'Bath Towel',
            quantity: 2,
            unitPrice: 0,
            lineTotal: 0,
            customizationsJson: {},
            specialInstructions: null,
          },
        ],
      }),
    );
    expect(hk.category).toBe('HOUSEKEEPING');
    expect(hk.sub_category).toBe('GUEST_AMENITY');
    expect(hk.request_type).toBe('BATH_TOWEL');
    expect(hk.department).toBe('HOUSEKEEPING');
    expect(hk.hms_sync_status).toBe('NOT_APPLICABLE');
    expect(hk.pos_sync_status).toBe('NOT_APPLICABLE');

    const mnt = mapTicketToExcelRow(
      makeTicket({
        requestReference: 'MT-20002',
        recordType: 'MAINTENANCE_REQUEST',
        category: 'MAINTENANCE',
        subcategory: 'ELECTRICAL_HVAC',
        requestCode: 'AC_NOT_COOLING',
        department: 'MAINTENANCE',
        attachmentUrlsJson: ['/api/v1/uploads/mnt-1.jpg'],
        billable: false,
        items: [],
      }),
    );
    expect(mnt.category).toBe('MAINTENANCE');
    expect(mnt.sub_category).toBe('ELECTRICAL_HVAC');
    expect(mnt.request_type).toBe('AC_NOT_COOLING');
    expect(mnt.department).toBe('MAINTENANCE');
    expect(mnt.attachment_url).toBe('/api/v1/uploads/mnt-1.jpg');

    const sos = mapTicketToExcelRow(
      makeTicket({
        requestReference: 'INC-30003',
        recordType: 'EMERGENCY_INCIDENT',
        category: 'EMERGENCY',
        subcategory: 'FIRE_SMOKE',
        requestCode: 'FIRE_SMOKE',
        department: 'RECEPTION',
        priority: 'CRITICAL',
        billable: false,
        items: [],
      }),
    );
    expect(sos.category).toBe('EMERGENCY');
    expect(sos.sub_category).toBe('FIRE_SMOKE');
    expect(sos.request_type).toBe('FIRE_SMOKE');
    expect(sos.department).toBe('RECEPTION');
    expect(sos.priority).toBe('CRITICAL');

    const fd = mapTicketToExcelRow(
      makeTicket({
        requestReference: 'HK-40004',
        recordType: 'SERVICE_REQUEST',
        category: 'HOUSEKEEPING',
        subcategory: 'OTHER_ASSISTANCE',
        serviceCode: 'LATE_CHECKOUT',
        department: 'RECEPTION',
        billable: false,
        items: [],
      }),
    );
    expect(fd.category).toBe('FRONT_DESK');
    expect(fd.sub_category).toBe('OTHER_ASSISTANCE');
    expect(fd.request_type).toBe('LATE_CHECKOUT');
    expect(fd.department).toBe('RECEPTION');
  });

  it('updates status, assignment, completion, HMS/POS references, and guest rating on same request_id', () => {
    const accepted = new Date('2026-12-26T10:00:30.000Z');
    const completed = new Date('2026-12-26T10:25:00.000Z');
    const row = mapTicketToExcelRow(
      makeTicket({
        status: 'COMPLETED',
        assignedStaffName: 'Priya Patel',
        acceptedAtUtc: accepted,
        completedAtUtc: completed,
        pmsChargeId: 'CHG-9001',
        posOrderId: 'POS-7001',
        billingStatus: 'POSTED_TO_PMS',
        rating: { value: 5, comment: 'Great service!' },
      }),
    );
    expect(row.request_id).toBe('ORD-52674');
    expect(row.status).toBe('COMPLETED');
    expect(row.assigned_staff).toBe('Priya Patel');
    expect(row.accepted_at).toBe(accepted.toISOString());
    expect(row.completed_at).toBe(completed.toISOString());
    expect(row.hms_reference).toBe('CHG-9001');
    expect(row.hms_sync_status).toBe('POSTED');
    expect(row.pos_reference).toBe('POS-7001');
    expect(row.pos_sync_status).toBe('SYNCED');
    expect(row.guest_rating).toBe(5);
  });

  it('GoogleAppsScriptExcelProvider handles successful insert, existing-row update, invalid secret, and failed response', async () => {
    const origUrl = env.excel.webhookUrl;
    const origSecret = env.excel.syncSecret;
    const origProvider = env.excel.provider;
    Object.assign(env.excel, {
      provider: 'google_apps_script',
      webhookUrl: 'https://script.google.com/macros/s/demo-deploy/exec',
      syncSecret: 'super-secret-token-123',
    });

    try {
      expect(createExcelProvider()).toBeInstanceOf(GoogleAppsScriptExcelProvider);
      const provider = new GoogleAppsScriptExcelProvider();

      // 1. Successful insert
      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
        new Response(
          JSON.stringify({ success: true, action: 'INSERTED', request_id: 'ORD-52674' }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      );
      const insertRow = mapTicketToExcelRow(makeTicket());
      const insertRes = await provider.upsertRow('CREATE', insertRow);
      expect(insertRes.success).toBe(true);
      expect(insertRes.externalRecordId).toBe('ORD-52674');
      const [, insertInit] = fetchSpy.mock.calls[0];
      expect(insertInit?.method).toBe('POST');
      expect(insertInit?.redirect).toBe('follow');
      expect((insertInit?.headers as Record<string, string>)['Content-Type']).toBe(
        'application/json',
      );
      const insertPayload = JSON.parse(String(insertInit?.body)) as Record<string, unknown>;
      expect(insertPayload.operation).toBe('UPSERT');
      expect(insertPayload.sheetName).toBe('StayX_Requests');
      expect(insertPayload.tableName).toBe('StayXRequests');
      expect(insertPayload.uniqueKey).toBe('request_id');
      expect(insertPayload.uniqueValue).toBe('ORD-52674');
      expect(insertPayload.secret).toBe('super-secret-token-123');
      expect(Object.keys(insertPayload.row as Record<string, unknown>)).toEqual([...EXCEL_HEADERS]);
      expect((insertPayload.row as Record<string, unknown>)).not.toHaveProperty('secret');

      // 2. Existing-row update (same request_id)
      fetchSpy.mockResolvedValueOnce(
        new Response(
          JSON.stringify({ success: true, action: 'UPDATED', request_id: 'ORD-52674' }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      );
      const updatedRow = mapTicketToExcelRow(
        makeTicket({ status: 'COMPLETED', assignedStaffName: 'Priya Patel' }),
      );
      const updateRes = await provider.upsertRow('UPDATE', updatedRow);
      expect(updateRes.success).toBe(true);
      expect(updateRes.externalRecordId).toBe('ORD-52674');
      const updatePayload = JSON.parse(String(fetchSpy.mock.calls[1][1]?.body)) as Record<string, unknown>;
      expect(updatePayload.operation).toBe('UPSERT');
      expect(updatePayload.uniqueValue).toBe('ORD-52674');
      expect((updatePayload.row as Record<string, unknown>).status).toBe('COMPLETED');

      // 3. Invalid secret response ({ success: false }) must fail & trigger retry without leaking secret
      fetchSpy.mockResolvedValueOnce(
        new Response(
          JSON.stringify({ success: false, error: 'Unauthorized: invalid secret' }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      );
      const invalidSecretRes = await provider.upsertRow('CREATE', insertRow);
      expect(invalidSecretRes.success).toBe(false);
      expect(invalidSecretRes.error).toContain('Unauthorized');
      expect(invalidSecretRes.error).not.toContain('super-secret-token-123');

      // 4. Failed response (HTTP error / non-JSON / success: false)
      fetchSpy.mockResolvedValueOnce(
        new Response('Internal error', { status: 500 }),
      );
      const httpFailRes = await provider.upsertRow('CREATE', insertRow);
      expect(httpFailRes.success).toBe(false);
      expect(httpFailRes.httpStatus).toBe(500);

      fetchSpy.mockResolvedValueOnce(
        new Response('<html>Login required</html>', { status: 200 }),
      );
      const nonJsonRes = await provider.upsertRow('CREATE', insertRow);
      expect(nonJsonRes.success).toBe(false);
      expect(nonJsonRes.error).toContain('non-JSON');
    } finally {
      Object.assign(env.excel, {
        provider: origProvider,
        webhookUrl: origUrl,
        syncSecret: origSecret,
      });
    }
  });

  it('PowerAutomateExcelProvider sends StayX_Requests / StayXRequests upsert keyed by request_id', async () => {
    const originalUrl = env.excel.webhookUrl;
    Object.assign(env.excel, { webhookUrl: 'https://example.powerautomate.test/hook' });
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ recordId: 'ORD-52674' }), { status: 200 }),
    );

    try {
      const provider = new PowerAutomateExcelProvider();
      const row = mapTicketToExcelRow(makeTicket());
      const res = await provider.upsertRow('UPDATE', row);
      expect(res.success).toBe(true);
      expect(fetchSpy).toHaveBeenCalledTimes(1);

      const [, init] = fetchSpy.mock.calls[0];
      const sentBody = JSON.parse(String(init?.body)) as Record<string, unknown>;
      expect(sentBody.operation).toBe('UPDATE');
      expect(sentBody.sheetName).toBe('StayX_Requests');
      expect(sentBody.tableName).toBe('StayXRequests');
      expect(sentBody.uniqueKey).toBe('request_id');
      expect(sentBody.uniqueValue).toBe('ORD-52674');
      expect(Object.keys(sentBody.row as Record<string, unknown>)).toEqual([...EXCEL_HEADERS]);
    } finally {
      Object.assign(env.excel, { webhookUrl: originalUrl });
    }
  });

  it('guards HAIP housekeeping mapping so towel requests are not sent as room-cleaning tasks', () => {
    expect(isRoomCleaningServiceCode('ROOM_CLEANING')).toBe(true);
    expect(isRoomCleaningServiceCode('BATH_TOWEL')).toBe(false);
    expect(isRoomCleaningServiceCode('BOTTLED_WATER')).toBe(false);
  });

  it('returns explicit DISABLED status when HAIP is disabled', async () => {
    const res = await haipSyncService.queueFolioChargeIfEligible('non-existent');
    expect(res.status).toBe('DISABLED');
  });

  it('verifies X-HAIP-Signature HMAC-SHA256 accurately', () => {
    const secret = 'test-webhook-secret';
    const rawBody = Buffer.from(JSON.stringify({ eventType: 'reservation.checked_out' }));
    const validSig = `sha256=${crypto.createHmac('sha256', secret).update(rawBody).digest('hex')}`;
    expect(verifyHmacSha256Signature(rawBody, validSig, secret)).toBe(true);
    expect(verifyHmacSha256Signature(rawBody, 'sha256=deadbeef', secret)).toBe(false);
  });
});
