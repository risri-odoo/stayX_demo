import { useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Minus, Plus } from 'lucide-react';
import { AppShell } from '../../components/AppShell';
import { TopHeader } from '../../components/TopHeader';
import { api } from '../../services/api';
import { useCart } from '../../store/CartContext';
import { useSession } from '../../store/SessionContext';
import type { MenuItemDto } from '../../types';

export function FoodItemDetailPage() {
  const { id } = useParams<{ id: string }>();
  const location = useLocation();
  const navigate = useNavigate();
  const { t, i18n } = useTranslation();
  const { bootstrap } = useSession();
  const { addItem, diningFilterSearch } = useCart();
  const symbol = bootstrap?.hotel.currencySymbol || '₹';

  const navState = location.state as {
    item?: MenuItemDto;
    returnSearch?: string;
  } | null;

  const stateItem = navState?.item;
  const returnSearch = navState?.returnSearch ?? diningFilterSearch ?? '';
  const diningBackUrl = returnSearch ? `/dining?${returnSearch.replace(/^\?/, '')}` : '/dining';

  const { data: fetchedMenu } = useQuery({
    queryKey: ['menu', i18n.language],
    queryFn: () =>
      api.get<{ items: MenuItemDto[] }>(`/guest/menu?lang=${encodeURIComponent(i18n.language)}`),
    enabled: !stateItem,
  });

  const item = stateItem || fetchedMenu?.items.find((i) => i.id === id);

  const [spiceLevel, setSpiceLevel] = useState(item?.spiceLevels?.[1] || 'Medium');
  const [portion, setPortion] = useState(item?.portions?.[0]?.label || 'Regular');
  const [notes, setNotes] = useState('');
  const [qty, setQty] = useState(1);

  if (!item) {
    return (
      <AppShell>
        <TopHeader title={t('dining.title')} backTo={diningBackUrl} />
        <div className="flex-1 flex items-center justify-center text-sm text-stayx-muted">
          {t('common.loading')}
        </div>
      </AppShell>
    );
  }

  const portionDelta = item.portions?.find((p) => p.label === portion)?.delta ?? 0;
  const unitPrice = item.price + portionDelta;
  const totalPrice = unitPrice * qty;

  const handleAdd = () => {
    const added = addItem(item, {
      quantity: qty,
      spiceLevel,
      portion,
      portionDelta,
      specialInstructions: notes,
    });
    navigate('/dining/added', {
      state: { added, returnSearch },
      replace: true,
    });
  };

  return (
    <AppShell>
      <TopHeader title={t('dining.title')} backTo={diningBackUrl} />

      <main className="flex-1 min-h-0 overflow-y-auto px-4 pt-2 pb-6">
        <div className="aspect-[16/10] w-full rounded-2xl bg-stayx-surface overflow-hidden">
          {item.imageUrl && (
            <img src={item.imageUrl} alt={item.name} className="w-full h-full object-cover" />
          )}
        </div>

        <div className="mt-4 flex items-start justify-between gap-3">
          <h2 className="text-[20px] font-bold text-stayx-text">{item.name}</h2>
          <span className="text-[19px] font-bold text-stayx-text shrink-0">
            {symbol}
            {unitPrice}
          </span>
        </div>

        <p className="mt-1 text-[12px] text-stayx-muted">
          {item.isVegetarian ? t('dining.veg') : t('dining.nonVeg')}
          {item.servingInfo ? ` · ${item.servingInfo}` : ''}
          {item.prepTimeLabel ? ` · ${item.prepTimeLabel}` : ''}
        </p>

        <p className="mt-3 text-[13.5px] text-stayx-text leading-relaxed">{item.description}</p>
        {item.allergens && (
          <p className="mt-2 text-[12px] text-stayx-muted">
            {t('dining.allergens')}: {item.allergens}
          </p>
        )}

        {/* Spice level */}
        {item.spiceLevels?.length > 0 && (
          <section className="mt-5">
            <h3 className="text-[13px] font-bold text-stayx-text mb-2">{t('dining.spiceLevel')}</h3>
            <div className="flex flex-wrap gap-2">
              {item.spiceLevels.map((level) => {
                const active = spiceLevel === level;
                return (
                  <button
                    key={level}
                    type="button"
                    data-testid={`spice-${level}`}
                    onClick={() => setSpiceLevel(level)}
                    className={`px-4 py-1.5 rounded-full text-[13px] font-semibold border transition ${
                      active
                        ? 'bg-stayx-navy text-white border-stayx-navy'
                        : 'bg-white text-stayx-text border-stayx-border'
                    }`}
                  >
                    {level}
                  </button>
                );
              })}
            </div>
          </section>
        )}

        {/* Portion */}
        {item.portions?.length > 0 && (
          <section className="mt-5">
            <h3 className="text-[13px] font-bold text-stayx-text mb-2">{t('dining.portion')}</h3>
            <div className="flex flex-wrap gap-2">
              {item.portions.map((p) => {
                const active = portion === p.label;
                return (
                  <button
                    key={p.label}
                    type="button"
                    data-testid={`portion-${p.label}`}
                    onClick={() => setPortion(p.label)}
                    className={`px-4 py-1.5 rounded-full text-[13px] font-semibold border transition ${
                      active
                        ? 'bg-stayx-navy text-white border-stayx-navy'
                        : 'bg-white text-stayx-text border-stayx-border'
                    }`}
                  >
                    {p.label}
                    {p.delta > 0 ? ` (+${symbol}${p.delta})` : ''}
                  </button>
                );
              })}
            </div>
          </section>
        )}

        {/* Special instructions */}
        <section className="mt-5">
          <label className="block text-[13px] font-bold text-stayx-text mb-2">
            {t('dining.specialInstructions')}
          </label>
          <input
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder={t('dining.notesPlaceholder')}
            data-testid="detail-notes-input"
            maxLength={300}
            className="w-full h-11 px-3.5 rounded-xl border border-stayx-border bg-white text-[14px] outline-none focus:border-stayx-navy"
          />
        </section>
      </main>

      <div className="shrink-0 z-30 bg-white border-t border-stayx-border px-4 py-3 flex items-center gap-3 safe-bottom">
        <div className="inline-flex items-center rounded-full border border-stayx-border h-11 px-2 gap-2.5">
          <button
            type="button"
            data-testid="detail-qty-minus"
            onClick={() => setQty((q) => Math.max(1, q - 1))}
            aria-label="Decrease quantity"
            className="w-7 h-7 rounded-full flex items-center justify-center text-stayx-text"
          >
            <Minus className="w-4 h-4" />
          </button>
          <span data-testid="detail-qty-value" className="text-[14px] font-bold min-w-[18px] text-center">
            {qty}
          </span>
          <button
            type="button"
            data-testid="detail-qty-plus"
            onClick={() => setQty((q) => Math.min(25, q + 1))}
            aria-label="Increase quantity"
            className="w-7 h-7 rounded-full flex items-center justify-center text-stayx-text"
          >
            <Plus className="w-4 h-4" />
          </button>
        </div>

        <button
          type="button"
          data-testid="detail-add-to-cart-btn"
          onClick={handleAdd}
          className="flex-1 h-11 rounded-xl bg-stayx-navy text-white text-[14px] font-semibold hover:bg-stayx-navySecondary active:scale-[0.99] transition"
        >
          {t('dining.addToCart', { price: `${symbol}${totalPrice.toLocaleString('en-IN')}` })}
        </button>
      </div>
    </AppShell>
  );
}
