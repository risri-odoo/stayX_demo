import React from 'react';
import { WifiOff } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useSession } from '../store/SessionContext';

export function AppShell({
  children,
  dark = false,
}: {
  children: React.ReactNode;
  dark?: boolean;
}) {
  const { isOnline } = useSession();
  const { t } = useTranslation();

  return (
    <div className="min-h-dvh w-full flex justify-center bg-[#E8ECF2] sm:py-4">
      <div
        className={`relative w-full max-w-[430px] h-dvh sm:h-[min(874px,calc(100dvh-2rem))] sm:rounded-[32px] sm:shadow-2xl flex flex-col overflow-hidden ${
          dark ? 'bg-stayx-navyDark text-white' : 'bg-white text-stayx-text'
        }`}
      >
        {!isOnline && (
          <div className="bg-amber-100 border-b border-amber-300 text-amber-900 px-4 py-2 text-xs flex items-center gap-2 shrink-0 safe-top">
            <WifiOff className="w-4 h-4 shrink-0" />
            <span>{t('common.offlineBanner')}</span>
          </div>
        )}
        {children}
      </div>
    </div>
  );
}
