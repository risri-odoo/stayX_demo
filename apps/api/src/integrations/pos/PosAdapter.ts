/**
 * Independent POS Adapter interface.
 * StayX does NOT assume HAIP exposes a complete restaurant POS API simply
 * because it manages products and folios. Implement a concrete PosAdapter
 * once the target hotel's POS API contract is confirmed.
 */

export interface PosOrderItem {
  code: string;
  name: string;
  quantity: number;
  unitPrice: number;
  modifiers?: string[];
  notes?: string | null;
}

export interface PosSubmitOrderInput {
  hotelId: string;
  propertyId: string;
  ticketId: string;
  requestReference: string;
  roomNumber: string;
  currency: string;
  items: PosOrderItem[];
  subtotal: number;
  taxTotal: number;
  serviceCharge: number;
  grandTotal: number;
  isDemo: boolean;
}

export interface PosSubmitOrderResult {
  submitted: boolean;
  posOrderId?: string;
  status: 'DISABLED' | 'SKIPPED_DEMO' | 'SUBMITTED' | 'FAILED';
  message?: string;
}

export interface PosAdapter {
  readonly providerName: string;
  readonly enabled: boolean;
  submitOrder(input: PosSubmitOrderInput): Promise<PosSubmitOrderResult>;
  getOrderStatus(posOrderId: string): Promise<{ status: string } | null>;
}

export class NoopPosAdapter implements PosAdapter {
  readonly providerName = 'none';
  readonly enabled = false;

  async submitOrder(input: PosSubmitOrderInput): Promise<PosSubmitOrderResult> {
    if (input.isDemo) {
      return { submitted: false, status: 'SKIPPED_DEMO', message: 'Demo orders are not sent to POS' };
    }
    return {
      submitted: false,
      status: 'DISABLED',
      message: 'POS integration is disabled (POS_ENABLED=false). Confirm POS API contract before enabling.',
    };
  }

  async getOrderStatus(_posOrderId: string): Promise<{ status: string } | null> {
    return null;
  }
}

export function createPosAdapter(): PosAdapter {
  return new NoopPosAdapter();
}

export const posAdapter = createPosAdapter();
