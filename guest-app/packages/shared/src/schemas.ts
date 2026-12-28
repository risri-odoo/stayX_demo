import { z } from 'zod';
import {
  LANGUAGE_CODES,
  PAYMENT_METHODS,
  TICKET_PRIORITIES,
  TICKET_STATUSES,
} from './constants.js';

export const resolveQrSchema = z.object({
  token: z.string().min(16).max(256),
});

export const verifyPinSchema = z.object({
  token: z.string().min(16).max(256),
  pin: z.string().regex(/^\d{4}$/, 'PIN must be exactly 4 digits'),
});

export const updateLanguageSchema = z.object({
  language: z.enum(LANGUAGE_CODES),
});

export const diningCartItemSchema = z.object({
  menuItemId: z.string().uuid(),
  quantity: z.number().int().min(1).max(25),
  spiceLevel: z.string().max(40).optional(),
  portion: z.string().max(40).optional(),
  addOnIds: z.array(z.string().uuid()).max(20).optional(),
  specialInstructions: z.string().max(300).optional(),
});

export const createDiningTicketSchema = z.object({
  type: z.literal('DINING_ORDER'),
  idempotencyKey: z.string().min(8).max(128),
  items: z.array(diningCartItemSchema).min(1).max(30),
  deliveryMode: z.enum(['ASAP', 'SCHEDULED']),
  scheduledDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  scheduledSlot: z.string().max(40).optional(),
  paymentMethod: z.enum(PAYMENT_METHODS).default('CHARGE_TO_ROOM'),
  guestNotes: z.string().max(500).optional(),
});

export const createServiceTicketSchema = z.object({
  type: z.literal('SERVICE_REQUEST'),
  idempotencyKey: z.string().min(8).max(128),
  subcategory: z.enum(['GENERAL_HOUSEKEEPING', 'GUEST_AMENITY', 'OTHER_ASSISTANCE']),
  serviceCode: z.string().min(2).max(64),
  serviceItemId: z.string().uuid().optional(),
  title: z.string().min(2).max(120).optional(),
  quantity: z.number().int().min(1).max(20).default(1),
  preferredTimeLabel: z.string().max(80).default('As Soon As Possible'),
  requestedForAtUtc: z.string().datetime().optional(),
  permissionToEnter: z.boolean().default(false),
  guestNotes: z.string().max(500).optional(),
});

export const createMaintenanceTicketSchema = z.object({
  type: z.literal('MAINTENANCE_REQUEST'),
  idempotencyKey: z.string().min(8).max(128),
  subcategory: z.enum(['ELECTRICAL_HVAC', 'PLUMBING_BATHROOM', 'OTHER_MAINTENANCE']),
  requestCode: z.string().min(2).max(64),
  title: z.string().min(2).max(140),
  description: z.string().max(1000).optional(),
  priority: z.enum(TICKET_PRIORITIES).default('NORMAL'),
  preferredTimeLabel: z.string().max(80).default('As Soon As Possible'),
  permissionToEnter: z.boolean().default(false),
  attachmentUrls: z.array(z.string().max(500)).max(5).default([]),
});

export const createEmergencyTicketSchema = z.object({
  type: z.literal('EMERGENCY_INCIDENT'),
  idempotencyKey: z.string().min(8).max(128),
  requestCode: z.enum([
    'FIRE_SMOKE',
    'MEDICAL_EMERGENCY',
    'SAFETY_SECURITY',
    'WATER_FLOODING',
    'ELECTRICAL_HAZARD',
    'OTHER_EMERGENCY',
  ]),
  title: z.string().min(2).max(140),
  description: z.string().max(1000).optional(),
  confirmed: z.literal(true),
});

export const createTicketSchema = z.discriminatedUnion('type', [
  createDiningTicketSchema,
  createServiceTicketSchema,
  createMaintenanceTicketSchema,
  createEmergencyTicketSchema,
]);

export const ratingSchema = z.object({
  value: z.number().int().min(1).max(5),
  comment: z.string().max(500).optional(),
});

export const createMessageSchema = z.object({
  body: z.string().trim().min(1).max(2000),
  idempotencyKey: z.string().min(8).max(128).optional(),
});

export const devSimulateStatusSchema = z.object({
  status: z.enum(TICKET_STATUSES),
  staffName: z.string().max(100).optional(),
  milestone: z.string().max(120).optional(),
});
