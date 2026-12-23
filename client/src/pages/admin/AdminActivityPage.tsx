import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ScrollText } from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { Pagination } from '@/components/ui/Pagination';
import { Skeleton } from '@/components/ui/Skeleton';
import * as adminService from '@/services/admin.service';
import {
  activityActionLabel,
  ACTIVITY_ACTION_OPTIONS,
  ACTIVITY_TARGET_OPTIONS,
  formatDateTime,
  metadataSummary,
} from '@/utils/admin';

const selectClass =
  'rounded-full border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-navy-950 shadow-sm outline-none transition focus:border-violet-400 focus:ring-2 focus:ring-violet-200';

export function AdminActivityPage() {
  const [actionFilter, setActionFilter] = useState('');
  const [targetFilter, setTargetFilter] = useState('');
  const [page, setPage] = useState(1);

  const query = useQuery({
    queryKey: ['admin', 'activity', { action: actionFilter, targetType: targetFilter, page }],
    queryFn: () =>
      adminService.listAdminActivity({
        ...(actionFilter ? { action: actionFilter } : {}),
        ...(targetFilter ? { targetType: targetFilter } : {}),
        page,
        limit: 20,
      }),
  });

  const hasFilters = Boolean(actionFilter || targetFilter);

  const pageInfo: { page: number; totalPages: number } =
    query.data?.meta ?? { page: 1, totalPages: 0 };

  return (
    <div className="space-y-6">
      <header>
        <p className="text-xs font-bold tracking-[0.16em] text-violet-600 uppercase">Audit</p>
        <h1 className="mt-1 text-3xl font-extrabold tracking-tight text-navy-950">
          Activity log
        </h1>
        <p className="mt-2 text-sm text-slate-600">
          Every moderator and administrator action recorded by the admin panel, filterable by
          action and target.
        </p>
      </header>

      <div className="flex flex-wrap items-center gap-3">
        <label htmlFor="admin-activity-action" className="sr-only">
          Filter by action
        </label>
        <select
          id="admin-activity-action"
          value={actionFilter}
          onChange={(event) => {
            setActionFilter(event.target.value);
            setPage(1);
          }}
          className={selectClass}
        >
          <option value="">All actions</option>
          {ACTIVITY_ACTION_OPTIONS.map((option) => (
            <option key={option} value={option}>
              {option}
            </option>
          ))}
        </select>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <label htmlFor="admin-activity-target" className="sr-only">
          Filter by target
        </label>
        <select
          id="admin-activity-target"
          value={targetFilter}
          onChange={(event) => {
            setTargetFilter(event.target.value);
            setPage(1);
          }}
          className={selectClass}
        >
          <option value="">All targets</option>
          {ACTIVITY_TARGET_OPTIONS.map((option) => (
            <option key={option} value={option}>
              {option}
            </option>
          ))}
        </select>
      </div>

      {query.isPending ? (
        <div className="space-y-3" role="status" aria-busy="true" aria-live="polite">
          <span className="sr-only">Loading activity</span>
          {Array.from({ length: 5 }, (_, index) => (
            <Skeleton key={index} className="h-20 w-full rounded-2xl" />
          ))}
        </div>
      ) : query.isError ? (
        <ErrorState
          title="Activity could not be loaded"
          message={query.error instanceof Error ? query.error.message : 'Please try again.'}
          onRetry={() => void query.refetch()}
        />
      ) : query.data.activity.length === 0 ? (
        <EmptyState
          icon={ScrollText}
          title={hasFilters ? 'No matching activity' : 'No activity yet'}
          description={
            hasFilters
              ? 'No activity matches your filters. Try another option.'
              : 'Admin actions appear here once they happen.'
          }
          action={
            hasFilters ? (
              <Button
                variant="secondary"
                onClick={() => {
                  setActionFilter('');
                  setTargetFilter('');
                  setPage(1);
                }}
              >
                Clear filters
              </Button>
            ) : undefined
          }
        />
      ) : (
        <>
          <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-card">
            <table className="min-w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50/80 text-xs font-bold tracking-wide text-slate-500 uppercase">
                <tr>
                  <th className="px-5 py-3.5">Action</th>
                  <th className="px-5 py-3.5">Target</th>
                  <th className="px-5 py-3.5">Admin</th>
                  <th className="px-5 py-3.5">Time</th>
                  <th className="px-5 py-3.5 text-right">Meta</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {query.data.activity.map((item) => (
                  <tr key={item._id} className="transition hover:bg-slate-50/70">
                    <td className="px-5 py-4">
                      <p className="font-semibold text-navy-950">
                        {activityActionLabel(item.action)}
                      </p>
                      <p className="text-xs text-slate-500">{item.action}</p>
                    </td>
                    <td className="px-5 py-4">
                      <p className="font-semibold text-navy-950">{item.targetType}</p>
                      <p className="text-xs text-slate-500">{item.targetId}</p>
                    </td>
                    <td className="px-5 py-4 text-slate-600">
                      {item.admin?.name ?? item.admin?.email ?? '—'}
                    </td>
                    <td className="px-5 py-4 text-slate-600">
                      {formatDateTime(item.createdAt)}
                    </td>
                    <td className="px-5 py-4 text-right">
                      <Badge tone="neutral">
                        {metadataSummary(item.metadata) ?? '—'}
                      </Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination
            page={pageInfo.page}
            totalPages={pageInfo.totalPages}
            onPageChange={setPage}
          />
        </>
      )}
    </div>
  );
}

export default AdminActivityPage;
