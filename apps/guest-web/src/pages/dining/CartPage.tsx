import { useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Minus, Plus, Trash2 } from 'lucide-react';
import { AppShell } from '../../components/AppShell';
import { TopHeader } from '../../components/TopHeader';
import { useCart } from '../../store/CartContext';
import { useSession } from '../../store/SessionContext';

export function CartPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { t } = useTranslation();
  const { bootstrap } = useSession();
  const {
    items,
    subtotal,
    orderNotes,
    setOrderNotes,
    updateQuantity,
    removeItem,
    diningFilterSearch,
  } = useCart();

  const returnSearch =
    (location.state as { returnSearch?: string } | null)?.returnSearch ??
    diningFilterSearch ??
    '';
  const diningBackUrl = returnSearch ? `/dining?${returnSearch.replace(/^\?/, '')}` : '/dining';

  const symbol = bootstrap?.hotel.currencySymbol || '₹';
  const gstRate = bootstrap?.hotel.gstRatePercent ?? 5;
  const scRate = bootstrap?.hotel.serviceChargePercent ?? 10;

  const gstAmount = Math.round(subtotal * (gstRate / 100) * 100) / 100;
  const scAmount = Math.round(subtotal * (scRate / 100) * 100) / 100;
  const grandTotal = Math.round((subtotal + gstAmount + scAmount) * 100) / 100;

  // Screen 07A: Empty Cart
  if (items.length === 0) {
    return (
      <AppShell>
        <TopHeader title={t('dining.cartTitle')} backTo={diningBackUrl} />
        <main className="flex-1 flex flex-col items-center justify-center px-8 text-center">
          <h2 className="text-[18px] font-bold text-stayx-text">{t('dining.emptyTitle')}</h2>
          <p className="mt-2 text-[13px] text-stayx-muted leading-relaxed">
            {t('dining.emptySubtitle')}
          </p>
          <button
            type="button"
            onClick={() => navigate(diningBackUrl)}
            className="mt-6 px-6 h-11 rounded-full bg-stayx-navy text-white text-[14px] font-semibold"
          >
            {t('dining.browseMenu')}
          </button>
        </main>
      </AppShell>
    );
  }

  return (
    <AppShell>
      <TopHeader title={t('dining.cartTitle')} backTo={diningBackUrl} />

      <main className="flex-1 min-h-0 overflow-y-auto px-4 pt-3 pb-6 space-y-3">
        {items.map((item) => {
          const lineTotal = (item.menuItem.price + item.portionDelta) * item.quantity;
          return (
            <div
              key={item.key}
              data-testid={`cart-line-${item.menuItem.code}`}
              className="rounded-2xl border border-stayx-border bg-white p-3 shadow-card flex gap-3"
            >
              <div className="w-16 h-16 rounded-xl bg-stayx-surface overflow-hidden shrink-0">
                {item.menuItem.imageUrl && (
                  <img
                    src={item.menuItem.imageUrl}
                    alt={item.menuItem.name}
                    className="w-full h-full object-cover"
                  />
                )}
              </div>

              <div className="flex-1 min-w-0">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="text-[14.5px] font-bold text-stayx-text truncate">
                      {item.menuItem.name}
                    </h3>
                    <p className="text-[12px] text-stayx-muted mt-0.5">
                      {item.spiceLevel} · {item.portion}
                    </p>
                    {item.specialInstructions && (
                      <p className="text-[11.5px] text-stayx-muted mt-1 italic">
                        "{item.specialInstructions}"
                      </p>
                    )}
                  </div>
                  <span className="text-[14.5px] font-bold text-stayx-text shrink-0">
                    {symbol}
                    {lineTotal.toLocaleString('en-IN')}
                  </span>
                </div>

                <div className="mt-2.5 flex items-center justify-between">
                  <button
                    type="button"
                    data-testid={`cart-remove-${item.menuItem.code}`}
                    onClick={() => removeItem(item.key)}
                    className="inline-flex items-center gap-1 text-[12px] font-medium text-stayx-sos hover:underline"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    {t('dining.remove')}
                  </button>

                  <div className="inline-flex items-center gap-2 rounded-full border border-stayx-border px-2 h-7">
                    <button
                      type="button"
                      onClick={() => updateQuantity(item.key, -1)}
                      aria-label="Decrease"
                    >
                      <Minus className="w-3.5 h-3.5" />
                    </button>
                    <span className="text-[12.5px] font-bold min-w-[14px] text-center">
                      {item.quantity}
                    </span>
                    <button
                      type="button"
                      onClick={() => updateQuantity(item.key, 1)}
                      aria-label="Increase"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            </div>
          );
        })}

        <button
          type="button"
          data-testid="add-more-items-btn"
          onClick={() => navigate(diningBackUrl)}
          className="w-full h-10 rounded-xl border border-dashed border-stayx-navy/40 text-[13px] font-semibold text-stayx-navy hover:bg-stayx-surface transition"
        >
          + {t('dining.addMoreItems')}
        </button>

        <div className="pt-1">
          <label className="block text-[13px] font-bold text-stayx-text mb-1.5">
            {t('dining.specialInstructions')}
          </label>
          <input
            type="text"
            value={orderNotes}
            onChange={(e) => setOrderNotes(e.target.value)}
            placeholder={t('dining.notesPlaceholder')}
            className="w-full h-11 px-3.5 rounded-xl border border-stayx-border text-[14px] outline-none focus:border-stayx-navy"
          />
        </div>

        {/* Price breakdown card */}
        <div className="rounded-2xl bg-stayx-surface border border-stayx-border p-4 space-y-2 text-[13.5px]">
          <div className="flex justify-between">
            <span className="text-stayx-muted">{t('dining.subtotal')}</span>
            <span data-testid="cart-subtotal" className="font-medium text-stayx-text">
              {symbol}
              {subtotal.toLocaleString('en-IN')}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-stayx-muted">{t('dining.gst', { rate: gstRate })}</span>
            <span className="font-medium text-stayx-text">
              {symbol}
              {gstAmount.toLocaleString('en-IN')}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-stayx-muted">{t('dining.serviceCharge', { rate: scRate })}</span>
            <span className="font-medium text-stayx-text">
              {symbol}
              {scAmount.toLocaleString('en-IN')}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-stayx-muted">{t('dining.discount')}</span>
            <span className="font-medium text-stayx-text">-{symbol}0</span>
          </div>
          <div className="pt-2 border-t border-stayx-border flex justify-between text-[15px] font-bold text-stayx-navy">
            <span>{t('dining.grandTotal')}</span>
            <span data-testid="cart-grand-total">
              {symbol}
              {grandTotal.toLocaleString('en-IN')}
            </span>
          </div>
        </div>
      </main>

      <div className="shrink-0 z-30 bg-white border-t border-stayx-border px-4 py-3 safe-bottom">
        <button
          type="button"
          data-testid="choose-delivery-btn"
          onClick={() => navigate('/dining/delivery')}
          className="w-full h-12 rounded-xl bg-stayx-navy text-white text-[15px] font-semibold hover:bg-stayx-navySecondary active:scale-[0.99] transition"
        >
          {t('dining.chooseDeliveryTime')} · {symbol}
          {grandTotal.toLocaleString('en-IN')}
        </button>
      </div>
    </AppShell>
  );
}
