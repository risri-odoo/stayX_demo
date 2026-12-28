import { useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ChevronRight } from 'lucide-react';
import { AppShell } from '../../components/AppShell';
import { TopHeader } from '../../components/TopHeader';

const ISSUE_LISTS: Record<string, { titleKey: string; issues: Array<{ code: string; label: string }> }> = {
  ELECTRICAL_HVAC: {
    titleKey: 'maintenance.categories.ELECTRICAL_HVAC',
    issues: [
      { code: 'AC_NOT_COOLING', label: 'AC Not Cooling' },
      { code: 'AC_NOT_TURNING_ON', label: 'AC Not Turning On' },
      { code: 'FAN_NOT_WORKING', label: 'Fan Not Working' },
      { code: 'LIGHT_NOT_WORKING', label: 'Light Not Working' },
      { code: 'POWER_SOCKET_NOT_WORKING', label: 'Power Socket Not Working' },
      { code: 'TELEVISION_ISSUE', label: 'Television Issue' },
      { code: 'OTHER_ELECTRICAL', label: 'Other Issue' },
    ],
  },
  PLUMBING_BATHROOM: {
    titleKey: 'maintenance.categories.PLUMBING_BATHROOM',
    issues: [
      { code: 'WATER_LEAKAGE', label: 'Water Leakage' },
      { code: 'TAP_FAUCET_ISSUE', label: 'Tap / Faucet Issue' },
      { code: 'SHOWER_ISSUE', label: 'Shower Issue' },
      { code: 'TOILET_FLUSH_ISSUE', label: 'Toilet Flush Issue' },
      { code: 'BLOCKED_DRAIN', label: 'Blocked Drain' },
      { code: 'HOT_WATER_ISSUE', label: 'Hot Water Issue' },
      { code: 'OTHER_PLUMBING', label: 'Other Issue' },
    ],
  },
  OTHER_MAINTENANCE: {
    titleKey: 'maintenance.categories.OTHER_MAINTENANCE',
    issues: [
      { code: 'DOOR_LOCK_ISSUE', label: 'Door Lock Issue' },
      { code: 'WINDOW_ISSUE', label: 'Window Issue' },
      { code: 'FURNITURE_DAMAGE', label: 'Furniture Damage' },
      { code: 'WARDROBE_ISSUE', label: 'Wardrobe Issue' },
      { code: 'OTHER_GENERAL', label: 'Other Issue' },
    ],
  },
};

export function MaintenanceCategoryPage() {
  const { category = 'ELECTRICAL_HVAC' } = useParams<{ category: string }>();
  const navigate = useNavigate();
  const { t } = useTranslation();

  const config = ISSUE_LISTS[category] ?? ISSUE_LISTS.ELECTRICAL_HVAC;

  return (
    <AppShell>
      <TopHeader title={t(config.titleKey)} backTo="/maintenance" />

      <main className="flex-1 overflow-y-auto px-4 pb-6 space-y-2.5">
        {/* Emergency redirect banner matching Screens 19–21 */}
        <button
          type="button"
          onClick={() => navigate('/emergency')}
          className="w-full rounded-2xl bg-stayx-sosSoft border border-stayx-sosBorder px-4 py-3 text-left"
        >
          <div className="text-[13px] font-bold text-stayx-text">
            {t('maintenance.emergencyBanner')}
          </div>
          <div className="text-[12.5px] font-semibold text-stayx-sos mt-0.5">
            {t('maintenance.emergencyLink')}
          </div>
        </button>

        {config.issues.map((issue) => (
          <button
            key={issue.code}
            type="button"
            data-testid={`mnt-issue-${issue.code}`}
            onClick={() =>
              navigate('/maintenance/report', {
                state: { category, issueCode: issue.code, issueLabel: issue.label },
              })
            }
            className="w-full rounded-2xl border border-stayx-border bg-white px-4 py-3.5 flex items-center justify-between text-left hover:bg-stayx-surface active:scale-[0.99] transition"
          >
            <span className="text-[14.5px] font-semibold text-stayx-text">{issue.label}</span>
            <ChevronRight className="w-4 h-4 text-stayx-muted shrink-0" />
          </button>
        ))}
      </main>
    </AppShell>
  );
}
