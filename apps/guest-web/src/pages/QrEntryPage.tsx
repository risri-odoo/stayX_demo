import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { AlertCircle } from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { StayXLogo } from '../components/StayXLogo';
import { api, ApiClientError } from '../services/api';
import { useSession } from '../store/SessionContext';
import type { QrResolveResponse } from '../types';

const DEMO_FALLBACK_TOKEN = 'stayx-demo-grand-plaza-room-508-token-v1';

export function QrEntryPage() {
  const { token } = useParams<{ token?: string }>();
  const navigate = useNavigate();
  const { t } = useTranslation();
  const { setQrData } = useSession();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const resolvedToken = token || sessionStorage.getItem('stayx_qr_token') || DEMO_FALLBACK_TOKEN;
    let cancelled = false;

    const timer = setTimeout(() => {
      void (async () => {
        try {
          const data = await api.post<QrResolveResponse>('/guest/qr/resolve', {
            token: resolvedToken,
          });
          if (cancelled) return;
          setQrData(resolvedToken, data);
          navigate('/pin', { replace: true });
        } catch (err) {
          if (cancelled) return;
          const message =
            err instanceof ApiClientError ? err.message : t('pin.invalidQrBody');
          setError(message);
        }
      })();
    }, 600);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [token, navigate, setQrData, t]);

  return (
    <AppShell dark>
      <main className="flex-1 flex flex-col items-center justify-center px-8 text-center">
        <StayXLogo variant="dark" size="lg" />
        <h1 className="mt-5 text-[22px] font-bold tracking-tight text-white">
          {t('brand')}
        </h1>

        {error ? (
          <div className="mt-8 bg-white/10 border border-white/15 rounded-2xl p-5 max-w-[300px]">
            <AlertCircle className="w-8 h-8 text-red-400 mx-auto mb-2" />
            <p className="text-sm font-semibold text-white">{t('pin.invalidQrTitle')}</p>
            <p className="text-xs text-white/75 mt-1.5 leading-relaxed">{error}</p>
          </div>
        ) : (
          <div className="mt-7 flex flex-col items-center">
            <div
              className="w-8 h-8 rounded-full border-2 border-white/25 border-t-white animate-spin"
              aria-label="Loading"
            />
            <p className="mt-4 text-[13px] text-white/75">{t('splash.validating')}</p>
          </div>
        )}
      </main>
    </AppShell>
  );
}
