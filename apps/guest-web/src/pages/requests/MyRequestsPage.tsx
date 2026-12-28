import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { SOCKET_EVENTS } from '@stayx/shared';
import { AppShell } from '../../components/AppShell';
import { TopHeader } from '../../components/TopHeader';
import { StatusBadge } from '../../components/StatusBadge';
import { api } from '../../services/api';
import { useSession } from '../../store/SessionContext';
import type { TicketDto } from '../../types';

const FILTERS = ['ALL', 'DINING', 'HOUSEKEEPING', 'MAINTENANCE'] as const;

export function MyRequestsPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { t } = useTranslation();
  const { socket } = useSession();
  const queryClient = useQueryClient();
  const [filter, setFilter] = useState<string>('ALL');

  const origin = (location.state as { origin?: string } | null)?.origin || '/home';

  const { data: tickets = [], isLoading } = useQuery({
    queryKey: ['guest-tickets'],
    queryFn: () => api.get<TicketDto[]>('/guest/tickets'),
  });

  // Live Socket.IO updates keep My Requests synchronized without refresh
  useEffect(() => {
    if (!socket) return;
    const refresh = () => {
      void queryClient.invalidateQueries({ queryKey: ['guest-tickets'] });
    };
    socket.on(SOCKET_EVENTS.TICKET_CREATED, refresh);
    socket.on(SOCKET_EVENTS.TICKET_ACCEPTED, refresh);
    socket.on(SOCKET_EVENTS.TICKET_UPDATED, refresh);
    socket.on(SOCKET_EVENTS.TICKET_COMPLETED, refresh);
    return () => {
      socket.off(SOCKET_EVENTS.TICKET_CREATED, refresh);
      socket.off(SOCKET_EVENTS.TICKET_ACCEPTED, refresh);
      socket.off(SOCKET_EVENTS.TICKET_UPDATED, refresh);
      socket.off(SOCKET_EVENTS.TICKET_COMPLETED, refresh);
    };
  }, [socket, queryClient]);

  const filtered = tickets.filter((tk) =>
    filter === 'ALL' ? true : tk.department === filter,
  );

  return (
    <AppShell>
      <TopHeader
        title={t('requests.title')}
        onBack={() => navigate(origin, { replace: true })}
      />

      <div className="shrink-0 px-4 py-2 flex items-center gap-2 overflow-x-auto no-scrollbar">
        {FILTERS.map((f) => {
          const active = filter === f;
          return (
            <button
              key={f}
              type="button"
              data-testid={`req-filter-${f}`}
              onClick={() => setFilter(f)}
              className={`shrink-0 px-3.5 py-1.5 rounded-full text-[12px] font-semibold border transition ${
                active
                  ? 'bg-stayx-navy text-white border-stayx-navy'
                  : 'bg-white text-stayx-muted border-stayx-border'
              }`}
            >
              {t(`requests.filters.${f}`)}
            </button>
          );
        })}
      </div>

      <main className="flex-1 min-h-0 overflow-y-auto px-4 pt-2 pb-6 space-y-2.5 safe-bottom">
        {isLoading ? (
          <p className="py-12 text-center text-sm text-stayx-muted">{t('common.loading')}</p>
        ) : filtered.length === 0 ? (
          <p className="py-16 text-center text-[13.5px] text-stayx-muted">{t('requests.empty')}</p>
        ) : (
          filtered.map((tk) => {
            const time = new Date(tk.createdAt).toLocaleTimeString([], {
              hour: '2-digit',
              minute: '2-digit',
            });
            return (
              <button
                key={tk.id}
                type="button"
                data-testid={`ticket-row-${tk.requestReference}`}
                onClick={() => navigate(`/requests/${tk.id}`)}
                className="w-full rounded-2xl bg-stayx-surface border border-stayx-border px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-stayx-surfaceHover active:scale-[0.99] transition"
              >
                <div className="min-w-0">
                  <div className="text-[14px] font-bold text-stayx-text truncate">{tk.title}</div>
                  <div className="mt-0.5 text-[11.5px] text-stayx-muted">
                    {tk.requestReference} · {time}
                  </div>
                </div>
                <StatusBadge status={tk.status} cancelled={Boolean(tk.cancelledAtUtc)} />
              </button>
            );
          })
        )}
      </main>
    </AppShell>
  );
}
