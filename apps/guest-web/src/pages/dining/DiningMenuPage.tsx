import { useEffect, useMemo } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { ArrowRight, Search, ShoppingBag, X } from 'lucide-react';
import { AppShell } from '../../components/AppShell';
import { TopHeader } from '../../components/TopHeader';
import { api } from '../../services/api';
import { useCart } from '../../store/CartContext';
import { useSession } from '../../store/SessionContext';
import type { MenuCategoryDto, MenuItemDto } from '../../types';

const MEAL_FILTERS = ['ALL', 'BREAKFAST', 'LUNCH', 'DINNER'] as const;

export function DiningMenuPage() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const { t, i18n } = useTranslation();
  const { bootstrap } = useSession();
  const { addItem, itemCount, subtotal, setDiningFilterSearch } = useCart();
  const symbol = bootstrap?.hotel.currencySymbol || '₹';

  // Filters live in URL query params so navigation back & browser Back preserve them
  const mealFilter = (params.get('meal') || 'ALL').toUpperCase();
  const categoryFilter = (params.get('category') || 'ALL').toUpperCase();
  const search = params.get('q') || '';

  const updateFilter = (next: { meal?: string; category?: string; q?: string }) => {
    const merged = new URLSearchParams(params);
    if (next.meal !== undefined) {
      if (next.meal === 'ALL') merged.delete('meal');
      else merged.set('meal', next.meal);
    }
    if (next.category !== undefined) {
      if (next.category === 'ALL') merged.delete('category');
      else merged.set('category', next.category);
    }
    if (next.q !== undefined) {
      if (!next.q) merged.delete('q');
      else merged.set('q', next.q);
    }
    setParams(merged, { replace: true });
  };

  useEffect(() => {
    setDiningFilterSearch(params.toString());
  }, [params, setDiningFilterSearch]);

  const { data, isLoading } = useQuery({
    queryKey: ['menu', i18n.language],
    queryFn: () =>
      api.get<{ categories: MenuCategoryDto[]; items: MenuItemDto[] }>(
        `/guest/menu?lang=${encodeURIComponent(i18n.language)}`,
      ),
  });

  // Pure data-driven dynamic filtering from each item's mealTypes, categoryCode, and search text
  const filteredItems = useMemo(() => {
    const items = data?.items ?? [];
    const q = search.trim().toLowerCase();
    return items.filter((item) => {
      if (mealFilter !== 'ALL') {
        const meals = (item.mealTypes || []).map((m) => m.toUpperCase());
        if (!meals.includes(mealFilter)) {
          return false;
        }
      }
      if (categoryFilter !== 'ALL' && item.categoryCode.toUpperCase() !== categoryFilter) {
        return false;
      }
      if (q) {
        const hay = `${item.name} ${item.description}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [data?.items, mealFilter, categoryFilter, search]);

  const resetFilters = () => {
    setParams({}, { replace: true });
  };

  const handleQuickAdd = (item: MenuItemDto) => {
    const added = addItem(item);
    navigate('/dining/added', {
      state: { added, returnSearch: params.toString() },
    });
  };

  return (
    <AppShell>
      <TopHeader title={t('dining.title')} backTo="/home" />

      <main className="flex-1 min-h-0 overflow-y-auto px-4 pt-2 pb-5">
        <p className="text-[12.5px] text-stayx-muted">{t('dining.subtitle')}</p>

        {/* Search input */}
        <div className="mt-3 relative">
          <Search className="w-4 h-4 text-stayx-muted absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={search}
            onChange={(e) => updateFilter({ q: e.target.value })}
            placeholder={t('dining.searchPlaceholder')}
            data-testid="dining-search"
            className="w-full h-11 pl-10 pr-9 rounded-xl bg-stayx-surface border border-stayx-border text-[14px] text-stayx-text placeholder:text-stayx-muted outline-none focus:border-stayx-navy focus:bg-white transition"
          />
          {search && (
            <button
              type="button"
              onClick={() => updateFilter({ q: '' })}
              aria-label="Clear search"
              className="absolute right-3 top-1/2 -translate-y-1/2 text-stayx-muted"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Meal filter pills */}
        <div className="mt-3 flex items-center gap-2 overflow-x-auto no-scrollbar">
          {MEAL_FILTERS.map((meal) => {
            const active = mealFilter === meal;
            return (
              <button
                key={meal}
                type="button"
                data-testid={`meal-filter-${meal}`}
                onClick={() => updateFilter({ meal })}
                className={`shrink-0 px-3.5 py-1.5 rounded-full text-[12px] font-semibold border transition ${
                  active
                    ? 'bg-stayx-navy text-white border-stayx-navy'
                    : 'bg-white text-stayx-text border-stayx-border hover:bg-stayx-surface'
                }`}
              >
                {t(`dining.meals.${meal}`)}
              </button>
            );
          })}
        </div>

        {/* Category filter pills */}
        <div className="mt-2 flex items-center gap-2 overflow-x-auto no-scrollbar">
          <button
            type="button"
            data-testid="category-filter-ALL"
            onClick={() => updateFilter({ category: 'ALL' })}
            className={`shrink-0 px-3 py-1 rounded-full text-[12px] font-medium border transition ${
              categoryFilter === 'ALL'
                ? 'bg-stayx-navy text-white border-stayx-navy'
                : 'bg-white text-stayx-muted border-stayx-border'
            }`}
          >
            {t('dining.categories.ALL')}
          </button>
          {(data?.categories ?? []).map((cat) => {
            const active = categoryFilter === cat.code.toUpperCase();
            return (
              <button
                key={cat.id}
                type="button"
                data-testid={`category-filter-${cat.code}`}
                onClick={() => updateFilter({ category: cat.code })}
                className={`shrink-0 px-3 py-1 rounded-full text-[12px] font-medium border transition ${
                  active
                    ? 'bg-stayx-navy text-white border-stayx-navy'
                    : 'bg-white text-stayx-muted border-stayx-border'
                }`}
              >
                {cat.name}
              </button>
            );
          })}
        </div>

        {/* Menu list */}
        <div className="mt-4 space-y-3">
          {isLoading ? (
            <p className="py-12 text-center text-sm text-stayx-muted">{t('common.loading')}</p>
          ) : filteredItems.length === 0 ? (
            <div data-testid="dining-empty-state" className="py-16 text-center">
              <p className="text-[15px] font-semibold text-stayx-text">{t('dining.noResults')}</p>
              <button
                type="button"
                data-testid="reset-filters-btn"
                onClick={resetFilters}
                className="mt-4 px-5 h-10 rounded-full border border-stayx-navy text-[13px] font-semibold text-stayx-navy hover:bg-stayx-surface transition"
              >
                {t('common.resetFilters')}
              </button>
            </div>
          ) : (
            filteredItems.map((item) => (
              <div
                key={item.id}
                data-testid={`menu-item-${item.code}`}
                onClick={() =>
                  navigate(`/dining/item/${item.id}`, {
                    state: { item, returnSearch: params.toString() },
                  })
                }
                className="rounded-2xl border border-stayx-border bg-white p-2.5 shadow-card flex items-center gap-3 cursor-pointer active:scale-[0.99] transition"
              >
                <div className="w-20 h-20 rounded-xl bg-stayx-surface overflow-hidden shrink-0">
                  {item.imageUrl ? (
                    <img
                      src={item.imageUrl}
                      alt={item.name}
                      className="w-full h-full object-cover"
                      loading="lazy"
                    />
                  ) : null}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span
                      className={`w-2.5 h-2.5 rounded-sm border shrink-0 flex items-center justify-center ${
                        item.isVegetarian ? 'border-emerald-600' : 'border-red-600'
                      }`}
                    >
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${
                          item.isVegetarian ? 'bg-emerald-600' : 'bg-red-600'
                        }`}
                      />
                    </span>
                    <h3 className="text-[14.5px] font-bold text-stayx-text truncate">
                      {item.name}
                    </h3>
                  </div>
                  <p className="mt-0.5 text-[12px] text-stayx-muted line-clamp-2 leading-snug">
                    {item.description}
                  </p>
                  <div className="mt-1.5 text-[13px] font-bold text-stayx-text">
                    {symbol}
                    {item.price}
                    {item.isBestseller && (
                      <span className="ml-1.5 text-[11px] font-semibold text-amber-700">
                        · {t('dining.bestseller')}
                      </span>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  data-testid={`add-btn-${item.code}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    handleQuickAdd(item);
                  }}
                  className="shrink-0 px-3.5 h-8 rounded-full border border-stayx-border bg-white text-[12.5px] font-semibold text-stayx-text hover:bg-stayx-navy hover:text-white hover:border-stayx-navy active:scale-95 transition"
                >
                  {t('dining.add')}
                </button>
              </div>
            ))
          )}
        </div>
      </main>

      {/* Always-visible Sticky Cart Summary Bar pinned inside viewport */}
      {itemCount > 0 && (
        <div className="shrink-0 z-30 px-4 py-3 bg-white border-t border-stayx-border shadow-nav safe-bottom">
          <button
            type="button"
            data-testid="sticky-view-cart-btn"
            onClick={() => navigate('/dining/cart', { state: { returnSearch: params.toString() } })}
            className="w-full h-12 rounded-xl bg-stayx-navy text-white px-4 flex items-center justify-between text-[14px] font-semibold shadow-md active:scale-[0.99] transition"
          >
            <span className="inline-flex items-center gap-2">
              <ShoppingBag className="w-4 h-4 shrink-0" />
              <span>
                {itemCount} {itemCount === 1 ? t('common.item') : t('common.items')} · {symbol}
                {subtotal.toLocaleString('en-IN')}
              </span>
            </span>
            <span className="inline-flex items-center gap-1">
              {t('dining.viewCart')}
              <ArrowRight className="w-4 h-4" />
            </span>
          </button>
        </div>
      )}
    </AppShell>
  );
}
