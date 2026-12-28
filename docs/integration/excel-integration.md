# Google Sheets / Excel Integration (`StayX_Final_Request_Integration.xlsx`)

## Workbook / Sheet Contract
- **Reference Workbook:** `StayX_Final_Request_Integration.xlsx`
- **Worksheet / Tab:** `StayX_Requests`
- **Table:** `StayXRequests` (header row `A4:AM4`, 39 exact columns)
- **Unique Upsert Key:** `request_id`

## Exact 39 Columns
`request_id`, `created_at`, `updated_at`, `hotel_id`, `guest_id`, `guest_name`, `reservation_id`, `room_number`, `category`, `sub_category`, `request_type`, `department`, `item_or_issue`, `line_items_json`, `guest_notes`, `preferred_time`, `room_entry_permission`, `priority`, `attachment_url`, `status`, `assigned_staff`, `accepted_at`, `completed_at`, `sla_due_at`, `sla_breached`, `escalated`, `subtotal`, `tax_amount`, `service_charge`, `discount_amount`, `total_amount`, `currency`, `payment_method`, `payment_status`, `hms_reference`, `hms_sync_status`, `pos_reference`, `pos_sync_status`, `guest_rating`

Validate the code contract against the workbook at any time:
```bash
npm run excel:template
```

## Supported Providers
Set `EXCEL_SYNC_PROVIDER` in `.env`:
- **`google_apps_script` (default / selected):** Posts to a deployed Google Apps Script Web App webhook backed by Google Sheets (`GoogleAppsScriptExcelProvider.ts`).
- **`power_automate` (optional):** Posts to a Microsoft Power Automate HTTPS webhook (`PowerAutomateExcelProvider.ts`).

## Google Apps Script Webhook Payload
```json
{
  "operation": "UPSERT",
  "sheetName": "StayX_Requests",
  "tableName": "StayXRequests",
  "uniqueKey": "request_id",
  "uniqueValue": "ORD-52674",
  "secret": "<EXCEL_SYNC_SECRET>",
  "row": { "...exact 39-column ExcelRequestRow..." }
}
```

### Provider Behavior
- **HTTPS POST only** with `Content-Type: application/json` and `redirect: 'follow'` (required for Google Apps Script `302` redirects).
- **Secret protection:** `EXCEL_SYNC_SECRET` is read strictly server-side from `.env`, sent in the top-level JSON body, and never exposed to the frontend, logs, or spreadsheet cells.
- **Failure handling & retries:** Any non-2xx HTTP status, non-JSON response, or `{ "success": false }` payload marks the `IntegrationOutbox` job `FAILED` and schedules exponential backoff retries (30s, 2m, 10m, 1h, 6h).
- **Old skipped rows untouched:** `ExcelSyncWorker` processes only `PENDING` and `FAILED` outbox rows (`status: 'SKIPPED'` demo records created while sync was disabled are never automatically reprocessed).
- **Operational requests only:** Dining, Housekeeping (including amenities), Maintenance, Emergency/SOS, and Front Desk requests sync on creation and subsequent updates. **Chat messages are never exported.**

## Environment Variables (Backend Only)
```env
EXCEL_SYNC_ENABLED=false
EXCEL_SYNC_PROVIDER=google_apps_script
EXCEL_SYNC_WEBHOOK_URL=https://script.google.com/macros/s/<deployment-id>/exec
EXCEL_SYNC_SECRET=<your-server-side-secret>
EXCEL_TABLE_NAME=StayXRequests
EXCEL_SHEET_NAME=StayX_Requests
EXCEL_MAX_RETRIES=5
EXCEL_WORKER_INTERVAL_MS=10000
```

## Enabling Sync
1. Set `EXCEL_SYNC_ENABLED=true`, `EXCEL_SYNC_PROVIDER=google_apps_script`, `EXCEL_SYNC_WEBHOOK_URL`, and `EXCEL_SYNC_SECRET` in `.env`.
2. Restart the API server (`npm run dev:api` or `npm run dev`).
3. New guest requests and subsequent status/assignment/completion/payment/rating updates will enqueue as `PENDING` and synchronize automatically via `ExcelSyncWorker`. Old `SKIPPED` rows remain untouched.
