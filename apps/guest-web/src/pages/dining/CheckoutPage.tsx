import { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { AppShell } from '../../components/AppShell';
import { TopHeader } from '../../components/TopHeader';
import { api, ApiClientError } from '../../services/api';
import { useCart } from '../../store/CartContext';
import { useSession } from '../../store/SessionContext';
import type { TicketDto } from '../../types';

export function CheckoutPage() {
  const navigate = useNavigate();
  const { t } = useTranslation();
  const { bootstrap } = useSession();
  const { items, subtotal, delivery, orderNotes, clearCart } = useCart();

  const symbol = bootstrap?.hotel.currencySymbol || '₹';
  const gstRate = bootstrap?.hotel.gstRatePercent ?? 5;
  const scRate = bootstrap?.hotel.serviceChargePercent ?? 10;
  const gstAmount = Math.round(subtotal * (gstRate / 100) * 100) / 100;
  const scAmount = Math.round(subtotal * (scRate / 100) * 100) / 100;
  const grandTotal = Math.round((subtotal + gstAmount + scAmount) * 100) / 100;

  const paymentFlags = bootstrap?.features.payments ?? {
    chargeToRoom: true,
    payAtDelivery: true,
    upi: false,
    card: false,
  };

  const [paymentMethod, setPaymentMethod] = useState<string>('CHARGE_TO_ROOM');
  const [processing, setProcessing] = useState(false);
  const [paymentError, setPaymentError] = useState<string | null>(null);
  const idempotencyKeyRef = useRef(crypto.randomUUID());

  const deliveryLabel =
    delivery.mode === 'ASAP'
      ? t('dining.asapTitle')
      : `${delivery.day === 'TODAY' ? t('dining.today') : t('dining.tomorrow')} at ${delivery.slot}`;

  const methods = [
    { id: 'CHARGE_TO_ROOM', enabled: paymentFlags.chargeToRoom },
    { id: 'UPI', enabled: paymentFlags.upi },
    { id: 'CARD', enabled: paymentFlags.card },
    { id: 'PAY_AT_DELIVERY', enabled: paymentFlags.payAtDelivery },
  ];

  const handlePlaceOrder = async () => {
    if (processing || items.length === 0) return;
    setProcessing(true);
    setPaymentError(null);

    const dateObj = new Date();
    if (delivery.day === 'TOMORROW') dateObj.setDate(dateObj.getDate() + 1);
    const scheduledDate = dateObj.toISOString().slice(0, 10);

    try {
      const ticket = await api.post<TicketDto>('/guest/tickets', {
        type: 'DINING_ORDER',
        idempotencyKey: idempotencyKeyRef.current,
        items: items.map((i) => ({
          menuItemId: i.menuItem.id,
          quantity: i.quantity,
          spiceLevel: i.spiceLevel,
          portion: i.portion,
          specialInstructions: i.specialInstructions || undefined,
        })),
        deliveryMode: delivery.mode,
        scheduledDate: delivery.mode === 'SCHEDULED' ? scheduledDate : undefined,
        scheduledSlot: delivery.mode === 'SCHEDULED' ? delivery.slot : undefined,
        paymentMethod,
        guestNotes: orderNotes || undefined,
      });

      clearCart();
      navigate(`/dining/confirmation/${ticket.id}`, { state: { ticket }, replace: true });
    } catch (err) {
      setPaymentError(
        err instanceof ApiClientError
          ? err.message
          : t('dining.paymentFailedSubtitle'),
      );
    } finally {
      setProcessing(false);
    }
  };

  return (
    <AppShell>
      <TopHeader title={t('dining.checkoutTitle')} backTo="/dining/delivery" />

      <main className="flex-1 min-h-0 overflow-y-auto px-4 pt-3 pb-6 space-y-4">
        <div className="rounded-2xl bg-stayx-surface border border-stayx-border p-4">
          <div className="text-[14.5px] font-bold text-stayx-text">
            {bootstrap?.guest.guestName}
          </div>
          <div className="text-[12.5px] text-stayx-muted mt-0.5">
            {t('dining.deliverTo', {
              room: bootstrap?.room.roomNumber || '',
              time: deliveryLabel,
            })}
          </div>
        </div>

        <section>
          <h3 className="text-[14px] font-bold text-stayx-text mb-2.5">{t('dining.payment')}</h3>
          <div className="space-y-2">
            {methods.map((m) => {
              const active = paymentMethod === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  disabled={!m.enabled}
                  onClick={() => setPaymentMethod(m.id)}
                  className={`w-full rounded-2xl border px-4 py-3.5 flex items-center justify-between text-left transition ${
                    !m.enabled
                      ? 'border-stayx-border bg-stayx-surface/70 opacity-60 cursor-not-allowed'
                      : active
                        ? 'border-stayx-navy border-[1.5px] bg-white shadow-card'
                        : 'border-stayx-border bg-white'
                  }`}
                >
                  <div>
                    <div className="text-[14px] font-semibold text-stayx-text">
                      {t(`dining.paymentMethods.${m.id}`)}
                    </div>
                    {!m.enabled && (
                      <div className="text-[11px] text-stayx-muted mt-0.5">
                        {t('dining.paymentMethods.unavailable')}
                      </div>
                    )}
                  </div>
                  <span
                    className={`w-5 h-5 rounded-full border-2 flex items-center justify-center ${
                      active ? 'border-stayx-navy' : 'border-stayx-border'
                    }`}
                  >
                    {active && <span className="w-2.5 h-2.5 rounded-full bg-stayx-navy" />}
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        <div className="rounded-2xl bg-stayx-surface border border-stayx-border p-4 text-[13px] space-y-1.5">
          <div className="flex justify-between text-stayx-muted">
            <span>Subtotal · GST · Service</span>
            <span>
              {symbol}
              {subtotal} · {symbol}
              {gstAmount} · {symbol}
              {scAmount}
            </span>
          </div>
          <div className="flex justify-between text-[15px] font-bold text-stayx-navy">
            <span>{t('dining.grandTotal')}</span>
            <span>
              {symbol}
              {grandTotal.toLocaleString('en-IN')}
            </span>
          </div>
        </div>
      </main>

      <div className="shrink-0 z-30 bg-white border-t border-stayx-border px-4 py-3 safe-bottom">
        <button
          type="button"
          data-testid="place-order-btn"
          disabled={processing}
          onClick={() => void handlePlaceOrder()}
          className="w-full h-12 rounded-xl bg-stayx-navy text-white text-[15px] font-semibold hover:bg-stayx-navySecondary disabled:opacity-60 active:scale-[0.99] transition"
        >
          {t('dining.placeOrder', { price: `${symbol}${grandTotal.toLocaleString('en-IN')}` })}
        </button>
      </div>

      {/* Screen 09A: Processing Overlay */}
      {processing && (
        <div className="absolute inset-0 z-50 bg-black/45 flex items-center justify-center px-6">
          <div className="w-full max-w-[260px] rounded-2xl bg-white p-7 text-center shadow-2xl">
            <div className="w-9 h-9 rounded-full border-2 border-stayx-border border-t-stayx-navy animate-spin mx-auto" />
            <p className="mt-4 text-[15px] font-bold text-stayx-text">{t('dining.processing')}</p>
          </div>
        </div>
      )}

      {/* Screen 09B: Payment / Submission Failed Sheet */}
      {paymentError && (
        <div className="absolute inset-0 z-50 bg-black/45 flex items-end justify-center p-4">
          <div className="w-full rounded-3xl bg-white p-5 shadow-sheet space-y-3">
            <h3 className="text-[17px] font-bold text-stayx-sos">{t('dining.paymentFailed')}</h3>
            <p className="text-[13px] text-stayx-muted leading-relaxed">{paymentError}</p>
            <button
              type="button"
              onClick={() => {
                setPaymentError(null);
                void handlePlaceOrder();
              }}
              className="w-full h-11 rounded-xl bg-stayx-navy text-white text-[14px] font-semibold"
            >
              {t('common.tryAgain')}
            </button>
            <button
              type="button"
              onClick={() => setPaymentError(null)}
              className="w-full h-11 rounded-xl border border-stayx-border text-[14px] font-semibold text-stayx-text"
            >
              {t('dining.changeMethod')}
            </button>
          </div>
        </div>
      )}
    </AppShell>
  );
}
