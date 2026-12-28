import { useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Check } from 'lucide-react';
import { AppShell } from '../../components/AppShell';
import { StatusBadge } from '../../components/StatusBadge';
import { useSession } from '../../store/SessionContext';
import type { TicketDto } from '../../types';

export function RequestConfirmationPage({
  titleKey = 'housekeeping.submittedTitle',
}: {
  titleKey?: string;
}) {
  const location = useLocation();
  const navigate = useNavigate();
  const { t } = useTranslation();
  const { bootstrap } = useSession();

  const state = location.state as { ticket?: TicketDto; origin?: string } | null;
  const ticket = state?.ticket;
  const homeTarget = '/home';

  return (
    <AppShell>
      <main className="flex-1 flex flex-col items-center justify-center px-5 py-10">
        <div className="w-16 h-16 rounded-full bg-stayx-successSoft flex items-center justify-center">
          <Check className="w-8 h-8 text-stayx-success" strokeWidth={2.5} />
        </div>
        <h1
          data-testid="request-submitted-title"
          className="mt-5 text-[22px] font-bold text-stayx-text"
        >
          {t(titleKey)}
        </h1>

        {ticket && (
          <div className="mt-6 w-full rounded-2xl bg-stayx-surface border border-stayx-border p-4 space-y-2.5 text-[13.5px]">
            <div className="flex justify-between">
              <span className="text-stayx-muted">{t('common.reference')}</span>
              <span className="font-bold text-stayx-text">{ticket.requestReference}</span>
            </div>
            <div className="flex justify-between gap-4">
              <span className="text-stayx-muted shrink-0">{t('common.service')}</span>
              <span className="font-semibold text-stayx-text text-right">{ticket.title}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-stayx-muted">{t('common.room')}</span>
              <span className="font-semibold text-stayx-text">
                {t('common.room')} {ticket.roomNumber || bootstrap?.room.roomNumber}
              </span>
            </div>
            <div className="flex justify-between items-center">
              <span className="text-stayx-muted">{t('common.status')}</span>
              <StatusBadge status={ticket.status} />
            </div>
          </div>
        )}

        <div className="mt-6 w-full space-y-2.5">
          <button
            type="button"
            onClick={() => navigate(homeTarget, { replace: true })}
            className="w-full h-12 rounded-xl bg-stayx-navy text-white text-[15px] font-semibold"
          >
            {t('common.backToHome')}
          </button>
          <button
            type="button"
            onClick={() => navigate('/requests')}
            className="w-full h-12 rounded-xl border border-stayx-border bg-white text-[14.5px] font-semibold text-stayx-text"
          >
            {t('common.myRequests')}
          </button>
        </div>
      </main>
    </AppShell>
  );
}
