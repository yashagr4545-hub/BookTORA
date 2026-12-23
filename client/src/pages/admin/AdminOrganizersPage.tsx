import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Building2, ChevronRight, Search } from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { Pagination } from '@/components/ui/Pagination';
import { Skeleton } from '@/components/ui/Skeleton';
import * as adminService from '@/services/admin.service';
import { formatShortDate, organizerStatusMeta } from '@/utils/admin';
import { cn } from '@/utils/cn';

const STATUS_OPTIONS = [
  { value: '', label: 'All' },
  { value: 'PENDING', label: 'Pending' },
  { value: 'APPROVED', label: 'Approved' },
  { value: 'REJECTED', label: 'Rejected' },
  { value: 'SUSPENDED', label: 'Suspended' },
];

export function AdminOrganizersPage() {
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(search.trim());
      setPage(1);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [search]);

  const query = useQuery({
    queryKey: ['admin', 'organizers', { q: debouncedSearch, status, page }],
    queryFn: () =>
      adminService.listAdminOrganizers({
        ...(debouncedSearch ? { q: debouncedSearch } : {}),
        ...(status ? { status } : {}),
        page,
        limit: 20,
      }),
  });

  const hasFilters = Boolean(debouncedSearch || status);

  return (
    <div className="space-y-6">
      <header>
        <p className="text-xs font-bold tracking-[0.16em] text-violet-600 uppercase">Management</p>
        <h1 className="mt-1 text-3xl font-extrabold tracking-tight text-navy-950">Organizers</h1>
        <p className="mt-2 text-sm text-slate-600">
          Review applications, approve or reject organizers and manage approved accounts.
        </p>
      </header>

      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Filter organizers">
        {STATUS_OPTIONS.map((option) => {
          const active = status === option.value;
          return (
            <button
              key={option.value || 'all'}
              type="button"
              aria-pressed={active}
              onClick={() => {
                setStatus(option.value);
                setPage(1);
              }}
              className={cn(
                'rounded-full border px-4 py-2 text-sm font-semibold transition',
                active
                  ? 'border-violet-300 bg-violet-50 text-violet-700'
                  : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50'
              )}
            >
              {option.label}
            </button>
          );
        })}
      </div>

      <div className="relative max-w-md">
        <label htmlFor="admin-organizer-search" className="sr-only">
          Search organizers
        </label>
        <Search
          className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400"
          aria-hidden="true"
        />
        <input
          id="admin-organizer-search"
          type="search"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Search organization, contact or applicant"
          className="w-full rounded-full border border-slate-200 bg-white py-2.5 pr-4 pl-10 text-sm text-navy-950 shadow-sm outline-none transition focus:border-violet-400 focus:ring-2 focus:ring-violet-200"
        />
      </div>

      {query.isPending ? (
        <div className="space-y-3" role="status" aria-busy="true" aria-live="polite">
          <span className="sr-only">Loading organizers</span>
          {Array.from({ length: 4 }, (_, index) => (
            <Skeleton key={index} className="h-24 w-full rounded-2xl" />
          ))}
        </div>
      ) : query.isError ? (
        <ErrorState
          title="Organizers could not be loaded"
          message={query.error instanceof Error ? query.error.message : 'Please try again.'}
          onRetry={() => {
            void query.refetch();
          }}
        />
      ) : query.data.organizers.length === 0 ? (
        <EmptyState
          icon={Building2}
          title={hasFilters ? 'No matching organizers' : 'No organizer applications yet'}
          description={
            hasFilters
              ? 'No organizer profiles match your filter or search.'
              : 'Organizer applications appear here for review.'
          }
          action={
            hasFilters ? (
              <Button
                variant="secondary"
                onClick={() => {
                  setSearch('');
                  setStatus('');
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
                  <th className="px-5 py-3.5">Organization</th>
                  <th className="px-5 py-3.5">Applicant</th>
                  <th className="px-5 py-3.5">Status</th>
                  <th className="px-5 py-3.5">Events</th>
                  <th className="px-5 py-3.5">Submitted</th>
                  <th className="px-5 py-3.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {query.data.organizers.map((organizer) => {
                  const meta = organizerStatusMeta(organizer.status);
                  return (
                    <tr key={organizer._id} className="transition hover:bg-slate-50/70">
                      <td className="px-5 py-4">
                        <p className="font-bold text-navy-950">{organizer.organizationName}</p>
                        <p className="text-xs text-slate-500">{organizer.contactEmail}</p>
                      </td>
                      <td className="px-5 py-4">
                        <p className="font-semibold text-navy-950">
                          {organizer.user?.name ?? '—'}
                        </p>
                        <p className="text-xs text-slate-500">{organizer.user?.email ?? ''}</p>
                      </td>
                      <td className="px-5 py-4">
                        <Badge tone={meta.tone}>{meta.label}</Badge>
                      </td>
                      <td className="px-5 py-4 text-slate-600 tabular-nums">
                        {organizer.eventCount ?? 0}
                      </td>
                      <td className="px-5 py-4 text-slate-600">
                        {formatShortDate(organizer.createdAt)}
                      </td>
                      <td className="px-5 py-4 text-right">
                        <Link
                          to={`/admin/organizers/${organizer._id}`}
                          className="inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-sm font-semibold text-violet-700 transition hover:bg-violet-50"
                          aria-label={`Review organizer ${organizer.organizationName}`}
                        >
                          Review
                          <ChevronRight className="h-4 w-4" aria-hidden="true" />
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <Pagination page={query.data.meta.page} totalPages={query.data.meta.totalPages} onPageChange={setPage} />
        </>
      )}
    </div>
  );
}

export default AdminOrganizersPage;
