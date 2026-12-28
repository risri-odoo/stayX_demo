import React from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronLeft } from 'lucide-react';
import { useTranslation } from 'react-i18next';

export function TopHeader({
  title,
  backTo,
  onBack,
  showBack = true,
  showSos = true,
  leftSlot,
}: {
  title?: string;
  backTo?: string;
  onBack?: () => void;
  showBack?: boolean;
  showSos?: boolean;
  leftSlot?: React.ReactNode;
}) {
  const navigate = useNavigate();
  const { t } = useTranslation();

  const handleBack = () => {
    if (onBack) {
      onBack();
      return;
    }
    if (backTo) {
      navigate(backTo);
      return;
    }
    navigate(-1);
  };

  return (
    <header className="sticky top-0 z-30 shrink-0 bg-white/95 backdrop-blur border-b border-stayx-border/50 px-4 pt-3 pb-2.5 flex items-center justify-between gap-2 safe-top">
      <div className="flex items-center gap-2.5 min-w-0">
        {leftSlot ? (
          leftSlot
        ) : showBack ? (
          <button
            type="button"
            onClick={handleBack}
            data-testid="header-back-btn"
            aria-label={t('common.back')}
            className="w-9 h-9 rounded-full bg-stayx-surface border border-stayx-border flex items-center justify-center text-stayx-text active:scale-95 transition shrink-0"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
        ) : null}
        {title && (
          <h1 className="text-[17px] font-bold text-stayx-text truncate">{title}</h1>
        )}
      </div>

      {showSos && (
        <button
          type="button"
          onClick={() => navigate('/emergency')}
          data-testid="header-sos-btn"
          className="px-3.5 py-1.5 rounded-full bg-stayx-sos text-white text-[12px] font-bold tracking-wide hover:bg-stayx-sosDark active:scale-95 transition shrink-0 shadow-sm"
        >
          {t('common.sos')}
        </button>
      )}
    </header>
  );
}
