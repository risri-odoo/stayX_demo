import { useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Check, Star } from 'lucide-react';
import { AppShell } from '../../components/AppShell';
import { api, ApiClientError } from '../../services/api';
import { useSession } from '../../store/SessionContext';
import type { TicketDto } from '../../types';

export function RatingPage() {
  const { id } = useParams<{ id: string }>();
  const location = useLocation();
  const navigate = useNavigate();
  const { t } = useTranslation();
  const { bootstrap } = useSession();

  const ticket = (location.state as { ticket?: TicketDto } | null)?.ticket;

  const [stars, setStars] = useState(4);
  const [comment, setComment] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async () => {
    if (!id || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      await api.post(`/guest/tickets/${id}/rating`, {
        value: stars,
        comment: comment.trim() || undefined,
      });
      navigate('/requests', { replace: true });
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to submit rating.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AppShell>
      <main className="flex-1 flex flex-col items-center justify-center px-6 py-10 text-center">
        <div className="w-16 h-16 rounded-full bg-stayx-successSoft flex items-center justify-center">
          <Check className="w-8 h-8 text-stayx-success" strokeWidth={2.5} />
        </div>
        <h1 className="mt-5 text-[22px] font-bold text-stayx-text">{t('rating.title')}</h1>

        {ticket && (
          <div className="mt-4 w-full rounded-2xl bg-stayx-surface border border-stayx-border px-4 py-3">
            <div className="text-[14px] font-bold text-stayx-text">
              {ticket.title} · {ticket.requestReference}
            </div>
            <div className="text-[12px] text-stayx-muted mt-0.5">
              {t('rating.completedFor', {
                room: ticket.roomNumber || bootstrap?.room.roomNumber || '',
              })}
            </div>
          </div>
        )}

        <p className="mt-6 text-[14px] font-bold text-stayx-text">{t('rating.question')}</p>

        <div className="mt-4 flex items-center justify-center gap-2.5">
          {[1, 2, 3, 4, 5].map((value) => (
            <button
              key={value}
              type="button"
              data-testid={`rate-star-${value}`}
              onClick={() => setStars(value)}
              aria-label={`Rate ${value} out of 5`}
              className="p-1 active:scale-90 transition"
            >
              <Star
                className={`w-8 h-8 ${
                  value <= stars
                    ? 'fill-stayx-navy text-stayx-navy'
                    : 'text-stayx-muted/50'
                }`}
              />
            </button>
          ))}
        </div>

        <textarea
          rows={3}
          value={comment}
          onChange={(e) => setComment(e.target.value)}
          placeholder={t('rating.commentPlaceholder')}
          maxLength={500}
          className="mt-5 w-full p-3.5 rounded-xl border border-stayx-border text-[14px] outline-none focus:border-stayx-navy resize-none"
        />

        {error && <p className="mt-3 text-[13px] text-stayx-sos">{error}</p>}

        <div className="mt-6 w-full space-y-2.5">
          <button
            type="button"
            disabled={submitting}
            data-testid="submit-rating-btn"
            onClick={() => void handleSubmit()}
            className="w-full h-12 rounded-xl bg-stayx-navy text-white text-[15px] font-semibold disabled:opacity-60"
          >
            {submitting ? t('common.loading') : t('rating.submit')}
          </button>
          <button
            type="button"
            onClick={() => navigate('/requests', { replace: true })}
            className="w-full h-12 rounded-xl border border-stayx-border bg-white text-[14.5px] font-semibold text-stayx-text"
          >
            {t('common.skip')}
          </button>
        </div>
      </main>
    </AppShell>
  );
}
