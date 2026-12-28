import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { AppShell } from '../../components/AppShell';
import { TopHeader } from '../../components/TopHeader';

const CATEGORIES = [
  {
    code: 'ELECTRICAL_HVAC',
    titleKey: 'maintenance.categories.ELECTRICAL_HVAC',
    subtitle: 'AC Not Cooling · AC Not Turning On · Fan Not Working',
  },
  {
    code: 'PLUMBING_BATHROOM',
    titleKey: 'maintenance.categories.PLUMBING_BATHROOM',
    subtitle: 'Water Leakage · Tap / Faucet Issue · Shower Issue',
  },
  {
    code: 'OTHER_MAINTENANCE',
    titleKey: 'maintenance.categories.OTHER_MAINTENANCE',
    subtitle: 'Door Lock Issue · Window Issue · Furniture Damage',
  },
];

export function MaintenanceHubPage() {
  const navigate = useNavigate();
  const { t } = useTranslation();

  return (
    <AppShell>
      <TopHeader title={t('maintenance.title')} backTo="/home" />
      <main className="flex-1 overflow-y-auto px-4 pb-6">
        <p className="text-[13px] text-stayx-muted mb-4">{t('maintenance.subtitle')}</p>
        <div className="space-y-3">
          {CATEGORIES.map((cat) => (
            <button
              key={cat.code}
              type="button"
              data-testid={`mnt-cat-${cat.code}`}
              onClick={() => navigate(`/maintenance/category/${cat.code}`)}
              className="w-full rounded-2xl bg-stayx-surface border border-stayx-border p-4 text-left hover:bg-stayx-surfaceHover active:scale-[0.99] transition"
            >
              <h3 className="text-[15px] font-bold text-stayx-text">{t(cat.titleKey)}</h3>
              <p className="mt-1 text-[12px] text-stayx-muted">{cat.subtitle}</p>
            </button>
          ))}
        </div>
      </main>
    </AppShell>
  );
}
