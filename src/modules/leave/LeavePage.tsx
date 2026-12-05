import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { CalendarDays, Check, Plus, X } from 'lucide-react';
import { useAuthTenant } from '@/modules/auth/AuthTenantProvider';
import {
  createLeaveRequest,
  fetchEmployees,
  fetchLeaveRequests,
  fetchLeaveTypes,
  reviewLeaveRequest,
} from '@/services/macrollService';
import { leaveRequestSchema } from '@/lib/validation/schemas';
import { formatDate } from '@/lib/utils';
import {
  AlertBanner,
  Badge,
  Button,
  Card,
  EmptyState,
  LoadingSkeleton,
  Modal,
  PageHeader,
  statusToBadgeTone,
} from '@/components/ui/primitives';
import type { z } from 'zod';

type LeaveValues = z.infer<typeof leaveRequestSchema>;

export function LeavePage() {
  const { activeCompany, hasPermission } = useAuthTenant();
  const companyId = activeCompany?.id;
  const queryClient = useQueryClient();

  const [modalOpen, setModalOpen] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  const requestsQ = useQuery({
    queryKey: ['leaveRequests', companyId],
    queryFn: () => fetchLeaveRequests(companyId!),
    enabled: Boolean(companyId),
  });
  const typesQ = useQuery({
    queryKey: ['leaveTypes', companyId],
    queryFn: () => fetchLeaveTypes(companyId!),
    enabled: Boolean(companyId),
  });
  const employeesQ = useQuery({
    queryKey: ['employees', companyId],
    queryFn: () => fetchEmployees(companyId!),
    enabled: Boolean(companyId),
  });

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<LeaveValues>({
    resolver: zodResolver(leaveRequestSchema),
    defaultValues: { totalDays: 1 },
  });

  const createMut = useMutation({
    mutationFn: (v: LeaveValues) =>
      createLeaveRequest(companyId!, {
        employee_id: v.employeeId,
        leave_type_id: v.leaveTypeId,
        start_date: v.startDate,
        end_date: v.endDate,
        total_days: v.totalDays,
        reason: v.reason,
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['leaveRequests', companyId] });
      reset();
      setModalOpen(false);
      setFeedback({ tone: 'success', text: 'Leave application submitted for approval.' });
    },
    onError: (err) => setFeedback({ tone: 'error', text: err instanceof Error ? err.message : 'Failed to submit leave' }),
  });

  const reviewMut = useMutation({
    mutationFn: ({ id, decision }: { id: string; decision: 'approved' | 'rejected' }) =>
      reviewLeaveRequest(companyId!, id, decision),
    onSuccess: (_d, vars) => {
      void queryClient.invalidateQueries({ queryKey: ['leaveRequests', companyId] });
      setFeedback({ tone: 'success', text: `Leave request ${vars.decision}.` });
    },
    onError: (err) => setFeedback({ tone: 'error', text: err instanceof Error ? err.message : 'Review failed' }),
  });

  const requests = requestsQ.data ?? [];

  return (
    <div>
      <PageHeader
        title="Leave Management"
        description="Annual, sick, maternity, paternity, and compassionate leave policies with manager approvals and SMS notifications."
        actions={
          <Button variant="accent" onClick={() => setModalOpen(true)}>
            <Plus className="h-4 w-4" />
            New Leave Request
          </Button>
        }
      />

      {feedback && <AlertBanner tone={feedback.tone} message={feedback.text} className="mb-4" />}

      <Card>
        {requestsQ.isLoading ? (
          <LoadingSkeleton />
        ) : requests.length === 0 ? (
          <EmptyState
            icon={<CalendarDays className="h-6 w-6" />}
            title="No Leave Requests"
            description="Employees and HR managers can submit and track leave requests here."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 text-xs uppercase text-mutedInk">
                <tr>
                  <th className="py-2.5 pr-4">Employee</th>
                  <th className="py-2.5 pr-4">Leave Type</th>
                  <th className="py-2.5 pr-4">Dates</th>
                  <th className="py-2.5 pr-4">Days</th>
                  <th className="py-2.5 pr-4">Status</th>
                  <th className="py-2.5 text-right">Approval</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {requests.map((req) => (
                  <tr key={req.id} className="hover:bg-slate-50/70">
                    <td className="py-3 pr-4">
                      <p className="font-medium text-ink">{req.employee?.full_name ?? req.employee_id}</p>
                      <p className="text-xs text-mutedInk">{req.reason ?? '—'}</p>
                    </td>
                    <td className="py-3 pr-4 text-xs">
                      <p className="font-medium text-navy">{req.leave_type?.name ?? '—'}</p>
                      <p className="text-mutedInk">{req.leave_type?.is_paid ? 'Paid' : 'Unpaid'}</p>
                    </td>
                    <td className="py-3 pr-4 text-xs text-mutedInk">
                      {formatDate(req.start_date)} → {formatDate(req.end_date)}
                    </td>
                    <td className="py-3 pr-4 font-mono text-xs">{req.total_days}</td>
                    <td className="py-3 pr-4">
                      <Badge tone={statusToBadgeTone(req.status)}>{req.status}</Badge>
                    </td>
                    <td className="py-3 text-right">
                      {req.status === 'pending' && hasPermission('leave.approve') && (
                        <div className="inline-flex gap-1.5">
                          <Button
                            size="sm"
                            variant="accent"
                            loading={reviewMut.isPending}
                            onClick={() => reviewMut.mutate({ id: req.id, decision: 'approved' })}
                          >
                            <Check className="h-3.5 w-3.5" />
                            Approve
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            loading={reviewMut.isPending}
                            onClick={() => reviewMut.mutate({ id: req.id, decision: 'rejected' })}
                          >
                            <X className="h-3.5 w-3.5 text-rose-600" />
                            Reject
                          </Button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Submit Leave Request">
        <form onSubmit={handleSubmit((v) => createMut.mutate(v))} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="macroll-label">Employee *</label>
              <select className="macroll-input" {...register('employeeId')}>
                <option value="">Select employee</option>
                {(employeesQ.data ?? []).map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.employee_number} — {e.full_name}
                  </option>
                ))}
              </select>
              {errors.employeeId && <p className="mt-1 text-xs text-rose-600">{errors.employeeId.message}</p>}
            </div>
            <div>
              <label className="macroll-label">Leave Category *</label>
              <select className="macroll-input" {...register('leaveTypeId')}>
                <option value="">Select leave type</option>
                {(typesQ.data ?? []).map((lt) => (
                  <option key={lt.id} value={lt.id}>
                    {lt.name} ({lt.annual_entitlement_days}d/yr)
                  </option>
                ))}
              </select>
              {errors.leaveTypeId && <p className="mt-1 text-xs text-rose-600">{errors.leaveTypeId.message}</p>}
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label className="macroll-label">Start Date *</label>
              <input type="date" className="macroll-input" {...register('startDate')} />
            </div>
            <div>
              <label className="macroll-label">End Date *</label>
              <input type="date" className="macroll-input" {...register('endDate')} />
            </div>
            <div>
              <label className="macroll-label">Total Days *</label>
              <input type="number" step="0.5" className="macroll-input font-mono" {...register('totalDays')} />
            </div>
          </div>

          <div>
            <label className="macroll-label">Reason *</label>
            <textarea rows={2} className="macroll-input" {...register('reason')} />
            {errors.reason && <p className="mt-1 text-xs text-rose-600">{errors.reason.message}</p>}
          </div>

          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="accent" loading={createMut.isPending}>
              Submit Application
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
