import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  Bell,
  CalendarDays,
  CheckCircle2,
  Clock,
  Download,
  FileSpreadsheet,
  Globe,
  LogOut,
  Plus,
  UserCircle2,
  XCircle,
} from 'lucide-react';
import { useAuthTenant } from '@/modules/auth/AuthTenantProvider';
import { useI18n } from '@/lib/i18n/I18nProvider';
import { supabase } from '@/lib/supabase/client';
import {
  cancelOwnLeaveRequest,
  clockInSelf,
  clockOutSelf,
  createLeaveRequest,
  fetchAnnouncements,
  fetchEmployeeOwnLeaveRequests,
  fetchLeaveBalances,
  fetchLeaveTypes,
  fetchPayslips,
  fetchTodayEmployeeAttendance,
} from '@/services/macrollService';
import { generatePayslipPdf } from '@/lib/export/exporters';
import { formatCurrency, formatDate } from '@/lib/utils';
import {
  AlertBanner,
  Badge,
  Button,
  Card,
  EmptyState,
  LoadingSkeleton,
  Modal,
  statusToBadgeTone,
} from '@/components/ui/primitives';
import type { Employee } from '@/types/database';

function formatClockTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export function EmployeePortalPage() {
  const { activeCompany, user, profile, hasPermission, signOut } = useAuthTenant();
  const { language, toggleLanguage, t } = useI18n();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const companyId = activeCompany?.id;
  const currency = activeCompany?.default_currency ?? 'TZS';

  const [leaveModalOpen, setLeaveModalOpen] = useState(false);
  const [leaveTypeId, setLeaveTypeId] = useState('');
  const [startDate, setStartDate] = useState(new Date().toISOString().slice(0, 10));
  const [endDate, setEndDate] = useState(new Date().toISOString().slice(0, 10));
  const [reason, setReason] = useState('');
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  const selfEmployeeQ = useQuery({
    queryKey: ['selfEmployee', companyId, user?.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('employees')
        .select('*, branch:branches(id, name), department:departments(id, name), position:positions(id, title)')
        .eq('company_id', companyId!)
        .eq('user_id', user!.id)
        .maybeSingle();
      if (error) throw error;
      return data as Employee | null;
    },
    enabled: Boolean(companyId && user?.id),
  });

  const employee = selfEmployeeQ.data;

  const todayAttendanceQ = useQuery({
    queryKey: ['todayAttendance', companyId, employee?.id],
    queryFn: () => fetchTodayEmployeeAttendance(companyId!, employee!.id),
    enabled: Boolean(companyId && employee?.id),
  });

  const payslipsQ = useQuery({
    queryKey: ['selfPayslips', companyId, employee?.id],
    queryFn: () => fetchPayslips(companyId!, employee!.id),
    enabled: Boolean(companyId && employee?.id),
  });

  const balancesQ = useQuery({
    queryKey: ['selfLeaveBalances', companyId, employee?.id],
    queryFn: () => fetchLeaveBalances(companyId!, employee!.id),
    enabled: Boolean(companyId && employee?.id),
  });

  const leaveTypesQ = useQuery({
    queryKey: ['leaveTypes', companyId],
    queryFn: () => fetchLeaveTypes(companyId!),
    enabled: Boolean(companyId),
  });

  const myLeavesQ = useQuery({
    queryKey: ['selfLeaveRequests', companyId, employee?.id],
    queryFn: () => fetchEmployeeOwnLeaveRequests(companyId!, employee!.id),
    enabled: Boolean(companyId && employee?.id),
  });

  const announcementsQ = useQuery({
    queryKey: ['announcements', companyId],
    queryFn: () => fetchAnnouncements(companyId!),
    enabled: Boolean(companyId),
  });

  const clockInMut = useMutation({
    mutationFn: () => clockInSelf(companyId!, employee!.id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['todayAttendance', companyId, employee?.id] });
      setFeedback({ tone: 'success', text: 'Clocked in for today!' });
    },
    onError: (err) => setFeedback({ tone: 'error', text: err instanceof Error ? err.message : 'Unable to clock in' }),
  });

  const clockOutMut = useMutation({
    mutationFn: (recordId: string) => clockOutSelf(companyId!, recordId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['todayAttendance', companyId, employee?.id] });
      setFeedback({ tone: 'success', text: 'Clocked out for today. Have a great evening!' });
    },
    onError: (err) => setFeedback({ tone: 'error', text: err instanceof Error ? err.message : 'Unable to clock out' }),
  });

  const applyLeaveMut = useMutation({
    mutationFn: () => {
      const targetTypeId = leaveTypeId || leaveTypesQ.data?.[0]?.id || '';
      if (!targetTypeId) throw new Error('Select a leave type.');
      const start = new Date(startDate);
      const end = new Date(endDate);
      const diffDays = Math.max(1, Math.round((end.getTime() - start.getTime()) / 86400_000) + 1);
      return createLeaveRequest(companyId!, {
        employee_id: employee!.id,
        leave_type_id: targetTypeId,
        start_date: startDate,
        end_date: endDate,
        total_days: diffDays,
        reason: reason.trim() || 'Leave request',
      });
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['selfLeaveRequests', companyId, employee?.id] });
      setLeaveModalOpen(false);
      setReason('');
      setFeedback({ tone: 'success', text: 'Leave request submitted for approval.' });
    },
    onError: (err) => setFeedback({ tone: 'error', text: err instanceof Error ? err.message : 'Unable to submit leave request' }),
  });

  const cancelLeaveMut = useMutation({
    mutationFn: (requestId: string) => cancelOwnLeaveRequest(companyId!, requestId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['selfLeaveRequests', companyId, employee?.id] });
      setFeedback({ tone: 'success', text: 'Leave request cancelled.' });
    },
  });

  const todayRecord = todayAttendanceQ.data;
  const canAccessAdmin = hasPermission('company.view');

  const handleLogout = async () => {
    await signOut();
    navigate('/login');
  };

  return (
    <div className="min-h-screen bg-canvas">
      <header className="macroll-violet-hero sticky top-0 z-20 text-white shadow-sm">
        <div className="flex h-14 w-full items-center justify-between px-4 sm:px-8">
          <div className="flex items-center gap-3">
            {canAccessAdmin && (
              <Link
                to="/app/dashboard"
                className="rounded-lg p-1.5 text-slate-300 hover:bg-white/10 hover:text-white"
                title="Back to Admin Workspace"
              >
                <ArrowLeft className="h-4 w-4" />
              </Link>
            )}
            <div>
              <p className="text-sm font-semibold leading-none">{t('portal.title')}</p>
              <p className="mt-0.5 text-[11px] text-white/80">
                {activeCompany?.trading_name || activeCompany?.legal_name || 'MacRoll'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <Button
              variant="ghost"
              size="sm"
              className="text-white hover:bg-white/15 hover:text-white"
              onClick={toggleLanguage}
            >
              <Globe className="h-3.5 w-3.5" />
              <span>{language === 'sw' ? 'SW → EN' : 'EN → SW'}</span>
            </Button>
            <Button
              variant="ghost"
              size="sm"
              className="text-slate-300 hover:bg-white/10 hover:text-white"
              onClick={handleLogout}
              title="Sign Out"
            >
              <LogOut className="h-4 w-4" />
            </Button>
          </div>
        </div>
      </header>

      <main className="w-full px-4 py-6 sm:px-8 space-y-6">
        {feedback && <AlertBanner tone={feedback.tone} message={feedback.text} />}

        {/* Employee Header & 1-Click Daily Clock In / Out */}
        <Card className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-navy-50 text-navy">
              <UserCircle2 className="h-7 w-7" />
            </div>
            <div>
              <h1 className="text-lg font-bold text-navy">{employee?.full_name ?? profile?.full_name ?? 'Employee'}</h1>
              <p className="text-xs text-mutedInk">
                {employee
                  ? `${employee.employee_number} • ${employee.position?.title ?? 'Staff'} • ${employee.department?.name ?? 'General'}`
                  : 'Ask your HR Admin to link your account to your employee profile in Settings → Team & Roles.'}
              </p>
            </div>
          </div>

          {employee && (
            <div className="flex flex-wrap items-center gap-2">
              {!todayRecord ? (
                <Button variant="accent" size="sm" loading={clockInMut.isPending} onClick={() => clockInMut.mutate()}>
                  <Clock className="h-4 w-4" />
                  Clock In Today
                </Button>
              ) : !todayRecord.clock_out_at ? (
                <div className="flex items-center gap-2">
                  <Badge tone="success">In at {formatClockTime(todayRecord.clock_in_at)}</Badge>
                  <Button
                    variant="primary"
                    size="sm"
                    loading={clockOutMut.isPending}
                    onClick={() => clockOutMut.mutate(todayRecord.id)}
                  >
                    <Clock className="h-4 w-4" />
                    Clock Out
                  </Button>
                </div>
              ) : (
                <div className="flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-medium text-emerald-800">
                  <CheckCircle2 className="h-4 w-4" />
                  Done today ({formatClockTime(todayRecord.clock_in_at)} – {formatClockTime(todayRecord.clock_out_at)})
                </div>
              )}

              <Button variant="outline" size="sm" onClick={() => setLeaveModalOpen(true)}>
                <Plus className="h-4 w-4" />
                Request Leave
              </Button>
            </div>
          )}
        </Card>

        <div className="grid gap-6 md:grid-cols-2">
          <Card>
            <div className="flex items-center gap-2 mb-4">
              <FileSpreadsheet className="h-4 w-4 text-emeraldBrand" />
              <h2 className="text-sm font-semibold text-navy">My Payslips</h2>
            </div>
            {payslipsQ.isLoading ? (
              <LoadingSkeleton rows={3} />
            ) : (payslipsQ.data ?? []).length === 0 ? (
              <EmptyState
                title="No Payslips Yet"
                description="Your payslips will appear here automatically once payroll is approved."
              />
            ) : (
              <div className="space-y-2.5">
                {(payslipsQ.data ?? []).map((slip) => (
                  <div key={slip.id} className="flex items-center justify-between rounded-lg border border-slate-200 p-3">
                    <div>
                      <p className="font-mono text-xs font-semibold text-navy">{slip.payslip_number}</p>
                      <p className="text-xs text-mutedInk">
                        Net: {formatCurrency(slip.snapshot_payload?.net_salary ?? 0, currency)} •{' '}
                        {formatDate(slip.published_at)}
                      </p>
                    </div>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        activeCompany &&
                        generatePayslipPdf({
                          company: activeCompany,
                          item: slip.snapshot_payload,
                          periodLabel: formatDate(slip.published_at),
                          payDate: slip.published_at,
                          paymentStatus: 'paid',
                          payslipNumber: slip.payslip_number,
                          language,
                        })
                      }
                    >
                      <Download className="h-3.5 w-3.5" />
                      PDF
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </Card>

          <Card>
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <CalendarDays className="h-4 w-4 text-navy" />
                <h2 className="text-sm font-semibold text-navy">My Leave</h2>
              </div>
              {employee && (
                <Button size="sm" variant="ghost" onClick={() => setLeaveModalOpen(true)}>
                  + Apply
                </Button>
              )}
            </div>
            {balancesQ.isLoading ? (
              <LoadingSkeleton rows={3} />
            ) : (balancesQ.data ?? []).length > 0 ? (
              <div className="space-y-2 mb-4">
                {(balancesQ.data ?? []).map((bal) => (
                  <div key={bal.id} className="flex items-center justify-between rounded-lg border border-slate-200 p-2.5">
                    <span className="text-xs font-medium text-ink">
                      {language === 'sw' && bal.leave_type?.name_sw ? bal.leave_type.name_sw : bal.leave_type?.name}
                    </span>
                    <span className="font-mono text-xs font-semibold text-emerald-700">
                      {bal.available_days} days left
                    </span>
                  </div>
                ))}
              </div>
            ) : null}

            {(myLeavesQ.data ?? []).length === 0 ? (
              <p className="text-xs text-mutedInk">No leave requests submitted yet.</p>
            ) : (
              <div className="space-y-2">
                {(myLeavesQ.data ?? []).slice(0, 5).map((req) => (
                  <div key={req.id} className="flex items-center justify-between rounded-lg border border-slate-100 bg-slate-50/70 p-2.5 text-xs">
                    <div>
                      <p className="font-medium text-navy">
                        {req.leave_type?.name ?? 'Leave'} ({req.total_days}d)
                      </p>
                      <p className="text-[11px] text-mutedInk">
                        {formatDate(req.start_date)} – {formatDate(req.end_date)}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Badge tone={statusToBadgeTone(req.status)}>{req.status}</Badge>
                      {req.status === 'pending' && (
                        <button
                          type="button"
                          onClick={() => cancelLeaveMut.mutate(req.id)}
                          title="Cancel request"
                          className="text-slate-400 hover:text-rose-600"
                        >
                          <XCircle className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>

        <Card>
          <div className="flex items-center gap-2 mb-3">
            <Bell className="h-4 w-4 text-navy" />
            <h2 className="text-sm font-semibold text-navy">Company Announcements</h2>
          </div>
          {(announcementsQ.data ?? []).length === 0 ? (
            <p className="text-xs text-mutedInk">No announcements right now.</p>
          ) : (
            <div className="space-y-2.5">
              {(announcementsQ.data ?? []).map((ann) => (
                <div key={ann.id} className="rounded-lg border border-slate-100 bg-slate-50/60 p-3">
                  <div className="flex items-center justify-between">
                    <p className="text-sm font-semibold text-navy">{ann.title}</p>
                    <span className="text-[11px] text-mutedInk">{formatDate(ann.publish_at)}</span>
                  </div>
                  <p className="mt-1 text-xs text-mutedInk">{ann.body}</p>
                </div>
              ))}
            </div>
          )}
        </Card>
      </main>

      <Modal open={leaveModalOpen} onClose={() => setLeaveModalOpen(false)} title="Request Leave">
        <div className="space-y-4">
          <div>
            <label className="macroll-label">Leave Type</label>
            <select
              className="macroll-input"
              value={leaveTypeId || leaveTypesQ.data?.[0]?.id || ''}
              onChange={(e) => setLeaveTypeId(e.target.value)}
            >
              {(leaveTypesQ.data ?? []).map((lt) => (
                <option key={lt.id} value={lt.id}>
                  {language === 'sw' && lt.name_sw ? lt.name_sw : lt.name}
                </option>
              ))}
            </select>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="macroll-label">Start Date</label>
              <input type="date" className="macroll-input" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
            </div>
            <div>
              <label className="macroll-label">End Date</label>
              <input type="date" className="macroll-input" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
            </div>
          </div>
          <div>
            <label className="macroll-label">Reason</label>
            <textarea
              rows={2}
              className="macroll-input"
              placeholder="Short note for your manager..."
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setLeaveModalOpen(false)}>
              Cancel
            </Button>
            <Button variant="accent" loading={applyLeaveMut.isPending} onClick={() => applyLeaveMut.mutate()}>
              Submit Request
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
