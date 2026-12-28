export const SUPPORTED_LANGUAGES = [
  { code: 'en', name: 'English', nativeName: 'English', primary: true },
  { code: 'hi', name: 'Hindi', nativeName: 'हिन्दी', primary: true },
  { code: 'gu', name: 'Gujarati', nativeName: 'ગુજરાતી', primary: true },
  { code: 'fr', name: 'French', nativeName: 'Français', primary: false },
  { code: 'de', name: 'German', nativeName: 'Deutsch', primary: false },
  { code: 'ja', name: 'Japanese', nativeName: '日本語', primary: false },
  { code: 'zh', name: 'Mandarin Chinese', nativeName: '简体中文', primary: false },
  { code: 'es', name: 'Spanish', nativeName: 'Español', primary: false },
] as const;

export type LanguageCode = (typeof SUPPORTED_LANGUAGES)[number]['code'];
export const DEFAULT_LANGUAGE: LanguageCode = 'en';

export const LANGUAGE_CODES = SUPPORTED_LANGUAGES.map((l) => l.code) as [
  LanguageCode,
  ...LanguageCode[],
];

/** Canonical ticket states defined by StayX Software Product Specification v1.2 */
export const TICKET_STATUSES = [
  'PENDING',
  'STAFF_ASSIGNED',
  'IN_PROGRESS',
  'COMPLETED',
] as const;
export type TicketStatus = (typeof TICKET_STATUSES)[number];

export const RECORD_TYPES = [
  'DINING_ORDER',
  'SERVICE_REQUEST',
  'MAINTENANCE_REQUEST',
  'EMERGENCY_INCIDENT',
  'CHAT_MESSAGE',
] as const;
export type RecordType = (typeof RECORD_TYPES)[number];

export const DEPARTMENTS = [
  'DINING',
  'HOUSEKEEPING',
  'MAINTENANCE',
  'RECEPTION',
] as const;
export type Department = (typeof DEPARTMENTS)[number];

export const TICKET_PRIORITIES = ['LOW', 'NORMAL', 'HIGH', 'CRITICAL'] as const;
export type TicketPriority = (typeof TICKET_PRIORITIES)[number];

export const PAYMENT_METHODS = [
  'CHARGE_TO_ROOM',
  'UPI',
  'CARD',
  'PAY_AT_DELIVERY',
  'NONE',
] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export const PAYMENT_STATUSES = [
  'NOT_APPLICABLE',
  'PENDING',
  'AUTHORIZED',
  'PAID',
  'FAILED',
  'CHARGE_TO_ROOM_PENDING',
  'REFUNDED',
] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

export const BILLING_STATUSES = [
  'NOT_BILLABLE',
  'PENDING_COMPLETION',
  'READY_FOR_PMS',
  'POSTED_TO_PMS',
  'RECONCILED',
  'FAILED',
] as const;
export type BillingStatus = (typeof BILLING_STATUSES)[number];

export const SYNC_STATUSES = [
  'PENDING',
  'PROCESSING',
  'SYNCED',
  'FAILED',
  'SKIPPED',
] as const;
export type SyncStatus = (typeof SYNC_STATUSES)[number];

/** Real-time Socket.IO event names from Spec v1.2 */
export const SOCKET_EVENTS = {
  TICKET_CREATED: 'TICKET_CREATED',
  TICKET_ACCEPTED: 'TICKET_ACCEPTED',
  TICKET_UPDATED: 'TICKET_UPDATED',
  SLA_WARNING: 'SLA_WARNING',
  TICKET_ESCALATED: 'TICKET_ESCALATED',
  TICKET_COMPLETED: 'TICKET_COMPLETED',
  SESSION_CLEARED: 'SESSION_CLEARED',
  CHAT_MESSAGE: 'CHAT_MESSAGE',
  RECEPTION_STATUS: 'RECEPTION_STATUS',
} as const;
export type SocketEventName = (typeof SOCKET_EVENTS)[keyof typeof SOCKET_EVENTS];

export const SCHEMA_VERSION = '1.0.0';

/** Exact 39 workbook header names for StayX_Final_Request_Integration.xlsx (Sheet: StayX_Requests, Table: StayXRequests) */
export const EXCEL_HEADERS = [
  'request_id',
  'created_at',
  'updated_at',
  'hotel_id',
  'guest_id',
  'guest_name',
  'reservation_id',
  'room_number',
  'category',
  'sub_category',
  'request_type',
  'department',
  'item_or_issue',
  'line_items_json',
  'guest_notes',
  'preferred_time',
  'room_entry_permission',
  'priority',
  'attachment_url',
  'status',
  'assigned_staff',
  'accepted_at',
  'completed_at',
  'sla_due_at',
  'sla_breached',
  'escalated',
  'subtotal',
  'tax_amount',
  'service_charge',
  'discount_amount',
  'total_amount',
  'currency',
  'payment_method',
  'payment_status',
  'hms_reference',
  'hms_sync_status',
  'pos_reference',
  'pos_sync_status',
  'guest_rating',
] as const;

export const EXCEL_SHEET_NAME = 'StayX_Requests';
export const EXCEL_TABLE_NAME = 'StayXRequests';
export const EXCEL_UNIQUE_KEY = 'request_id';

export type ExcelHeader = (typeof EXCEL_HEADERS)[number];
export type ExcelRequestRow = Record<ExcelHeader, string | number | boolean | null>;

export interface ApiResponse<T> {
  success: true;
  data: T;
  meta?: Record<string, unknown>;
}

export interface ApiErrorResponse {
  success: false;
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
}

export type LocalizedText = Partial<Record<LanguageCode, string>> & { en: string };

export function pickLocalized(
  translations: Record<string, string> | null | undefined,
  fallback: string,
  lang: string,
): string {
  if (!translations) return fallback;
  return translations[lang] || translations.en || fallback;
}
