import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { AppShell } from '../../components/AppShell';
import { TopHeader } from '../../components/TopHeader';
import { useCart } from '../../store/CartContext';
import { useSession } from '../../store/SessionContext';

export function DeliveryTimePage() {
  const navigate = useNavigate();
  const { t } = useTranslation();
  const { bootstrap } = useSession();
  const { delivery, setDelivery, itemCount } = useCart();

  const slots = bootstrap?.hotel.deliverySlots ?? [
    '07:00 AM',
    '07:30 AM',
    '08:00 AM',
    '08:30 AM',
    '09:00 AM',
    '09:30 AM',
    '02:30 PM',
    '03:00 PM',
    '03:30 PM',
    '05:30 PM',
    '06:00 PM',
    '06:30 PM',
  ];

  return (
    <AppShell>
      <TopHeader title={t('dining.deliveryTitle')} backTo="/dining/cart" />

      <main className="flex-1 min-h-0 overflow-y-auto px-4 pt-3 pb-6 space-y-3">
        {delivery.mode === 'ASAP' && (
          <div className="rounded-2xl bg-stayx-surface border border-stayx-border p-3.5">
            <p className="text-[14px] font-bold text-stayx-text">{t('dining.whenMeal')}</p>
            <p className="text-[12px] text-stayx-muted mt-0.5">
              {t('common.room')} {bootstrap?.room.roomNumber} · {itemCount}{' '}
              {itemCount === 1 ? t('common.item') : t('common.items')}
            </p>
          </div>
        )}

        {/* ASAP card */}
        <button
          type="button"
          onClick={() => setDelivery({ ...delivery, mode: 'ASAP' })}
          className={`w-full rounded-2xl border p-4 flex items-center justify-between text-left transition ${
            delivery.mode === 'ASAP'
              ? 'border-stayx-navy border-[1.5px] bg-white shadow-card'
              : 'border-stayx-border bg-white'
          }`}
        >
          <div>
            <div className="text-[14.5px] font-bold text-stayx-text">{t('dining.asapTitle')}</div>
            <div className="text-[12px] text-stayx-muted mt-0.5">{t('dining.asapSubtitle')}</div>
          </div>
          <span
            className={`w-5 h-5 rounded-full border-2 flex items-center justify-center ${
              delivery.mode === 'ASAP' ? 'border-stayx-navy' : 'border-stayx-border'
            }`}
          >
            {delivery.mode === 'ASAP' && <span className="w-2.5 h-2.5 rounded-full bg-stayx-navy" />}
          </span>
        </button>

        {/* Scheduled card */}
        <button
          type="button"
          data-testid="schedule-later-option"
          onClick={() => setDelivery({ ...delivery, mode: 'SCHEDULED' })}
          className={`w-full rounded-2xl border p-4 flex items-center justify-between text-left transition ${
            delivery.mode === 'SCHEDULED'
              ? 'border-stayx-navy border-[1.5px] bg-white shadow-card'
              : 'border-stayx-border bg-white'
          }`}
        >
          <div>
            <div className="text-[14.5px] font-bold text-stayx-text">{t('dining.scheduleTitle')}</div>
            <div className="text-[12px] text-stayx-muted mt-0.5">{t('dining.scheduleSubtitle')}</div>
          </div>
          <span
            className={`w-5 h-5 rounded-full border-2 flex items-center justify-center ${
              delivery.mode === 'SCHEDULED' ? 'border-stayx-navy' : 'border-stayx-border'
            }`}
          >
            {delivery.mode === 'SCHEDULED' && (
              <span className="w-2.5 h-2.5 rounded-full bg-stayx-navy" />
            )}
          </span>
        </button>

        {delivery.mode === 'SCHEDULED' && (
          <div className="pt-1 space-y-3">
            <div className="grid grid-cols-2 gap-2">
              {(['TODAY', 'TOMORROW'] as const).map((day) => {
                const active = delivery.day === day;
                return (
                  <button
                    key={day}
                    type="button"
                    onClick={() => setDelivery({ ...delivery, day })}
                    className={`h-10 rounded-full text-[13px] font-semibold border transition ${
                      active
                        ? 'bg-stayx-navy text-white border-stayx-navy'
                        : 'bg-white text-stayx-text border-stayx-border'
                    }`}
                  >
                    {day === 'TODAY' ? t('dining.today') : t('dining.tomorrow')}
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-3 gap-2">
              {slots.map((slot) => {
                const active = delivery.slot === slot;
                return (
                  <button
                    key={slot}
                    type="button"
                    onClick={() => setDelivery({ ...delivery, slot })}
                    className={`h-10 rounded-full text-[12px] font-semibold border transition ${
                      active
                        ? 'bg-stayx-navy text-white border-stayx-navy'
                        : 'bg-white text-stayx-text border-stayx-border'
                    }`}
                  >
                    {slot}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </main>

      <div className="shrink-0 z-30 bg-white border-t border-stayx-border px-4 py-3 safe-bottom">
        <button
          type="button"
          data-testid="continue-checkout-btn"
          onClick={() => navigate('/dining/checkout')}
          className="w-full h-12 rounded-xl bg-stayx-navy text-white text-[15px] font-semibold hover:bg-stayx-navySecondary active:scale-[0.99] transition"
        >
          {t('dining.continueCheckout')}
        </button>
      </div>
    </AppShell>
  );
}
