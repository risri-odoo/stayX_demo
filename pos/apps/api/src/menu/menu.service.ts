import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import { menuItems } from '@stayx/database';
import { DRIZZLE, type Db } from '../database/database.module.js';
import { PROPERTY_DIRECTORY, type PropertyDirectory } from '../properties/properties.service.js';
import type { CreateMenuItemDto, ListMenuItemsDto, UpdateMenuItemDto } from './dto/menu-item.dto.js';

export type MenuItem = typeof menuItems.$inferSelect;

@Injectable()
export class MenuService {
  constructor(
    @Inject(DRIZZLE) private readonly db: Db,
    @Inject(PROPERTY_DIRECTORY) private readonly directory: PropertyDirectory,
  ) {}

  /** In the hotel's currency (AUDIT.md item 5). A different currencyCode is refused, not converted. */
  async create(dto: CreateMenuItemDto): Promise<MenuItem> {
    const property = await this.directory.find(dto.propertyId);
    if (!property) throw new NotFoundException('Unknown property');
    if (dto.currencyCode && dto.currencyCode.toUpperCase() !== property.currencyCode) {
      throw new BadRequestException(`Menu items for ${property.name} must be priced in ${property.currencyCode}, not ${dto.currencyCode.toUpperCase()}`);
    }
    const [item] = await this.db
      .insert(menuItems)
      .values({
        propertyId: dto.propertyId,
        category: dto.category,
        name: dto.name,
        description: dto.description,
        price: dto.price,
        currencyCode: property.currencyCode,
        ...pricesFor(property.currencyCode, dto.price),
        isAvailable: dto.isAvailable ?? true,
        sortOrder: dto.sortOrder ?? 0,
      })
      .returning();
    return item!;
  }

  async list(dto: ListMenuItemsDto): Promise<MenuItem[]> {
    const conditions = [eq(menuItems.propertyId, dto.propertyId)];
    if (dto.availableOnly === 'true') conditions.push(eq(menuItems.isAvailable, true));

    return this.db
      .select()
      .from(menuItems)
      .where(and(...conditions))
      .orderBy(asc(menuItems.category), asc(menuItems.sortOrder), asc(menuItems.name));
  }

  async update(id: string, propertyId: string, dto: UpdateMenuItemDto): Promise<MenuItem> {
    const [item] = await this.db
      .update(menuItems)
      .set({
        name: dto.name,
        price: dto.price,
        // Keep the per-currency price of the hotel's current currency in step (demo INR/USD switch).
        priceInr: dto.price === undefined ? undefined : sql`case when ${menuItems.currencyCode} = 'INR' then ${dto.price}::numeric else ${menuItems.priceInr} end`,
        priceUsd: dto.price === undefined ? undefined : sql`case when ${menuItems.currencyCode} = 'USD' then ${dto.price}::numeric else ${menuItems.priceUsd} end`,
        category: dto.category,
        description: dto.description,
        isAvailable: dto.isAvailable,
        sortOrder: dto.sortOrder,
        updatedAt: new Date(),
      })
      .where(and(eq(menuItems.id, id), eq(menuItems.propertyId, propertyId)))
      .returning();
    if (!item) throw new NotFoundException(`Menu item ${id} not found`);
    return item;
  }

  /** Menu item ids by shared code, for linking guest-app order lines. */
  async idsByCode(propertyId: string, codes: string[]): Promise<Map<string, string>> {
    const wanted = [...new Set(codes.filter(Boolean))];
    if (wanted.length === 0) return new Map();
    const rows = await this.db
      .select({ id: menuItems.id, code: menuItems.code })
      .from(menuItems)
      .where(and(eq(menuItems.propertyId, propertyId), inArray(menuItems.code, wanted)));
    return new Map(rows.map((r) => [r.code!, r.id]));
  }

  /** Load the given menu items for one property (used by order pricing). */
  async findByIds(ids: string[], propertyId: string, db: Db = this.db): Promise<MenuItem[]> {
    if (ids.length === 0) return [];
    return db
      .select()
      .from(menuItems)
      .where(and(inArray(menuItems.id, ids), eq(menuItems.propertyId, propertyId)));
  }
}

/** The per-currency price column matching the hotel's currency, if it is one of the demo pair. */
export function pricesFor(currencyCode: string, price: string | number): { priceInr?: string; priceUsd?: string } {
  const value = String(price);
  if (currencyCode === 'INR') return { priceInr: value };
  if (currencyCode === 'USD') return { priceUsd: value };
  return {};
}
