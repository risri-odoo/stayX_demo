import { pickLocalized } from '@stayx/shared';
import { prisma } from '../database/prisma.js';

export class CatalogService {
  async getMenu(hotelId: string, lang: string, mealType?: string, categoryCode?: string, search?: string) {
    const categories = await prisma.menuCategory.findMany({
      where: { hotelId, isActive: true },
      orderBy: { sortOrder: 'asc' },
    });

    const items = await prisma.menuItem.findMany({
      where: { hotelId, isAvailable: true },
      include: {
        category: true,
        addOns: { where: { isAvailable: true } },
      },
      orderBy: { sortOrder: 'asc' },
    });

    const normalizedMeal = mealType?.toUpperCase();
    const normalizedSearch = search?.trim().toLowerCase();

    const filtered = items.filter((item) => {
      if (categoryCode && categoryCode !== 'ALL' && item.category.code !== categoryCode) {
        return false;
      }
      if (normalizedMeal && normalizedMeal !== 'ALL') {
        const meals = ((item.mealTypes as string[]) || []).map((m) => m.toUpperCase());
        if (!meals.includes(normalizedMeal)) {
          return false;
        }
      }
      if (normalizedSearch) {
        const t = item.translations as Record<string, { name?: string; description?: string }> | null;
        const localizedName = t?.[lang]?.name || '';
        const localizedDesc = t?.[lang]?.description || '';
        const haystack = `${item.name} ${item.description} ${localizedName} ${localizedDesc}`.toLowerCase();
        if (!haystack.includes(normalizedSearch)) return false;
      }
      return true;
    });

    return {
      categories: categories.map((c) => ({
        id: c.id,
        code: c.code,
        name: pickLocalized(c.translations as Record<string, string>, c.name, lang),
      })),
      items: filtered.map((item) => {
        const t = (item.translations as Record<string, { name?: string; description?: string }> | null) ?? {};
        const name = t[lang]?.name || t.en?.name || item.name;
        const description = t[lang]?.description || t.en?.description || item.description;
        return {
          id: item.id,
          code: item.code,
          categoryId: item.categoryId,
          categoryCode: item.category.code,
          categoryName: pickLocalized(
            item.category.translations as Record<string, string>,
            item.category.name,
            lang,
          ),
          name,
          description,
          price: Number(item.price),
          currency: item.currency,
          mealTypes: item.mealTypes as string[],
          imageUrl: item.imageUrl,
          isVegetarian: item.isVegetarian,
          isBestseller: item.isBestseller,
          servingInfo: item.servingInfo,
          prepTimeLabel: item.prepTimeLabel,
          prepTimeMinutes: item.prepTimeMinutes,
          allergens: item.allergens,
          spiceLevels: item.spiceLevels as string[],
          portions: item.portions as Array<{ label: string; delta: number }>,
          addOns: item.addOns.map((a) => ({
            id: a.id,
            code: a.code,
            name: pickLocalized(a.translations as Record<string, string>, a.name, lang),
            priceDelta: Number(a.priceDelta),
          })),
        };
      }),
    };
  }

  async getServices(hotelId: string, lang: string, department?: string) {
    const categories = await prisma.serviceCategory.findMany({
      where: {
        hotelId,
        isActive: true,
        ...(department ? { department: department.toUpperCase() } : {}),
      },
      orderBy: { sortOrder: 'asc' },
      include: {
        items: {
          where: { isAvailable: true },
          orderBy: { sortOrder: 'asc' },
        },
      },
    });

    return {
      categories: categories.map((c) => {
        const ct = (c.translations as Record<string, { name?: string; description?: string }> | null) ?? {};
        return {
          id: c.id,
          department: c.department,
          code: c.code,
          name: ct[lang]?.name || ct.en?.name || c.name,
          description: ct[lang]?.description || ct.en?.description || c.description,
          items: c.items.map((item) => {
            const it =
              (item.translations as Record<string, { name?: string; description?: string }> | null) ?? {};
            return {
              id: item.id,
              code: item.code,
              department: item.department,
              name: it[lang]?.name || it.en?.name || item.name,
              description: it[lang]?.description || it.en?.description || item.description,
              imageUrl: item.imageUrl,
              isAvailable: item.isAvailable,
              billable: item.billable,
              unitPrice: Number(item.unitPrice),
              maxQuantity: item.maxQuantity,
            };
          }),
        };
      }),
    };
  }
}

export const catalogService = new CatalogService();
