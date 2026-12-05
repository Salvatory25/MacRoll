import { useQuery } from '@tanstack/react-query';
import { Bell, MessageSquare } from 'lucide-react';
import { useAuthTenant } from '@/modules/auth/AuthTenantProvider';
import { fetchNotifications, fetchSmsLogs } from '@/services/macrollService';
import { formatDate } from '@/lib/utils';
import { AlertBanner, Badge, Card, EmptyState, LoadingSkeleton, PageHeader, statusToBadgeTone } from '@/components/ui/primitives';

export function NotificationsPage() {
  const { activeCompany, hasPermission } = useAuthTenant();
  const companyId = activeCompany?.id;

  const notificationsQ = useQuery({
    queryKey: ['notifications'],
    queryFn: fetchNotifications,
  });
  const smsLogsQ = useQuery({
    queryKey: ['companySmsLogs', companyId],
    queryFn: () => fetchSmsLogs(companyId),
    enabled: Boolean(companyId) && hasPermission('notifications.manage'),
  });

  return (
    <div>
      <PageHeader
        title="Notifications & Messaging"
        description="In-app alerts and company MacTech SMS delivery logs (English & Swahili). Security OTP messages cannot be disabled."
      />

      <AlertBanner
        tone="info"
        title="MacTech SMS Gateway Privacy & Security"
        message="Recipient numbers are masked in administrative views and OTP messages are stored as [REDACTED SECURITY OTP]. Delivery status is marked Delivered only upon provider confirmation."
        className="mb-6"
      />

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <div className="flex items-center gap-2 mb-4">
            <Bell className="h-4 w-4 text-navy" />
            <h2 className="text-sm font-semibold text-navy">In-App Inbox</h2>
          </div>
          {notificationsQ.isLoading ? (
            <LoadingSkeleton rows={3} />
          ) : (notificationsQ.data ?? []).length === 0 ? (
            <EmptyState title="All Caught Up" description="No in-app notifications yet." />
          ) : (
            <div className="space-y-2.5">
              {(notificationsQ.data ?? []).map((n) => (
                <div key={n.id} className="rounded-lg border border-slate-200 p-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-semibold text-navy">{n.title}</p>
                    <span className="text-[11px] text-mutedInk">{formatDate(n.created_at)}</span>
                  </div>
                  <p className="mt-1 text-xs text-mutedInk">{n.body}</p>
                </div>
              ))}
            </div>
          )}
        </Card>

        {hasPermission('notifications.manage') && (
          <Card>
            <div className="flex items-center gap-2 mb-4">
              <MessageSquare className="h-4 w-4 text-emeraldBrand" />
              <h2 className="text-sm font-semibold text-navy">Recent Company SMS Activity</h2>
            </div>
            {smsLogsQ.isLoading ? (
              <LoadingSkeleton rows={3} />
            ) : (smsLogsQ.data ?? []).length === 0 ? (
              <EmptyState title="No SMS Sent Yet" description="Company onboarding, payroll, leave, and loan SMS logs will appear here." />
            ) : (
              <div className="space-y-2.5">
                {(smsLogsQ.data ?? []).slice(0, 10).map((log) => (
                  <div key={log.id} className="rounded-lg border border-slate-200 p-3 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-semibold text-navy">
                        {log.recipient_masked} • {log.category.toUpperCase()}
                      </span>
                      <Badge tone={statusToBadgeTone(log.processing_status)}>{log.processing_status}</Badge>
                    </div>
                    <p className="mt-1 text-mutedInk truncate">{log.message_preview}</p>
                  </div>
                ))}
              </div>
            )}
          </Card>
        )}
      </div>
    </div>
  );
}
