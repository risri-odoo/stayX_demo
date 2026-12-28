import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { AppShell } from '../components/AppShell';
import { StayXLogo } from '../components/StayXLogo';
import { useSession } from '../store/SessionContext';

export function WelcomePage() {
  const navigate = useNavigate();
  const { t } = useTranslation();
  const { bootstrap } = useSession();

  useEffect(() => {
    const timer = setTimeout(() => {
      navigate('/language', { replace: true });
    }, 2600);
    return () => clearTimeout(timer);
  }, [navigate]);

  const firstName = bootstrap?.guest.firstName || 'Guest';
  const roomNumber = bootstrap?.room.roomNumber || '';

  return (
    <AppShell dark>
      <main
        onClick={() => navigate('/language', { replace: true })}
        className="flex-1 flex flex-col items-center justify-center px-8 text-center cursor-pointer"
      >
        <StayXLogo variant="dark" size="lg" />
        <h1 className="mt-6 text-[24px] font-bold tracking-tight text-white">
          {t('welcome.greeting', { name: firstName })}
        </h1>
        <p className="mt-2 text-[14px] text-white/75">{t('welcome.subtitle')}</p>
        {roomNumber && (
          <div className="mt-5 px-5 py-1.5 rounded-full bg-white/10 border border-white/20 text-[13px] font-medium text-white">
            {t('welcome.roomBadge', { room: roomNumber })}
          </div>
        )}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            navigate('/language', { replace: true });
          }}
          className="mt-10 px-8 h-11 rounded-full bg-white/15 hover:bg-white/20 text-white text-[14px] font-semibold transition"
        >
          {t('welcome.continue')}
        </button>
      </main>
    </AppShell>
  );
}
