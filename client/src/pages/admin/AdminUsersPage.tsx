import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { ChevronRight, Search, Users } from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { Pagination } from '@/components/ui/Pagination';
import { Skeleton } from '@/components/ui/Skeleton';
import * as adminService from '@/services/admin.service';
import { formatShortDate, roleLabel, roleTone } from '@/utils/admin';

const selectClass =
  'rounded-full border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-navy-950 shadow-sm outline-none transition focus:border-violet-400 focus:ring-2 focus:ring-violet-200';

export function AdminUsersPage() {
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [role, setRole] = useState('');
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
    queryKey: ['admin', 'users', { q: debouncedSearch, role, status, page }],
    queryFn: () =>
      adminService.listAdminUsers({
        ...(debouncedSearch ? { q: debouncedSearch } : {}),
        ...(role ? { role } : {}),
        ...(status ? { isActive: status === 'active' } : {}),
        page,
        limit: 20,
      }),
  });

  const hasFilters = Boolean(debouncedSearch || role || status);

  return (
    <div className="space-y-6">
      <header>
        <p className="text-xs font-bold tracking-[0.16em] text-violet-600 uppercase">Management</p>
        <h1 className="mt-1 text-3xl font-extrabold tracking-tight text-navy-950">Users</h1>
        <p className="mt-2 text-sm text-slate-600">
          Search and filter all registered users. Open a user to view bookings and manage access.
        </p>
      </header>

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative min-w-[220px] flex-1 sm:max-w-sm">
          <label htmlFor="admin-user-search" className="sr-only">
            Search users
          </label>
          <Search
            className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400"
            aria-hidden="true"
          />
          <input
            id="admin-user-search"
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search by name or email"
            className="w-full rounded-full border border-slate-200 bg-white py-2.5 pr-4 pl-10 text-sm text-navy-950 shadow-sm outline-none transition focus:border-violet-400 focus:ring-2 focus:ring-violet-200"
          />
        </div>
        <label htmlFor="admin-user-role" className="sr-only">
          Filter by role
        </label>
        <select
          id="admin-user-role"
          value={role}
          onChange={(event) => {
            setRole(event.target.value);
            setPage(1);
          }}
          className={selectClass}
        >
          <option value="">All roles</option>
          <option value="USER">User</option>
          <option value="ORGANIZER">Organizer</option>
          <option value="ADMIN">Admin</option>
        </select>
        <label htmlFor="admin-user-status" className="sr-only">
          Filter by account status
        </label>
        <select
          id="admin-user-status"
          value={status}
          onChange={(event) => {
            setStatus(event.target.value);
            setPage(1);
          }}
          className={selectClass}
        >
          <option value="">All statuses</option>
          <option value="active">Active</option>
          <option value="suspended">Suspended</option>
        </select>
      </div>

      {query.isPending ? (
        <div className="space-y-3" role="status" aria-busy="true" aria-live="polite">
          <span className="sr-only">Loading users</span>
          {Array.from({ length: 5 }, (_, index) => (
            <Skeleton key={index} className="h-20 w-full rounded-2xl" />
          ))}
        </div>
      ) : query.isError ? (
        <ErrorState
          title="Users could not be loaded"
          message={query.error instanceof Error ? query.error.message : 'Please try again.'}
          onRetry={() => {
            void query.refetch();
          }}
        />
      ) : query.data.users.length === 0 ? (
        <EmptyState
          icon={Users}
          title={hasFilters ? 'No matching users' : 'No users yet'}
          description={
            hasFilters
              ? 'No users match your search or filters. Try another option.'
              : 'Registered users appear here.'
          }
          action={
            hasFilters ? (
              <Button
                variant="secondary"
                onClick={() => {
                  setSearch('');
                  setRole('');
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
                  <th className="px-5 py-3.5">User</th>
                  <th className="px-5 py-3.5">Role</th>
                  <th className="px-5 py-3.5">Status</th>
                  <th className="px-5 py-3.5">Joined</th>
                  <th className="px-5 py-3.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {query.data.users.map((user) => (
                  <tr key={user._id} className="transition hover:bg-slate-50/70">
                    <td className="px-5 py-4">
                      <p className="font-bold text-navy-950">{user.name}</p>
                      <p className="text-xs text-slate-500">{user.email}</p>
                    </td>
                    <td className="px-5 py-4">
                      <Badge tone={roleTone(user.role)}>{roleLabel(user.role)}</Badge>
                    </td>
                    <td className="px-5 py-4">
                      <Badge tone={user.isActive ? 'success' : 'danger'}>
                        {user.isActive ? 'Active' : 'Suspended'}
                      </Badge>
                    </td>
                    <td className="px-5 py-4 text-slate-600">{formatShortDate(user.createdAt)}</td>
                    <td className="px-5 py-4 text-right">
                      <Link
                        to={`/admin/users/${user._id}`}
                        className="inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-sm font-semibold text-violet-700 transition hover:bg-violet-50"
                        aria-label={`View user ${user.name}`}
                      >
                        View
                        <ChevronRight className="h-4 w-4" aria-hidden="true" />
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination page={query.data.meta.page} totalPages={query.data.meta.totalPages} onPageChange={setPage} />
        </>
      )}
    </div>
  );
}

export default AdminUsersPage;
