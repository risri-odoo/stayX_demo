import { useTranslation } from 'react-i18next';
import type { TicketStatus } from '@stayx/shared';

export function StatusBadge({
  status,
  cancelled = false,
}: {
  status: TicketStatus | string;
  cancelled?: boolean;
}) {
  const { t } = useTranslation();

  if (cancelled) {
    return (
      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-gray-100 text-gray-600">
        {t('common.cancelled')}
      </span>
    );
  }

  switch (status) {
    case 'PENDING':
      return (
        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-stayx-successSoft text-stayx-success">
          {t('common.pending')}
        </span>
      );
    case 'STAFF_ASSIGNED':
      return (
        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-stayx-infoSoft text-stayx-info">
          {t('common.staffAssigned')}
        </span>
      );
    case 'IN_PROGRESS':
      return (
        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-stayx-infoSoft text-stayx-info">
          {t('common.inProgress')}
        </span>
      );
    case 'COMPLETED':
      return (
        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-stayx-successSoft text-stayx-success">
          {t('common.completed')}
        </span>
      );
    default:
      return (
        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-stayx-surface text-stayx-muted">
          {status}
        </span>
      );
  }
}
