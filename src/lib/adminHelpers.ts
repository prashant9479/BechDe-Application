import type { AdminMetrics, AdminUserItem } from '@/types/models';

export function countUrgentAdminItems(metrics: AdminMetrics | null | undefined): number {
  if (!metrics) return 0;
  return (
    Math.max(0, metrics.pendingListings) +
    Math.max(0, metrics.pendingSubscriptions) +
    Math.max(0, metrics.openReports)
  );
}

export function filterAdminUsers(users: AdminUserItem[], query: string): AdminUserItem[] {
  const q = query.trim().toLowerCase();
  if (!q) return users;
  return users.filter(
    (u) =>
      u.name.toLowerCase().includes(q) ||
      (u.email ?? '').toLowerCase().includes(q) ||
      (u.phone ?? '').toLowerCase().includes(q) ||
      u.city.toLowerCase().includes(q) ||
      u.role.toLowerCase().includes(q)
  );
}
