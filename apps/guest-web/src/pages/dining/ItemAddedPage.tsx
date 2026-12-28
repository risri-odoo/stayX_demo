import { useMemo } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { CheckCircle2, ShoppingBag } from 'lucide-react';
import { AppShell } from '../../components/AppShell';
import { TopHeader } from '../../components/TopHeader';
import { api } from '../../services/api';
import { useCart, type LastAddedSummary } from '../../store/CartContext';
import { useSession } from '../../store/SessionContext';
import type { MenuCategoryDto, MenuItemDto } from '../../types';

export function ItemAddedPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { t, i18n } = useTranslation();
  const { bootstrap } = useSession();
  const { items, itemCount, subtotal, lastAdded, addItem, diningFilterSearch } = useCart();
  const symbol = bootstrap?.hotel.currencySymbol || '₹';

  const state = location.state as {
    added?: LastAddedSummary;
    returnSearch?: string;
  } | null;

  const added = state?.added || lastAdded;
  const returnSearch = state?.returnSearch ?? diningFilterSearch ?? '';
  const diningBackUrl = returnSearch ? `/dining?${returnSearch.replace(/^\?/, '')}` : '/dining';

  const { data } = useQuery({
    queryKey: ['menu', i18n.language],
    queryFn: () =>
      api.get<{ categories: MenuCategoryDto[]; items: MenuItemDto[] }>(
        `/guest/menu?lang=${encodeURIComponent(i18n.language)}`,
      ),
  });

  // Recommend other available items NOT already in the cart
  const recommendations = useMemo(() => {
    const inCartIds = new Set(items.map((i) => i.menuItem.id));
    return (data?.items ?? []).filter((m) => !inCartIds.has(m.id));
  }, [data?.items, items]);

  const handleContinueOrdering = () => {
    navigate(diningBackUrl, { replace: true });
  };

  return (
    <AppShell>
      <TopHeader
        title={t('dining.title')}
        onBack={handleContinueOrdering}
      />

      <main className="flex-1 min-h-0 overflow-y-auto px-4 py-4 space-y-5">
        {/* Added Item Confirmation Banner */}
        <section
          data-testid="item-added-banner"
          className="rounded-2xl bg-stayx-successSoft border border-stayx-success/20 p-4"
        >
          <div className="flex items-center gap-2 text-stayx-success">
            <CheckCircle2 className="w-5 h-5 shrink-0" />
            <h2 className="text-[16px] font-bold">{t('dining.itemAddedTitle')}</h2>
          </div>
          <p className="mt-1 text-[12.5px] text-stayx-text/80">
            {t('dining.itemAddedSubtitle')}
          </p>

          {added && (
            <div className="mt-3.5 rounded-xl bg-white border border-stayx-border p-3 flex items-center gap-3 shadow-card">
              <div className="w-16 h-16 rounded-lg bg-stayx-surface overflow-hidden shrink-0">
                {added.item.imageUrl && (
                  <img
                    src={added.item.imageUrl}
                    alt={added.item.name}
                    className="w-full h-full object-cover"
                  />
                )}
              </div>
              <div className="flex-1 min-w-0">
                <div className="text-[14.5px] font-bold text-stayx-text truncate">
                  {added.item.name}
                </div>
                <div className="text-[12px] text-stayx-muted mt-0.5">
                  Qty {added.quantity} · {added.spiceLevel} · {added.portion}
                </div>
                {added.specialInstructions && (
                  <div className="text-[11px] text-stayx-muted italic truncate mt-0.5">
                    "{added.specialInstructions}"
                  </div>
                )}
              </div>
              <div className="text-[14.5px] font-bold text-stayx-navy shrink-0">
                {symbol}
                {added.addedTotal.toLocaleString('en-IN')}
              </div>
            </div>
          )}

          {/* Current Cart Totals */}
          <div className="mt-3 pt-3 border-t border-stayx-success/20 flex items-center justify-between text-[13px]">
            <span className="inline-flex items-center gap-1.5 font-semibold text-stayx-text">
              <ShoppingBag className="w-4 h-4 text-stayx-navy" />
              {t('dining.currentCart')}: {itemCount}{' '}
              {itemCount === 1 ? t('common.item') : t('common.items')}
            </span>
            <span
              data-testid="added-screen-cart-total"
              className="text-[15px] font-bold text-stayx-navy"
            >
              {symbol}
              {subtotal.toLocaleString('en-IN')}
            </span>
          </div>
        </section>

        {/* You might also like */}
        {recommendations.length > 0 && (
          <section data-testid="recommendations-section">
            <h3 className="text-[15px] font-bold text-stayx-text mb-3">
              {t('dining.youMightAlsoLike')}
            </h3>
            <div className="grid grid-cols-2 gap-3 items-stretch">
              {recommendations.map((rec) => (
                <div
                  key={rec.id}
                  data-testid={`rec-item-${rec.code}`}
                  className="rounded-2xl border border-stayx-border bg-white shadow-card overflow-hidden flex flex-col h-full"
                >
                  <div className="aspect-[4/3] w-full bg-stayx-surface overflow-hidden shrink-0">
                    {rec.imageUrl && (
                      <img
                        src={rec.imageUrl}
                        alt={rec.name}
                        className="w-full h-full object-cover"
                        loading="lazy"
                      />
                    )}
                  </div>
                  <div className="p-2.5 flex-1 flex flex-col gap-2">
                    <div className="text-[13px] font-bold text-stayx-text leading-snug line-clamp-2 min-h-[2.2rem]">
                      {rec.name}
                    </div>
                    <div className="mt-auto flex items-center justify-between gap-1">
                      <span className="text-[13px] font-bold text-stayx-text">
                        {symbol}
                        {rec.price}
                      </span>
                      <button
                        type="button"
                        data-testid={`rec-add-${rec.code}`}
                        onClick={() => addItem(rec)}
                        className="px-3 h-7 rounded-full border border-stayx-navy text-stayx-navy text-[11.5px] font-semibold hover:bg-stayx-navy hover:text-white active:scale-95 transition"
                      >
                        {t('dining.add')}
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}
      </main>

      {/* Two clear bottom actions */}
      <div className="shrink-0 bg-white border-t border-stayx-border px-4 py-3 grid grid-cols-2 gap-2.5 safe-bottom">
        <button
          type="button"
          data-testid="continue-ordering-btn"
          onClick={handleContinueOrdering}
          className="h-12 rounded-xl border border-stayx-navy bg-white text-stayx-navy text-[14px] font-semibold hover:bg-stayx-surface active:scale-[0.99] transition"
        >
          {t('dining.continueOrdering')}
        </button>
        <button
          type="button"
          data-testid="added-view-cart-btn"
          onClick={() => navigate('/dining/cart', { state: { returnSearch } })}
          className="h-12 rounded-xl bg-stayx-navy text-white text-[14px] font-semibold hover:bg-stayx-navySecondary active:scale-[0.99] transition"
        >
          {t('dining.viewCart')} ({itemCount})
        </button>
      </div>
    </AppShell>
  );
}
