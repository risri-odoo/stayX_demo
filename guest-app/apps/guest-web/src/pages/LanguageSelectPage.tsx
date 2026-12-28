import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ChevronLeft, ChevronRight, Globe } from 'lucide-react';
import { SUPPORTED_LANGUAGES } from '@stayx/shared';
import { AppShell } from '../components/AppShell';
import { useSession } from '../store/SessionContext';

export function LanguageSelectPage() {
  const navigate = useNavigate();
  const { t, i18n } = useTranslation();
  const { setLanguage } = useSession();

  const [selected, setSelected] = useState<string>(i18n.language || 'en');
  const [showAll, setShowAll] = useState(false);

  const primaryLanguages = SUPPORTED_LANGUAGES.filter((l) => l.primary);
  const visibleLanguages = showAll ? SUPPORTED_LANGUAGES : primaryLanguages;

  const handleContinue = async () => {
    await setLanguage(selected);
    navigate('/home', { replace: true });
  };

  return (
    <AppShell>
      <div className="flex-1 flex flex-col px-5 pt-6 pb-5 safe-top safe-bottom">
        {showAll ? (
          <div className="flex items-center justify-between gap-2 mb-4">
            <button
              type="button"
              onClick={() => setShowAll(false)}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-stayx-surface border border-stayx-border text-[12px] font-semibold text-stayx-text"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              {t('language.primaryTab')}
            </button>
            <span className="px-3 py-1.5 rounded-full bg-stayx-surface text-[12px] font-medium text-stayx-muted">
              {t('language.allTab', { count: SUPPORTED_LANGUAGES.length })}
            </span>
          </div>
        ) : null}

        <header className="mb-5">
          <h1 className="text-[22px] font-bold text-stayx-text leading-tight">
            {showAll ? t('language.allTitle') : t('language.title')}
          </h1>
          <p className="mt-1.5 text-[13px] text-stayx-muted">
            {showAll ? t('language.allSubtitle') : t('language.subtitle')}
          </p>
        </header>

        {!showAll && (
          <p className="text-[11px] font-bold tracking-wider uppercase text-stayx-muted mb-2.5">
            {t('language.primaryLabel')}
          </p>
        )}

        <div className="flex-1 overflow-y-auto space-y-2.5 pr-0.5">
          {visibleLanguages.map((lang) => {
            const isActive = selected === lang.code;
            return (
              <button
                key={lang.code}
                type="button"
                data-testid={`lang-option-${lang.code}`}
                onClick={() => setSelected(lang.code)}
                className={`w-full px-4 py-3.5 rounded-2xl border flex items-center justify-between text-left transition ${
                  isActive
                    ? 'border-stayx-navy border-[1.5px] bg-white shadow-card'
                    : 'border-stayx-border bg-white hover:bg-stayx-surface/60'
                }`}
              >
                <div>
                  <div className="text-[15px] font-semibold text-stayx-text">{lang.name}</div>
                  <div className="text-[12px] text-stayx-muted mt-0.5">{lang.nativeName}</div>
                </div>
                <span
                  className={`w-5 h-5 rounded-full border-2 flex items-center justify-center transition ${
                    isActive ? 'border-stayx-navy' : 'border-stayx-border'
                  }`}
                >
                  {isActive && <span className="w-2.5 h-2.5 rounded-full bg-stayx-navy" />}
                </span>
              </button>
            );
          })}

          {!showAll && (
            <button
              type="button"
              data-testid="view-all-languages-btn"
              onClick={() => setShowAll(true)}
              className="w-full px-4 py-3.5 rounded-2xl bg-stayx-surface border border-stayx-border flex items-center justify-between text-left hover:bg-stayx-surfaceHover transition"
            >
              <span className="inline-flex items-center gap-2.5 text-[14px] font-semibold text-stayx-text">
                <Globe className="w-4 h-4 text-stayx-muted" />
                {t('language.viewAll')}
              </span>
              <span className="inline-flex items-center gap-1 text-[12px] text-stayx-muted font-medium">
                {t('language.optionsCount', { count: SUPPORTED_LANGUAGES.length })}
                <ChevronRight className="w-4 h-4" />
              </span>
            </button>
          )}
        </div>

        <div className="pt-4 space-y-2.5">
          <button
            type="button"
            data-testid="language-continue-btn"
            onClick={() => void handleContinue()}
            className="w-full h-12 rounded-xl bg-stayx-navy text-white text-[15px] font-semibold hover:bg-stayx-navySecondary active:scale-[0.99] transition"
          >
            {t('language.continue')}
          </button>

          <button
            type="button"
            onClick={() => navigate('/emergency')}
            className="w-full h-12 rounded-xl bg-stayx-sos text-white text-[14px] font-semibold hover:bg-stayx-sosDark active:scale-[0.99] transition"
          >
            {t('language.sosButton')}
          </button>
        </div>
      </div>
    </AppShell>
  );
}
