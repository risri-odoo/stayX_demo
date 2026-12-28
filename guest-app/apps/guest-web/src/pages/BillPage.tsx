import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { AppShell } from '../components/AppShell';
import { TopHeader } from '../components/TopHeader';
import { api } from '../services/api';
import { useSession } from '../store/SessionContext';

interface BillResponse {
  disclaimer: string;
  total: number;
  items: Array<{
    id: string;
    requestReference: string;
    title: string;
    currency: string;
    grandTotal: number;
    paymentMethod: string;
    billingStatus: string;
    createdAt: string;
  }>;
}

export function BillPage() {
  const navigate = useNavigate();
  const { t } = useTranslation();
  const { bootstrap } = useSession();
  const symbol = bootstrap?.hotel.currencySymbol || '₹';

  const { data, isLoading } = useQuery({
    queryKey: ['guest-bill'],
    queryFn: () => api.get<BillResponse>('/guest/bill'),
  });

  return (
    <AppShell>
      <TopHeader title={t('bill.title')} backTo="/home" />
      <main className="flex-1 min-h-0 overflow-y-auto px-4 pt-3 pb-6 space-y-3 safe-bottom">
        <div className="rounded-xl bg-stayx-warnSoft border border-stayx-warnBorder px-3.5 py-3 text-[12px] text-stayx-warn">
          <div className="font-bold tracking-wide text-[10.5px] uppercase">{t('bill.badge')}</div>
          <p className="mt-1 leading-relaxed">{data?.disclaimer || t('bill.disclaimer')}</p>
        </div>

        {isLoading ? (
          <p className="text-sm text-stayx-muted py-6 text-center">{t('common.loading')}</p>
        ) : !data || data.items.length === 0 ? (
          <p className="text-sm text-stayx-muted py-10 text-center">{t('bill.empty')}</p>
        ) : (
          <>
            {data.items.map((item) => (
              <div
                key={item.id}
                className="rounded-2xl border border-stayx-border bg-white p-4 shadow-card"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-[14px] font-bold text-stayx-text">
                      {item.requestReference}
                    </div>
                    <div className="text-[12px] text-stayx-muted mt-0.5">{item.title}</div>
                  </div>
                  <div className="text-[15px] font-bold text-stayx-text">
                    {symbol}
                    {item.grandTotal.toLocaleString('en-IN')}
                  </div>
                </div>
                <div className="mt-2.5 flex items-center justify-between text-[12px]">
                  <span className="text-stayx-muted">{t('bill.pmsPosting')}</span>
                  <span className="px-2.5 py-0.5 rounded-full bg-stayx-infoSoft text-stayx-info text-[11px] font-semibold">
                    {item.billingStatus === 'POSTED_TO_PMS' || item.billingStatus === 'RECONCILED'
                      ? 'Confirmed'
                      : t('bill.pendingConfirmation')}
                  </span>
                </div>
              </div>
            ))}

            <div className="rounded-2xl bg-stayx-surface border border-stayx-border px-4 py-3.5 flex items-center justify-between">
              <span className="text-[13.5px] font-semibold text-stayx-text">{t('bill.total')}</span>
              <span className="text-[16px] font-bold text-stayx-navy">
                {symbol}
                {data.total.toLocaleString('en-IN')}
              </span>
            </div>
          </>
        )}

        <button
          type="button"
          onClick={() => navigate('/chat', { state: { origin: '/bill' } })}
          className="w-full h-11 rounded-xl border border-stayx-border text-[14px] font-semibold text-stayx-text hover:bg-stayx-surface transition"
        >
          {t('common.chatWithReception')}
        </button>
      </main>
    </AppShell>
  );
}
