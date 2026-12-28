/**
 * Payload mapping contracts for HAIP (https://github.com/TelivityAI/haip).
 *
 * IMPORTANT: Before enabling live posting against a running HAIP instance,
 * inspect its OpenAPI schema at `${HAIP_BASE_URL}/docs` to verify exact field
 * names and required department/revenue codes for:
 *   - POST /api/v1/folios/:id/charges
 *   - POST /api/v1/housekeeping/tasks
 *   - PATCH /api/v1/housekeeping/tasks/:id
 */

export interface HaipFolioChargeDraft {
  folioId: string;
  propertyId: string;
  reference: string;
  description: string;
  currency: string;
  subtotal: number;
  taxAmount: number;
  serviceCharge: number;
  totalAmount: number;
  sourceTransactionId: string;
  externalMetadata: {
    stayxTicketId: string;
    stayxRequestReference: string;
    roomId: string;
    reservationId: string;
    guestId: string;
    items: Array<{ code: string; name: string; quantity: number; lineTotal: number }>;
  };
}

export interface HaipHousekeepingTaskDraft {
  propertyId: string;
  roomId: string;
  sourceReference: string;
  stayxRequestCategory: string;
  stayxServiceCode: string;
  notes?: string | null;
  preferredTimeLabel?: string | null;
  permissionToEnter: boolean;
  priority: string;
}

export function buildHaipFolioChargeDraft(input: {
  folioId: string;
  propertyId: string;
  transactionId: string;
  ticketId: string;
  requestReference: string;
  roomId: string;
  reservationId: string;
  guestId: string;
  currency: string;
  subtotal: number;
  taxAmount: number;
  serviceCharge: number;
  grandTotal: number;
  items: Array<{ code: string; name: string; quantity: number; lineTotal: number }>;
}): HaipFolioChargeDraft {
  return {
    folioId: input.folioId,
    propertyId: input.propertyId,
    reference: input.requestReference,
    description: `StayX In-Room Dining (${input.requestReference})`,
    currency: input.currency,
    subtotal: input.subtotal,
    taxAmount: input.taxAmount,
    serviceCharge: input.serviceCharge,
    totalAmount: input.grandTotal,
    sourceTransactionId: input.transactionId,
    externalMetadata: {
      stayxTicketId: input.ticketId,
      stayxRequestReference: input.requestReference,
      roomId: input.roomId,
      reservationId: input.reservationId,
      guestId: input.guestId,
      items: input.items,
    },
  };
}

/**
 * Only maps room-cleaning style tasks directly to HAIP housekeeping tasks.
 * Amenity deliveries (e.g. towels/water) and maintenance tickets must NOT be
 * blindly sent as room-cleaning tasks without confirming the target HAIP entity.
 */
export function isRoomCleaningServiceCode(serviceCode: string | null): boolean {
  if (!serviceCode) return false;
  return ['ROOM_CLEANING', 'TURNDOWN_SERVICE', 'DEEP_CLEAN'].includes(serviceCode.toUpperCase());
}
