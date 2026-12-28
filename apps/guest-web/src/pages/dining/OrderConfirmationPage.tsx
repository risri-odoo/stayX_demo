import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Check } from 'lucide-react';
import { AppShell } from '../../components/AppShell';
import { api } from '../../services/api';
import { useSession } from '../../store/SessionContext';
import type { TicketDto } from '../../types';

export function OrderConfirmationPage() {
  const { id } = useParams<{ id: string }>();
  const location = useLocation();
  const navigate = useNavigate();
  const { t } = useTranslation();
  const { bootstrap } = useSession();
  const symbol = bootstrap?.hotel.currencySymbol || '₹';

  const stateTicket = (location.state as { ticket?: TicketDto } | null)?.ticket;
  const { data: fetched } = useQuery({
    queryKey: ['ticket', id],
    queryFn: () => api.get<TicketDto>(`/guest/tickets/${id}`),
    enabled: Boolean(id && !stateTicket),
  });

  const ticket = stateTicket || fetched;

  return (
    <AppShell>
      <main className="flex-1 flex flex-col items-center justify-center px-5 py-10">
        <div className="w-16 h-16 rounded-full bg-stayx-successSoft flex items-center justify-center">
          <Check className="w-8 h-8 text-stayx-success" strokeWidth={2.5} />
        </div>
        <h1 data-testid="order-placed-title" className="mt-5 text-[22px] font-bold text-stayx-text">
          {t('dining.orderPlaced')}
        </h1>
        <p className="mt-1.5 text-[13px] text-stayx-muted">{t('dining.orderPlacedSubtitle')}</p>

        {ticket && (
          <>
            <div className="mt-6 w-full rounded-2xl bg-stayx-surface border border-stayx-border p-4 space-y-2.5 text-[13.5px]">
              <div className="flex justify-between">
                <span className="text-stayx-muted">{t('dining.orderRef')}</span>
                <span className="font-bold text-stayx-text">{ticket.requestReference}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-stayx-muted">{t('common.room')}</span>
                <span className="font-semibold text-stayx-text">
                  {t('common.room')} {ticket.roomNumber || bootstrap?.room.roomNumber}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-stayx-muted">{t('dining.amount')}</span>
                <span className="font-bold text-stayx-text">
                  {symbol}
                  {ticket.grandTotal.toLocaleString('en-IN')}
                  {ticket.paymentMethod === 'CHARGE_TO_ROOM'
                    ? ` (${t('dining.chargedToRoom')})`
                    : ''}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-stayx-muted">{t('dining.delivery')}</span>
                <span className="font-semibold text-stayx-text">
                  {ticket.preferredTimeLabel || t('common.asap')}
                </span>
              </div>
            </div>

            {ticket.description && (
              <div className="mt-3 w-full rounded-xl border border-stayx-border px-4 py-2.5 text-[12.5px] text-stayx-text">
                {ticket.description}
              </div>
            )}
          </>
        )}

        <div className="mt-6 w-full space-y-2.5">
          <button
            type="button"
            data-testid="track-order-btn"
            onClick={() => navigate(`/requests/${id}`)}
            className="w-full h-12 rounded-xl bg-stayx-navy text-white text-[15px] font-semibold"
          >
            {t('dining.trackOrder')}
          </button>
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
