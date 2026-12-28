import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Minus, Plus, X } from 'lucide-react';
import { AppShell } from '../../components/AppShell';
import { TopHeader } from '../../components/TopHeader';
import { api, ApiClientError } from '../../services/api';
import { useSession } from '../../store/SessionContext';
import type { ServiceCategoryDto, ServiceItemDto, TicketDto } from '../../types';

export function AmenitiesCataloguePage() {
  const navigate = useNavigate();
  const location = useLocation();
  const [params, setParams] = useSearchParams();
  const { t, i18n } = useTranslation();
  const { bootstrap } = useSession();

  const navState = location.state as { origin?: string; fromQuick?: boolean } | null;
  const origin = navState?.origin || '/housekeeping';

  const [selected, setSelected] = useState<ServiceItemDto | null>(null);
  const [quantity, setQuantity] = useState(1);
  const [preferredTime, setPreferredTime] = useState('As Soon As Possible');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const idempotencyRef = useRef<string>(crypto.randomUUID());
  const handledPreselectRef = useRef<string | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ['services-housekeeping', i18n.language],
    queryFn: () =>
      api.get<{ categories: ServiceCategoryDto[] }>(
        `/guest/services?department=HOUSEKEEPING&lang=${encodeURIComponent(i18n.language)}`,
      ),
  });

  const amenities =
    data?.categories.find((c) => c.code === 'GUEST_AMENITY')?.items ?? [];

  // Auto-open sheet ONCE when navigated with ?item= (e.g., Home -> Water / Towels)
  const preselectCode = params.get('item');
  useEffect(() => {
    if (
      preselectCode &&
      handledPreselectRef.current !== preselectCode &&
      amenities.length > 0
    ) {
      const found = amenities.find((a) => a.code === preselectCode);
      if (found) {
        handledPreselectRef.current = preselectCode;
        setSelected(found);
        setQuantity(1);
        setError(null);
        idempotencyRef.current = crypto.randomUUID();
      }
    }
  }, [preselectCode, amenities]);

  const closeModal = () => {
    setSelected(null);
    if (params.get('item')) {
      const next = new URLSearchParams(params);
      next.delete('item');
      setParams(next, { replace: true });
    }
  };

  const handleBack = () => {
    if (selected) {
      closeModal();
      return;
    }
    if (navState?.origin) {
      navigate(origin, { replace: true });
      return;
    }
    navigate(-1);
  };

  const handleRequestItem = async () => {
    if (!selected || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      const ticket = await api.post<TicketDto>('/guest/tickets', {
        type: 'SERVICE_REQUEST',
        idempotencyKey: idempotencyRef.current,
        subcategory: 'GUEST_AMENITY',
        serviceCode: selected.code,
        serviceItemId: selected.id,
        title: selected.name,
        quantity,
        preferredTimeLabel: preferredTime,
        permissionToEnter: false,
      });
      setSelected(null);
      navigate('/housekeeping/confirmation', {
        state: { ticket, origin },
        replace: true,
      });
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to submit request.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AppShell>
      <TopHeader
        title={t('housekeeping.suppliesTitle')}
        onBack={handleBack}
      />

      <main className="flex-1 min-h-0 overflow-y-auto px-4 pt-3 pb-6 safe-bottom">
        {isLoading ? (
          <p className="py-12 text-center text-sm text-stayx-muted">{t('common.loading')}</p>
        ) : (
          <div className="grid grid-cols-2 gap-3 items-stretch">
            {amenities.map((item) => (
              <div
                key={item.id}
                data-testid={`amenity-card-${item.code}`}
                className="rounded-2xl border border-stayx-border bg-white overflow-hidden shadow-card flex flex-col h-full"
              >
                <div className="aspect-[16/10] w-full bg-stayx-surface overflow-hidden shrink-0">
                  {item.imageUrl && (
                    <img
                      src={item.imageUrl}
                      alt={item.name}
                      className="w-full h-full object-cover object-center"
                      loading="lazy"
                    />
                  )}
                </div>
                <div className="p-2.5 flex-1 flex flex-col gap-2">
                  <div className="text-[13.5px] font-bold text-stayx-text leading-snug line-clamp-2 min-h-[2.3rem]">
                    {item.name}
                  </div>
                  <div className="mt-auto flex items-center justify-between gap-1.5">
                    <span className="px-2 py-0.5 rounded-full bg-stayx-successSoft text-stayx-success text-[10.5px] font-semibold shrink-0">
                      {t('common.available')}
                    </span>
                    <button
                      type="button"
                      data-testid={`amenity-request-${item.code}`}
                      onClick={() => {
                        setSelected(item);
                        setQuantity(1);
                        setError(null);
                        idempotencyRef.current = crypto.randomUUID();
                      }}
                      className="px-3 h-7 rounded-full bg-stayx-navy text-white text-[11px] font-semibold active:scale-95 transition shrink-0"
                    >
                      {t('housekeeping.request')}
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </main>

      {/* Screen 15: Amenity Details Modal Sheet */}
      {selected && (
        <div
          className="absolute inset-0 z-50 bg-black/45 flex items-end justify-center p-3"
          onClick={closeModal}
          data-testid="amenity-modal-backdrop"
        >
          <div
            className="relative w-full rounded-3xl bg-white overflow-hidden shadow-sheet safe-bottom"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={closeModal}
              data-testid="amenity-modal-close"
              aria-label="Close"
              className="absolute top-3 right-3 z-10 w-8 h-8 rounded-full bg-white/90 text-stayx-text flex items-center justify-center shadow"
            >
              <X className="w-4 h-4" />
            </button>
            <div className="aspect-[16/9] w-full bg-stayx-surface overflow-hidden">
              {selected.imageUrl && (
                <img
                  src={selected.imageUrl}
                  alt={selected.name}
                  className="w-full h-full object-cover object-center"
                />
              )}
            </div>
            <div className="p-4 space-y-4">
              <div>
                <h3 className="text-[18px] font-bold text-stayx-text">{selected.name}</h3>
                <p className="text-[12.5px] text-stayx-muted mt-0.5">
                  {selected.description ||
                    t('housekeeping.deliveredBy', { room: bootstrap?.room.roomNumber || '' })}
                </p>
              </div>

              <div className="flex items-center justify-between">
                <span className="text-[13.5px] font-bold text-stayx-text">
                  {t('housekeeping.quantity')}
                </span>
                <div className="inline-flex items-center gap-3 rounded-full border border-stayx-border h-9 px-3">
                  <button
                    type="button"
                    onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                    aria-label="Decrease"
                  >
                    <Minus className="w-4 h-4" />
                  </button>
                  <span className="text-[14px] font-bold min-w-[18px] text-center">
                    {quantity}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setQuantity((q) => Math.min(selected.maxQuantity || 6, q + 1))
                    }
                    aria-label="Increase"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-[13px] font-bold text-stayx-text mb-1.5">
                  {t('housekeeping.preferredDelivery')}
                </label>
                <select
                  value={preferredTime}
                  onChange={(e) => setPreferredTime(e.target.value)}
                  className="w-full h-11 px-3.5 rounded-xl border border-stayx-border bg-white text-[14px]"
                >
                  <option>As Soon As Possible</option>
                  <option>Within 30 minutes</option>
                  <option>In 1 hour</option>
                </select>
              </div>

              {error && <p className="text-[12.5px] text-stayx-sos">{error}</p>}

              <button
                type="button"
                disabled={submitting}
                data-testid="confirm-amenity-btn"
                onClick={() => void handleRequestItem()}
                className="w-full h-12 rounded-xl bg-stayx-navy text-white text-[15px] font-semibold disabled:opacity-60"
              >
                {submitting ? t('common.loading') : t('housekeeping.requestItem')}
              </button>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}
