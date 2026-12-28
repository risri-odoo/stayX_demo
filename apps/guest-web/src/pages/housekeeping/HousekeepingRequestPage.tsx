import React, { useRef, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { AppShell } from '../../components/AppShell';
import { TopHeader } from '../../components/TopHeader';
import { api, ApiClientError } from '../../services/api';
import type { TicketDto } from '../../types';

const SERVICE_OPTIONS = [
  { code: 'ROOM_CLEANING', label: 'Room Cleaning' },
  { code: 'TURNDOWN_SERVICE', label: 'Turndown Service' },
  { code: 'BED_LINEN_CHANGE', label: 'Bed Linen Change' },
  { code: 'TRASH_REMOVAL', label: 'Trash Removal' },
  { code: 'LAUNDRY_PICKUP', label: 'Laundry Pickup' },
];

const TIME_OPTIONS = [
  'As Soon As Possible',
  'Within 30 minutes',
  'In 1 hour',
  'This Evening (6–8 PM)',
];

export function HousekeepingRequestPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const [params] = useSearchParams();
  const { t } = useTranslation();

  const origin = (location.state as { origin?: string } | null)?.origin || '/housekeeping';

  const initialService = params.get('service') || 'ROOM_CLEANING';
  const [serviceCode, setServiceCode] = useState(
    SERVICE_OPTIONS.some((s) => s.code === initialService) ? initialService : 'ROOM_CLEANING',
  );
  const [preferredTime, setPreferredTime] = useState('As Soon As Possible');
  const [notes, setNotes] = useState('');
  const [permissionToEnter, setPermissionToEnter] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const idempotencyKeyRef = useRef(crypto.randomUUID());

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setError(null);
    const svc = SERVICE_OPTIONS.find((s) => s.code === serviceCode);

    try {
      const ticket = await api.post<TicketDto>('/guest/tickets', {
        type: 'SERVICE_REQUEST',
        idempotencyKey: idempotencyKeyRef.current,
        subcategory: 'GENERAL_HOUSEKEEPING',
        serviceCode,
        title: svc?.label || 'Room Cleaning',
        quantity: 1,
        preferredTimeLabel: preferredTime,
        permissionToEnter,
        guestNotes: notes.trim() || undefined,
      });
      navigate('/housekeeping/confirmation', { state: { ticket }, replace: true });
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to submit request.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AppShell>
      <TopHeader
        title={t('housekeeping.requestTitle')}
        onBack={() => navigate(origin, { replace: true })}
      />

      <form onSubmit={(e) => void handleSubmit(e)} className="flex-1 min-h-0 flex flex-col px-4 pt-3 pb-5">
        <div className="flex-1 min-h-0 overflow-y-auto space-y-4">
          <div>
            <label className="block text-[13px] font-bold text-stayx-text mb-1.5">
              {t('housekeeping.serviceType')}
            </label>
            <select
              value={serviceCode}
              onChange={(e) => setServiceCode(e.target.value)}
              className="w-full h-11 px-3.5 rounded-xl border border-stayx-border bg-white text-[14px] text-stayx-text outline-none focus:border-stayx-navy"
            >
              {SERVICE_OPTIONS.map((opt) => (
                <option key={opt.code} value={opt.code}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[13px] font-bold text-stayx-text mb-1.5">
              {t('housekeeping.preferredTime')}
            </label>
            <select
              value={preferredTime}
              onChange={(e) => setPreferredTime(e.target.value)}
              className="w-full h-11 px-3.5 rounded-xl border border-stayx-border bg-white text-[14px] text-stayx-text outline-none focus:border-stayx-navy"
            >
              {TIME_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[13px] font-bold text-stayx-text mb-1.5">
              {t('housekeeping.additionalInstructions')}
            </label>
            <textarea
              rows={4}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder={t('housekeeping.optionalNotes')}
              maxLength={500}
              className="w-full p-3.5 rounded-xl border border-stayx-border bg-white text-[14px] text-stayx-text outline-none focus:border-stayx-navy resize-none"
            />
          </div>

          <label className="flex items-center gap-2.5 text-[13px] text-stayx-text cursor-pointer select-none">
            <input
              type="checkbox"
              checked={permissionToEnter}
              onChange={(e) => setPermissionToEnter(e.target.checked)}
              className="w-4 h-4 rounded border-stayx-border accent-stayx-navy"
            />
            {t('housekeeping.permissionToEnter')}
          </label>

          {error && <p className="text-[13px] text-stayx-sos">{error}</p>}
        </div>

        <div className="pt-4 safe-bottom">
          <button
            type="submit"
            disabled={submitting}
            data-testid="hk-submit-btn"
            className="w-full h-12 rounded-xl bg-stayx-navy text-white text-[15px] font-semibold hover:bg-stayx-navySecondary disabled:opacity-60 active:scale-[0.99] transition"
          >
            {submitting ? t('common.loading') : t('housekeeping.submitRequest')}
          </button>
        </div>
      </form>
    </AppShell>
  );
}
