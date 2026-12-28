import React, { useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { AppShell } from '../../components/AppShell';
import { TopHeader } from '../../components/TopHeader';
import { api, ApiClientError } from '../../services/api';
import type { TicketDto } from '../../types';

export function MaintenanceReportPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const { t } = useTranslation();

  const state = (location.state as {
    category?: 'ELECTRICAL_HVAC' | 'PLUMBING_BATHROOM' | 'OTHER_MAINTENANCE';
    issueCode?: string;
    issueLabel?: string;
  } | null) ?? {};

  const category = state.category || 'ELECTRICAL_HVAC';
  const issueCode = state.issueCode || 'AC_NOT_COOLING';
  const issueLabel = state.issueLabel || 'AC Not Cooling';

  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState<'LOW' | 'NORMAL' | 'HIGH'>('NORMAL');
  const [preferredTime, setPreferredTime] = useState('As Soon As Possible');
  const [permissionToEnter, setPermissionToEnter] = useState(false);
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const idempotencyRef = useRef(crypto.randomUUID());

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setError(null);

    try {
      const attachmentUrls: string[] = [];
      if (photoFile) {
        const fd = new FormData();
        fd.append('photo', photoFile);
        const uploadRes = await api.post<{ url: string }>('/guest/uploads', fd);
        attachmentUrls.push(uploadRes.url);
      }

      const ticket = await api.post<TicketDto>('/guest/tickets', {
        type: 'MAINTENANCE_REQUEST',
        idempotencyKey: idempotencyRef.current,
        subcategory: category,
        requestCode: issueCode,
        title: issueLabel,
        description: description.trim() || undefined,
        priority,
        preferredTimeLabel: preferredTime,
        permissionToEnter,
        attachmentUrls,
      });

      navigate('/maintenance/confirmation', { state: { ticket }, replace: true });
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to submit request.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AppShell>
      <TopHeader title={t('maintenance.reportTitle')} backTo={`/maintenance/category/${category}`} />

      <form onSubmit={(e) => void handleSubmit(e)} className="flex-1 min-h-0 flex flex-col px-4 pt-3 pb-5">
        <div className="flex-1 min-h-0 overflow-y-auto space-y-4">
          <div>
            <label className="block text-[13px] font-bold text-stayx-text mb-1.5">
              {t('maintenance.issue')}
            </label>
            <input
              type="text"
              readOnly
              value={issueLabel}
              className="w-full h-11 px-3.5 rounded-xl border border-stayx-border bg-stayx-surface text-[14px] text-stayx-text font-medium"
            />
          </div>

          <div>
            <label className="block text-[13px] font-bold text-stayx-text mb-1.5">
              {t('maintenance.description')}
            </label>
            <textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={t('maintenance.descPlaceholder')}
              maxLength={1000}
              className="w-full p-3.5 rounded-xl border border-stayx-border bg-white text-[14px] outline-none focus:border-stayx-navy resize-none"
            />
          </div>

          <div>
            <label className="block text-[13px] font-bold text-stayx-text mb-1.5">
              {t('maintenance.photoOptional')}
            </label>
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp,image/heic"
              data-testid="mnt-photo-input"
              onChange={(e) => setPhotoFile(e.target.files?.[0] ?? null)}
              className="w-full px-3 py-2.5 rounded-xl border border-stayx-border bg-white text-[13px] text-stayx-muted file:mr-3 file:py-1 file:px-3 file:rounded-full file:border-0 file:bg-stayx-surface file:text-stayx-text file:font-semibold"
            />
          </div>

          <div>
            <label className="block text-[13px] font-bold text-stayx-text mb-1.5">
              {t('maintenance.priority')}
            </label>
            <select
              value={priority}
              onChange={(e) => setPriority(e.target.value as 'LOW' | 'NORMAL' | 'HIGH')}
              className="w-full h-11 px-3.5 rounded-xl border border-stayx-border bg-white text-[14px]"
            >
              <option value="LOW">{t('maintenance.priorities.LOW')}</option>
              <option value="NORMAL">{t('maintenance.priorities.NORMAL')}</option>
              <option value="HIGH">{t('maintenance.priorities.HIGH')}</option>
            </select>
          </div>

          <div>
            <label className="block text-[13px] font-bold text-stayx-text mb-1.5">
              {t('maintenance.preferredVisit')}
            </label>
            <select
              value={preferredTime}
              onChange={(e) => setPreferredTime(e.target.value)}
              className="w-full h-11 px-3.5 rounded-xl border border-stayx-border bg-white text-[14px]"
            >
              <option>As Soon As Possible</option>
              <option>Within 30 minutes</option>
              <option>In 1 hour</option>
            </select>
          </div>

          <label className="flex items-center gap-2.5 text-[13px] text-stayx-text cursor-pointer select-none">
            <input
              type="checkbox"
              checked={permissionToEnter}
              onChange={(e) => setPermissionToEnter(e.target.checked)}
              className="w-4 h-4 rounded border-stayx-border accent-stayx-navy"
            />
            {t('housekeeping.permissionToEnter')}
          </label>

          {error && <p className="text-[13px] text-stayx-sos">{error}</p>}
        </div>

        <div className="shrink-0 pt-4 safe-bottom">
          <button
            type="submit"
            disabled={submitting}
            data-testid="mnt-submit-btn"
            className="w-full h-12 rounded-xl bg-stayx-navy text-white text-[15px] font-semibold disabled:opacity-60"
          >
            {submitting ? t('common.loading') : t('maintenance.submit')}
          </button>
        </div>
      </form>
    </AppShell>
  );
}
