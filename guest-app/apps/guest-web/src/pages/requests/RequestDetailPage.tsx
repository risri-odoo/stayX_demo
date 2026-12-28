import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { SOCKET_EVENTS, TICKET_STATUSES } from '@stayx/shared';
import { AppShell } from '../../components/AppShell';
import { TopHeader } from '../../components/TopHeader';
import { StatusBadge } from '../../components/StatusBadge';
import { api, ApiClientError } from '../../services/api';
import { useSession } from '../../store/SessionContext';
import type { TicketDto } from '../../types';

const STATUS_LABELS: Record<string, string> = {
  PENDING: 'common.pending',
  STAFF_ASSIGNED: 'common.staffAssigned',
  IN_PROGRESS: 'common.inProgress',
  COMPLETED: 'common.completed',
};

export function RequestDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { t } = useTranslation();
  const { socket, bootstrap } = useSession();
  const queryClient = useQueryClient();

  const [cancelling, setCancelling] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const { data: ticket, isLoading } = useQuery({
    queryKey: ['ticket', id],
    queryFn: () => api.get<TicketDto>(`/guest/tickets/${id}`),
    enabled: Boolean(id),
  });

  useEffect(() => {
    if (!socket || !id) return;
    const onUpdate = (updated: TicketDto) => {
      if (updated.id === id) {
        queryClient.setQueryData(['ticket', id], updated);
      }
    };
    socket.on(SOCKET_EVENTS.TICKET_ACCEPTED, onUpdate);
    socket.on(SOCKET_EVENTS.TICKET_UPDATED, onUpdate);
    socket.on(SOCKET_EVENTS.TICKET_COMPLETED, onUpdate);
    return () => {
      socket.off(SOCKET_EVENTS.TICKET_ACCEPTED, onUpdate);
      socket.off(SOCKET_EVENTS.TICKET_UPDATED, onUpdate);
      socket.off(SOCKET_EVENTS.TICKET_COMPLETED, onUpdate);
    };
  }, [socket, id, queryClient]);

  const handleCancel = async () => {
    if (!id || cancelling) return;
    setCancelling(true);
    setError(null);
    try {
      const updated = await api.post<TicketDto>(`/guest/tickets/${id}/cancel`);
      queryClient.setQueryData(['ticket', id], updated);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Could not cancel request.');
    } finally {
      setCancelling(false);
    }
  };

  if (isLoading || !ticket) {
    return (
      <AppShell>
        <TopHeader title={t('requests.detailTitle')} backTo="/requests" />
        <div className="flex-1 flex items-center justify-center text-sm text-stayx-muted">
          {t('common.loading')}
        </div>
      </AppShell>
    );
  }

  const currentIdx = TICKET_STATUSES.indexOf(ticket.status);
  const canCancel = ticket.status === 'PENDING' && !ticket.cancelledAtUtc;
  const canRate = ticket.status === 'COMPLETED' && !ticket.rating && !ticket.cancelledAtUtc;
  const time = new Date(ticket.createdAt).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  });

  return (
    <AppShell>
      <TopHeader
        title={ticket.department === 'DINING' ? t('dining.trackingTitle') : t('requests.detailTitle')}
        backTo="/requests"
      />

      <main className="flex-1 min-h-0 overflow-y-auto px-4 pt-3 pb-6 space-y-5">
        <div className="rounded-2xl bg-stayx-surface border border-stayx-border p-4">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <h2 className="text-[15px] font-bold text-stayx-text">{ticket.title}</h2>
              <p className="mt-1 text-[12px] text-stayx-muted">
                {t('common.reference')} {ticket.requestReference} · {t('common.room')}{' '}
                {ticket.roomNumber || bootstrap?.room.roomNumber} · {time}
              </p>
              <p className="mt-0.5 text-[12px] text-stayx-muted">
                {t('common.department')}: {ticket.department}
              </p>
            </div>
            <StatusBadge status={ticket.status} cancelled={Boolean(ticket.cancelledAtUtc)} />
          </div>
        </div>

        {/* Canonical 4-step status timeline aligned with Spec v1.2 */}
        <section>
          <h3 className="text-[13.5px] font-bold text-stayx-text mb-3">
            {t('dining.liveProgress')}
          </h3>
          <div className="space-y-3 pl-1">
            {TICKET_STATUSES.map((status, idx) => {
              const reached = !ticket.cancelledAtUtc && idx <= currentIdx;
              const isCurrent = !ticket.cancelledAtUtc && idx === currentIdx;
              return (
                <div key={status} className="flex items-center gap-3">
                  <span
                    className={`w-3.5 h-3.5 rounded-full border-2 shrink-0 ${
                      reached
                        ? 'bg-stayx-navy border-stayx-navy'
                        : 'bg-white border-stayx-border'
                    }`}
                  />
                  <span
                    className={`text-[14px] ${
                      isCurrent
                        ? 'font-bold text-stayx-navy'
                        : reached
                          ? 'font-semibold text-stayx-text'
                          : 'text-stayx-muted'
                    }`}
                  >
                    {t(STATUS_LABELS[status])}
                  </span>
                </div>
              );
            })}
          </div>
          {ticket.slaBreached && ticket.status === 'PENDING' && !ticket.cancelledAtUtc && (
            <p className="mt-3 text-[12px] text-stayx-warn bg-stayx-warnSoft border border-stayx-warnBorder rounded-xl px-3 py-2">
              This request has been escalated to Reception for immediate follow-up.
            </p>
          )}
        </section>

        {ticket.description && (
          <div className="rounded-xl border border-stayx-border p-3.5 text-[13px] text-stayx-text">
            <div className="text-[11.5px] font-bold text-stayx-muted mb-1">
              {t('dining.itemsLabel')} / Details
            </div>
            {ticket.description}
          </div>
        )}

        {error && <p className="text-[13px] text-stayx-sos">{error}</p>}

        {canCancel && (
          <div>
            <button
              type="button"
              disabled={cancelling}
              data-testid="cancel-request-btn"
              onClick={() => void handleCancel()}
              className="w-full h-11 rounded-xl bg-stayx-navy text-white text-[14px] font-semibold disabled:opacity-60"
            >
              {cancelling ? t('common.loading') : t('requests.cancelRequest')}
            </button>
            <p className="mt-2 text-[11.5px] text-stayx-muted text-center">
              {t('requests.cancelNote')}
            </p>
          </div>
        )}

        {canRate && (
          <button
            type="button"
            data-testid="rate-service-btn"
            onClick={() => navigate(`/requests/${ticket.id}/rate`, { state: { ticket } })}
            className="w-full h-12 rounded-xl bg-stayx-navy text-white text-[14.5px] font-semibold"
          >
            {t('requests.rateService')}
          </button>
        )}

        {ticket.rating && (
          <div className="rounded-xl bg-stayx-successSoft text-stayx-success px-4 py-2.5 text-[13px] font-semibold text-center">
            {t('requests.rated', { stars: ticket.rating.value })}
          </div>
        )}
      </main>

      <div className="shrink-0 z-30 bg-white border-t border-stayx-border px-4 py-3 safe-bottom">
        <button
          type="button"
          onClick={() => navigate('/chat')}
          className="w-full h-11 rounded-xl border border-stayx-border bg-white text-[14px] font-semibold text-stayx-text"
        >
          {t('common.contactReception')}
        </button>
      </div>
    </AppShell>
  );
}
