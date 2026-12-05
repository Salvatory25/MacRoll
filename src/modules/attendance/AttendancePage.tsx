import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Clock, Plus } from 'lucide-react';
import { useAuthTenant } from '@/modules/auth/AuthTenantProvider';
import { fetchAttendanceRecords, fetchEmployees, recordAttendance } from '@/services/macrollService';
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
import type { AttendanceRecord } from '@/types/database';

export function AttendancePage() {
  const { activeCompany, hasPermission } = useAuthTenant();
  const companyId = activeCompany?.id;
  const queryClient = useQueryClient();

  const [modalOpen, setModalOpen] = useState(false);
  const [employeeId, setEmployeeId] = useState('');
  const [workDate, setWorkDate] = useState(new Date().toISOString().slice(0, 10));
  const [status, setStatus] = useState<AttendanceRecord['status']>('present');
  const [notes, setNotes] = useState('');
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  const attendanceQ = useQuery({
    queryKey: ['attendance', companyId],
    queryFn: () => fetchAttendanceRecords(companyId!),
    enabled: Boolean(companyId),
  });
  const employeesQ = useQuery({
    queryKey: ['employees', companyId],
    queryFn: () => fetchEmployees(companyId!),
    enabled: Boolean(companyId),
  });

  const saveMut = useMutation({
    mutationFn: () =>
      recordAttendance(companyId!, {
        employee_id: employeeId,
        work_date: workDate,
        clock_in_at: status === 'present' || status === 'late' ? `${workDate}T08:00:00Z` : null,
        clock_out_at: status === 'present' || status === 'late' ? `${workDate}T17:00:00Z` : null,
        status,
        notes: notes || null,
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['attendance', companyId] });
      setModalOpen(false);
      setNotes('');
      setFeedback({ tone: 'success', text: 'Attendance record saved.' });
    },
    onError: (err) => setFeedback({ tone: 'error', text: err instanceof Error ? err.message : 'Failed to save attendance' }),
  });

  const records = attendanceQ.data ?? [];

  return (
    <div>
      <PageHeader
        title="Attendance Management"
        description="Track daily clock-in/out, lateness, absences, shifts, and manager approvals. Payroll deductions apply only via configured rules."
        actions={
          hasPermission('attendance.manage') && (
            <Button variant="accent" onClick={() => setModalOpen(true)}>
              <Plus className="h-4 w-4" />
              Log Attendance
            </Button>
          )
        }
      />

      {feedback && <AlertBanner tone={feedback.tone} message={feedback.text} className="mb-4" />}

      <Card>
        {attendanceQ.isLoading ? (
          <LoadingSkeleton />
        ) : records.length === 0 ? (
          <EmptyState
            icon={<Clock className="h-6 w-6" />}
            title="No Attendance Records"
            description="Record daily staff attendance or let employees clock in via the Employee Self-Service Portal."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 text-xs uppercase text-mutedInk">
                <tr>
                  <th className="py-2.5 pr-4">Date</th>
                  <th className="py-2.5 pr-4">Employee</th>
                  <th className="py-2.5 pr-4">Status</th>
                  <th className="py-2.5 pr-4">Approval</th>
                  <th className="py-2.5">Notes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {records.map((rec) => (
                  <tr key={rec.id} className="hover:bg-slate-50/70">
                    <td className="py-3 pr-4 text-xs font-medium text-navy">{formatDate(rec.work_date)}</td>
                    <td className="py-3 pr-4">
                      <p className="font-medium text-ink">{rec.employee?.full_name ?? rec.employee_id}</p>
                      <p className="font-mono text-xs text-mutedInk">{rec.employee?.employee_number}</p>
                    </td>
                    <td className="py-3 pr-4">
                      <Badge tone={statusToBadgeTone(rec.status)}>{rec.status.replace('_', ' ')}</Badge>
                    </td>
                    <td className="py-3 pr-4">
                      <Badge tone={statusToBadgeTone(rec.approval_status)}>{rec.approval_status}</Badge>
                    </td>
                    <td className="py-3 text-xs text-mutedInk">{rec.notes ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Record Daily Attendance">
        <div className="space-y-4">
          <div>
            <label className="macroll-label">Employee *</label>
            <select className="macroll-input" value={employeeId} onChange={(e) => setEmployeeId(e.target.value)}>
              <option value="">Select employee</option>
              {(employeesQ.data ?? []).map((e) => (
                <option key={e.id} value={e.id}>
                  {e.employee_number} — {e.full_name}
                </option>
              ))}
            </select>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="macroll-label">Work Date</label>
              <input type="date" className="macroll-input" value={workDate} onChange={(e) => setWorkDate(e.target.value)} />
            </div>
            <div>
              <label className="macroll-label">Status</label>
              <select
                className="macroll-input"
                value={status}
                onChange={(e) => setStatus(e.target.value as AttendanceRecord['status'])}
              >
                <option value="present">Present</option>
                <option value="late">Late</option>
                <option value="half_day">Half Day</option>
                <option value="absent">Absent</option>
                <option value="on_leave">On Leave</option>
                <option value="holiday">Public Holiday</option>
              </select>
            </div>
          </div>
          <div>
            <label className="macroll-label">Notes</label>
            <input className="macroll-input" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Optional correction or shift note" />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button variant="accent" disabled={!employeeId} loading={saveMut.isPending} onClick={() => saveMut.mutate()}>
              Save Attendance
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
