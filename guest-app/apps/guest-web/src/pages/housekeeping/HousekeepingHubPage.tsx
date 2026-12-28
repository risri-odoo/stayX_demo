import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { AppShell } from '../../components/AppShell';
import { TopHeader } from '../../components/TopHeader';

export function HousekeepingHubPage() {
  const navigate = useNavigate();
  const { t } = useTranslation();

  const cards = [
    {
      key: 'general',
      title: t('housekeeping.generalTitle'),
      desc: t('housekeeping.generalDesc'),
      onClick: () => navigate('/housekeeping/request'),
    },
    {
      key: 'amenities',
      title: t('housekeeping.amenitiesTitle'),
      desc: t('housekeeping.amenitiesDesc'),
      onClick: () => navigate('/housekeeping/amenities'),
    },
    {
      key: 'other',
      title: t('housekeeping.otherTitle'),
      desc: t('housekeeping.otherDesc'),
      onClick: () => navigate('/chat'),
    },
  ];

  return (
    <AppShell>
      <TopHeader title={t('housekeeping.title')} backTo="/home" />
      <main className="flex-1 overflow-y-auto px-4 pb-6">
        <p className="text-[13px] text-stayx-muted mb-4">{t('housekeeping.subtitle')}</p>
        <div className="space-y-3">
          {cards.map((c) => (
            <button
              key={c.key}
              type="button"
              data-testid={`hk-card-${c.key}`}
              onClick={c.onClick}
              className="w-full rounded-2xl bg-stayx-surface border border-stayx-border p-4 text-left hover:bg-stayx-surfaceHover active:scale-[0.99] transition"
            >
              <h3 className="text-[15px] font-bold text-stayx-text">{c.title}</h3>
              <p className="mt-1 text-[12.5px] text-stayx-muted leading-snug">{c.desc}</p>
            </button>
          ))}
        </div>
      </main>
    </AppShell>
  );
}
