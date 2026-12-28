import { useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { AppShell } from '../../components/AppShell';
import { TopHeader } from '../../components/TopHeader';
import { api, ApiClientError } from '../../services/api';
import { useSession } from '../../store/SessionContext';
import { resolveReceptionPhone } from '../../utils/contact';
import type { TicketDto } from '../../types';

export function EmergencyRequestPage() {
  const { code = 'FIRE_SMOKE' } = useParams<{ code: string }>();
  const navigate = useNavigate();
  const { t } = useTranslation();
  const { bootstrap } = useSession();

  const [description, setDescription] = useState('');
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const idempotencyRef = useRef(crypto.randomUUID());

  const title = t(`emergency.categories.${code}.title`);
  const room = bootstrap?.room.roomNumber || '';
  const phone = resolveReceptionPhone(
    bootstrap?.hotel.emergencyPhone || bootstrap?.hotel.receptionPhone,
  );

  const handleConfirmSend = async () => {
    if (submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      const ticket = await api.post<TicketDto>('/guest/tickets', {
        type: 'EMERGENCY_INCIDENT',
        idempotencyKey: idempotencyRef.current,
        requestCode: code,
        title,
        description: description.trim() || undefined,
        confirmed: true,
      });
      setConfirmOpen(false);
      navigate('/emergency/sent', { state: { ticket }, replace: true });
    } catch (err) {
      setConfirmOpen(false);
      setError(err instanceof ApiClientError ? err.message : 'Unable to send emergency alert.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AppShell>
      <TopHeader title={title} backTo="/emergency" />

      <div className="flex-1 flex flex-col px-4 pb-5">
        <div className="flex-1 space-y-4">
          <div className="rounded-2xl bg-stayx-sosSoft border border-stayx-sosBorder px-4 py-3">
            <div className="text-[14px] font-bold text-stayx-text">{title}</div>
            <div className="text-[12px] text-stayx-muted mt-0.5">
              {t('common.room')} {room} · {bootstrap?.guest.guestName}
            </div>
          </div>

          <div>
            <label className="block text-[13px] font-bold text-stayx-text mb-1.5">
              {t('emergency.briefDesc')}
            </label>
            <textarea
              rows={4}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={t('emergency.addDetails')}
              maxLength={1000}
              className="w-full p-3.5 rounded-xl border border-stayx-border text-[14px] outline-none focus:border-stayx-sos resize-none"
            />
          </div>

          <a
            href={phone.href}
            data-testid="sos-call-reception-btn"
            className="w-full h-11 rounded-xl border border-stayx-border bg-white text-[14px] font-semibold text-stayx-text flex items-center justify-center"
          >
            {t('common.callReception')} ({phone.display})
          </a>

          {error && <p className="text-[13px] text-stayx-sos">{error}</p>}
        </div>

        <div className="pt-4 safe-bottom">
          <button
            type="button"
            data-testid="sos-request-btn"
            onClick={() => setConfirmOpen(true)}
            className="w-full h-12 rounded-xl bg-stayx-sos text-white text-[14px] font-bold tracking-wide hover:bg-stayx-sosDark transition"
          >
            {t('emergency.requestImmediate')}
          </button>
        </div>
      </div>

      {/* Screen 26: Explicit Confirmation Modal */}
      {confirmOpen && (
        <div
          className="absolute inset-0 z-50 bg-black/45 flex items-end justify-center p-3"
          onClick={() => setConfirmOpen(false)}
        >
          <div
            className="w-full rounded-3xl bg-white p-5 shadow-sheet space-y-3 safe-bottom"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-[17px] font-bold text-stayx-sos">{t('emergency.confirmTitle')}</h3>
            <p className="text-[13px] text-stayx-muted leading-relaxed">
              {t('emergency.confirmBody', { room, incident: title })}
            </p>
            <button
              type="button"
              disabled={submitting}
              data-testid="sos-confirm-yes-btn"
              onClick={() => void handleConfirmSend()}
              className="w-full h-12 rounded-xl bg-stayx-sos text-white text-[14.5px] font-bold disabled:opacity-60"
            >
              {submitting ? t('common.loading') : t('emergency.confirmYes')}
            </button>
            <button
              type="button"
              onClick={() => setConfirmOpen(false)}
              className="w-full h-11 rounded-xl border border-stayx-border text-[14px] font-semibold text-stayx-text"
            >
              {t('common.cancel')}
            </button>
          </div>
        </div>
      )}
    </AppShell>
  );
}
