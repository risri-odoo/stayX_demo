import { EXCEL_HEADERS, type ExcelRequestRow } from '@stayx/shared';

export interface TicketWithRelations {
  id: string;
  requestReference: string;
  hotelId: string;
  reservationId: string;
  guestId: string;
  guestName: string;
  recordType: string;
  category: string;
  subcategory: string | null;
  requestCode: string | null;
  serviceCode: string | null;
  department: string;
  title: string;
  description: string | null;
  guestNotes: string | null;
  priority: string;
  status: string;
  preferredTimeLabel: string | null;
  permissionToEnter: boolean;
  attachmentUrlsJson: unknown;
  currency: string;
  subtotal: { toString(): string } | number;
  discountTotal: { toString(): string } | number;
  taxTotal: { toString(): string } | number;
  serviceCharge: { toString(): string } | number;
  grandTotal: { toString(): string } | number;
  paymentMethod: string;
  paymentStatus: string;
  billable: boolean;
  billingStatus: string;
  pmsFolioId: string | null;
  pmsChargeId: string | null;
  posOrderId: string | null;
  assignedStaffId: string | null;
  assignedStaffName: string | null;
  acceptedAtUtc: Date | null;
  completedAtUtc: Date | null;
  cancelledAtUtc: Date | null;
  slaDueAtUtc: Date;
  slaBreached: boolean;
  escalatedAtUtc: Date | null;
  createdAt: Date;
  updatedAt: Date;
  room: {
    roomNumber: string;
  };
  reservation: {
    pmsFolioId: string | null;
  };
  items: Array<{
    id?: string;
    itemRefId?: string | null;
    code: string;
    name: string;
    quantity: number;
    unitPrice: { toString(): string } | number;
    lineTotal: { toString(): string } | number;
    customizationsJson: unknown;
    specialInstructions: string | null;
  }>;
  rating?: {
    value: number;
    comment: string | null;
  } | null;
}

function iso(d: Date | null | undefined): string | null {
  return d ? d.toISOString() : null;
}

function num(v: { toString(): string } | number | null | undefined): number {
  if (v === null || v === undefined) return 0;
  return Number(v.toString());
}

/**
 * Normalizes category, sub_category, request_type, and department across all
 * five guest operational request domains:
 *   - Dining
 *   - Housekeeping (incl. amenities)
 *   - Maintenance
 *   - Emergency / SOS
 *   - Front Desk (other guest assistance routed to Reception)
 */
function classifyRequest(ticket: TicketWithRelations): {
  category: string;
  subCategory: string | null;
  requestType: string;
  department: string;
} {
  if (ticket.recordType === 'DINING_ORDER' || ticket.department === 'DINING') {
    return {
      category: 'DINING',
      subCategory: ticket.subcategory || 'IN_ROOM_DINING',
      requestType: ticket.requestCode || 'DINING_ORDER',
      department: 'DINING',
    };
  }

  if (ticket.recordType === 'EMERGENCY_INCIDENT' || ticket.category === 'EMERGENCY') {
    return {
      category: 'EMERGENCY',
      subCategory: ticket.subcategory || 'OTHER_EMERGENCY',
      requestType: ticket.requestCode || 'EMERGENCY_INCIDENT',
      department: 'RECEPTION',
    };
  }

  if (ticket.recordType === 'MAINTENANCE_REQUEST' || ticket.department === 'MAINTENANCE') {
    return {
      category: 'MAINTENANCE',
      subCategory: ticket.subcategory || 'OTHER_MAINTENANCE',
      requestType: ticket.requestCode || 'MAINTENANCE_REQUEST',
      department: 'MAINTENANCE',
    };
  }

  if (ticket.subcategory === 'OTHER_ASSISTANCE' || ticket.department === 'RECEPTION') {
    return {
      category: 'FRONT_DESK',
      subCategory: ticket.subcategory || 'OTHER_ASSISTANCE',
      requestType: ticket.serviceCode || ticket.requestCode || 'FRONT_DESK_REQUEST',
      department: 'RECEPTION',
    };
  }

  return {
    category: 'HOUSEKEEPING',
    subCategory: ticket.subcategory || 'GENERAL_HOUSEKEEPING',
    requestType: ticket.serviceCode || ticket.requestCode || 'SERVICE_REQUEST',
    department: 'HOUSEKEEPING',
  };
}

function resolveAttachmentUrl(attachmentUrlsJson: unknown): string | null {
  if (!Array.isArray(attachmentUrlsJson) || attachmentUrlsJson.length === 0) {
    return null;
  }
  const urls = attachmentUrlsJson.filter((u): u is string => typeof u === 'string' && u.length > 0);
  if (urls.length === 0) return null;
  return urls.join(',');
}

function resolveHmsSyncStatus(ticket: TicketWithRelations): string {
  if (ticket.pmsChargeId) return 'POSTED';
  if (!ticket.billable) return 'NOT_APPLICABLE';
  if (ticket.billingStatus === 'POSTED_TO_PMS' || ticket.billingStatus === 'RECONCILED') {
    return 'POSTED';
  }
  if (ticket.billingStatus === 'READY_FOR_PMS') return 'PENDING';
  if (ticket.billingStatus === 'FAILED') return 'FAILED';
  return ticket.billingStatus;
}

function resolvePosSyncStatus(ticket: TicketWithRelations): string {
  if (ticket.posOrderId) return 'SYNCED';
  if (ticket.recordType === 'DINING_ORDER') return 'PENDING';
  return 'NOT_APPLICABLE';
}

export function mapTicketToExcelRow(ticket: TicketWithRelations): ExcelRequestRow {
  const { category, subCategory, requestType, department } = classifyRequest(ticket);

  const lineItems = ticket.items.map((item) => ({
    item_id: item.itemRefId ?? item.id ?? item.code,
    code: item.code,
    name: item.name,
    quantity: item.quantity,
    unit_price: num(item.unitPrice),
    line_total: num(item.lineTotal),
    customizations: item.customizationsJson ?? {},
    special_instructions: item.specialInstructions ?? null,
  }));

  const row: ExcelRequestRow = {
    request_id: ticket.requestReference,
    created_at: iso(ticket.createdAt),
    updated_at: iso(ticket.updatedAt),
    hotel_id: ticket.hotelId,
    guest_id: ticket.guestId,
    guest_name: ticket.guestName,
    reservation_id: ticket.reservationId,
    room_number: ticket.room.roomNumber,
    category,
    sub_category: subCategory,
    request_type: requestType,
    department,
    item_or_issue: ticket.description || ticket.title,
    line_items_json: JSON.stringify(lineItems),
    guest_notes: ticket.guestNotes,
    preferred_time: ticket.preferredTimeLabel,
    room_entry_permission: ticket.permissionToEnter,
    priority: ticket.priority,
    attachment_url: resolveAttachmentUrl(ticket.attachmentUrlsJson),
    status: ticket.cancelledAtUtc ? 'CANCELLED' : ticket.status,
    assigned_staff: ticket.assignedStaffName || ticket.assignedStaffId || null,
    accepted_at: iso(ticket.acceptedAtUtc),
    completed_at: iso(ticket.completedAtUtc),
    sla_due_at: iso(ticket.slaDueAtUtc),
    sla_breached: ticket.slaBreached,
    escalated: Boolean(ticket.escalatedAtUtc),
    subtotal: num(ticket.subtotal),
    tax_amount: num(ticket.taxTotal),
    service_charge: num(ticket.serviceCharge),
    discount_amount: num(ticket.discountTotal),
    total_amount: num(ticket.grandTotal),
    currency: ticket.currency,
    payment_method: ticket.paymentMethod,
    payment_status: ticket.paymentStatus,
    hms_reference: ticket.pmsChargeId || ticket.pmsFolioId || ticket.reservation.pmsFolioId || null,
    hms_sync_status: resolveHmsSyncStatus(ticket),
    pos_reference: ticket.posOrderId || null,
    pos_sync_status: resolvePosSyncStatus(ticket),
    guest_rating: ticket.rating?.value ?? null,
  };

  return row;
}

export function orderedExcelValues(row: ExcelRequestRow): Array<string | number | boolean | null> {
  return EXCEL_HEADERS.map((h) => row[h] ?? null);
}
