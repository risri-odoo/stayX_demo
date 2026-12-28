import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  AlertTriangle,
  Droplets,
  Flame,
  HeartPulse,
  PhoneCall,
  ShieldAlert,
  Zap,
} from 'lucide-react';
import { AppShell } from '../../components/AppShell';
import { TopHeader } from '../../components/TopHeader';
import { useSession } from '../../store/SessionContext';
import { resolveReceptionPhone } from '../../utils/contact';

const EMERGENCY_ITEMS = [
  { code: 'FIRE_SMOKE', icon: Flame },
  { code: 'MEDICAL_EMERGENCY', icon: HeartPulse },
  { code: 'SAFETY_SECURITY', icon: ShieldAlert },
  { code: 'WATER_FLOODING', icon: Droplets },
  { code: 'ELECTRICAL_HAZARD', icon: Zap },
  { code: 'OTHER_EMERGENCY', icon: AlertTriangle },
] as const;

export function EmergencyHubPage() {
  const navigate = useNavigate();
  const { t } = useTranslation();
  const { bootstrap } = useSession();
  const phone = resolveReceptionPhone(
    bootstrap?.hotel.emergencyPhone || bootstrap?.hotel.receptionPhone,
  );

  return (
    <AppShell>
      <TopHeader
        title=""
        backTo="/home"
        leftSlot={
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => navigate(-1)}
              className="w-9 h-9 rounded-full bg-stayx-surface border border-stayx-border flex items-center justify-center text-stayx-text"
              aria-label={t('common.back')}
            >
              ‹
            </button>
            <h1 className="text-[17px] font-bold text-stayx-sos">{t('emergency.title')}</h1>
          </div>
        }
      />

      <main className="flex-1 overflow-y-auto px-4 pb-6 space-y-3.5">
        <div className="aspect-[16/6] w-full rounded-2xl bg-stayx-surface overflow-hidden">
          <img
            src="/images/departments/emergency-banner.jpg"
            alt="Hotel Reception"
            className="w-full h-full object-cover"
          />
        </div>

        <p className="text-[13px] text-stayx-muted leading-snug">{t('emergency.intro')}</p>

        <a
          href={phone.href}
          data-testid="emergency-call-btn"
          className="w-full min-h-12 px-4 py-2.5 rounded-xl bg-stayx-sos text-white flex items-center justify-center gap-2.5 shadow-sm hover:bg-stayx-sosDark transition"
        >
          <PhoneCall className="w-4 h-4 shrink-0" />
          <span className="flex flex-col leading-tight text-left">
            <span className="text-[13.5px] font-bold">{t('emergency.callHotel')}</span>
            <span className="text-[12px] font-medium text-white/90">{phone.display}</span>
          </span>
        </a>

        <div className="grid grid-cols-2 gap-2.5 pt-1">
          {EMERGENCY_ITEMS.map(({ code, icon: Icon }) => (
            <button
              key={code}
              type="button"
              data-testid={`sos-cat-${code}`}
              onClick={() => navigate(`/emergency/request/${code}`)}
              className="rounded-2xl border border-stayx-border bg-white p-3.5 text-left shadow-card hover:bg-stayx-sosSoft hover:border-stayx-sosBorder active:scale-[0.98] transition"
            >
              <Icon className="w-5 h-5 text-stayx-sos mb-2" />
              <div className="text-[13.5px] font-bold text-stayx-text leading-tight">
                {t(`emergency.categories.${code}.title`)}
              </div>
              <div className="mt-1 text-[11px] text-stayx-muted leading-snug">
                {t(`emergency.categories.${code}.desc`)}
              </div>
            </button>
          ))}
        </div>
      </main>
    </AppShell>
  );
}
