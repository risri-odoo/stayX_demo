import React, { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { AppShell } from '../components/AppShell';
import { StayXLogo } from '../components/StayXLogo';
import { api, ApiClientError } from '../services/api';
import { useSession } from '../store/SessionContext';
import { resolveReceptionPhone } from '../utils/contact';

export function PinEntryPage() {
  const navigate = useNavigate();
  const { t } = useTranslation();
  const { qrContext, qrToken, refreshBootstrap } = useSession();

  const [digits, setDigits] = useState<string[]>(['', '', '', '']);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const inputRefs = useRef<Array<HTMLInputElement | null>>([]);

  const pinValue = digits.join('');

  const handleDigitChange = (index: number, raw: string) => {
    const cleaned = raw.replace(/\D/g, '');
    setError(null);
    if (!cleaned) {
      setDigits((prev) => prev.map((d, i) => (i === index ? '' : d)));
      return;
    }
    if (cleaned.length > 1) {
      // Handle paste
      const next = ['', '', '', ''];
      for (let i = 0; i < 4; i++) next[i] = cleaned[i] || '';
      setDigits(next);
      const focusIdx = Math.min(3, cleaned.length - 1);
      inputRefs.current[focusIdx]?.focus();
      return;
    }
    setDigits((prev) => prev.map((d, i) => (i === index ? cleaned : d)));
    if (index < 3) {
      inputRefs.current[index + 1]?.focus();
    }
  };

  const handleKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace' && !digits[index] && index > 0) {
      inputRefs.current[index - 1]?.focus();
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (pinValue.length !== 4) {
      setError(t('pin.invalidLength'));
      return;
    }
    const token = qrToken || sessionStorage.getItem('stayx_qr_token');
    if (!token) {
      navigate('/', { replace: true });
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      await api.post('/guest/session/verify-pin', { token, pin: pinValue });
      await refreshBootstrap();
      navigate('/welcome', { replace: true });
    } catch (err) {
      const msg =
        err instanceof ApiClientError ? err.message : 'Unable to verify PIN. Please try again.';
      setError(msg);
      if (err instanceof ApiClientError && err.code === 'SESSION_EXPIRED') {
        navigate('/expired', { replace: true });
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AppShell>
      <main className="flex-1 flex flex-col items-center justify-center px-6 py-10">
        <StayXLogo variant="light" size="lg" />

        <h1 className="mt-6 text-[22px] font-bold text-stayx-text text-center">
          {t('pin.title')}
        </h1>

        <p className="mt-2 text-[13px] text-stayx-muted text-center leading-relaxed">
          {qrContext ? (
            <>
              <span className="font-semibold text-stayx-text">{qrContext.hotel.name}</span>
              {' · '}
              {t('common.room')} {qrContext.room.roomNumber}
              <br />
            </>
          ) : null}
          {t('pin.subtitle')}
        </p>

        <form onSubmit={(e) => void handleSubmit(e)} className="w-full mt-7 flex flex-col items-center">
          <div className="flex items-center justify-center gap-3">
            {digits.map((d, i) => (
              <input
                key={i}
                ref={(el) => {
                  inputRefs.current[i] = el;
                }}
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                maxLength={4}
                value={d}
                autoFocus={i === 0}
                autoComplete="one-time-code"
                data-testid={`pin-digit-${i}`}
                aria-label={`PIN digit ${i + 1}`}
                onChange={(e) => handleDigitChange(i, e.target.value)}
                onKeyDown={(e) => handleKeyDown(i, e)}
                className={`w-14 h-14 rounded-xl border-2 text-center text-[22px] font-bold text-stayx-text outline-none transition ${
                  error
                    ? 'border-stayx-sos bg-stayx-sosSoft'
                    : d
                      ? 'border-stayx-navy bg-white'
                      : 'border-stayx-border bg-stayx-surface focus:border-stayx-navy focus:bg-white'
                }`}
              />
            ))}
          </div>

          {error && (
            <p
              role="alert"
              data-testid="pin-error"
              className="mt-4 text-[13px] font-medium text-stayx-sos text-center"
            >
              {error}
            </p>
          )}

          <p className="mt-6 text-[12px] text-stayx-muted text-center">
            {(() => {
              const phone = resolveReceptionPhone(qrContext?.hotel.receptionPhone);
              return (
                <>
                  Having trouble?{' '}
                  <a
                    href={phone.href}
                    data-testid="pin-reception-phone"
                    className="font-semibold text-stayx-navy underline underline-offset-2"
                  >
                    Call Reception ({phone.display})
                  </a>
                </>
              );
            })()}
          </p>

          <button
            type="submit"
            disabled={submitting || pinValue.length !== 4}
            data-testid="pin-verify-btn"
            className="mt-5 w-full h-12 rounded-xl bg-stayx-navy text-white text-[15px] font-semibold hover:bg-stayx-navySecondary disabled:opacity-50 active:scale-[0.99] transition"
          >
            {submitting ? t('common.loading') : t('pin.verify')}
          </button>
        </form>
      </main>
    </AppShell>
  );
}
