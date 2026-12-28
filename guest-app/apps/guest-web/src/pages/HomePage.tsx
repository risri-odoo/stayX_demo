import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  ArrowLeftRight,
  Check,
  ChevronRight,
  Clock,
  Compass,
  Droplets,
  Layers,
  MessageSquare,
  ReceiptText,
  Sparkles,
  Wifi,
} from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { TopHeader } from '../components/TopHeader';
import { useSession } from '../store/SessionContext';

export function HomePage() {
  const navigate = useNavigate();
  const { t } = useTranslation();
  const { bootstrap } = useSession();
  const [wifiCopied, setWifiCopied] = useState(false);

  const hour = new Date().getHours();
  const greetingKey =
    hour < 12 ? 'home.morning' : hour < 17 ? 'home.afternoon' : 'home.evening';

  const hotelName = bootstrap?.hotel.name;
  const roomNumber = bootstrap?.room.roomNumber;
  const firstName = bootstrap?.guest.firstName || 'Guest';
  const wifi = bootstrap?.room.wifi;
  const checkoutTime = bootstrap?.room.checkoutTime;
  const billEnabled =
    bootstrap?.features.billTabEnabled ||
    import.meta.env.VITE_ENABLE_GUEST_BILL_TAB === 'true';

  const handleCopyWifi = async () => {
    if (!wifi) return;
    const text = wifi.password ? `${wifi.ssid} / ${wifi.password}` : wifi.ssid;
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // clipboard fallback ignored in non-HTTPS contexts
    }
    setWifiCopied(true);
    setTimeout(() => setWifiCopied(false), 2000);
  };

  const quickActions = [
    {
      key: 'water',
      label: t('home.quick.water'),
      icon: Droplets,
      iconClass: 'text-sky-600',
      onClick: () =>
        navigate('/housekeeping/amenities?item=BOTTLED_WATER', {
          state: { origin: '/home', fromQuick: true },
        }),
    },
    {
      key: 'towels',
      label: t('home.quick.towels'),
      icon: Layers,
      iconClass: 'text-blue-600',
      onClick: () =>
        navigate('/housekeeping/amenities?item=BATH_TOWEL', {
          state: { origin: '/home', fromQuick: true },
        }),
    },
    {
      key: 'cleanRoom',
      label: t('home.quick.cleanRoom'),
      icon: Sparkles,
      iconClass: 'text-amber-500',
      onClick: () =>
        navigate('/housekeeping/request?service=ROOM_CLEANING', {
          state: { origin: '/home', fromQuick: true },
        }),
    },
    {
      key: 'lateCheckout',
      label: t('home.quick.lateCheckout'),
      icon: Clock,
      iconClass: 'text-slate-600',
      onClick: () =>
        navigate('/chat', {
          state: {
            origin: '/home',
            fromQuick: true,
            prefill: t('chat.lateCheckoutPrefill'),
          },
        }),
    },
  ];

  const departments = [
    {
      key: 'dining',
      title: t('home.dept.dining'),
      image: '/images/departments/in-room-dining.jpg',
      onClick: () => navigate('/dining', { state: { origin: '/home' } }),
    },
    {
      key: 'housekeeping',
      title: t('home.dept.housekeeping'),
      image: '/images/departments/housekeeping.jpg',
      onClick: () => navigate('/housekeeping', { state: { origin: '/home' } }),
    },
    {
      key: 'maintenance',
      title: t('home.dept.maintenance'),
      image: '/images/departments/maintenance.jpg',
      onClick: () => navigate('/maintenance', { state: { origin: '/home' } }),
    },
    {
      key: 'frontDesk',
      title: t('home.dept.frontDesk'),
      image: '/images/departments/front-desk.jpg',
      onClick: () => navigate('/chat', { state: { origin: '/home' } }),
    },
  ];

  return (
    <AppShell>
      <TopHeader
        showBack={false}
        leftSlot={
          <div className="flex items-center gap-2 min-w-0">
            <Compass className="w-[18px] h-[18px] text-stayx-muted shrink-0" />
            <span className="text-[14px] font-semibold text-stayx-text truncate">
              {hotelName && roomNumber
                ? `${hotelName} · ${t('common.room')} ${roomNumber}`
                : hotelName || ''}
            </span>
          </div>
        }
      />

      <main className="flex-1 min-h-0 overflow-y-auto px-4 pb-6 safe-bottom">
        <h2
          data-testid="home-greeting"
          className="mt-2 text-[26px] font-extrabold tracking-tight text-stayx-navy leading-tight"
        >
          {t(greetingKey, { name: firstName })}
        </h2>

        {/* Metadata chips — dynamically hidden when backend config is absent */}
        {(wifi || checkoutTime || billEnabled) && (
          <div className="mt-3.5 flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
            {wifi && (
              <button
                type="button"
                onClick={() => void handleCopyWifi()}
                className="shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-stayx-surface border border-stayx-border text-[12px] font-medium text-stayx-text active:scale-95 transition"
              >
                {wifiCopied ? (
                  <Check className="w-3.5 h-3.5 text-stayx-success" />
                ) : (
                  <Wifi className="w-3.5 h-3.5 text-stayx-muted" />
                )}
                {wifiCopied ? t('home.wifiCopied') : t('home.wifiCopy')}
              </button>
            )}
            {checkoutTime && (
              <span className="shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-stayx-surface border border-stayx-border text-[12px] font-medium text-stayx-text">
                <Clock className="w-3.5 h-3.5 text-stayx-muted" />
                {t('home.checkout', { time: checkoutTime })}
              </span>
            )}
            {billEnabled && (
              <button
                type="button"
                onClick={() => navigate('/bill', { state: { origin: '/home' } })}
                className="shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-stayx-surface border border-stayx-border text-[12px] font-medium text-stayx-text active:scale-95 transition"
              >
                <ReceiptText className="w-3.5 h-3.5 text-stayx-muted" />
                {t('home.liveBill')}
              </button>
            )}
          </div>
        )}

        {/* 1-Tap Quick Requests (Balanced 2x2 Grid) */}
        <section className="mt-6">
          <h3 className="text-[15px] font-bold text-stayx-text mb-3">
            {t('home.quickRequests')}
          </h3>
          <div className="grid grid-cols-2 gap-2.5">
            {quickActions.map((action) => {
              const Icon = action.icon;
              return (
                <button
                  key={action.key}
                  type="button"
                  data-testid={`quick-${action.key}`}
                  onClick={action.onClick}
                  className="h-11 px-3 rounded-full bg-white border border-stayx-border shadow-card flex items-center justify-center gap-2 text-[13px] font-semibold text-stayx-text hover:bg-stayx-surface active:scale-[0.98] transition"
                >
                  <Icon className={`w-4 h-4 shrink-0 ${action.iconClass}`} />
                  <span className="truncate">{action.label}</span>
                </button>
              );
            })}
          </div>
        </section>

        {/* Departments (Balanced 2x2 Photo Card Grid) */}
        <section className="mt-6">
          <h3 className="text-[15px] font-bold text-stayx-text mb-3">
            {t('home.departments')}
          </h3>
          <div className="grid grid-cols-2 gap-3">
            {departments.map((dept) => (
              <button
                key={dept.key}
                type="button"
                data-testid={`dept-${dept.key}`}
                onClick={dept.onClick}
                className="group rounded-2xl border border-stayx-border bg-white shadow-card overflow-hidden text-left active:scale-[0.98] transition"
              >
                <div className="aspect-[4/3] w-full bg-stayx-surface overflow-hidden">
                  <img
                    src={dept.image}
                    alt={dept.title}
                    className="w-full h-full object-cover group-hover:scale-105 transition duration-300"
                    loading="lazy"
                  />
                </div>
                <div className="px-3 py-2.5 flex items-center justify-between gap-1">
                  <span className="text-[13.5px] font-bold text-stayx-text leading-tight">
                    {dept.title}
                  </span>
                  <ChevronRight className="w-4 h-4 text-stayx-muted shrink-0" />
                </div>
              </button>
            ))}
          </div>
        </section>

        {/* Inline Guest Links replacing removed Bottom Navigation */}
        <section className="mt-6 grid grid-cols-2 gap-2.5">
          <button
            type="button"
            data-testid="home-requests-link"
            onClick={() => navigate('/requests', { state: { origin: '/home' } })}
            className="h-12 px-3 rounded-2xl bg-stayx-surface border border-stayx-border flex items-center justify-center gap-2 text-[13.5px] font-semibold text-stayx-navy hover:bg-stayx-surfaceHover active:scale-[0.98] transition"
          >
            <ArrowLeftRight className="w-4 h-4 shrink-0" />
            <span className="truncate">{t('home.myRequests')}</span>
          </button>
          <button
            type="button"
            data-testid="home-chat-link"
            onClick={() => navigate('/chat', { state: { origin: '/home' } })}
            className="h-12 px-3 rounded-2xl bg-stayx-surface border border-stayx-border flex items-center justify-center gap-2 text-[13.5px] font-semibold text-stayx-navy hover:bg-stayx-surfaceHover active:scale-[0.98] transition"
          >
            <MessageSquare className="w-4 h-4 shrink-0" />
            <span className="truncate">{t('home.chatReception')}</span>
          </button>
        </section>
      </main>
    </AppShell>
  );
}
