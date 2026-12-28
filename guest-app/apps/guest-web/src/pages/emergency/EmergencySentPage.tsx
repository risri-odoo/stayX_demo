import { useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { AppShell } from '../../components/AppShell';
import { useSession } from '../../store/SessionContext';
import { resolveReceptionPhone } from '../../utils/contact';
import type { TicketDto } from '../../types';

export function EmergencySentPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const { t } = useTranslation();
  const { bootstrap } = useSession();

  const ticket = (location.state as { ticket?: TicketDto } | null)?.ticket;
  const phone = resolveReceptionPhone(
    bootstrap?.hotel.emergencyPhone || bootstrap?.hotel.receptionPhone,
  );

  return (
    <AppShell>
      <main className="flex-1 flex flex-col items-center justify-center px-5 py-10 text-center">
        <div className="w-16 h-16 rounded-2xl bg-stayx-sos text-white text-3xl font-extrabold flex items-center justify-center shadow-md">
          !
        </div>
        <h1 data-testid="sos-sent-title" className="mt-5 text-[21px] font-bold text-stayx-text">
          {t('emergency.sentTitle')}
        </h1>

        <div className="mt-6 w-full rounded-2xl bg-stayx-surface border border-stayx-border p-4 text-left space-y-2">
          <div>
            <div className="text-[11.5px] text-stayx-muted">{t('emergency.incidentRef')}</div>
            <div className="text-[15px] font-bold text-stayx-text">
              {ticket?.requestReference || 'INC-PENDING'}
            </div>
          </div>
          <div>
            <div className="text-[11.5px] text-stayx-muted">{t('common.room')}</div>
            <div className="text-[15px] font-bold text-stayx-text">
              {ticket?.roomNumber || bootstrap?.room.roomNumber}
            </div>
          </div>
        </div>

        <p className="mt-4 text-[12px] text-stayx-muted leading-relaxed">
          {t('emergency.disclaimer')}
        </p>

        <div className="mt-6 w-full space-y-2.5">
          <a
            href={phone.href}
            data-testid="sos-sent-call-btn"
            className="w-full h-12 rounded-xl bg-stayx-sos text-white text-[14.5px] font-bold flex items-center justify-center"
          >
            {t('common.callReception')} ({phone.display})
          </a>
          <button
            type="button"
            onClick={() => navigate('/home')}
            className="w-full h-12 rounded-xl border border-stayx-border bg-white text-[14.5px] font-semibold text-stayx-text"
          >
            {t('common.backToHome')}
          </button>
        </div>
      </main>
    </AppShell>
  );
}
