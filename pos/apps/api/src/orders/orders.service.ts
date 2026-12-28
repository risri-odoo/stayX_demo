import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { and, asc, desc, eq } from 'drizzle-orm';
import { haipPostOutbox, orderItems, orders } from '@stayx/database';
import { DRIZZLE, type Db } from '../database/database.module.js';
import { MenuService } from '../menu/menu.service.js';
import { OrderEventsService } from '../events/order-events.service.js';
import { vendorTxnIdFor } from '../haip/charge-mapper.js';
import { HaipQueue } from '../haip/haip-queue.service.js';
import { STAY_LOOKUP, type StayLookup } from '../haip/stay-lookup.js';
import { canTransition, type OrderStatus } from './order-status.js';
import { resolveStayBinding, type StayBinding } from './stay-binding.js';
import { generateOrderNumber, orderCharges, postsToFolio, priceOrder } from './order-pricing.js';
import type { CreateOrderDto, ListOrdersDto } from './dto/order.dto.js';
import type { AuthPrincipal } from '../auth/token-verifier.js';
import { PROPERTY_DIRECTORY, type PropertyDirectory, type PropertyRecord } from '../properties/properties.service.js';
import { Decimal } from 'decimal.js';
import { GuestChannelNotifier } from '../guest-channel/guest-channel-notifier.js';
import type { CreateGuestOrderDto } from '../guest-channel/dto/guest-order.dto.js';

export type Order = typeof orders.$inferSelect;
export type OrderItem = typeof orderItems.$inferSelect;
export type OrderWithItems = Order & { items: OrderItem[] };

const ORDER_NUMBER_UNIQUE = 'orders_property_order_number_unique';
const EXTERNAL_REF_UNIQUE = 'orders_property_source_external_ref_unique';
const GUEST_CHANNEL = 'guest_channel';
/** Shown as Placed by on the POS and kitchen screens. */
export const GUEST_CHANNEL_PLACED_BY = 'StayX guest app';
const MAX_ORDER_NUMBER_ATTEMPTS = 3;
/** orders.placed_by is varchar(100); usernames can be longer. */
const PLACED_BY_MAX = 100;

/** True when a (possibly Drizzle-wrapped) postgres error is a unique violation on `constraint`. */
function isUniqueViolation(error: unknown, constraint: string): boolean {
  for (let e: any = error; e; e = e.cause) {
    if (e.code === '23505' && e.constraint_name === constraint) return true;
  }
  return false;
}

@Injectable()
export class OrdersService {
  private readonly logger = new Logger(OrdersService.name);

  constructor(
    @Inject(DRIZZLE) private readonly db: Db,
    private readonly menuService: MenuService,
    private readonly orderEvents: OrderEventsService,
    private readonly haipQueue: HaipQueue,
    @Inject(STAY_LOOKUP) private readonly stayLookup: StayLookup,
    @Inject(PROPERTY_DIRECTORY) private readonly directory: PropertyDirectory,
    @Optional() private readonly guestNotifier?: GuestChannelNotifier,
  ) {}

  /**
   * @param caller the signed-in staff member. When auth is on, placedBy comes from
   *   their token and any placedBy in the body is ignored (INTEGRATION_DESIGN.md §8.1).
   */
  async create(dto: CreateOrderDto, caller?: AuthPrincipal): Promise<OrderWithItems> {
    const placedBy = caller ? caller.username.slice(0, PLACED_BY_MAX) : dto.placedBy;
    // Which stay the order is for, checked with HAIP before anything is written.
    const binding = await resolveStayBinding(this.stayLookup, dto);
    const property = await this.directory.find(dto.propertyId);
    if (!property) throw new NotFoundException('Unknown property');

    // A random 4-char suffix can collide within a day; the unique index catches
    // it and we retry the whole transaction with a fresh number.
    let order: OrderWithItems;
    for (let attempt = 1; ; attempt++) {
      try {
        order = await this.insertOrder(dto, placedBy, binding, generateOrderNumber(), property);
        break;
      } catch (error) {
        if (attempt < MAX_ORDER_NUMBER_ATTEMPTS && isUniqueViolation(error, ORDER_NUMBER_UNIQUE)) continue;
        throw error;
      }
    }
    // Emit only after the transaction has committed; rolled-back attempts emit nothing.
    this.orderEvents.emitOrderCreated(order);
    return order;
  }

  /**
   * An order from the StayX guest app (INTEGRATION_DESIGN.md §10). Idempotent on StayX's
   * transactionId: the same transactionId returns the order already placed (created: false).
   * Unit prices are StayX's server-computed ones (portion and add-ons included); the stay is
   * re-checked with HAIP like a staff order, with the guest the guest app signed in.
   */
  async createFromGuestChannel(dto: CreateGuestOrderDto): Promise<{ order: OrderWithItems; created: boolean }> {
    const existing = await this.findByExternalRef(dto.propertyId, dto.transactionId);
    if (existing) return { order: existing, created: false };

    const property = await this.directory.find(dto.propertyId);
    if (!property) throw new NotFoundException('Unknown property');
    const currencyCode = dto.currencyCode.toUpperCase();
    if (currencyCode !== property.currencyCode) {
      throw new BadRequestException(`The guest app priced this order in ${currencyCode}, but ${property.name} uses ${property.currencyCode}.`);
    }
    const lines = dto.items.map((item) => {
      const unit = new Decimal(item.unitPrice);
      if (unit.isNegative() || unit.decimalPlaces() > 2) throw new BadRequestException(`Bad unit price for ${item.code}`);
      return { ...item, unit, lineTotal: unit.mul(item.quantity) };
    });
    const subtotal = lines.reduce((sum, l) => sum.add(l.lineTotal), new Decimal(0));
    if (!subtotal.eq(new Decimal(dto.subtotal))) {
      throw new BadRequestException(`subtotal ${dto.subtotal} does not match the lines (${subtotal.toFixed(2)})`);
    }
    const binding = await resolveStayBinding(this.stayLookup, {
      propertyId: dto.propertyId,
      roomNumber: dto.roomNumber,
      reservationId: dto.reservationId,
      confirmedGuestName: dto.guestName,
    });

    // Lines are linked to the POS menu item with the same shared code (menu/demo-menu.json);
    // an unknown code is still accepted, as a free-text line.
    const byCode = await this.menuService.idsByCode(dto.propertyId, dto.items.map((i) => i.code));

    let order: OrderWithItems | undefined;
    for (let attempt = 1; !order; attempt++) {
      try {
        order = await this.db.transaction(async (tx) => {
          const [row] = await tx
            .insert(orders)
            .values({
              propertyId: dto.propertyId,
              orderNumber: generateOrderNumber(),
              roomNumber: dto.roomNumber.trim(),
              status: 'placed',
              subtotal: subtotal.toFixed(2),
              currencyCode,
              notes: dto.notes,
              placedBy: GUEST_CHANNEL_PLACED_BY,
              ...orderCharges(subtotal, property),
              source: GUEST_CHANNEL,
              externalRef: dto.transactionId,
              externalRequestRef: dto.requestReference,
              paymentMethod: dto.paymentMethod,
              ...binding,
            })
            .returning();
          const items = await tx
            .insert(orderItems)
            .values(
              lines.map((l) => ({
                propertyId: dto.propertyId,
                orderId: row!.id,
                menuItemId: byCode.get(l.code) ?? null,
                name: l.name,
                unitPrice: l.unit.toFixed(2),
                quantity: l.quantity,
                lineTotal: l.lineTotal.toFixed(2),
                notes: l.notes,
              })),
            )
            .returning();
          return { ...row!, items };
        });
      } catch (error) {
        if (isUniqueViolation(error, EXTERNAL_REF_UNIQUE)) {
          // Sent twice at the same moment: the other request won.
          const winner = await this.findByExternalRef(dto.propertyId, dto.transactionId);
          if (winner) return { order: winner, created: false };
        }
        if (attempt < MAX_ORDER_NUMBER_ATTEMPTS && isUniqueViolation(error, ORDER_NUMBER_UNIQUE)) continue;
        throw error;
      }
    }
    this.orderEvents.emitOrderCreated(order);
    return { order, created: true };
  }

  /** The guest cancelled in the guest app: allowed only while the kitchen hasn't accepted it. */
  async cancelFromGuestChannel(propertyId: string, transactionId: string): Promise<Order> {
    const order = await this.findByExternalRef(propertyId, transactionId);
    if (!order) throw new NotFoundException('Order not found');
    if (order.status === 'cancelled') return order;
    if (order.status !== 'placed') {
      throw new ConflictException('The kitchen has already accepted this order; it can no longer be cancelled from the guest app.');
    }
    return this.updateStatus(order.id, propertyId, 'cancelled');
  }

  async findByExternalRef(propertyId: string, transactionId: string): Promise<OrderWithItems | null> {
    const [row] = await this.db
      .select()
      .from(orders)
      .where(and(eq(orders.propertyId, propertyId), eq(orders.source, GUEST_CHANNEL), eq(orders.externalRef, transactionId)))
      .limit(1);
    if (!row) return null;
    return this.findById(row.id, propertyId);
  }

  private insertOrder(
    dto: CreateOrderDto,
    placedBy: string | undefined,
    binding: StayBinding,
    orderNumber: string,
    property: Pick<PropertyRecord, 'name' | 'currencyCode' | 'gstRatePercent' | 'serviceChargePercent'>,
  ): Promise<OrderWithItems> {
    return this.db.transaction(async (tx) => {
      const ids = [...new Set(dto.items.map((i) => i.menuItemId))];
      const menu = await this.menuService.findByIds(ids, dto.propertyId, tx as unknown as Db);
      // Prices come from the menu rows only — never from the client.
      const priced = priceOrder(new Map(menu.map((m) => [m.id, m])), dto.items);
      // An item priced in another currency (e.g. from before Step 5) never reaches a folio.
      if (priced.currencyCode !== property.currencyCode) {
        throw new BadRequestException(
          `These menu items are priced in ${priced.currencyCode}, but ${property.name} uses ${property.currencyCode}. Ask a manager to fix the menu.`,
        );
      }

      const [order] = await tx
        .insert(orders)
        .values({
          propertyId: dto.propertyId,
          orderNumber,
          roomNumber: dto.roomNumber,
          status: 'placed',
          subtotal: priced.subtotal,
          currencyCode: priced.currencyCode,
          notes: dto.notes,
          placedBy,
          ...orderCharges(priced.subtotal, property),
          ...binding,
        })
        .returning();

      const items = await tx
        .insert(orderItems)
        .values(
          priced.lines.map((line) => ({
            propertyId: dto.propertyId,
            orderId: order!.id,
            menuItemId: line.menuItemId,
            name: line.name,
            unitPrice: line.unitPrice,
            quantity: line.quantity,
            lineTotal: line.lineTotal,
            notes: line.notes,
          })),
        )
        .returning();

      return { ...order!, items };
    });
  }

  async list(dto: ListOrdersDto): Promise<Order[]> {
    const conditions = [eq(orders.propertyId, dto.propertyId)];
    if (dto.status) conditions.push(eq(orders.status, dto.status));

    return this.db
      .select()
      .from(orders)
      .where(and(...conditions))
      .orderBy(desc(orders.createdAt));
  }

  async findById(id: string, propertyId: string): Promise<OrderWithItems> {
    const [order] = await this.db
      .select()
      .from(orders)
      .where(and(eq(orders.id, id), eq(orders.propertyId, propertyId)));
    if (!order) throw new NotFoundException(`Order ${id} not found`);

    const items = await this.db
      .select()
      .from(orderItems)
      .where(and(eq(orderItems.orderId, id), eq(orderItems.propertyId, propertyId)))
      .orderBy(asc(orderItems.createdAt));

    return { ...order, items };
  }

  async updateStatus(id: string, propertyId: string, status: OrderStatus): Promise<Order> {
    // Which payment methods this hotel posts to the folio (Step 5). Read before the transaction.
    const hotel = status === 'delivered' ? await this.directory.find(propertyId) : null;
    const updated = await this.db.transaction(async (tx) => {
      const [current] = await tx
        .select({ status: orders.status })
        .from(orders)
        .where(and(eq(orders.id, id), eq(orders.propertyId, propertyId)));
      if (!current) throw new NotFoundException(`Order ${id} not found`);

      if (!canTransition(current.status, status)) {
        throw new BadRequestException(`Cannot move order from ${current.status} to ${status}`);
      }

      const now = new Date();
      // Optimistic concurrency: the WHERE also pins the status we validated
      // against, so a concurrent change makes this match zero rows → 409.
      const [row] = await tx
        .update(orders)
        .set({
          status,
          updatedAt: now,
          ...(status === 'delivered' ? { deliveredAt: now } : {}),
          ...(status === 'cancelled' ? { cancelledAt: now } : {}),
        })
        .where(and(eq(orders.id, id), eq(orders.propertyId, propertyId), eq(orders.status, current.status)))
        .returning();
      if (!row) {
        throw new ConflictException(`Order ${id} was modified concurrently; reload and retry`);
      }

      // Delivered: record the HAIP folio post in the SAME transaction, so a
      // delivered order can never exist without its outbox row. The vendorTxnId
      // is deterministic and the unique index makes a repeat a no-op.
      let outboxId: string | undefined;
      // Pay at delivery (or any method the hotel doesn't post) never reaches the folio.
      if (status === 'delivered' && postsToFolio(row.paymentMethod, hotel)) {
        const [outbox] = await tx
          .insert(haipPostOutbox)
          .values({
            propertyId,
            orderId: row.id,
            vendorTxnId: vendorTxnIdFor(row.id),
            // The stay staff confirmed, if any; the worker re-checks it before posting.
            haipReservationId: row.haipReservationId ?? null,
            haipFolioId: row.haipFolioId ?? null,
          })
          .onConflictDoNothing({ target: [haipPostOutbox.propertyId, haipPostOutbox.vendorTxnId] })
          .returning({ id: haipPostOutbox.id });
        outboxId = outbox?.id;
      }

      return { row, outboxId };
    });

    // Committed. Queueing is best effort and not awaited, so a Redis outage
    // never slows or fails the request; the sweeper picks up anything missed.
    if (updated.outboxId) {
      const outboxId = updated.outboxId;
      this.haipQueue.enqueue(outboxId).catch((error: unknown) => {
        this.logger.warn(`Could not queue HAIP post ${outboxId} (sweeper will retry): ${(error as Error)?.message ?? error}`);
      });
    }
    // Tell the kitchen display.
    this.orderEvents.emitOrderStatusChanged(updated.row);
    this.guestNotifier?.statusChanged(updated.row);
    return updated.row;
  }
}
