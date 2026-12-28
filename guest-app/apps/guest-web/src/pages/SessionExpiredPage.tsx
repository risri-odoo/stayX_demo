import { useTranslation } from 'react-i18next';
import { AlertCircle } from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { useSession } from '../store/SessionContext';

export function SessionExpiredPage() {
  const { t } = useTranslation();
  const { qrContext } = useSession();
  const room = qrContext?.room.roomNumber || '508';

  return (
    <AppShell>
      <main className="flex-1 flex flex-col items-center justify-center px-7 text-center">
        <div className="w-16 h-16 rounded-full bg-stayx-surface flex items-center justify-center">
          <AlertCircle className="w-7 h-7 text-stayx-muted" />
        </div>
        <h1 className="mt-5 text-[22px] font-bold text-stayx-text">{t('expired.title')}</h1>
        <p className="mt-2 text-[13.5px] text-stayx-muted leading-relaxed">
          {t('expired.body', { room })}
        </p>

        <div className="mt-5 w-full rounded-2xl bg-stayx-surface border border-stayx-border px-4 py-3.5 text-[13px] font-medium text-stayx-text leading-relaxed">
          {t('expired.warning')}
        </div>

        <p className="mt-5 text-[12.5px] text-stayx-muted leading-relaxed">
          {t('expired.help')}
        </p>
      </main>
    </AppShell>
  );
}
