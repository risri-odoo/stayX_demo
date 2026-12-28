import type { TicketStatus } from '@stayx/shared';

export interface QrResolveResponse {
  hotel: {
    id: string;
    code: string;
    name: string;
    receptionPhone: string | null;
    emergencyPhone: string | null;
    defaultLanguage: string;
  };
  room: {
    id: string;
    roomNumber: string;
    roomType: string | null;
  };
  hasActiveSession: boolean;
}

export interface BootstrapResponse {
  guest: {
    sessionId: string;
    guestName: string;
    firstName: string;
    language: string;
    expiresAtUtc: string;
    isDemo: boolean;
  };
  hotel: {
    name: string;
    code: string;
    timezone: string;
    currency: string;
    currencySymbol: string;
    receptionPhone: string | null;
    emergencyPhone: string | null;
    receptionOnline: boolean;
    gstRatePercent: number;
    serviceChargePercent: number;
    deliverySlots: string[];
  };
  room: {
    roomNumber: string;
    roomType: string | null;
    wifi: { ssid: string; password: string | null } | null;
    checkoutTime: string | null;
  };
  features: {
    billTabEnabled: boolean;
    devSimulatorEnabled: boolean;
    tamilLocaleEnabled: boolean;
    payments: {
      chargeToRoom: boolean;
      payAtDelivery: boolean;
      upi: boolean;
      card: boolean;
    };
  };
}

export interface MenuCategoryDto {
  id: string;
  code: string;
  name: string;
}

export interface MenuItemDto {
  id: string;
  code: string;
  categoryId: string;
  categoryCode: string;
  categoryName: string;
  name: string;
  description: string;
  price: number;
  currency: string;
  mealTypes: string[];
  imageUrl: string | null;
  isVegetarian: boolean;
  isBestseller: boolean;
  servingInfo: string | null;
  prepTimeLabel: string | null;
  prepTimeMinutes: number;
  allergens: string | null;
  spiceLevels: string[];
  portions: Array<{ label: string; delta: number }>;
  addOns: Array<{ id: string; code: string; name: string; priceDelta: number }>;
}

export interface ServiceItemDto {
  id: string;
  code: string;
  department: string;
  name: string;
  description: string | null;
  imageUrl: string | null;
  isAvailable: boolean;
  billable: boolean;
  unitPrice: number;
  maxQuantity: number;
}

export interface ServiceCategoryDto {
  id: string;
  department: string;
  code: string;
  name: string;
  description: string | null;
  items: ServiceItemDto[];
}

export interface TicketDto {
  id: string;
  transactionId: string;
  requestReference: string;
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
  status: TicketStatus;
  roomNumber?: string;
  preferredTimeLabel: string | null;
  permissionToEnter: boolean;
  attachmentUrls: string[];
  itemCount: number;
  currency: string;
  subtotal: number;
  discountTotal: number;
  taxTotal: number;
  serviceCharge: number;
  grandTotal: number;
  paymentMethod: string;
  paymentStatus: string;
  billable: boolean;
  billingStatus: string;
  assignedStaffName: string | null;
  acceptedAtUtc: string | null;
  startedAtUtc: string | null;
  completedAtUtc: string | null;
  cancelledAtUtc: string | null;
  slaDueAtUtc: string;
  slaBreached: boolean;
  escalatedAtUtc: string | null;
  receptionNotified: boolean;
  createdAt: string;
  updatedAt: string;
  items?: Array<{
    id: string;
    code: string;
    name: string;
    quantity: number;
    unitPrice: number;
    lineTotal: number;
    customizations: {
      spiceLevel?: string | null;
      portion?: string | null;
      addOns?: Array<{ code: string; name: string; priceDelta: number }>;
    };
    specialInstructions: string | null;
  }>;
  events?: Array<{
    id: string;
    eventType: string;
    fromStatus: string | null;
    toStatus: string | null;
    actorType: string;
    actorName: string | null;
    details: Record<string, unknown>;
    createdAt: string;
  }>;
  rating?: {
    id: string;
    value: number;
    comment: string | null;
    createdAt: string;
  } | null;
}

export interface ChatMessageDto {
  id: string;
  conversationId: string;
  senderType: string;
  senderName: string | null;
  body: string;
  createdAt: string;
}

export interface CartItem {
  key: string;
  menuItem: MenuItemDto;
  quantity: number;
  spiceLevel: string;
  portion: string;
  portionDelta: number;
  specialInstructions: string;
}
